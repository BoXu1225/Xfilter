// Collapsing in the feed and in comment sections.
import assert from 'node:assert/strict';
import { start } from './fixture.mjs';

const { ctx, page, go, popup, modes, errors } = await start();
try {
  // Filter: feed
  await go('/busy/status/700'); // learn that @busy answers everyone
  const th = await modes();
  assert.equal(th[600], 'none', 'parent post untouched'); assert.equal(th[700], 'none', 'opened post untouched');
  assert.equal(th[701], 'closed:short reply'); assert.equal(th[799], 'none');
  await go('/home?filter');
  let f = await modes();
  assert.match(f[101], /^closed:follows 5,100/); assert.equal(f[102], 'none', 'followed account untouched');
  assert.equal(f[103], 'closed:short, no specifics'); assert.equal(f[104], 'none');
  assert.equal(f[105], 'closed:same story as @small'); assert.equal(f[106], 'none', 'much bigger source shown');
  assert.equal(f[107], 'closed:replies to almost everyone'); assert.equal(f[108], 'none', 'never judged from visible text alone');
  await page.evaluate(() => document.body.addEventListener('click', () => window.leaked = (window.leaked || 0) + 1));
  const art = n => page.locator('article', { has: page.locator(`text="text ${n}"`) });
  assert.ok((await art(101).boundingBox()).height < 40, 'collapses to one line');
  const line = art(103).locator('.xfilter-bar'), text = art(103).locator('.xfilter-bar span');
  await text.click(); assert.match((await modes())[103], /^open/, 'clicking the line opens');
  await text.click(); assert.match((await modes())[103], /^closed/, 'clicking again closes');
  await line.press('Enter'); assert.match((await modes())[103], /^open/, 'keyboard works');
  assert.equal(await page.evaluate(() => window.leaked || 0), 0, "X never sees these clicks");
  const box = s => art(103).locator(s).boundingBox();
  const [bar, body] = [await box('.xfilter-bar'), await box('.body')];
  assert.ok(body.width > 560 && body.y >= bar.y + bar.height, 'opened post keeps its full width, below the bar');
  await art(103).getByText('Never hide').click(); assert.equal((await modes())[103], 'none');
  await art(104).locator('[data-testid=tweetText]').click({ modifiers: ['Alt'] }); assert.equal((await modes())[104], 'closed:you hid this account');
  await page.waitForTimeout(300); await go('/home?filter'); f = await modes();
  assert.equal(f[103], 'none', 'never-hide remembered'); assert.equal(f[104], 'closed:you hid this account', 'always-hide remembered');
  await page.evaluate(() => document.querySelectorAll('[role=tab]').forEach((t, i) => t.setAttribute('aria-selected', String(i === 1))));
  await page.waitForTimeout(700); assert.ok(Object.values(await modes()).every(m => m === 'none'), 'Following tab untouched');

  const pop = await popup();
  await pop.uncheck('#feed'); await page.bringToFront(); await go('/home?filter'); assert.ok(Object.values(await modes()).every(m => m === 'none'), 'feed switch off'); await pop.bringToFront();
  assert.deepEqual(errors, []);
  console.log('PASS: filter');
} finally { await ctx.close(); }
