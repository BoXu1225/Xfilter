// Sharing and importing account lists, without a browser.
import assert from 'node:assert/strict';
import '../extension/cards.js';
import '../extension/lists.js';
const L = globalThis.XfilterLists;

const now = '2026-12-29T10:00:00.000Z', today = '2026-12-29', opts = { listName: 'friend.json', now };
const post = (handle, id) => ({ id: '900', text: 'SECRET text', author: { handle, ...(id && { id }) } });
const detail = (p = null, context = 'home') => ({ marked_at: '2026-12-01T00:00:00.000Z', context, rule_at_mark: 'SECRET rule', post: p });
const mark = (handle, p, context) => ({ handle, ...detail(p, context) });
const recorded = (handle, id, seen_at) => ({ ...post(handle, id), seen_at });
const file = (blocked = [], not_bots = [], more = {}) => JSON.stringify({ format: 'xfilter-list', version: 1, exported: today, blocked, not_bots, ...more });
const parse = (...a) => { const p = L.parse(file(...a)); assert.equal(p.ok, true, p.error); return p; };
const a = (id, handle) => ({ id, handle });
// What chrome.storage does: remove first, then set. Values are copied.
function store(all, { set, remove }) {
  const out = structuredClone(all);
  for (const k of remove) delete out[k];
  return Object.assign(out, structuredClone(set));
}
function freeze(o) { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(freeze); } return o; }
// Imports into frozen storage, checks undo, and returns the new storage.
function run(all, parsed, choices = new Map()) {
  freeze(all);
  const c = L.compare(all, parsed), change = L.apply(all, c, choices, opts), after = store(all, change);
  assert.deepEqual(store(after, change.undo), all, 'undo restores storage exactly');
  assert.deepEqual(change.remove.filter(k => k in change.set), [], 'no key is both set and removed');
  return { c, change, after };
}

const mine = freeze({
  settings: { feed: true, replies: true }, answerers: { chatty: now },
  'm:zed': mark('zed', post('zed', '11')), 'm:bot1': mark('bot1', null), 'm:theirs': mark('theirs', null, 'import'), 'm:noid': mark('noid', post('noid')),
  never: ['pal', 'importedpal'], always: ['taste'],
  'd:pal': detail(post('pal', '21')), 'd:importedpal': detail(null, 'import'), 'd:taste': detail(post('taste', '31')),
  ids: { pal: '22' },
  'r:home:1': recorded('bot1', '12', '2026-12-01'), 'r:home:2': recorded('Bot1', '13', '2026-12-05'), 'r:home:3': recorded('bot1', undefined, '2026-12-09'),
});

// Building the file.
{
  const { file: f, missingIds } = L.buildFile(mine, { today });
  assert.deepEqual(f, { format: 'xfilter-list', version: 1, exported: today,
    blocked: [a('13', 'bot1'), a(null, 'noid'), a('11', 'zed')], not_bots: [a('22', 'pal')] });
  assert.equal(missingIds, 1);
  assert.doesNotMatch(JSON.stringify(f), /SECRET|taste|chatty|theirs|imported|settings|2026-12-0/, 'nothing private in the file');
  const full = L.buildFile(mine, { today, includeImported: true });
  assert.deepEqual(full.file.blocked.map(x => x.handle), ['bot1', 'noid', 'theirs', 'zed']);
  assert.deepEqual(full.file.not_bots.map(x => x.handle), ['importedpal', 'pal']);
  assert.equal(full.missingIds, 3);
  const empty = L.buildFile({});
  assert.deepEqual([empty.file.blocked, empty.file.not_bots, empty.missingIds], [[], [], 0]);
  assert.match(empty.file.exported, /^\d{4}-\d\d-\d\d$/);
}

// Round trip: my own file changes nothing, and an empty browser ends up with the same lists.
{
  const built = L.buildFile(mine, { today, includeImported: true }).file, p = L.parse(JSON.stringify(built, null, 2));
  assert.equal(p.ignored, 0);
  const { c, change } = run(mine, p);
  assert.deepEqual(c, { add: [], same: 6, conflicts: [], skipped: 0, learned: [] });
  assert.deepEqual(change, { set: {}, remove: [], undo: { set: {}, remove: [] } });

  const { after, change: first } = run({}, p);
  assert.deepEqual(L.buildFile(after, { today, includeImported: true }).file, built);
  assert.deepEqual(L.buildFile(after, { today }).file.blocked, [], 'imported entries are not shared again');
  assert.deepEqual(L.buildFile(after, { today }).file.not_bots, []);
  assert.deepEqual(after['m:zed'], { handle: 'zed', marked_at: now, context: 'import', rule_at_mark: null, post: null, list: 'friend.json' });
  assert.deepEqual(after['d:pal'], { marked_at: now, context: 'import', rule_at_mark: null, post: null, list: 'friend.json' });
  assert.ok(first.undo.remove.includes('never') && first.undo.remove.includes('ids'), 'undo removes keys that did not exist');
  assert.deepEqual(run(after, p).change.set, {}, 'importing twice changes nothing');
}

// Renamed: matched by id, and my handle is used.
{
  const { c } = run(mine, parse([a('11', 'zed_new')]));
  assert.deepEqual([c.same, c.add, c.skipped], [1, [], 0]);
  const { c: d, after } = run(mine, parse([], [a('11', 'zed_new')]), new Map([['zed', 'file']]));
  assert.deepEqual(d.conflicts, [{ id: '11', handle: 'zed', mine: 'bot', theirs: 'never_hide' }]);
  assert.ok(after.never.includes('zed') && !after.never.includes('zed_new'));
  assert.equal(after.ids.zed, '11', 'id kept although the marked post is gone');
  // The old handle was taken by another of my accounts: the id decides.
  const swapped = { 'm:x': mark('x'), never: ['y'], ids: { x: '1', y: '2' } };
  assert.equal(run(swapped, parse([a('1', 'y')], [a('2', 'x')])).c.same, 2);
}

// Reused handle: someone else, so nothing changes.
{
  const { c, change } = run(mine, parse([a('999', 'pal')], [a('998', 'zed')]), new Map([['pal', 'file'], ['zed', 'file']]));
  assert.deepEqual([c.skipped, c.add, c.conflicts, c.same], [2, [], [], 0]);
  assert.deepEqual(change.set, {});
  assert.equal(run({ 'r:home:1': recorded('who', '5', '1') }, parse([a('6', 'who')])).c.skipped, 1, 'also when only seen in posts');
}

// Conflicts each way, and hidden against blocked.
{
  const p = parse([a('22', 'pal'), a('31', 'taste')], [a(null, 'bot1')]);
  const { c, change } = run(mine, p);
  assert.deepEqual(c.conflicts, [{ id: '13', handle: 'bot1', mine: 'bot', theirs: 'never_hide' }, { id: '22', handle: 'pal', mine: 'never_hide', theirs: 'bot' }]);
  assert.equal(c.same, 1, 'hidden and bot agree');
  assert.deepEqual(change.set, {}, 'no choice keeps mine');
  assert.deepEqual(run(mine, p, new Map([['pal', 'mine']])).change.set, {});
  const { after } = run(mine, p, new Map([['pal', 'file'], ['bot1', 'file']]));
  assert.ok(after['m:pal'] && !('d:pal' in after) && !after.never.includes('pal'));
  assert.ok(after['d:bot1'] && !('m:bot1' in after) && after.never.includes('bot1'));
  assert.deepEqual([after['d:taste'], after.always], [mine['d:taste'], ['taste']]);

  const h = run(mine, parse([], [a('31', 'taste')]), new Map([['taste', 'file']]));
  assert.equal(h.c.conflicts[0].mine, 'hidden');
  assert.deepEqual([h.after.always, h.after.never.includes('taste'), h.after['d:taste'].context], [[], true, 'import']);
}

// Ids: learned for accounts I already have, without touching anything else.
{
  const { c, change } = run(mine, parse([a('77', 'noid')]));
  assert.equal(c.same, 1);
  assert.deepEqual(change.set, { ids: { pal: '22', noid: '77' } });
  assert.deepEqual(run({ 'm:x': mark('x') }, parse([], [a('5', 'x')])).change.set, {}, 'keeping mine takes no id');
}

// Two entries that are the same account of mine: the id match wins, the other is skipped.
{
  const { c } = run({ 'm:b': mark('b'), ids: { b: '1' } }, parse([a('1', 'old')], [a(null, 'b')]));
  assert.deepEqual([c.same, c.skipped, c.conflicts], [1, 1, []]);
}

// An account I listed after the comparison is left alone.
{
  const c = L.compare({}, parse([a('1', 'late')]));
  assert.deepEqual(L.apply({ never: ['late'] }, c, new Map(), opts).set, {});
}

// Cleaning entries.
{
  const p = parse([a('1', '@UPPER'), a(123456789012345678, 'number'), { handle: 'bare' }]);
  assert.deepEqual([p.blocked, p.ignored], [[a('1', 'upper'), a(null, 'number'), a(null, 'bare')], 0]);
  const bad = [null, 5, 'text', [], {}, a('1', ''), a('1', '@@x'), a('1', 'a b'), a('1', 'x\n'), a('1', '\u212Aelvin'), a('1', 'x'.repeat(21)), a('1', '<img>'),
    a('1', { toString: 'x' }), a('abc', 'x'), a('-1', 'x'), a('1e5', 'x'), a('1'.repeat(21), 'x'), a({}, 'x'), a(true, 'x'), a('', 'x')];
  assert.deepEqual([parse(bad).blocked, parse(bad).ignored], [[], bad.length]);
  assert.deepEqual(parse([a('1', 'x'), a('1', 'y'), a('2', 'x'), a(null, 'z'), a('3', 'z')]).blocked, [a('1', 'x'), a('3', 'z')], 'duplicates');
  const both = parse([a('1', 'x'), a('2', 'y'), a('3', 'z')], [a('1', 'renamed'), a(null, 'y')]);
  assert.deepEqual([both.blocked, both.not_bots, both.ignored], [[a('3', 'z')], [], 4], 'in both lists');
}

// Files that are refused.
{
  const bad = ['', '{', 'null', '5', '"xfilter-list"', '[]', '{}', '{"__proto__":{"format":"xfilter-list","version":1,"blocked":[],"not_bots":[]}}',
    file([], [], { format: 'other' }), file([], [], { version: 2 }), file([], [], { version: '1' }), file([], [], { version: null }),
    file({}, []), file([], 'x'), file([], null), ' '.repeat(5 * 1024 * 1024 + 1), file(Array(50001).fill(0)), file(Array(25001).fill(0), Array(25000).fill(0)),
    '['.repeat(200000), undefined, null];
  for (const text of bad) {
    const r = L.parse(text);
    assert.equal(r.ok, false, String(text).slice(0, 60));
    assert.match(r.error, /^[A-Z].*\.$/);
  }
  assert.match(L.parse(file([], [], { version: 2 })).error, /newer version/);
  assert.equal(L.parse('\uFEFF' + file()).ok, true, 'byte order mark');
}

// Handles that are also names on every object.
{
  const names = ['__proto__', 'constructor', 'hasownproperty', 'tostring'];
  const p = parse(names.map((h, i) => a(String(i + 1), h)));
  assert.equal(p.blocked.length, 4);
  const { c, after } = run({}, p);
  assert.deepEqual([c.add.length, c.skipped], [4, 0]);
  assert.deepEqual(Object.keys(after.ids).sort(), [...names].sort());
  assert.deepEqual(run(after, p).c.same, 4);
  assert.equal(run({ ids: {} }, parse([], [a(null, 'constructor')])).c.add[0].id, null);
  assert.equal({}.format, undefined);
}

// The biggest allowed list is still quick.
{
  const p = parse(Array.from({ length: 25000 }, (_, i) => a(String(i + 1), 'b' + i)), Array.from({ length: 25000 }, (_, i) => a(String(i + 50001), 'n' + i)));
  const t = Date.now(), { after } = run({}, p);
  assert.equal(L.compare(after, p).same, 50000);
  assert.ok(Date.now() - t < 5000);
}
// A file entry without an id still finds my mark when recorded posts show it is the same, renamed account.
{
  const all = { 'm:foo': { handle: 'foo', marked_at: '2026-01-01T00:00:00.000Z', context: 'x', rule_at_mark: null, post: null }, ids: { foo: '7' },
    'r:home:foryou:1': { id: '1', context: 'home:foryou', seen_at: '2026-01-02T00:00:00.000Z', order: 0, author: { handle: 'Bar', id: '7' } } };
  const parsed = globalThis.XfilterLists.parse(JSON.stringify({ format: 'xfilter-list', version: 1, blocked: [], not_bots: [{ id: null, handle: 'bar' }] }));
  const c = globalThis.XfilterLists.compare(all, parsed);
  assert.equal(c.add.length, 0); assert.equal(c.conflicts[0]?.handle, 'foo');
  assert.equal(globalThis.XfilterLists.parse('{"format":"xfilter-list","version":{"valueOf":1,"toString":1},"blocked":[],"not_bots":[]}').ok, false);
}
console.log('PASS: lists');
