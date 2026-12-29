// Connects page.js to this browser's local extension storage. Nothing is sent anywhere.
// One storage key per record, so several X tabs can save at once without overwriting each other.
const DEFAULTS = { settings: { feed: true, replies: true }, never: [], always: [] };
const MEMORY_DAYS = 14;

async function push(withStories) {
  if (!chrome.runtime?.id) return;
  const all = await chrome.storage.local.get(null);
  const msg = { xfilter: 'store', ...DEFAULTS, answerers: Object.keys(all.answerers || {}) };
  for (const k of Object.keys(DEFAULTS)) if (all[k]) msg[k] = all[k];
  const marks = Object.entries(all).filter(([k]) => k.startsWith('m:'));
  msg.bots = marks.map(([k]) => k.slice(2));
  msg.imported = marks.filter(([, m]) => m.context === 'import').map(([k]) => k.slice(2));
  const ids = new Map(Object.entries(all.ids || {}));
  msg.ids = [...msg.bots, ...msg.never, ...msg.always].filter(h => ids.has(h)).map(h => [h, ids.get(h)]);
  msg.cards = XfilterCards.tally(all).map(({ handle, id, yellow, green, seen, standing }) => ({ handle, id, yellow, green, seen, standing }));
  msg.given = Object.entries(all).filter(([k]) => k.startsWith('c:')).map(([k, c]) => [k.slice(2), c.card]);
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
  // Changes to the account lists go through background.js, which does them one at a time.
  for (const what of ['move', 'learn', 'answerer', 'card']) if (d[what]) return chrome.runtime.sendMessage({ do: what, with: d[what] });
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
  if (c.settings || c.never || c.always || c.answerers || Object.keys(c).some(k => /^[mc]:/.test(k))) push(false);
});
push(true); // in case page.js started first
