// The share/import tab. The list logic is in lists.js; this file only shows it and saves the result.
const $ = id => document.getElementById(id);
const store = chrome.storage.local;
const NAMES = { bot: 'Red card', hidden: 'Hidden', never_hide: 'Never hide' };
const split = (red, never) => `${red.toLocaleString('en')} red card${red === 1 ? '' : 's'}, ${never.toLocaleString('en')} never hide`;
const number = n => n.toLocaleString('en');
const accounts = n => `${number(n)} account${n === 1 ? '' : 's'}`;
const today = () => new Date().toISOString().slice(0, 10);

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function showError(message) {
  $('error').textContent = message;
  $('error').hidden = !message;
}

function showSummary(...children) {
  $('summary').replaceChildren(...children);
  $('summary').hidden = !children.length;
  if (children.length) $('summary').focus();
}

// A button that can't be pressed twice while it works.
function button(id, text, action, className = '') {
  const b = el('button', { id, textContent: text, className });
  b.onclick = async () => {
    const all = [...$('summary').querySelectorAll('button')];
    all.forEach(x => { x.disabled = true; });
    try { await action(); } catch { showError('Something went wrong. Please try again.'); }
    all.forEach(x => { x.disabled = false; });
  };
  return b;
}

// ---- Share ----

async function renderShare() {
  const all = await store.get(null);
  const mine = XfilterLists.buildFile(all, { today: today() });
  const everything = XfilterLists.buildFile(all, { includeImported: true, today: today() });
  const size = ({ file }) => file.blocked.length + file.not_bots.length;
  const { file, missingIds } = $('includeImported').checked ? everything : mine;
  $('counts').textContent = split(file.blocked.length, file.not_bots.length);
  $('importedRow').hidden = size(everything) === size(mine);
  $('download').disabled = !size({ file });
  $('missing').hidden = !missingIds;
  $('missing').textContent = `${accounts(missingIds)} ${missingIds === 1 ? 'has' : 'have'} no permanent ID yet. It is filled in the next time they appear on X.`;
}

$('includeImported').onchange = renderShare;

$('download').onclick = async () => {
  const includeImported = $('includeImported').checked;
  const { file } = XfilterLists.buildFile(await store.get(null), { includeImported, today: today() });
  const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2) + '\n'], { type: 'application/json' }));
  el('a', { href: url, download: `xfilter-list-${file.exported}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};

chrome.storage.onChanged.addListener(changes => {
  if (Object.keys(changes).some(k => k === 'never' || k === 'ids' || /^[md]:/.test(k))) renderShare();
});

// ---- Import ----

let latest = 0; // If a second file arrives while the first is still being read, the second one wins.

async function openFile(file, note = '') {
  const turn = ++latest;
  showError('');
  showSummary();
  let text;
  // lists.js refuses more than 5 MB, so there is no need to read much further than that.
  try { text = await file.slice(0, 6e6).text(); } catch { text = null; }
  if (turn !== latest) return;
  if (text === null) return showError("This can't be read as a file. Choose an Xfilter list (.json).");
  const parsed = XfilterLists.parse(text);
  if (!parsed.ok) return showError(parsed.error);
  const comparison = XfilterLists.compare(await store.get(null), parsed);
  if (turn === latest) showComparison({ name: file.name, note, parsed, comparison });
}

function summaryLines({ note, parsed, comparison: { add, same, conflicts, skipped, learned } }) {
  const red = add.filter(a => a.label === 'bot').length;
  return [
    note,
    add.length ? `${accounts(add.length)} to add: ${split(red, add.length - red)}` : 'No new accounts to add',
    same && `${number(same)} already in yours`,
    learned.length && `${number(learned.length)} of yours will get their permanent ID`,
    skipped && `${number(skipped)} left out: the name now seems to belong to someone else`,
    parsed.ignored && `${number(parsed.ignored)} ignored: not valid, or listed twice`,
    conflicts.length && `${number(conflicts.length)} set differently in yours`,
  ].filter(Boolean);
}

function showComparison(found) {
  const { add, conflicts, learned } = found.comparison;
  const useful = add.length || learned.length;
  const cancel = button('cancel', useful || conflicts.length ? 'Cancel' : 'Close', () => { showSummary(); $('choose').focus(); });
  const everyConflict = choice => () => runImport(found, choice);
  let actions = [cancel];
  if (conflicts.length) {
    actions = [
      button('keepMine', 'Keep mine', everyConflict('mine')),
      button('useFile', "Use the file's", everyConflict('file')),
      button('decide', 'Decide one by one', () => showConflicts(found)),
      cancel,
    ];
  } else if (useful) {
    actions = [button('import', 'Import', everyConflict('mine'), 'primary'), cancel];
  }
  showSummary(
    el('h3', { textContent: found.name }),
    el('ul', {}, ...summaryLines(found).map(line => el('li', { textContent: line }))),
    ...(conflicts.length ? [el('p', { textContent: `Which should win where they differ?${add.length ? ' New accounts are added either way.' : ''}` })] : []),
    el('div', { className: 'actions' }, ...actions),
  );
}

function showConflicts(found) {
  const picked = new Map(found.comparison.conflicts.map(c => [c.handle, 'mine']));
  const option = (conflict, i, choice, text) => {
    const input = el('input', { type: 'radio', name: 'conflict' + i, value: choice, checked: choice === 'mine' });
    input.onchange = () => picked.set(conflict.handle, choice);
    return el('label', {}, input, text);
  };
  const rows = found.comparison.conflicts.map((c, i) => {
    const options = el('div', { className: 'options' },
      option(c, i, 'mine', 'Mine: ' + NAMES[c.mine]), option(c, i, 'file', 'File: ' + NAMES[c.theirs]));
    options.setAttribute('role', 'radiogroup');
    options.setAttribute('aria-label', '@' + c.handle);
    const link = el('a', { textContent: '@' + c.handle, href: 'https://x.com/' + encodeURIComponent(c.handle), target: '_blank', rel: 'noreferrer' });
    return el('li', {}, link, options);
  });
  showSummary(
    el('h3', { textContent: found.name }),
    el('ul', { id: 'conflicts' }, ...rows),
    el('div', { className: 'actions' },
      button('import', 'Import', () => runImport(found, 'mine', [...picked]), 'primary'),
      button('cancel', 'Cancel', () => { showSummary(); $('choose').focus(); })),
  );
}

// background.js makes the change, so it can't clash with something you do on X at the same moment.
async function ask(what, details) {
  const answer = await chrome.runtime.sendMessage({ do: what, with: details });
  if (!answer?.ok) throw new Error(answer?.error);
  return answer.result;
}

async function runImport({ name, parsed }, fallback, picks = []) {
  latest++;
  const { added, changed, learned, change, after } = await ask('importList', { parsed, listName: name, fallback, picks });
  const done = [added && `${accounts(added)} added`, changed && `${accounts(changed)} changed to match the file`,
    learned && `${number(learned)} permanent ID${learned === 1 ? '' : 's'} filled in`].filter(Boolean);
  showError('');
  showSummary(
    el('p', { id: 'result', textContent: done.length ? `Done: ${done.join(', ')}.` : 'Done: your lists stay as they were.' }),
    ...(done.length ? [el('div', { className: 'actions' }, button('undo', 'Undo', () => undoImport(change, after)))] : []),
  );
}

async function undoImport(change, after) {
  const { undone } = await ask('undo', { change, after });
  if (!undone) return showError("Your lists have changed since this import, so it can't be undone safely.");
  showSummary(el('p', { id: 'result', textContent: 'Undone: your lists are as they were before.' }));
}

$('choose').onclick = () => $('file').click();
$('file').onchange = () => {
  const [file] = $('file').files;
  if (file) openFile(file);
  $('file').value = ''; // so the same file can be chosen again
};

const dragging = on => document.body.classList.toggle('dragging', on);
for (const type of ['dragenter', 'dragover']) {
  window.addEventListener(type, e => { e.preventDefault(); dragging(true); });
}
window.addEventListener('dragleave', e => { if (!e.relatedTarget) dragging(false); });
window.addEventListener('drop', e => {
  e.preventDefault(); // otherwise Chrome opens the file instead of this page
  dragging(false);
  const files = e.dataTransfer?.files || [];
  if (!files.length) return showError("That isn't a file. Drop an Xfilter list (.json).");
  openFile(files[0], files.length > 1 ? `You dropped ${files.length} files: only this one is used` : '');
});

renderShare();
