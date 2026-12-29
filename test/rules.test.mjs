// The rules alone, without a browser.
import assert from 'node:assert/strict';
import '../extension/cards.js';
import '../extension/rules.js';
const R = globalThis.XfilterRules;
const post = (id, handle, text, followers = 500) => ({ id, source: 'react', text, author: { handle, followers, following: 10, blue: true } });
const story = r => ({ id: r.id, handle: r.author.handle, followers: r.author.followers, print: R.fingerprint(r.text) });
const state = (stories, more) => ({ ids: new Map(), names: new Map(), imported: new Set(), bots: new Set(), never: new Set(), always: new Set(), answerers: new Set(), stories, ...more });
const text = 'Council approves 14 km of new cycle lanes after a 9 to 4 vote, work starts in March with the riverside section first';
const a = post('2', 'first', text), b = post('1', 'second', 'BREAKING ' + text), big = post('3', 'huge', text, 50000);

// Both copies already recorded (for example while collapsing was off): exactly one stays visible.
const both = state([story(a), story(b)]);
assert.equal(R.judge(a, 'post', both), null);
assert.equal(R.judge(b, 'post', both), 'same story as @first');
assert.equal(R.judge(big, 'post', both), null, 'much bigger source shown');
assert.equal(R.judge(a, 'post', state([story(a), story(big)])), null, 'first copy stays when a bigger one follows');

// Lists follow the permanent id, not the name.
const who = (handle, id, more) => ({ id: '9', source: 'react', text: 'long enough text with 1 number in it, and more words so that no other rule applies here', author: { handle, id, followers: 50, following: 5, blue: false, i_follow: false, ...more } });
const listed = more => state([], { bots: new Set(['oldname']), ids: new Map([['oldname', '42']]), names: new Map([['42', 'oldname']]), ...more });
assert.equal(R.judge(who('oldname', '42'), 'post', listed()), 'you gave this account a red card');
assert.equal(R.judge(who('NewName', '42'), 'post', listed()), 'you gave this account a red card', 'renamed account still found');
assert.equal(R.judge(who('oldname', '99'), 'post', listed()), null, 'new owner of an old name is left alone');
assert.equal(R.judge(who('oldname', null), 'post', listed()), 'you gave this account a red card', 'no id on the page: name is enough');
const imported = listed({ imported: new Set(['oldname']) });
assert.equal(R.judge(who('oldname', '42'), 'post', imported), 'on a list you imported');
assert.equal(R.judge(who('oldname', '42', { i_follow: true }), 'post', imported), null, 'an imported list never hides who you follow');
assert.equal(R.judge(who('oldname', '42', { i_follow: true }), 'post', listed()), 'you gave this account a red card');
assert.equal(R.judge(who('oldname', '42', { i_follow: undefined }), 'post', imported), null, 'not sure if you follow them: leave alone');

// Yellow and green cards.
const y = more => state([], { given: new Map([['9', 'yellow']]), ...more });
assert.equal(R.judge(who('x', '42', { i_follow: true }), 'post', y({ never: new Set(['x']) })), R.YELLOW, 'a yellow collapses that post, whoever wrote it');
assert.equal(R.judge({ ...who('x', '42'), id: '10' }, 'post', y()), null, 'and no other post');
const C = globalThis.XfilterCards, now = Date.parse('2026-12-29T12:00:00Z');
const st = (yellow, green, seen) => C.standing({ yellow, green, seen });
assert.deepEqual([st(2, 0, 2), st(3, 0, 4), st(3, 1, 5), st(5, 1, 6), st(3, 0, 10), st(0, 2, 2), st(0, 3, 50), st(1, 3, 4), st(1, 4, 5)],
  [null, 'red', null, 'red', null, null, 'trusted', null, 'trusted']);
const given = (id, card, days, author) => ['c:' + id, { card, marked_at: new Date(now - days * 864e5).toISOString(), post: { id, author: { handle: 'Foo', id: '7', ...author } } }];
const rec = (id, more, author) => [`r:home:foryou:${id}`, { id, seen_at: new Date(now - 864e5).toISOString(), collapsed: null, author: { handle: 'Foo', id: '7', ...author }, ...more }];
const t = entries => C.tally(Object.fromEntries(entries), now);
let [foo] = t([given('1', 'yellow', 1), given('2', 'yellow', 2), given('3', 'yellow', 3, { handle: 'OldFoo' }), rec('1'), rec('4'), rec('5', {}, { id: undefined }), rec('6', { collapsed: 'x' }), rec('8', {}, { id: '99' })]);
assert.deepEqual([foo.handle, foo.yellow, foo.seen, foo.standing], ['foo', 3, 5, 'red'], 'renames count together; collapsed posts and other people do not count');
[foo] = t([given('1', 'yellow', 61), given('2', 'yellow', 2), given('3', 'yellow', 3)]); assert.equal(foo.standing, null, 'old yellows run out');
[foo] = t([given('1', 'green', 300), given('2', 'green', 200), given('3', 'green', 3)]); assert.equal(foo.standing, 'trusted', 'greens do not');
const carded = (standing, more) => state([], { cards: new Map([['42', { id: '42', yellow: 3, green: 0, seen: 4, standing }]]), ...more });
assert.equal(R.judge(who('x', '42'), 'post', carded('red')), 'red card: 3 yellow in 4 posts');
assert.equal(R.judge(who('x', '42', { i_follow: true }), 'post', carded('red')), null, 'never hides who you follow');
assert.equal(R.judge(who('x', '42'), 'post', carded('red', { never: new Set(['x']) })), null, 'your own choice wins');
assert.equal(R.judge({ ...who('x', '42'), text: 'hi' }, 'post', carded('trusted')), null, 'trusted beats the automatic rules');
assert.equal(R.judge(who('x', '42'), 'post', carded('trusted', { bots: new Set(['x']) })), 'you gave this account a red card');
console.log('PASS: rules');
