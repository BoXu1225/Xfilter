// The whole path: mark on X, share, import into another browser, settle a conflict, see it on X.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { start } from './fixture.mjs';

const [ann, ben] = await Promise.all([start(), start()]);
const art = (u, n) => u.page.locator('article', { has: u.page.locator(`text="text ${n}"`) });
const lists = async u => {
  const pop = await u.popup();
  const [tab] = await Promise.all([u.ctx.waitForEvent('page'), pop.click('#lists')]);
  await tab.waitForLoadState(); await tab.waitForTimeout(300);
  return tab;
};
try {
  // Ann marks three bots, one of them someone Ben follows, and vouches for one account.
  await ann.go('/home?filter');
  await art(ann, 106).locator('.xfilter-act').click();
  await art(ann, 107).locator('.xfilter-act').click();
  await art(ann, 102).locator('.xfilter-act').click();
  await art(ann, 101).locator('.xfilter-bar').hover(); await art(ann, 101).getByText('Never hide').click();
  await ann.page.waitForTimeout(400);
  const aTab = await lists(ann);
  const [dl] = await Promise.all([aTab.waitForEvent('download'), aTab.click('#download')]);
  const text = readFileSync(await dl.path(), 'utf8'), file = JSON.parse(text);
  assert.deepEqual(file.blocked.map(a => a.handle), ['bignews', 'busy', 'friend']);
  assert.deepEqual(file.not_bots.map(a => a.handle), ['farmer']);
  assert.ok([...file.blocked, ...file.not_bots].every(a => /^77\d+$/.test(a.id)), 'every account has its permanent id');
  assert.ok(!/text 10|seen_at|post|full_text/.test(text), 'nothing about what Ann saw');

  // Ben has marked @farmer as a bot, so the file disagrees with him.
  await ben.go('/home?filter');
  await art(ben, 101).locator('.xfilter-bar').hover(); await art(ben, 101).getByRole('button', { name: 'Red card', exact: true }).click();
  await ben.page.waitForTimeout(400);
  const bTab = await lists(ben);
  await bTab.setInputFiles('#file', { name: 'ann.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await bTab.click('#useFile'); await bTab.waitForTimeout(400);
  await ben.page.bringToFront(); await ben.page.waitForTimeout(700);
  let m = await ben.modes();
  assert.equal(m[106], 'closed:on a list you imported'); assert.equal(m[107], 'closed:on a list you imported');
  assert.equal(m[102], 'none', 'someone else\'s list never hides who you follow');
  assert.equal(m[101], 'none', 'the file\'s choice was used');

  // One click on X overrules the imported list.
  await art(ben, 106).locator('.xfilter-bar').hover(); await art(ben, 106).getByText('Never hide').click();
  await ben.page.waitForTimeout(400);
  assert.equal((await ben.modes())[106], 'none');
  // Everything at once: an import, choices on X and ids being learned. Nothing gets lost.
  const all = await bTab.evaluate(async () => {
    await chrome.storage.local.clear();
    const many = Array.from({ length: 5000 }, (_, i) => ({ id: String(1e6 + i), handle: 'many' + i }));
    const ask = (what, details) => chrome.runtime.sendMessage({ do: what, with: details });
    const move = (list, handle, id) => ask('move', { list, handle, id, drop: [], saved: { context: 'x' } });
    const [first] = await Promise.all([
      ask('importList', { parsed: { ok: true, blocked: [], not_bots: many, ignored: 0 }, listName: 'big', fallback: 'mine', picks: [] }),
      move('never', 'one', '1'), move('bots', 'two', '2'), move('always', 'three', '3'), ask('learn', { handle: 'one', id: '9' }),
    ]);
    const now = await chrome.storage.local.get(null);
    // Undo keeps ids saved after the import.
    const again = await ask('importList', { parsed: { ok: true, blocked: [{ id: '55', handle: 'late' }], not_bots: [], ignored: 0 }, listName: 'b', fallback: 'mine', picks: [] });
    await move('bots', 'spam', '99');
    const undo = await ask('undo', again.result);
    // Removing an account forgets its id too, so a later owner of the name isn't confused with it.
    await move(null, 'two', null);
    return { first, now, undo, end: await chrome.storage.local.get(null) };
  });
  assert.equal(all.first.result.added, 5000); assert.equal(all.now.never.length, 5001); assert.ok(all.now.never.includes('one'));
  assert.ok(all.now['m:two']); assert.deepEqual(all.now.always, ['three']); assert.equal(Object.keys(all.now.ids).length, 5003); assert.equal(all.now.ids.one, '1');
  assert.equal(all.undo.result.undone, true); assert.ok(!all.end['m:late'] && !all.end.ids.late && all.end['m:spam'], 'undo removes only the import');
  assert.equal(all.end.ids.spam, '99'); assert.equal(all.end.ids.two, undefined);
  assert.deepEqual([...ann.errors, ...ben.errors], []);
  console.log('PASS: share');
} finally { await Promise.all([ann.ctx.close(), ben.ctx.close()]); }
