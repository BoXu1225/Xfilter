// Marking accounts as bots and exporting them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { start } from './fixture.mjs';

const { ctx, page, go, popup, review, modes, errors } = await start();
try {
  await go('/home?filter');
  const art = n => page.locator('article', { has: page.locator(`text="text ${n}"`) });
  await art(106).locator('.xfilter-act').click();                 // a visible post
  await art(102).locator('.xfilter-act').click();                 // even an account you follow
  await art(101).locator('.xfilter-bar').hover(); await art(101).getByRole('button', { name: 'Red card', exact: true }).click();             // an already collapsed post
  let f = await modes();
  assert.equal(await page.locator('.xfilter-act').first().evaluate(b => getComputedStyle(b).color), 'rgb(83, 100, 113)', 'icon uses X\'s own grey');
  for (const n of [101, 102, 106]) assert.equal(f[n], 'closed:you gave this account a red card');
  assert.equal(f[104], 'none', 'other posts unchanged');
  assert.ok(page.url().endsWith('/home?filter'), 'click does not open the post');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, clip: { x: 0, y: 0, width: 700, height: 900 } });
  await page.waitForTimeout(300); await go('/home?filter'); f = await modes();
  assert.equal(f[106], 'closed:you gave this account a red card', 'mark remembered');
  await art(102).locator('.xfilter-bar').hover(); await art(102).getByText('Take back red card').click(); assert.equal((await modes())[102], 'none');
  await page.waitForTimeout(300);

  const pop = await popup();
  assert.equal(await pop.textContent('[data-label=bot] b'), '2');
  await pop.click('#clear'); await pop.click('#clear'); await pop.waitForTimeout(200);
  assert.equal(await pop.textContent('[data-label=bot] b'), '2', 'deleting recorded posts keeps marks');
  await page.bringToFront(); await go('/home?filter'); await pop.bringToFront();
  const tab = await review('bot');
  const [dl] = await Promise.all([tab.waitForEvent('download'), tab.click('#exportAccounts')]);
  const rows = readFileSync(await dl.path(), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.deepEqual(rows.filter(r => r.label === 'bot').map(r => r.handle).sort(), ['bignews', 'farmer']);
  rows.sort((a, b) => a.handle.localeCompare(b.handle));
  assert.equal(rows[0].post.author.followers, 900000); assert.equal(rows[0].rule_at_mark, null);
  assert.match(rows[1].rule_at_mark, /^follows 5,100/); assert.ok(rows[1].recorded.length >= 1);
  assert.deepEqual(errors, []);
  console.log('PASS: mark');
} finally { await ctx.close(); }
