// Recording, export, pause, delete.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { start } from './fixture.mjs';

const { ctx, page, go, popup, errors } = await start();
try {
  await go('/home');
  await page.evaluate(() => document.querySelectorAll('[role=tab]').forEach((t, i) => t.setAttribute('aria-selected', String(i === 1))));
  await page.waitForTimeout(800);
  await go('/a/status/500');
  await go('/messages/500');

  const pop = await popup();
  const all = await pop.evaluate(async () => Object.entries(await chrome.storage.local.get(null)).filter(([k]) => k.startsWith('r:')).map(([, v]) => v));
  const keys = all.map(r => r.context + '/' + r.id).sort();
  assert.ok(keys.includes('home:foryou/1') && keys.includes('home:following/1'), 'tabs kept apart');
  assert.ok(!all.some(r => r.id === '3'), 'protected accounts skipped');
  assert.ok(!all.some(r => r.id === '39'), 'off-screen posts not recorded');
  assert.ok(all.every(r => /^(home|thread):/.test(r.context)), 'DMs not recorded');
  assert.equal(all.filter(r => r.context === 'thread:500').length, 2);
  const one = all.find(r => r.id === '1');
  assert.equal(one.text, '微信怕的不是AI 1'); assert.equal(one.views, 33); assert.equal(one.author.posts, 700);
  assert.equal(all.find(r => r.id === '2').source, 'dom');
  assert.equal(all.find(r => r.id === '4').ad, true); assert.equal(one.ad, false);
  assert.equal(all.find(r => r.id === '5001').reply_to_id, '500');
  assert.equal(await pop.textContent('#threads'), '1'); assert.ok(Number(await pop.textContent('#hidden')) >= 1);

  const [dl] = await Promise.all([pop.waitForEvent('download'), pop.click('#export')]);
  const lines = readFileSync(await dl.path(), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.equal(lines.length, all.length);

  await pop.click('#pause'); await pop.waitForTimeout(200);
  await go('/a/status/900');
  assert.ok(!(await pop.evaluate(async () => Object.keys(await chrome.storage.local.get(null)))).some(k => k.includes('900')), 'paused');
  await pop.click('#clear'); assert.equal((await pop.evaluate(async () => Object.keys(await chrome.storage.local.get(null)))).some(k => k.startsWith('r:')), true, 'one click deletes nothing');
  await pop.click('#clear'); await pop.waitForTimeout(200);
  assert.ok(!(await pop.evaluate(async () => Object.keys(await chrome.storage.local.get(null)))).some(k => k.startsWith('r:')), 'data deleted');
  assert.deepEqual(errors, []);
  console.log(`PASS: ${all.length} records`, keys.join(' '));
} finally { await ctx.close(); }
