// Shares account lists as a file and imports other people's. Pure functions: no page or storage access, so they can be tested alone.
globalThis.XfilterLists = (() => {
  const FORMAT = 'xfilter-list', VERSION = 1;
  const MAX_TEXT = 5 * 1024 * 1024, MAX_ENTRIES = 50000;
  const isHandle = h => typeof h === 'string' && /^\w{1,20}$/.test(h);
  const isId = id => typeof id === 'string' && /^\d{1,20}$/.test(id);
  // "constructor" and "__proto__" are valid handles, so only look at an object's own keys.
  const own = (o, k) => o && Object.hasOwn(o, k) ? o[k] : undefined;
  const byHandle = (a, b) => a.handle < b.handle ? -1 : a.handle > b.handle ? 1 : 0;

  // Returns handle => permanent id, or null if unknown.
  function idFinder(all) {
    const newest = new Map();
    for (const [k, r] of Object.entries(all)) {
      if (!k.startsWith('r:') || !isHandle(r?.author?.handle) || !isId(r.author.id)) continue;
      const h = r.author.handle.toLowerCase(), seen = r.seen_at || '';
      if (!newest.has(h) || seen > newest.get(h).seen) newest.set(h, { seen, id: r.author.id });
    }
    return h => [own(all.ids, h), own(all, 'm:' + h)?.post?.author?.id, own(all, 'd:' + h)?.post?.author?.id, newest.get(h)?.id]
      .find(isId) ?? null;
  }

  // Every account the user has put in a list: handle => { handle, id, label, imported }
  function accounts(all, idOf) {
    const out = new Map();
    const add = (handle, label, detail) => {
      if (isHandle(handle) && !out.has(handle)) out.set(handle, { handle, id: idOf(handle), label, imported: detail?.context === 'import' });
    };
    for (const k of Object.keys(all)) if (k.startsWith('m:')) add(k.slice(2), 'bot', all[k]);
    for (const h of all.never || []) add(h, 'never_hide', own(all, 'd:' + h));
    for (const h of all.always || []) add(h, 'hidden', own(all, 'd:' + h));
    return out;
  }

  function buildFile(all, { includeImported = false, today = new Date().toISOString().slice(0, 10) } = {}) {
    const mine = [...accounts(all, idFinder(all)).values()].filter(a => includeImported || !a.imported).sort(byHandle);
    const pick = label => mine.filter(a => a.label === label).map(({ id, handle }) => ({ id, handle }));
    const file = { format: FORMAT, version: VERSION, exported: today, blocked: pick('bot'), not_bots: pick('never_hide') };
    return { file, missingIds: [...file.blocked, ...file.not_bots].filter(a => a.id === null).length };
  }

  // A clean { id, handle }, or null if the entry is not usable.
  function readEntry(e) {
    if (typeof e?.handle !== 'string') return null;
    const handle = e.handle.replace(/^@/, '');
    if (!isHandle(handle)) return null;
    // A number has already lost its last digits, so it can't be trusted as an id.
    const id = e.id === undefined || typeof e.id === 'number' ? null : e.id;
    return id === null || isId(id) ? { id, handle: handle.toLowerCase() } : null;
  }

  function dedupe(list) {
    const ids = new Set(), handles = new Map(), out = [];
    for (const e of list) {
      if (e.id && ids.has(e.id)) continue;
      const first = handles.get(e.handle);
      if (first) {
        if (first.id || !e.id) continue;
        first.id = e.id; // the same account, now with its id
      } else {
        handles.set(e.handle, e);
        out.push(e);
      }
      if (e.id) ids.add(e.id);
    }
    return out;
  }

  function parse(text) {
    const fail = error => ({ ok: false, error });
    if (typeof text !== 'string') return fail('This file could not be read.');
    if (text.length > MAX_TEXT) return fail('This file is too big (the limit is 5 MB).');
    let data;
    try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { return fail('This is not an Xfilter list: it is not a JSON file.'); }
    if (own(data, 'format') !== FORMAT) return fail('This is not an Xfilter list.');
    if (data.version !== VERSION) {
      return fail(typeof data.version === 'number' && data.version > VERSION ? 'This list needs a newer version of Xfilter.' : 'This list has a version Xfilter does not know.');
    }
    if (!Array.isArray(data.blocked) || !Array.isArray(data.not_bots)) return fail('This Xfilter list is damaged: an account list is missing.');
    const total = data.blocked.length + data.not_bots.length;
    if (total > MAX_ENTRIES) return fail('This list has too many accounts (the limit is 50,000).');

    const blocked = data.blocked.map(readEntry).filter(Boolean), notBots = data.not_bots.map(readEntry).filter(Boolean);
    const notIn = other => {
      const ids = new Set(other.map(e => e.id).filter(Boolean)), handles = new Set(other.map(e => e.handle));
      return e => !ids.has(e.id) && !handles.has(e.handle);
    };
    const out = { blocked: dedupe(blocked.filter(notIn(notBots))), not_bots: dedupe(notBots.filter(notIn(blocked))) };
    return { ok: true, ...out, ignored: total - out.blocked.length - out.not_bots.length };
  }

  // learned: ids from the file for accounts already in my lists without one.
  function compare(all, parsed) {
    const idOf = idFinder(all), mine = accounts(all, idOf), byId = new Map(), matched = new Set();
    for (const a of mine.values()) if (a.id && !byId.has(a.id)) byId.set(a.id, a);
    const out = { add: [], same: 0, conflicts: [], skipped: 0, learned: [] };
    const entries = [...parsed.blocked.map(e => ({ ...e, label: 'bot' })), ...parsed.not_bots.map(e => ({ ...e, label: 'never_hide' }))];

    // Entries with an id go first: an id is a surer match than a handle.
    for (const e of [...entries.filter(e => e.id), ...entries.filter(e => !e.id)]) {
      const knownId = idOf(e.handle), otherPerson = e.id && knownId && e.id !== knownId;
      const a = (otherPerson ? null : mine.get(e.handle)) || ((e.id ?? knownId) && byId.get(e.id ?? knownId));
      if (a ? matched.has(a.handle) : otherPerson) { out.skipped++; continue; }
      if (!a) { out.add.push({ id: e.id ?? knownId, handle: e.handle, label: e.label }); continue; }
      matched.add(a.handle);
      if ((a.label === 'never_hide') !== (e.label === 'never_hide')) {
        out.conflicts.push({ id: a.id ?? e.id, handle: a.handle, mine: a.label, theirs: e.label });
        continue;
      }
      out.same++;
      if (!a.id && e.id) out.learned.push({ id: e.id, handle: a.handle });
    }
    out.add.sort(byHandle);
    out.conflicts.sort(byHandle);
    return out;
  }

  // Works out the storage changes. No key is in both set and remove; the same goes for undo.
  function apply(all, comparison, choices, { listName, now = new Date().toISOString() }) {
    const mine = accounts(all, () => null);
    const never = new Set(all.never), always = new Set(all.always), ids = new Map(Object.entries(all.ids || {}));
    const set = {}, remove = [];
    const drop = k => { if (Object.hasOwn(all, k)) remove.push(k); };
    const changes = [
      ...comparison.add.filter(a => !mine.has(a.handle)), // may have been listed since the comparison
      ...comparison.conflicts.filter(c => choices?.get(c.handle) === 'file').map(c => ({ ...c, label: c.theirs })),
    ];
    for (const { handle, label } of changes) {
      const detail = { marked_at: new Date(now).toISOString(), context: 'import', rule_at_mark: null, post: null, list: listName };
      never.delete(handle);
      always.delete(handle);
      if (label === 'bot') {
        set['m:' + handle] = { handle, ...detail };
        drop('d:' + handle);
      } else {
        never.add(handle);
        set['d:' + handle] = detail;
        drop('m:' + handle);
      }
    }
    let newIds = false;
    for (const { handle, id } of [...changes, ...(comparison.learned || [])]) {
      if (!id || ids.get(handle) === id) continue;
      ids.set(handle, id);
      newIds = true;
    }
    const changed = (list, before = []) => list.size !== before.length || [...list].some((h, i) => h !== before[i]);
    if (changed(never, all.never)) set.never = [...never];
    if (changed(always, all.always)) set.always = [...always];
    if (newIds) set.ids = Object.fromEntries(ids);

    const undo = { set: {}, remove: [] };
    for (const k of [...Object.keys(set), ...remove]) {
      if (Object.hasOwn(all, k)) undo.set[k] = all[k];
      else undo.remove.push(k);
    }
    return { set, remove, undo };
  }

  // Every labelled account with the saved choice behind it and everything recorded from it, oldest first.
  // Unlike the shared file, this is private.
  function labelled(all) {
    const recorded = new Map();
    for (const [k, r] of Object.entries(all)) {
      const h = k.startsWith('r:') && r?.author?.handle?.toLowerCase();
      if (!h) continue;
      if (!recorded.has(h)) recorded.set(h, []);
      recorded.get(h).push(r);
    }
    const mine = accounts(all, () => null), out = [];
    const cards = new Map(XfilterCards.tally(all).map(a => [a.handle, a]));
    const add = (handle, label, detail) => out.push({
      handle, label, marked_at: null, context: null, rule_at_mark: null, post: null, ...detail,
      cards: summary(cards.get(handle)),
      recorded: (recorded.get(handle) || []).sort((a, b) => a.seen_at.localeCompare(b.seen_at)),
    });
    for (const { handle, label } of mine.values()) add(handle, label, own(all, (label === 'bot' ? 'm:' : 'd:') + handle));
    for (const [h, at] of Object.entries(all.answerers || {})) if (!mine.has(h)) add(h, 'replies_to_everyone', { marked_at: at });
    const listed = new Set(out.map(a => a.handle));
    for (const [h, { last: { card, ...detail } }] of cards) if (!listed.has(h)) add(h, 'cards', detail);
    return out;
  }
  const summary = c => c ? { yellow: c.yellow, green: c.green, seen: c.seen, standing: c.standing } : null;

  return { buildFile, parse, compare, apply, labelled };
})();
