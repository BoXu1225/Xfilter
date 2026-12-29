// The only place that changes the account lists. X tabs, the popup and the import page all ask it,
// and it handles one change at a time, so two changes can't overwrite each other or stop halfway.
importScripts('cards.js', 'lists.js');
const store = chrome.storage.local;
const isId = id => typeof id === 'string' && /^\d{1,20}$/.test(id);
const isHandle = h => typeof h === 'string' && /^\w{1,20}$/.test(h);

// New data goes in before old keys go out, so an account is never briefly in no list.
async function save({ set, remove }) {
  await store.set(set);
  if (remove.length) await store.remove(remove);
}

// Puts an account in one list ('bots', 'never', 'always') or in none.
// 'bots' are the accounts given a red card by hand. They are kept as m:<handle>, details of other choices as d:<handle>.
async function move({ list, handle, id, drop, saved }) {
  if (!isHandle(handle) || ![null, 'bots', 'never', 'always'].includes(list)) return;
  const gone = new Set([handle, ...drop.filter(isHandle)]);
  const { never, always, ids } = await store.get({ never: [], always: [], ids: {} });
  const set = { never: never.filter(h => !gone.has(h)), always: always.filter(h => !gone.has(h)), ids: { ...ids } };
  for (const h of gone) delete set.ids[h];
  if (list && isId(id)) set.ids[handle] = id;
  if (list === 'bots') set['m:' + handle] = { handle, ...saved };
  if (list === 'never' || list === 'always') { set[list].push(handle); set['d:' + handle] = saved; }
  await save({ set, remove: [...gone].flatMap(h => ['m:' + h, 'd:' + h]).filter(k => !(k in set)) });
}

// Moves many accounts to one list, or out of all of them; clearCards also takes back their cards. Keeps the post and rule behind each earlier choice.
async function moveMany({ list, handles, clearCards = false }) {
  if (![null, 'bots', 'never', 'always'].includes(list)) return;
  const all = await store.get(null), gone = new Set(handles.filter(isHandle)), now = new Date().toISOString();
  const { never = [], always = [], ids = {} } = all;
  const set = { never: never.filter(h => !gone.has(h)), always: always.filter(h => !gone.has(h)) }, remove = [];
  if (!list) set.ids = Object.fromEntries(Object.entries(ids).filter(([h]) => !gone.has(h)));
  const cards = new Map(XfilterCards.tally(all).map(a => [a.handle, a]));
  for (const h of gone) {
    const old = all['m:' + h] || all['d:' + h] || cards.get(h)?.last;
    if (clearCards) remove.push(...cards.get(h)?.keys || []);
    const saved = { marked_at: now, context: 'review', rule_at_mark: old?.rule_at_mark ?? null, post: old?.post ?? null };
    if (list === 'bots') set['m:' + h] = { handle: h, ...saved };
    if (list === 'never' || list === 'always') { set[list].push(h); set['d:' + h] = saved; }
    remove.push(...['m:' + h, 'd:' + h].filter(k => k in all && !(k in set)));
  }
  const undo = { set: {}, remove: [] };
  for (const k of [...Object.keys(set), ...remove]) if (k in all) undo.set[k] = all[k]; else undo.remove.push(k);
  const change = { set, remove, undo };
  await save(change);
  return { change, after: await snapshot(change) };
}

async function learn({ handle, id }) {
  if (!isHandle(handle) || !isId(id)) return;
  const { ids = {} } = await store.get('ids');
  if (!Object.hasOwn(ids, handle)) await store.set({ ids: { ...ids, [handle]: id } });
}

async function answerer(handle) {
  if (!isHandle(handle)) return;
  const { answerers = {} } = await store.get('answerers');
  await store.set({ answerers: { ...answerers, [handle]: new Date().toISOString() } });
}

// A yellow or green card for one post, or null to take it back.
async function card({ card, saved }) {
  const id = saved?.post?.id;
  if (!isId(id) || !isHandle(saved.post.author?.handle)) return;
  if (card === null) return store.remove('c:' + id);
  if (card === 'yellow' || card === 'green') await store.set({ ['c:' + id]: { ...saved, card } });
}

// What a change touched, to notice later changes. `ids` is left out: it grows by itself while X is open.
async function snapshot({ set, remove }) {
  const keys = [...Object.keys(set), ...remove].filter(k => k !== 'ids');
  return JSON.stringify(keys.length ? await store.get(keys) : {});
}

// picks: [[handle, 'mine' | 'file']]; fallback is used for any conflict not in picks.
async function importList({ parsed, listName, fallback, picks }) {
  const all = await store.get(null); // fresh: the lists may have changed since the file was opened
  const comparison = XfilterLists.compare(all, parsed);
  const picked = new Map(picks);
  const choices = new Map(comparison.conflicts.map(c => [c.handle, picked.get(c.handle) || fallback]));
  const change = XfilterLists.apply(all, comparison, choices, { listName });
  await save(change);
  return {
    added: comparison.add.length, learned: comparison.learned.length,
    changed: [...choices.values()].filter(c => c === 'file').length,
    change, after: await snapshot(change),
  };
}

async function undo({ change, after }) {
  if (await snapshot(change) !== after) return { undone: false };
  const set = { ...change.undo.set }, remove = change.undo.remove.filter(k => k !== 'ids');
  if (change.set.ids) {
    // Take back only the ids this change touched; others may have been saved since.
    const { ids = {} } = await store.get('ids');
    const old = change.undo.set.ids || {};
    for (const h of Object.keys({ ...old, ...change.set.ids })) {
      if (ids[h] !== change.set.ids[h] || old[h] === ids[h]) continue;
      if (Object.hasOwn(old, h)) ids[h] = old[h]; else delete ids[h];
    }
    if (Object.keys(ids).length || change.undo.set.ids) set.ids = ids;
    else { delete set.ids; remove.push('ids'); }
  }
  await save({ set, remove });
  return { undone: true };
}

const fromAnywhere = { move, learn, answerer, card };
const fromOwnPages = { ...fromAnywhere, importList, moveMany, undo };
let queue = Promise.resolve();
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const own = sender.url?.startsWith(chrome.runtime.getURL(''));
  const allowed = own ? fromOwnPages : fromAnywhere;
  if (sender.id !== chrome.runtime.id || !Object.hasOwn(allowed, msg?.do)) return;
  queue = queue.then(() => allowed[msg.do](msg.with)).then(
    result => reply({ ok: true, result }), error => reply({ ok: false, error: String(error) }));
  return true; // the reply comes later
});
