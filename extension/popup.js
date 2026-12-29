const $ = id => document.getElementById(id);
const store = chrome.storage.local;
const LISTS = { bot: 'Red', cards: 'Yellow/green', hidden: 'Hidden', never_hide: 'Never hide', replies_to_everyone: 'Auto' };
const openTab = url => chrome.tabs.create({ url });

const records = all => Object.entries(all).filter(([k]) => k.startsWith('r:')).map(([, v]) => v);
const bySeen = (a, b) => a.seen_at.localeCompare(b.seen_at) || a.order - b.order;

// How many accounts are in each list. Clicking one opens it for review.
function renderAccounts(all) {
  const rows = XfilterLists.labelled(all);
  $('tabs').replaceChildren(...Object.entries(LISTS).map(([label, name]) => {
    const b = document.createElement('button'), count = document.createElement('b');
    count.textContent = rows.filter(a => a.label === label).length.toLocaleString('en');
    b.append(count, name);
    b.dataset.label = label;
    b.onclick = () => openTab('review.html#' + label);
    return b;
  }));
}

async function render() {
  const all = await store.get(null), recs = records(all);
  const thread = r => r.context.startsWith('thread:');
  const replies = recs.filter(r => thread(r) && r.context !== 'thread:' + r.id);
  $('posts').textContent = new Set(recs.filter(r => !thread(r)).map(r => r.id)).size;
  $('threads').textContent = new Set(replies.map(r => r.context)).size;
  $('replies').textContent = replies.length;
  const today = new Date().toDateString();
  $('hidden').textContent = recs.filter(r => r.collapsed && new Date(r.seen_at).toDateString() === today).length;
  const latest = recs.sort(bySeen).slice(-20);
  $('warn').hidden = !latest.length || latest.some(r => r.source === 'react');
  $('pause').textContent = all.paused ? 'Resume' : 'Pause';
  const settings = all.settings || { feed: true, replies: true };
  $('feed').checked = settings.feed;
  $('repl').checked = settings.replies;
  renderAccounts(all);
}

$('feed').onchange = $('repl').onchange = () =>
  store.set({ settings: { feed: $('feed').checked, replies: $('repl').checked } });

function download(name, rows) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([rows.map(r => JSON.stringify(r) + '\n').join('')]));
  a.download = `${name}-${new Date().toISOString().slice(0, 10)}.jsonl`;
  a.click();
}
$('export').onclick = async () => download('xfilter', records(await store.get(null)).sort(bySeen));

$('review').onclick = () => openTab('review.html');
$('lists').onclick = () => openTab('lists.html');

$('pause').onclick = async () => {
  const { paused } = await store.get('paused');
  await store.set({ paused: !paused });
  render();
};

// Two clicks to delete, so one stray click can't lose the data.
let armed = false;
$('clear').onclick = async () => {
  if (!armed) { armed = true; $('clear').textContent = 'Click again'; return; }
  await store.remove(Object.keys(await store.get(null)).filter(k => k.startsWith('r:')));
  armed = false;
  $('clear').textContent = 'Delete';
  render();
};

render();
