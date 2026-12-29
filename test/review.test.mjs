// Reviewing a large list: search, sort, bulk moves and undo.
import assert from 'node:assert/strict';
import { start } from './fixture.mjs';

const { ctx, popup, errors } = await start();
try {
  const tab = await popup();
  const seed = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => ['m:acct' + i, {
    handle: 'acct' + i, marked_at: new Date(1.7e12 + i * 6e4).toISOString(), context: i % 10 ? 'home:foryou' : 'import', rule_at_mark: null, ...(i % 10 ? {} : { list: 'ann.json' }),
    post: { id: '1', text: i % 100 ? 'Post number ' + i : '月入十万 <img src=x onerror=window.hacked=1> ' + i, author: { id: String(1000 + i), handle: 'acct' + i, name: 'N', bio: '', followers: i, following: 5000 - i, posts: 900, joined: '2024-01-01T00:00:00.000Z' } },
  }]));
  await tab.evaluate(s => chrome.storage.local.set({ ...s, never: ['pal'], ids: { acct7: '1007', pal: '5' } }), seed);
  await tab.setViewportSize({ width: 1000, height: 900 });
  const before = await tab.evaluate(() => chrome.storage.local.get(null));
  const t0 = Date.now();
  await tab.goto(tab.url().replace('popup.html', 'review.html')); await tab.waitForSelector('#list li');
  assert.ok(Date.now() - t0 < 3000, 'opens quickly with 5,000 accounts');
  const count = async l => Number((await tab.textContent(`[data-label=${l}] b`)).replace(/,/g, ''));
  const first = () => tab.locator('#list li').first().getAttribute('data-handle');
  const onScreen = await tab.evaluate(() => [...document.querySelectorAll('#list li')].filter(li => li.getBoundingClientRect().bottom <= innerHeight).length);
  assert.ok(onScreen >= 8, `many rows visible at once (${onScreen})`);
  assert.equal(await first(), 'acct4999');
  if (process.env.SHOT) await tab.screenshot({ path: process.env.SHOT });

  assert.ok(await tab.locator('#handle').isVisible() && (await tab.locator('#exportAccounts').boundingBox()).y < 200, 'Add and Export are reachable without scrolling');
  await tab.evaluate(() => scrollTo(0, document.body.scrollHeight)); await tab.waitForFunction(() => document.querySelectorAll('#list li').length >= 200);
  await tab.selectOption('#sort', 'follows'); assert.equal(await first(), 'acct0');
  await tab.selectOption('#from', 'imported'); assert.match(await tab.textContent('#picked'), /all 500$/);
  await tab.selectOption('#from', ''); await tab.fill('#search', '月入十万'); assert.match(await tab.textContent('#picked'), /all 50$/);
  assert.equal(await tab.evaluate(() => window.hacked), undefined, 'post text is only text');

  // Select everything that matches, move it, undo it.
  await tab.check('#all'); await tab.locator('#actions').getByText('Never hide').click();
  await tab.waitForFunction(() => document.querySelector('[data-label=never_hide] b').textContent === '51');
  assert.equal(await count('bot'), 4950);
  const moved = await tab.evaluate(() => chrome.storage.local.get(null));
  assert.equal(moved['d:acct100'].post.text, seed['m:acct100'].post.text, 'keeps the post behind the choice'); assert.ok(!moved['m:acct100']);
  await tab.click('#undo'); await tab.waitForFunction(() => document.querySelector('[data-label=bot] b').textContent === '5,000');
  assert.deepEqual(await tab.evaluate(() => chrome.storage.local.get(null)), before, 'undo restores everything');

  // Shift+click selects a range; a changed search drops what is out of sight.
  await tab.fill('#search', ''); await tab.selectOption('#sort', 'old');
  await tab.locator('#list input').nth(2).click(); await tab.locator('#list input').nth(9).click({ modifiers: ['Shift'] });
  assert.equal(await tab.textContent('#picked'), '8 selected');
  await tab.locator('#actions').getByText('Remove').click(); await tab.waitForFunction(() => document.querySelector('[data-label=bot] b').textContent === '4,992');
  assert.equal((await tab.evaluate(() => chrome.storage.local.get('ids'))).ids.acct7, undefined);
  await tab.click('#undo'); await tab.waitForFunction(() => document.querySelector('[data-label=bot] b').textContent === '5,000');
  assert.equal((await tab.evaluate(() => chrome.storage.local.get('ids'))).ids.acct7, '1007', 'id restored too');
  await tab.locator('#list input').first().click(); await tab.fill('#search', 'acct4999'); assert.match(await tab.textContent('#picked'), /^Select all/);
  assert.deepEqual(errors, []);
  console.log('PASS: review');
} finally { await ctx.close(); }
