// Shared setup: loads the real extension in Chromium against a fake x.com. No request reaches the real site.
import { chromium } from 'playwright';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ext = resolve(import.meta.dirname, '../extension');
const html = `<!doctype html><div role="tablist"><a role="tab" aria-selected="true">For you</a><a role="tab" aria-selected="false">Following</a></div><main></main><script>
const user = (n, o={}) => ({id_str:'77'+[...n].reduce((x,c)=>(x*31+c.charCodeAt(0))%1e9,7),screen_name:n,name:n,description:'bio',followers_count:5,friends_count:6,statuses_count:700,created_at:'Wed Jan 01 00:00:00 +0000 2025',is_blue_verified:true,following:false,protected:false,...o});
function add(id, handle, o={}) {
  const a = document.createElement('article'); a.dataset.testid='tweet'; a.style.cssText='display:flex;flex-direction:row;padding:0 16px;box-sizing:border-box;width:600px;border-bottom:1px solid #ddd';
  a.innerHTML = '<div class="body" style="flex:1 1 auto;display:flex;gap:8px;padding:12px 0 0;height:'+(o.h||288)+'px;font:15px system-ui"><div style="flex:none;width:40px;height:40px;border-radius:50%;background:#9bd"></div><div><b>'+handle+'</b> '+(o.ad?'':'<a href="/'+handle+'/status/'+id+'"><time datetime="2026-12-29T10:00:00.000Z">1h</time></a>')+'<div data-testid="tweetText">text '+id+'</div><p>'+(o.text||'')+'</p><div role="group" style="display:flex;color:rgb(83,100,113)"><button data-testid="reply" style="color:inherit"><svg width="19" height="19"></svg></button></div></div></div>';
  if (!o.noReact) a['__reactFiber$x'] = {memoizedProps:{},return:{memoizedProps:{tweet:{id_str:id,conversation_id_str:o.conv||id,in_reply_to_status_id_str:o.to,full_text:o.text||'微信怕的不是AI '+id,lang:'zh',created_at:'Tue Dec 29 10:00:00 +0000 2026',favorite_count:1,reply_count:2,views:{count:'33'},user:user(handle,o.user)}}}};
  document.querySelector('main').append(a);
}
const p = location.pathname;
const farm = {followers_count:5000,friends_count:5100}, story = 'Google confirms attacker stole source code from two Gemini models during Christmas holiday, 13 days after launch';
if (p==='/home' && location.search==='?filter') {
  add('101','farmer',{user:farm,text:'长文章'.repeat(40)}); add('102','friend',{user:{...farm,following:true},text:'hi'});
  add('103','short',{text:'so true',h:80}); add('104','small',{text:story,h:80}); add('105','copycat',{text:'BREAKING '+story});
  add('106','bignews',{text:story,user:{followers_count:900000}}); add('107','busy',{text:'Specific numbers 1 2 3 '+'different words entirely here '.repeat(4)}); add('108','unread',{noReact:true});
}
else if (location.search==='?cards') {
  for (let i=1;i<=4;i++) add('80'+i,'hollow'); for (let i=1;i<=3;i++) add('81'+i,'gem'); add('814','gem',{text:'so true'});
  for (let i=1;i<=4;i++) add('82'+i,'friend',{user:{following:true}});
}
else if (p==='/busy/status/700') { add('600','old',{conv:'600',text:'hm'}); add('700','busy',{conv:'600',to:'600',text:'x'});
  for (let i=1;i<=5;i++) { add('70'+i,'fan'+i,{conv:'600',to:'700',text:'nice'}); add('71'+i,'busy',{conv:'600',to:'70'+i,text:'thanks'}); }
  add('799','thoughtful',{conv:'600',to:'700',text:'A reply that explains its reasoning at some length, with detail.'}); }
else if (p==='/home') { add('1','a'); add('2','b',{noReact:true}); add('3','priv',{user:{protected:true}}); add('4','brand',{ad:true}); for (let i=10;i<40;i++) add(''+i,'far'); }
else { const root = p.split('/').pop(); add(root,'a'); add(root+'1','c',{conv:root,to:root}); }
</script>`;

export async function start() {
  const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'xf-')), {
    // CHROMIUM_PATH: use an already-installed Chromium instead of Playwright's own download.
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chromium' }), headless: false, viewport: { width: 900, height: 6000 },
    args: ['--headless=new', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  });
  ctx.setDefaultTimeout(5000);
  await ctx.route('**/*', r => r.request().url().startsWith('https://x.com/')
    ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : r.request().url().startsWith('chrome-extension:') ? r.continue() : r.abort());
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const go = async path => { await page.goto('https://x.com' + path); await page.waitForTimeout(1300); };
  // Find the extension's id from Chromium's own extensions page.
  const popup = async () => {
    const mgr = await ctx.newPage(); await mgr.goto('chrome://extensions');
    const id = await mgr.evaluate(async () => (await chrome.developerPrivate.getExtensionsInfo())[0].id);
    const pop = await ctx.newPage(); pop.on('pageerror', e => errors.push(e.message));
    await pop.goto(`chrome-extension://${id}/popup.html`); await pop.waitForTimeout(300);
    return pop;
  };
  const modes = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('article')].map(a => [a.querySelector('[data-testid=tweetText]').textContent.slice(5), a.dataset.xfilter + (a.querySelector('.xfilter-bar span')?.textContent.replace(/.* · /, ':') || '')])));
  const review = async label => {
    const pop = await popup();
    const [tab] = await Promise.all([ctx.waitForEvent('page'), pop.click(`[data-label=${label}]`)]);
    tab.on('pageerror', e => errors.push(e.message));
    await tab.waitForSelector('#tabs button'); return tab;
  };
  return { ctx, page, go, popup, review, modes, errors };
}
