// Makes the README images: the real extension running on a demo page with invented accounts.
// Handles are longer than X allows, so they can't belong to anyone.
import { chromium } from 'playwright';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..'), ext = join(root, 'extension'), out = join(root, 'docs');
const feed = [
  { n: 'Orbital Notes', h: 'example_orbital_notes', c: '#5b8def', fw: 48200, fg: 310, t: 'We measured battery wear on 212 e-bikes over 18 months. Charging to 80% instead of 100% cut capacity loss from 11% to 6%. Method and raw data in the thread.', r: 41, p: 96, l: 1204 },
  { n: 'Growth Daily', h: 'example_growth_daily', c: '#e8a33d', fw: 9400, fg: 8900, t: '🤯 This changes EVERYTHING. 7 AI tools that feel illegal to know. Number 4 will replace your whole team. Bookmark this before it disappears!', r: 88, p: 31, l: 420 },
  { n: 'Deep Thoughts', h: 'example_deep_thoughts', c: '#9b6bd3', fw: 61000, fg: 1200, t: 'Times really have changed.', r: 12, p: 8, l: 733 },
  { n: 'City Desk', h: 'example_city_desk_news', c: '#3aa17e', fw: 152000, fg: 540, t: 'Council approves 14 km of new cycle lanes after a 9 to 4 vote. Work starts in March, with the riverside section first and the station link due by October.', r: 57, p: 120, l: 890 },
  { n: 'Fast Updates', h: 'example_fast_updates', c: '#d9534f', fw: 21000, fg: 900, t: '🚨 BREAKING: Council approves 14 km of new cycle lanes after 9 to 4 vote! Work starts in March, riverside section first, station link due by October', r: 9, p: 14, l: 66 },
  { n: 'Mira Codes', h: 'example_mira_codes_it', c: '#2f9fb3', fw: 3100, fg: 420, t: 'Spent the weekend finding a 300 ms delay in our checkout page. It was a font loading twice. Here is the 3-step check I now run on every release.', r: 18, p: 22, l: 341 },
];
const thread = [
  { ...feed[0] },
  { n: 'Sam Rider', h: 'example_sam_the_rider', c: '#c77d4f', fw: 240, fg: 310, blue: false, t: 'Did you control for temperature? My pack lost far more range in winter, and that swamped any effect from how I charged it.', r: 2, p: 1, l: 58 },
  { n: 'Winning Mindset', h: 'example_winning_mind', c: '#e8a33d', fw: 5200, fg: 5100, t: 'Charging habits are not about batteries. They are about discipline. Great insight!', r: 1, p: 0, l: 3 },
  { n: 'Kay', h: 'example_kay_comments', c: '#7a8c99', fw: 90, fg: 200, blue: false, t: 'So true 🔥', r: 0, p: 0, l: 1 },
  { n: 'Lena Volt', h: 'example_lena_volt_lab', c: '#5aa469', fw: 1800, fg: 600, t: 'This matches our lab results on the same cells. The gain is smaller if you store the bike above 30°C, so heat matters more than the last 20%.', r: 4, p: 6, l: 112 },
];
const html = `<!doctype html><meta charset="utf-8"><style>
body{margin:0;background:#fff;color:#0f1419;font:15px/20px -apple-system,system-ui,sans-serif}main,[role=tablist]{width:600px}
[role=tablist]{display:flex;border-bottom:1px solid #eff3f4}[role=tab]{flex:1;text-align:center;padding:15px 0;color:#536471;font-weight:500}[role=tab][aria-selected=true]{color:#0f1419;font-weight:700;box-shadow:inset 0 -4px #1d9bf0}
article{display:flex;padding:0 16px;border-bottom:1px solid #eff3f4}.b{flex:1 1 auto;display:flex;gap:8px;padding:12px 0}.a{flex:none;width:40px;height:40px;border-radius:50%;color:#fff;font:600 17px/40px system-ui;text-align:center}.c{flex:1}
.m,time{color:#536471}.v{display:inline-block;width:15px;height:15px;border-radius:50%;background:#1d9bf0;color:#fff;font:700 10px/15px system-ui;text-align:center;vertical-align:1px}a{color:inherit;text-decoration:none}
[role=group]{display:flex;color:#536471;font-size:13px;margin-top:12px}[role=group]>button{flex:1;display:flex;align-items:center;gap:6px;border:0;background:none;padding:0;color:inherit;font:inherit}.i{fill:none;stroke:currentColor;stroke-width:1.8;width:18.75px;height:18.75px}</style>
<div id="tabs"></div><main></main><script>
const T=location.pathname!=='/home', D=T?${JSON.stringify(thread)}:${JSON.stringify(feed)};
if(!T)document.querySelector('#tabs').innerHTML='<div role="tablist"><div role="tab" aria-selected="true">For you</div><div role="tab" aria-selected="false">Following</div></div>';
const ic=d=>'<svg class="i" viewBox="0 0 24 24"><path d="'+d+'"/></svg>';
D.forEach((p,i)=>{const id=String(9000+i),a=document.createElement('article');a.dataset.testid='tweet';
a.innerHTML='<div class="b"><div class="a" style="background:'+p.c+'">'+p.n[0]+'</div><div class="c"><b>'+p.n+'</b> '+(p.blue===false?'':'<span class="v">✓</span> ')+'<span class="m">@'+p.h+' · </span><a href="/'+p.h+'/status/'+id+'"><time>'+(i+1)+'h</time></a><div data-testid="tweetText">'+p.t+'</div><div role="group"><button data-testid="reply">'+ic('M4 11a7 7 0 0 1 7-7h2a7 7 0 0 1 0 14h-1v3c-5-2-8-5-8-10z')+p.r+'</button><button>'+ic('M4 8l3-3 3 3M7 5v11h7M20 16l-3 3-3-3M17 19V8h-7')+p.p+'</button><button>'+ic('M12 20C5 15 3 12 3 8.500a4.500 4.500 0 0 1 9-1 4.500 4.500 0 0 1 9 1c0 3.500-2 6.500-9 11.500z')+p.l+'</button></div></div></div>';
a['__reactFiber$x']={memoizedProps:{},return:{memoizedProps:{tweet:{id_str:id,conversation_id_str:T?'9000':id,in_reply_to_status_id_str:T&&i?'9000':null,full_text:p.t,lang:'en',created_at:'Tue Dec 29 10:00:00 +0000 2026',user:{screen_name:p.h,name:p.n,followers_count:p.fw,friends_count:p.fg,statuses_count:900,created_at:'Wed Jan 01 00:00:00 +0000 2020',is_blue_verified:p.blue!==false}}}}};
document.querySelector('main').append(a)});</script>`;

const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'xf-')), {
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chromium' }),
  headless: false, viewport: { width: 600, height: 1000 }, deviceScaleFactor: 2, colorScheme: 'light',
  args: ['--headless=new', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
try {
  ctx.setDefaultTimeout(5000);
  await ctx.route('**/*', r => r.request().url().startsWith('https://x.com/')
    ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : r.request().url().startsWith('chrome-extension:') ? r.continue() : r.abort());
  const page = await ctx.newPage();
  const shot = async (name, path) => {
    if (path) { await page.goto('https://x.com' + path); await page.waitForTimeout(1200); }
    const h = await page.evaluate(() => Math.ceil(document.querySelector('main').getBoundingClientRect().bottom));
    await page.screenshot({ path: join(out, name), clip: { x: 0, y: 0, width: 600, height: h } });
  };
  const mgr = await ctx.newPage(); await mgr.goto('chrome://extensions');
  const id = await mgr.evaluate(async () => (await chrome.developerPrivate.getExtensionsInfo())[0].id);
  const pop = await ctx.newPage(); await pop.goto(`chrome-extension://${id}/popup.html`);
  await pop.uncheck('#feed'); await page.bringToFront(); await shot('before.png', '/home');
  await pop.bringToFront(); await pop.check('#feed'); await page.bringToFront(); await shot('after.png', '/home');
  await page.locator('.xfilter-bar').first().click(); await page.waitForTimeout(200); await shot('open.png');
  // Cards: a yellow on the opened post, a green on the first one.
  await page.locator('article[data-xfilter=open] .xfilter-yellow').click();
  await page.locator('article').first().locator('.xfilter-green').click();
  await page.waitForTimeout(400); await page.locator('.xfilter-bar').first().hover(); await shot('cards.png');
  await pop.evaluate(async () => { const all = await chrome.storage.local.get(null); await chrome.storage.local.remove(Object.keys(all).filter(k => k.startsWith('c:'))); });
  await shot('replies.png', '/example/status/9000');
  await page.goto('https://x.com/home'); await page.waitForTimeout(1200);
  await page.locator('.xfilter-bar').first().hover(); await page.getByRole('button', { name: 'Red card', exact: true }).first().click(); await page.waitForTimeout(300);
  await pop.bringToFront(); await pop.reload(); await pop.waitForTimeout(300);
  await pop.setViewportSize({ width: 340, height: 700 });
  const ph = await pop.evaluate(() => Math.ceil(document.body.getBoundingClientRect().bottom));
await pop.setViewportSize({ width: 340, height: ph }); await pop.waitForTimeout(500);
  await pop.screenshot({ path: join(out, 'popup.png') });
  const tab = await ctx.newPage(); await tab.setViewportSize({ width: 620, height: 800 });
  await tab.goto(`chrome-extension://${id}/lists.html`);
  // Sharing and importing, step by step, with made-up lists.
  const entry = (handle, n) => ({ id: String(n), handle });
  await tab.evaluate(async () => {
    await chrome.storage.local.clear();
    const bots = ['example_growth', 'example_hustle', 'example_ai_news', 'example_prompts', 'example_wisdom', 'example_viral'], fine = ['example_mira', 'example_lena'];
    const note = { marked_at: '2026-12-20T10:00:00.000Z', context: 'home:foryou', rule_at_mark: null, post: null };
    await chrome.storage.local.set({ never: fine, ids: Object.fromEntries([...bots, ...fine].map((h, i) => [h, String(500 + i)])),
      ...Object.fromEntries(bots.map(h => ['m:' + h, { handle: h, ...note }])), ...Object.fromEntries(fine.map(h => ['d:' + h, note])) });
  });
  await tab.reload();
  await tab.waitForFunction(() => document.getElementById('counts').textContent);
  // From the top of one element to the bottom of another, with a small margin.
  const step = async (name, from, to) => {
    await tab.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); });
    await tab.mouse.move(2, 2);
    const [top, bottom] = await tab.evaluate(([a, b]) => [document.querySelector(a).getBoundingClientRect().top, document.querySelector(b).getBoundingClientRect().bottom], [from, to]);
    const y = Math.max(0, Math.floor(top - 16));
    await tab.screenshot({ path: join(out, name), clip: { x: 30, y, width: 560, height: Math.ceil(bottom + 16 - y) } });
  };
  await tab.setViewportSize({ width: 620, height: 1000 });
  await step('share-1-download.png', 'nav', 'section');
  const file = { format: 'xfilter-list', version: 1, exported: '2026-12-29', blocked: [entry('example_mira', 506), ...Array.from({ length: 48 }, (_, i) => entry('example_farm_' + i, 1000 + i))],
    not_bots: [entry('example_wisdom', 504), entry('example_viral', 505), entry('example_city_news', 2000)] };
  await tab.setInputFiles('#file', { name: 'friends-list.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await tab.locator('#useFile').waitFor();
  await step('share-2-import.png', 'section:nth-of-type(2) h2', '#summary');
  await tab.click('#decide');
  await tab.locator('#conflicts').waitFor();
  await tab.locator('#conflicts li').first().locator('label').nth(1).click();
  await step('share-3-decide.png', '#summary', '#summary');
  await tab.click('#import');
  await tab.locator('#undo').waitFor();
  await step('share-4-done.png', '#summary', '#summary');
  // A longer made-up list for the review page.
  const texts = ['🤯 This changes EVERYTHING. 7 AI tools that feel illegal to know. Bookmark this before it disappears!', 'Charging habits are not about batteries. They are about discipline. Great insight!',
    '🚨 BREAKING: a new model just dropped and nobody is talking about it. Here is why it matters 👇', 'Nobody tells you this, but the real skill in 2027 is asking better questions.',
    'I replaced my whole morning routine with one prompt. The results shocked me.', 'It is not the tools they fear. It is the people who know how to use them.'];
  const names = ['growth_daily', 'winning_mind', 'ai_newsroom', 'prompt_guru', 'futureworks', 'hustle_talk', 'tech_insides', 'daily_wise', 'viral_posts', 'smart_money', 'code_secret', 'startup_tip'];
  await tab.evaluate(async ({ texts, names }) => {
    await chrome.storage.local.clear();
    await chrome.storage.local.set({ never: ['example_mira_codes', 'example_lena_volts'], always: ['example_sports_day'], ...Object.fromEntries(names.map((n, i) => ['m:example_' + n, {
      handle: 'example_' + n, marked_at: `2026-12-${28 - i}T10:00:00.000Z`, context: i % 5 === 3 ? 'import' : 'home:foryou', rule_at_mark: null, ...(i % 5 === 3 ? { list: 'friends-list.json' } : {}),
      post: { id: '1', text: texts[i % texts.length], author: { id: String(i), handle: 'example_' + n, name: n, bio: '', followers: 9400 - i * 517, following: 8900 - i * 480, posts: 41000 + i * 9000, joined: '2025-06-01T00:00:00.000Z' } } }])) });
  }, { texts, names });
  await tab.setViewportSize({ width: 900, height: 700 });
  await tab.goto(`chrome-extension://${id}/review.html`); await tab.waitForSelector('#list li');
  await tab.locator('#list input').nth(1).click(); await tab.locator('#list input').nth(3).click({ modifiers: ['Shift'] }); await tab.mouse.move(5, 5);
  await tab.screenshot({ path: join(out, 'review.png') });
  // The Cards list: a red card, a trusted account and two still undecided.
  await tab.evaluate(async texts => {
    const give = [['example_hustle_talk', 'yyy', [1, 5, 3]], ['example_mira_codes', 'ggg', ['Spent the weekend finding a 300 ms delay in our checkout page. It was a font loading twice.']],
      ['example_viral_posts', 'yy', [4]], ['example_daily_wise', 'yg', [5]]];
    let n = 0;
    await chrome.storage.local.clear();
    await chrome.storage.local.set(Object.fromEntries(give.flatMap(([handle, cards, t], i) => [...cards].map((c, j) => ['c:' + ++n, {
      card: c === 'y' ? 'yellow' : 'green', marked_at: `2026-12-${28 - i}T1${j}:00:00.000Z`, context: 'home:foryou', rule_at_mark: null,
      post: { id: String(n), text: texts[t[0]] || t[0], author: { id: String(900 + i), handle, name: handle, bio: '', followers: 6815 + i * 2100, following: 420 + i * 90, posts: 9000 + i * 4000, joined: '2025-06-01T00:00:00.000Z' } } }]))));
  }, texts);
  await tab.goto('about:blank'); await tab.goto(`chrome-extension://${id}/review.html#cards`); await tab.waitForSelector('#list li');
  const bottom = await tab.evaluate(() => Math.ceil(document.getElementById('list').getBoundingClientRect().bottom));
  await tab.screenshot({ path: join(out, 'cards-list.png'), clip: { x: 0, y: 0, width: 900, height: bottom + 16 } });
} finally { await ctx.close(); }
