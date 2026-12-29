// The rules alone, without a browser.
import assert from 'node:assert/strict';
import '../extension/rules.js';
const R = globalThis.XfilterRules;
const post = (id, handle, text, followers = 500) => ({ id, source: 'react', text, author: { handle, followers, following: 10, blue: true } });
const story = r => ({ id: r.id, handle: r.author.handle, followers: r.author.followers, print: R.fingerprint(r.text) });
const state = stories => ({ bots: new Set(), never: new Set(), always: new Set(), answerers: new Set(), stories });
const text = 'Council approves 14 km of new cycle lanes after a 9 to 4 vote, work starts in March with the riverside section first';
const a = post('2', 'first', text), b = post('1', 'second', 'BREAKING ' + text), big = post('3', 'huge', text, 50000);

// Both copies already recorded (for example while collapsing was off): exactly one stays visible.
const both = state([story(a), story(b)]);
assert.equal(R.judge(a, 'post', both), null);
assert.equal(R.judge(b, 'post', both), 'same story as @first');
assert.equal(R.judge(big, 'post', both), null, 'much bigger source shown');
assert.equal(R.judge(a, 'post', state([story(a), story(big)])), null, 'first copy stays when a bigger one follows');
console.log('PASS: rules');
