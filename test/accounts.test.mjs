// Reviewing accounts: lists, adding, removing, and how that changes an open X tab.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { start } from './fixture.mjs';

const { ctx, page, go, review, modes, errors } = await start();
try {
  await go('/busy/status/700'); // teaches it that @busy answers everyone
  await go('/home?filter');
  const art = n => page.locator('article', { has: page.locator(`text="text ${n}"`) });
  await art(101).locator('.xfilter-bar').hover(); await art(101).getByText('Never hide').click();
  await art(104).locator('[data-testid=tweetText]').click({ modifiers: ['Alt'] });
  await art(106).locator('.xfilter-act').click();
  await page.waitForTimeout(300);

  const pop = await review('bot');
  const counts = () => pop.evaluate(() => Object.fromEntries([...document.querySelectorAll('#tabs button')].map(b => [b.dataset.label, Number(b.querySelector('b').textContent.replace(',', ''))])));
  const tab = l => pop.click(`[data-label=${l}]`), wait = () => pop.waitForTimeout(250);
  assert.deepEqual(await counts(), { bot: 1, hidden: 1, never_hide: 1, cards: 0, replies_to_everyone: 1 });

  const [dl] = await Promise.all([pop.waitForEvent('download'), pop.click('#exportAccounts')]);
  const rows = Object.fromEntries(readFileSync(await dl.path(), 'utf8').trim().split('\n').map(l => JSON.parse(l)).map(r => [r.handle, r]));
  assert.equal(rows.farmer.label, 'never_hide');
  assert.match(rows.farmer.rule_at_mark, /^follows 5,100/, 'keeps the rule that was wrong');
  assert.equal(rows.farmer.post.author.followers, 5000); assert.ok(rows.farmer.recorded.length >= 1);
  assert.equal(rows.small.label, 'hidden'); assert.equal(rows.bignews.label, 'bot'); assert.equal(rows.busy.label, 'replies_to_everyone');

  // Changes in the popup reach an open X tab without a refresh.
  const act = async t => { await pop.locator('#list .row-actions').first().getByText(t, { exact: true }).click(); await wait(); };
  await tab('never_hide'); await act('Remove');
  await tab('hidden'); await act('Remove');
  await tab('bot'); await act('Remove');
  await tab('replies_to_everyone'); await act('Never hide');
  assert.deepEqual(await counts(), { bot: 0, hidden: 0, never_hide: 1, cards: 0, replies_to_everyone: 0 });
  await tab('hidden'); await pop.fill('#handle', 'https://x.com/Unread'); await pop.click('#add button'); await wait();
  await pop.fill('#handle', 'not a name!'); await pop.click('#add button'); await wait();
  assert.equal((await counts()).hidden, 1, 'bad names rejected');
  await tab('bot'); await pop.fill('#handle', '@friend'); await pop.click('#add button'); await wait();
  await page.bringToFront(); await page.waitForTimeout(700);
  const m = await modes();
  assert.match(m[101], /^closed:follows/, 'back under the rules'); assert.equal(m[104], 'none'); assert.equal(m[106], 'none');
  assert.equal(m[107], 'none', 'auto-found account moved to never hide');
  assert.equal(m[108], 'closed:you hid this account'); assert.equal(m[102], 'closed:you gave this account a red card');

  // Adding to another list moves the account instead of copying it.
  await pop.bringToFront(); await tab('never_hide'); await pop.fill('#handle', 'friend'); await pop.click('#add button'); await wait();
  assert.deepEqual(await counts(), { bot: 0, hidden: 1, never_hide: 2, cards: 0, replies_to_everyone: 0 });
  assert.deepEqual(errors, []);
  console.log('PASS: accounts');
} finally { await ctx.close(); }
