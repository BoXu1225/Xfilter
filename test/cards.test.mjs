// Yellow and green cards: giving, taking back, adding up, reviewing.
import assert from 'node:assert/strict';
import { start } from './fixture.mjs';

const { ctx, page, go, popup, review, modes, errors } = await start();
try {
  await go('/home?cards');
  const icon = (n, c) => page.locator('article', { has: page.locator(`text="text ${n}"`) }).locator('.xfilter-' + c);
  const give = async (n, c) => { await icon(n, c).click(); await page.waitForTimeout(350); };
  assert.equal((await modes())[814], 'closed:short, no specifics');

  const art = n => page.locator('article', { has: page.locator(`text="text ${n}"`) });
  const bar = async (n, label) => { await art(n).locator('.xfilter-bar').hover(); await art(n).getByText(label).click(); await page.waitForTimeout(350); };
  const YELLOW = 'closed:you gave this a yellow card';
  await give(801, 'yellow'); await give(802, 'yellow');
  let f = await modes(); assert.deepEqual([f[801], f[802], f[803], f[804]], [YELLOW, YELLOW, 'none', 'none'], 'only the posts with a card');
  assert.match(await icon(803, 'yellow').getAttribute('title'), /2 yellow, 0 green/);
  if (process.env.SHOT) { await give(811, 'green'); await page.mouse.move(1, 1); await page.screenshot({ path: process.env.SHOT, clip: { x: 0, y: 0, width: 620, height: 1000 } }); await give(811, 'green'); }
  await bar(802, 'Take back card'); assert.equal((await modes())[802], 'none');
  await give(803, 'yellow'); assert.equal((await modes())[804], 'none', 'taken back: only two');
  await art(803).locator('.xfilter-bar').click(); assert.match(await icon(803, 'yellow').getAttribute('class'), /xfilter-on/, 'opened: the card shows');
  await art(803).locator('.xfilter-bar').click();
  await give(802, 'yellow');
  f = await modes(); assert.equal(f[801], YELLOW); assert.equal(f[804], 'closed:red card: 3 yellow in 4 posts', 'three yellows block the account');
  assert.equal(f[811], 'none');

  await give(811, 'green'); await give(812, 'yellow'); await art(812).locator('.xfilter-bar').click(); await give(812, 'green'); assert.equal((await modes())[812], 'none', 'green replaces yellow'); assert.equal((await modes())[814].slice(0, 6), 'closed');
  await give(813, 'green'); assert.equal((await modes())[814], 'none', 'three greens: never hidden, even by the rules');
  for (const n of [821, 822, 823]) await give(n, 'yellow');
  assert.equal((await modes())[824], 'none', 'accounts you follow stay');
  await go('/home?cards'); f = await modes(); assert.equal(f[804].slice(0, 15), 'closed:red card'); assert.equal(f[814], 'none', 'remembered');

  // A green on an opened post lifts the red card.
  await art(804).locator('.xfilter-bar').click(); await give(804, 'green');
  assert.equal((await modes())[804], 'none'); await give(804, 'green'); assert.equal((await modes())[804].slice(0, 6), 'closed');

  // Deleting recorded posts keeps cards; the review page shows them; they are never shared.
  const pop = await popup(); await pop.click('#clear'); await pop.click('#clear'); await pop.waitForTimeout(200);
  assert.equal(await pop.textContent('[data-label=cards] b'), '3');
  assert.ok(await pop.evaluate(() => [...document.querySelectorAll('button')].every(b => b.getBoundingClientRect().right <= 327 && b.scrollWidth <= b.clientWidth)), 'popup fits');
  if (process.env.SHOT) await pop.screenshot({ path: process.env.SHOT.replace('.png', '-pop.png'), clip: { x: 0, y: 0, width: 340, height: 420 } });
  const tab = await review('cards');
  const row = h => tab.locator(`[data-handle=${h}]`);
  assert.match(await row('hollow').textContent(), /🟨 3 🟩 0 in \d posts · red card from yellows/);
  assert.match(await row('gem').textContent(), /trusted: never hidden/); assert.match(await row('friend').textContent(), /still shown/);
  const shared = await tab.evaluate(async () => XfilterLists.buildFile(await chrome.storage.local.get(null)).file);
  assert.deepEqual([shared.blocked, shared.not_bots], [[], []]);
  const before = await tab.evaluate(() => chrome.storage.local.get(null));
  await row('hollow').getByText('Clear cards').click(); await row('hollow').waitFor({ state: 'detached' });
  await tab.click('#undo'); await row('hollow').waitFor();
  assert.deepEqual(await tab.evaluate(() => chrome.storage.local.get(null)), before, 'undo restores the cards');
  await row('hollow').getByText('Red card', { exact: true }).click(); await row('hollow').waitFor({ state: 'detached' });
  const all = await tab.evaluate(() => chrome.storage.local.get(null)); assert.equal(all['m:hollow'].post.author.handle, 'hollow');
  await page.bringToFront(); await page.waitForTimeout(500); assert.equal((await modes())[801], 'closed:you gave this account a red card');
  assert.deepEqual(errors, []);
  console.log('PASS: cards');
} finally { await ctx.close(); }
