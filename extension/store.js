// Connects page.js to this browser's local extension storage. Nothing is sent anywhere.
// One storage key per record, so several X tabs can save at once without overwriting each other.
const DEFAULTS = { settings: { feed: true, replies: true }, never: [], always: [] };
const MEMORY_DAYS = 14;
const isHandle = h => typeof h === 'string' && /^\w{1,20}$/.test(h);

async function push(withStories) {
  if (!chrome.runtime?.id) return;
  const all = await chrome.storage.local.get(null);
  const msg = { xfilter: 'store', ...DEFAULTS, answerers: Object.keys(all.answerers || {}),
    bots: Object.keys(all).filter(k => k.startsWith('m:')).map(k => k.slice(2)) };
  for (const k of Object.keys(DEFAULTS)) if (all[k]) msg[k] = all[k];
  if (withStories) {
    const since = new Date(Date.now() - MEMORY_DAYS * 864e5).toISOString();
    msg.stories = Object.entries(all)
      .filter(([k, r]) => k.startsWith('r:home:foryou:') && !r.collapsed && !r.ad && r.seen_at > since)
      .sort(([, a], [, b]) => a.seen_at.localeCompare(b.seen_at) || a.order - b.order)
      .map(([, r]) => ({ id: r.id, text: r.text, author: { handle: r.author.handle, followers: r.author.followers } }));
  }
  window.postMessage(msg, location.origin);
}

let queue = Promise.resolve();
async function handle(d) {
  if (d.hello) return push(true);
  if (typeof d.answerer === 'string') {
    const { answerers = {} } = await chrome.storage.local.get('answerers');
    return chrome.storage.local.set({ answerers: { ...answerers, [d.answerer]: new Date().toISOString() } });
  }
  if ((d.list === 'never' || d.list === 'always') && isHandle(d.handle)) {
    const s = await chrome.storage.local.get({ never: [], always: [] });
    const out = { never: s.never.filter(h => h !== d.handle), always: s.always.filter(h => h !== d.handle) };
    out[d.list].push(d.handle);
    return chrome.storage.local.set(out);
  }
  if (isHandle(d.mark?.handle)) {
    const { never = [] } = await chrome.storage.local.get('never');
    return chrome.storage.local.set({ ['m:' + d.mark.handle]: d.mark, never: never.filter(h => h !== d.mark.handle) });
  }
  if (isHandle(d.unmark)) return chrome.storage.local.remove('m:' + d.unmark);
  if (Array.isArray(d.batch)) {
    if ((await chrome.storage.local.get('paused')).paused) return;
    const items = {};
    for (const r of d.batch) if (/^\d+$/.test(r?.id) && typeof r.context === 'string') items[`r:${r.context}:${r.id}`] = r;
    return chrome.storage.local.set(items);
  }
}
window.addEventListener('message', e => {
  if (e.source !== window || e.origin !== location.origin || e.data?.xfilter !== 'page' || !chrome.runtime?.id) return;
  queue = queue.then(() => handle(e.data)).catch(() => {});
});
chrome.storage.onChanged.addListener(c => {
  if (c.settings || c.never || c.always || c.answerers || Object.keys(c).some(k => k.startsWith('m:'))) push(false);
});
push(true); // in case page.js started first
