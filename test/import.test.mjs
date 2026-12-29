// The share/import tab: download, drop, conflicts, undo.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { start } from './fixture.mjs';

const { ctx, popup, errors } = await start();
try {
  const tab = await popup();
  const url = tab.url().replace('popup.html', 'lists.html');
  await tab.setViewportSize({ width: 900, height: 760 });
  const evil = '<img src=x onerror=window.hacked=1>';
  const mark = (handle, id, more) => ({ ['m:' + handle]: { handle, marked_at: '2026-12-01T00:00:00.000Z', context: 'home:foryou', rule_at_mark: null, post: id ? { id: '9', author: { id, handle } } : null, ...more } });
  const note = { marked_at: '2026-12-01T00:00:00.000Z', context: 'popup', rule_at_mark: null, post: null };
  const seed = {
    ...mark('spammer', '11'), ...mark('noid'), ...mark('borrowed', '12', { context: 'import', list: 'old.json' }),
    never: ['friend', 'pal'], always: ['taste'], 'd:friend': note, 'd:pal': note, 'd:taste': note, ids: { friend: '21', pal: '22' },
  };
  const stored = () => tab.evaluate(() => chrome.storage.local.get(null));
  const reset = async () => {
    await tab.goto(url);
    await tab.evaluate(async s => { await chrome.storage.local.clear(); await chrome.storage.local.set(s); }, seed);
    await tab.reload();
    await tab.waitForFunction(() => document.getElementById('counts').textContent);
  };
  const list = (blocked, not_bots = []) => JSON.stringify({ format: 'xfilter-list', version: 1, exported: '2026-12-29', blocked, not_bots });
  // Drops real File objects on the window. Returns whether the page stopped Chrome from opening them.
  const drop = (...files) => tab.evaluate(fs => {
    const dt = new DataTransfer();
    for (const f of fs) dt.items.add(new File([f.text], f.name, { type: 'application/json' }));
    const fire = type => document.body.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
    fire('dragover');
    const lit = getComputedStyle(document.getElementById('drop')).display !== 'none';
    return { lit, stopped: !fire('drop'), stillLit: document.body.classList.contains('dragging') };
  }, files);
  const summary = () => tab.locator('#summary').innerText();
  const visible = sel => tab.locator(sel).waitFor();
  const result = async pattern => { await visible('#result'); assert.match(await tab.locator('#result').innerText(), pattern); };
  const download = async () => {
    const [d] = await Promise.all([tab.waitForEvent('download'), tab.click('#download')]);
    assert.match(d.suggestedFilename(), /^xfilter-list-\d{4}-\d\d-\d\d\.json$/);
    return JSON.parse(readFileSync(await d.path(), 'utf8'));
  };
  // SHOT=/some/path/name saves screenshots in light and dark.
  const shoot = async name => {
    if (process.env.SHOT) for (const colorScheme of ['light', 'dark']) {
      await tab.emulateMedia({ colorScheme });
      await tab.screenshot({ path: `${process.env.SHOT}-${name}-${colorScheme}.png` });
    }
  };
  const conflicted = list([{ id: '21', handle: 'friend' }, { id: '22', handle: 'pal' }, { id: '31', handle: 'newbot' }, { id: '11', handle: 'spammer' }], [{ id: '32', handle: 'newfriend' }]);

  // Download: my own choices only, unless imported ones are asked for.
  await reset();
  const file = await download();
  assert.deepEqual(Object.keys(file).sort(), ['blocked', 'exported', 'format', 'not_bots', 'version']);
  assert.ok(file.blocked.some(a => a.handle === 'spammer' && a.id === '11'));
  assert.ok(file.blocked.some(a => a.handle === 'noid' && a.id === null));
  assert.deepEqual(file.not_bots, [{ id: '21', handle: 'friend' }, { id: '22', handle: 'pal' }]);
  assert.doesNotMatch(JSON.stringify(file), /taste|borrowed/);
  assert.match(await tab.locator('#missing').innerText(), /^1 account has no permanent ID/);
  await tab.check('#includeImported');
  assert.ok((await download()).blocked.some(a => a.handle === 'borrowed'));

  // Drop with no conflicts, then undo.
  const before = await stored();
  assert.deepEqual(await drop({ name: 'clean.json', text: list([{ id: '31', handle: 'NewBot' }], [{ id: '32', handle: '@newfriend' }]) }, { name: 'second.json', text: '' }),
    { lit: true, stopped: true, stillLit: false });
  await visible('#import');
  assert.match(await summary(), /clean\.json/); assert.match(await summary(), /2 files/);
  assert.match(await summary(), /2 accounts to add: 1 red card, 1 never hide/);
  assert.equal(await tab.locator('#keepMine').count(), 0);
  assert.deepEqual(await stored(), before, 'nothing is saved before Import');
  await tab.click('#import'); await result(/2 accounts added/);
  let all = await stored();
  assert.equal(all['m:newbot'].context, 'import'); assert.equal(all['m:newbot'].list, 'clean.json');
  assert.ok(all.never.includes('newfriend')); assert.equal(all.ids.newbot, '31');
  await tab.click('#undo'); await result(/^Undone/);
  assert.deepEqual(await stored(), before, 'undo restores everything');

  // Undo refuses to wipe a change made after the import.
  await drop({ name: 'clean.json', text: list([], [{ id: '32', handle: 'newfriend' }]) });
  await tab.click('#import'); await visible('#undo');
  await tab.evaluate(async () => { const { never } = await chrome.storage.local.get('never'); await chrome.storage.local.set({ never: [...never, 'later'] }); });
  await tab.click('#undo'); await visible('#error');
  assert.ok((await stored()).never.includes('later'));

  // A file with nothing new can still fill in a missing permanent ID.
  await reset();
  await drop({ name: 'ids.json', text: list([{ id: '13', handle: 'noid' }]) });
  await tab.click('#import'); await result(/1 permanent ID filled in/);
  assert.equal((await stored()).ids.noid, '13');

  // Choose file, keep mine.
  await reset();
  const choose = () => tab.setInputFiles('#file', { name: 'theirs.json', mimeType: 'application/json', buffer: Buffer.from(conflicted) });
  await choose(); await visible('#keepMine'); await shoot('summary');
  assert.match(await summary(), /1 already in yours/); assert.match(await summary(), /2 set differently in yours/);
  await tab.click('#keepMine'); await result(/2 accounts added\.$/);
  all = await stored();
  assert.ok(all.never.includes('friend') && all.never.includes('pal')); assert.ok(all['m:newbot']); assert.ok(!all['m:friend']);

  // Use the file's. A change made while the summary is open is respected.
  await reset(); await choose(); await visible('#useFile');
  await tab.evaluate(() => chrome.storage.local.set({ never: ['friend', 'pal', 'late'] }));
  await tab.click('#useFile'); await result(/2 accounts changed/);
  all = await stored();
  assert.deepEqual(all.never.sort(), ['late', 'newfriend']); assert.ok(all['m:friend'] && all['m:pal']); assert.ok(!all['d:friend']);

  // One by one: mine is preselected; the keyboard can change it.
  await reset(); await choose(); await tab.click('#decide'); await visible('#conflicts');
  const row = h => tab.locator('#conflicts li', { hasText: '@' + h });
  assert.equal(await tab.locator('#conflicts li').count(), 2);
  assert.equal(await tab.locator('#conflicts input[value=mine]:checked').count(), 2);
  assert.deepEqual(await row('pal').locator('a').evaluate(a => [a.href, a.target, a.rel]), ['https://x.com/pal', '_blank', 'noreferrer']);
  await row('pal').locator('input[value=mine]').focus(); await tab.keyboard.press('ArrowRight');
  await shoot('rows');
  await tab.click('#import'); await result(/1 account changed/);
  all = await stored();
  assert.ok(all.never.includes('friend')); assert.ok(!all.never.includes('pal')); assert.ok(all['m:pal']);

  // Bad files and Cancel change nothing.
  await reset();
  const clean = await stored();
  for (const text of ['not json', '{"format":"other"}', '']) {
    await drop({ name: 'bad.json', text }); await visible('#error');
    assert.ok((await tab.locator('#error').innerText()).length > 10);
    assert.equal(await tab.locator('#summary').isVisible(), false);
  }
  await choose(); await tab.click('#cancel');
  assert.equal(await tab.locator('#summary').isVisible(), false);
  assert.deepEqual(await stored(), clean);

  // Hostile names are only ever text: in the file, in the file's name, and even if lists.js let one through.
  await tab.evaluate(evil => {
    const { compare } = XfilterLists;
    XfilterLists.compare = (...args) => ({ ...compare(...args), conflicts: [{ id: '666', handle: evil, mine: 'bot', theirs: 'never_hide' }] });
  }, evil);
  await drop({ name: evil + '.json', text: list([{ id: '77', handle: evil }]) });
  await visible('#decide');
  assert.match(await summary(), /1 ignored/); assert.ok((await summary()).includes(evil + '.json'));
  await tab.click('#decide'); await visible('#conflicts');
  assert.equal(await tab.locator('#conflicts a').innerText(), '@' + evil);
  assert.match(await tab.locator('#conflicts a').getAttribute('href'), /^https:\/\/x\.com\/%3Cimg/);
  await tab.waitForTimeout(200);
  assert.equal(await tab.locator('img').count(), 0); assert.equal(await tab.evaluate(() => window.hacked), undefined);

  assert.equal(tab.url(), url, 'never navigated away');
  assert.deepEqual(errors, []);
  console.log('PASS: import');
} finally { await ctx.close(); }
