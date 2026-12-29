const $ = id => document.getElementById(id);
const records = async () =>
  Object.entries(await chrome.storage.local.get(null)).filter(([k]) => k.startsWith('r:')).map(([, v]) => v);

async function render() {
  const all = await records();
  const thread = r => r.context.startsWith('thread:');
  const replies = all.filter(r => thread(r) && r.context !== 'thread:' + r.id);
  $('posts').textContent = new Set(all.filter(r => !thread(r)).map(r => r.id)).size;
  $('threads').textContent = new Set(replies.map(r => r.context)).size;
  $('replies').textContent = replies.length;
  const today = new Date().toDateString();
  $('hidden').textContent = all.filter(r => r.collapsed && new Date(r.seen_at).toDateString() === today).length;
  const latest = all.sort((a, b) => a.seen_at.localeCompare(b.seen_at)).slice(-20);
  $('warn').hidden = !latest.length || latest.some(r => r.source === 'react');
  $('bots').textContent = (await marks()).length;
  const { paused } = await chrome.storage.local.get('paused');
  $('pause').textContent = paused ? 'Resume recording' : 'Pause recording';
}

const getSettings = async () => (await chrome.storage.local.get({ settings: { feed: true, replies: true } })).settings;
getSettings().then(s => { $('feed').checked = s.feed; $('repl').checked = s.replies; });
$('feed').onchange = $('repl').onchange = () =>
  chrome.storage.local.set({ settings: { feed: $('feed').checked, replies: $('repl').checked } });

function download(name, rows) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([rows.map(r => JSON.stringify(r) + '\n').join('')]));
  a.download = `${name}-${new Date().toISOString().slice(0, 10)}.jsonl`;
  a.click();
}
const bySeen = (a, b) => a.seen_at.localeCompare(b.seen_at) || a.order - b.order;
const marks = async () =>
  Object.entries(await chrome.storage.local.get(null)).filter(([k]) => k.startsWith('m:')).map(([, v]) => v);

$('export').onclick = async () => download('xfilter', (await records()).sort(bySeen));

// One line per marked account: its stats and the post you marked, plus everything else recorded from it.
$('exportBots').onclick = async () => {
  const all = (await records()).sort(bySeen);
  download('xfilter-bots', (await marks()).sort((a, b) => a.marked_at.localeCompare(b.marked_at))
    .map(m => ({ ...m, recorded: all.filter(r => r.author.handle.toLowerCase() === m.handle) })));
};

$('pause').onclick = async () => {
  const { paused } = await chrome.storage.local.get('paused');
  await chrome.storage.local.set({ paused: !paused });
  render();
};

// Two clicks to delete, so one stray click can't lose the data.
let armed = false;
$('clear').onclick = async () => {
  if (!armed) { armed = true; $('clear').textContent = 'Click again to delete them'; return; }
  const keys = Object.keys(await chrome.storage.local.get(null)).filter(k => k.startsWith('r:'));
  await chrome.storage.local.remove(keys);
  armed = false;
  $('clear').textContent = 'Delete recorded posts';
  render();
};

render();
