// The rules alone, without a browser.
import assert from 'node:assert/strict';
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
assert.equal(R.judge(who('oldname', '42'), 'post', listed()), 'you marked this as a bot');
assert.equal(R.judge(who('NewName', '42'), 'post', listed()), 'you marked this as a bot', 'renamed account still found');
assert.equal(R.judge(who('oldname', '99'), 'post', listed()), null, 'new owner of an old name is left alone');
assert.equal(R.judge(who('oldname', null), 'post', listed()), 'you marked this as a bot', 'no id on the page: name is enough');
const imported = listed({ imported: new Set(['oldname']) });
assert.equal(R.judge(who('oldname', '42'), 'post', imported), 'on a list you imported');
assert.equal(R.judge(who('oldname', '42', { i_follow: true }), 'post', imported), null, 'an imported list never hides who you follow');
assert.equal(R.judge(who('oldname', '42', { i_follow: true }), 'post', listed()), 'you marked this as a bot');
assert.equal(R.judge(who('oldname', '42', { i_follow: undefined }), 'post', imported), null, 'not sure if you follow them: leave alone');
console.log('PASS: rules');
