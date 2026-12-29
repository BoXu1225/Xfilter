// Review many accounts at once: search, sort, select and move them between lists.
const $ = id => document.getElementById(id);
const store = chrome.storage.local;
const n = x => x.toLocaleString('en');
const LISTS = {
  bot: { tab: 'Red cards', key: 'bots', act: 'Red card', done: 'given a red card', hint: 'You gave these accounts a red card. Everything from them is collapsed.' },
  cards: { tab: 'Yellow/green', hint: 'A yellow card collapses one post. 3 yellows make a red card: the whole account is collapsed. 3 greens: never hidden.' },
  hidden: { tab: 'Hidden', key: 'always', act: 'Hide', done: 'hidden', hint: 'Hidden with Alt+click. Always collapsed, never shared.' },
  never_hide: { tab: 'Never hide', key: 'never', act: 'Never hide', done: 'moved to Never hide', hint: 'Always shown, whatever the rules say.' },
  replies_to_everyone: { tab: 'Auto', hint: 'Found automatically: they reply to almost everyone. Collapsed until you decide otherwise.' },
};
const PAGE = 100;
let current = Object.hasOwn(LISTS, location.hash.slice(1)) ? location.hash.slice(1) : 'bot';
let rows = [], shown = [], limit = PAGE, lastClicked = null, undoData = null;
const selected = new Set();

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
async function ask(what, details) {
  const answer = await chrome.runtime.sendMessage({ do: what, with: details });
  if (!answer?.ok) throw new Error(answer?.error);
  return answer.result;
}

function describe(a) {
  const who = a.sample?.author, bits = [];
  if (a.cards) {
    const { yellow, green, seen, standing } = a.cards;
    bits.push(`🟨 ${yellow} 🟩 ${green} in ${n(seen)} post${seen === 1 ? '' : 's'}`);
    if (standing === 'red') bits.push(who?.i_follow ? 'red card from yellows, but you follow them, so still shown' : 'red card from yellows');
    if (standing === 'trusted') bits.push('trusted: never hidden');
  }
  if (who?.followers != null) {
    bits.push(`follows ${n(who.following)} / followed by ${n(who.followers)}`);
    const days = (Date.now() - new Date(who.joined)) / 864e5;
    if (days > 1) bits.push(`${n(Math.round(who.posts / days))} posts a day`);
  }
  if (a.recorded.length) bits.push(`seen ${n(a.recorded.length)}×`);
  if (a.context === 'import') bits.push(`imported from ${a.list || 'a file'}`);
  if (a.rule_at_mark && !a.rule_at_mark.startsWith('follows')) bits.push(`rule: ${a.rule_at_mark}`);
  if (a.marked_at) bits.push(a.marked_at.slice(0, 10));
  return bits.join(' · ');
}

async function load() {
  const all = await store.get(null);
  rows = XfilterLists.labelled(all).map(a => {
    const row = { ...a, sample: a.post || a.recorded.at(-1) || null };
    row.info = describe(row);
    row.find = [a.handle, row.sample?.author?.name, row.sample?.author?.bio, row.sample?.text, row.info].join(' ').toLowerCase();
    return row;
  });
  render();
}

const SORTS = {
  new: (a, b) => (b.marked_at || '').localeCompare(a.marked_at || ''),
  old: (a, b) => (a.marked_at || '').localeCompare(b.marked_at || ''),
  followers: (a, b) => (b.sample?.author?.followers ?? -1) - (a.sample?.author?.followers ?? -1),
  follows: (a, b) => (b.sample?.author?.following ?? -1) - (a.sample?.author?.following ?? -1),
  seen: (a, b) => b.recorded.length - a.recorded.length,
  name: (a, b) => a.handle.localeCompare(b.handle),
};

function render() {
  const words = $('search').value.toLowerCase().split(/\s+/).filter(Boolean), from = $('from').value;
  shown = rows.filter(a => a.label === current && (!from || (a.context === 'import') === (from === 'imported')) && words.every(w => a.find.includes(w)))
    .sort(SORTS[$('sort').value]);
  const visible = new Set(shown.map(a => a.handle));
  for (const h of selected) if (!visible.has(h)) selected.delete(h); // never act on something out of sight

  $('tabs').replaceChildren(...Object.entries(LISTS).map(([label, l]) => {
    const b = el('button', { onclick: () => open(label) }, `${l.tab} `, el('b', { textContent: n(rows.filter(a => a.label === label).length) }));
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(label === current));
    b.dataset.label = label;
    return b;
  }));
  $('hint').textContent = LISTS[current].hint;
  $('from').hidden = ['replies_to_everyone', 'hidden', 'cards'].includes(current);
  $('add').hidden = !LISTS[current].key;
  $('empty').hidden = shown.length > 0;
  $('empty').textContent = words.length || from ? 'No accounts match.' : 'No accounts here yet.';
  $('list').replaceChildren(...shown.slice(0, limit).map(line));
  renderSelection();
}

function targets() {
  const out = Object.entries(LISTS).filter(([label, l]) => l.key && label !== current).map(([label, l]) => [label, l.act]);
  if (current === 'cards') return [...out, [null, 'Clear cards']];
  return current === 'replies_to_everyone' ? out : [...out, [null, 'Remove']];
}
const actionButtons = handles => targets().map(([label, text]) => el('button', { textContent: text, onclick: () => move(handles(), label) }));

function line(a) {
  const box = el('input', { type: 'checkbox', checked: selected.has(a.handle) });
  box.setAttribute('aria-label', 'Select @' + a.handle);
  box.onclick = e => {
    // Shift+click selects everything in between.
    const i = shown.indexOf(a), j = e.shiftKey ? shown.findIndex(x => x.handle === lastClicked) : -1;
    const range = j < 0 ? [a] : shown.slice(Math.min(i, j), Math.max(i, j) + 1);
    for (const x of range) if (box.checked) selected.add(x.handle); else selected.delete(x.handle);
    lastClicked = a.handle;
    renderSelection();
  };
  const li = el('li', {}, box,
    el('div', {},
      el('a', { textContent: '@' + a.handle, href: 'https://x.com/' + encodeURIComponent(a.handle), target: '_blank', rel: 'noreferrer' }),
      el('span', { className: 'dim info', textContent: a.info }),
      ...(a.sample?.text ? [el('p', { className: 'post', textContent: a.sample.text, title: a.sample.text })] : [])),
    el('div', { className: 'row-actions' }, ...actionButtons(() => [a.handle])));
  li.dataset.handle = a.handle;
  return li;
}

function renderSelection() {
  for (const li of $('list').children) {
    const on = selected.has(li.dataset.handle);
    li.classList.toggle('on', on);
    li.querySelector('input').checked = on;
  }
  $('all').checked = shown.length > 0 && selected.size === shown.length;
  $('all').indeterminate = selected.size > 0 && selected.size < shown.length;
  $('all').disabled = !shown.length;
  $('picked').textContent = selected.size ? `${n(selected.size)} selected` : `Select all ${n(shown.length)}`;
  $('actions').replaceChildren(...(selected.size ? actionButtons(() => [...selected]) : []));
}

function open(label) {
  current = label;
  history.replaceState(null, '', '#' + label);
  selected.clear();
  limit = PAGE;
  lastClicked = null;
  render();
  scrollTo(0, 0);
}

let busy = false;
async function move(handles, label) {
  if (busy) return;
  busy = true;
  try {
    const clearCards = !label && current === 'cards';
    undoData = await ask('moveMany', { list: label && LISTS[label].key, handles, clearCards });
    const what = handles.length === 1 ? '@' + handles[0] : `${n(handles.length)} accounts`;
    toast(`${what} ${label ? LISTS[label].done : clearCards ? 'cleared of cards' : 'removed'}`, true);
    for (const h of handles) selected.delete(h);
    await load();
  } catch { toast('Something went wrong. Nothing was changed.'); } finally { busy = false; }
}
let toastTimer;
function toast(text, canUndo = false) {
  $('toast').firstElementChild.textContent = text;
  $('undo').hidden = !canUndo;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 15000);
}
$('undo').onclick = async () => {
  const { undone } = await ask('undo', undoData);
  toast(undone ? 'Undone' : "Your lists have changed since, so it can't be undone safely");
  await load();
};

$('all').onclick = () => {
  if ($('all').checked) shown.forEach(a => selected.add(a.handle)); else selected.clear();
  renderSelection();
};
$('search').oninput = $('from').onchange = $('sort').onchange = () => { limit = PAGE; render(); };

$('add').onsubmit = async e => {
  e.preventDefault();
  const h = $('handle').value.trim().replace(/^(https?:\/\/)?(www\.)?(x|twitter)\.com\//i, '').replace(/^@/, '').replace(/[/?].*$/, '').toLowerCase();
  const ok = /^\w{1,20}$/.test(h);
  $('handle').setCustomValidity(ok ? '' : 'Enter an account name, like @name');
  if (!ok) return $('handle').reportValidity();
  $('handle').value = '';
  await move([h], current);
};
$('handle').oninput = () => $('handle').setCustomValidity('');

// One line per account: its list, the post and rule behind it, and everything recorded from it.
$('exportAccounts').onclick = async () => {
  const data = XfilterLists.labelled(await store.get(null));
  const url = URL.createObjectURL(new Blob([data.map(r => JSON.stringify(r) + '\n').join('')]));
  el('a', { href: url, download: `xfilter-accounts-${new Date().toISOString().slice(0, 10)}.jsonl` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};

// Load more rows when the end comes into view.
new IntersectionObserver(es => {
  if (!es.some(e => e.isIntersecting) || limit >= shown.length) return;
  $('list').append(...shown.slice(limit, limit + PAGE).map(line));
  limit += PAGE;
}, { rootMargin: '600px' }).observe($('end'));

// Follow changes made on X, without jumping around while you read.
let timer;
chrome.storage.onChanged.addListener(c => {
  if (busy || !Object.keys(c).some(k => /^[mdc]:|^(never|always|answerers)$/.test(k))) return;
  clearTimeout(timer);
  timer = setTimeout(load, 300);
});
window.addEventListener('hashchange', () => { if (Object.hasOwn(LISTS, location.hash.slice(1))) open(location.hash.slice(1)); });
load();
