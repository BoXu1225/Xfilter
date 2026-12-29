// Runs inside X's page. Reads posts X has already loaded and collapses low-value ones; never clicks, scrolls or makes requests.
(() => {
  const seen = new Set();
  let order = 0;
  const rules = globalThis.XfilterRules;
  let settings = null; // sent by store.js; nothing is collapsed until it arrives
  const state = { bots: new Set(), never: new Set(), always: new Set(), answerers: new Set(), stories: [] };
  const verdicts = new Map(); // context:id -> { why, handle }, so a post doesn't change while you read
  const opened = new Set();
  const threads = new Map(); // thread id -> { root, replies: Map }

  const send = msg => window.postMessage({ xfilter: 'page', ...msg }, location.origin);

  // Only the home feed and single-post pages are recorded (never DMs, search, notifications...).
  function context() {
    if (location.pathname === '/home') {
      const tabs = [...document.querySelectorAll('[role="tablist"] [role="tab"]')];
      const i = tabs.findIndex(t => t.getAttribute('aria-selected') === 'true');
      return 'home:' + (i === 0 ? 'foryou' : i === 1 ? 'following' : i > 1 ? 'list' : 'unknown');
    }
    const m = location.pathname.match(/^\/[^/]+\/status\/(\d+)\/?$/);
    return m ? 'thread:' + m[1] : null;
  }

  // X's React components hold the full post object; walk up from the <article> to find it.
  function reactTweet(article) {
    const key = Object.keys(article).find(k => k.startsWith('__reactFiber$'));
    let f = key && article[key];
    for (let d = 0; f && d < 60; d++, f = f.return) {
      const t = f.memoizedProps?.tweet;
      if (t?.user && t.id_str) return t;
    }
    return null;
  }

  function fromReact(t) {
    const u = t.user;
    const media = t.extended_entities?.media || [];
    return {
      source: 'react', id: t.id_str, conversation: t.conversation_id_str ?? null,
      reply_to_id: t.in_reply_to_status_id_str ?? null, reply_to_user: t.in_reply_to_screen_name ?? null,
      created_at: new Date(t.created_at).toISOString(), lang: t.lang ?? null,
      text: t.full_text || t.text || '',
      media: media.map(m => m.type), quoted_id: t.quoted_status?.id_str ?? null,
      views: Number(t.views?.count) || 0, likes: t.favorite_count, replies: t.reply_count,
      reposts: t.retweet_count, quotes: t.quote_count,
      author: {
        handle: u.screen_name, name: u.name, bio: u.description || '', blue: !!u.is_blue_verified,
        followers: u.followers_count, following: u.friends_count, posts: u.statuses_count,
        joined: new Date(u.created_at).toISOString(), i_follow: !!u.following, protected: !!u.protected,
      },
    };
  }

  // Fallback if X changes its internals: visible text only.
  function fromDom(article) {
    const link = [...article.querySelectorAll('a[href*="/status/"]')].find(a => a.querySelector('time'));
    const m = link?.getAttribute('href').match(/^\/([^/]+)\/status\/(\d+)/);
    if (!m) return null;
    const q = id => article.querySelector(`[data-testid="${id}"]`);
    const media = [];
    if (q('videoPlayer')) media.push('video'); else if (q('tweetPhoto')) media.push('photo');
    return {
      source: 'dom', id: m[2], created_at: link.querySelector('time').getAttribute('datetime'),
      text: q('tweetText')?.innerText || '', media,
      author: { handle: m[1], blue: !!q('icon-verified'), protected: !!q('icon-lock') },
    };
  }

  function readArticle(a) {
    let rec = null;
    try { const t = reactTweet(a); rec = t && fromReact(t); } catch { /* use fallback */ }
    return rec || fromDom(a);
  }

  // 'post', 'reply', or null when it must be left alone.
  function kindOf(rec, ctx) {
    if (ctx === 'home:foryou') return 'post';
    if (!ctx.startsWith('thread:')) return null; // Following and lists are your own choice
    const id = ctx.slice(7);
    const t = threads.get(id);
    if (!t?.root || rec.id === id) return null;
    if (rec.conversation !== t.root.conversation) return 'post'; // X's suggestions under a thread
    return BigInt(rec.id) > BigInt(id) ? 'reply' : null; // older ids are the posts being replied to
  }

  function trackThread(rec, ctx) {
    if (!ctx.startsWith('thread:') || rec.source !== 'react') return;
    const id = ctx.slice(7);
    if (!threads.has(id)) threads.set(id, { root: null, replies: new Map() });
    const t = threads.get(id);
    if (rec.id === id) t.root = rec; else t.replies.set(rec.id, rec);
    if (!t.root || t.root.author.i_follow) return;
    const h = t.root.author.handle, key = h.toLowerCase();
    const replies = [...t.replies.values()].filter(r => r.conversation === t.root.conversation);
    if (!state.answerers.has(key) && rules.answersEveryone(h, id, replies)) {
      state.answerers.add(key);
      send({ answerer: key });
    }
  }

  function verdict(rec, ctx) {
    const kind = kindOf(rec, ctx);
    if (!settings || !kind || !(kind === 'post' ? settings.feed : settings.replies)) return null;
    const key = ctx + ':' + rec.id;
    if (!verdicts.has(key)) {
      const why = rules.judge(rec, kind, state);
      verdicts.set(key, { why, handle: rec.author.handle.toLowerCase() });
      if (!why && kind === 'post' && !rec.ad) addStory(rec);
    }
    return verdicts.get(key).why;
  }
  function addStory(r) {
    if (state.stories.some(s => s.id === r.id)) return;
    state.stories.push({ id: r.id, handle: r.author.handle.toLowerCase(), followers: r.author.followers || 0, print: rules.fingerprint(r.text) });
  }

  function button(label, fn) {
    const b = document.createElement('button');
    b.textContent = label;
    b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); fn(); });
    return b;
  }
  function choose(list, handle) {
    const h = handle.toLowerCase();
    state.never.delete(h); state.always.delete(h); state[list].add(h);
    send({ list, handle: h });
    forget([h]);
    scan();
  }
  // Re-judge only these accounts; everything else on screen stays as it is.
  function forget(handles) {
    for (const [k, v] of verdicts) if (handles.includes(v.handle)) verdicts.delete(k);
  }

  // Marking saves the account's stats and this post for later analysis, and collapses the account.
  function mark(rec, ctx, why) {
    const h = rec.author.handle.toLowerCase();
    state.bots.add(h); state.never.delete(h);
    send({ mark: { handle: h, marked_at: new Date().toISOString(), context: ctx, rule_at_mark: why || null, post: rec } });
    forget([h]);
    scan();
  }
  function unmark(handle) {
    const h = handle.toLowerCase();
    state.bots.delete(h);
    send({ unmark: h });
    forget([h]);
    scan();
  }

  // A robot icon at the end of X's own reply/repost/like row, matching its size and colour.
  const ROBOT = 'M12 2.5v3M7 5.5h10a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3zM1.5 10.5v3M22.5 10.5v3M9 10v2M15 10v2M9 15.2h6M8 21.5h8';
  function addIcon(a, marked, fn) {
    const row = a.querySelector('[data-testid="reply"]')?.closest('[role="group"]');
    if (!row) return;
    const b = button('', fn);
    b.className = 'xfilter-act' + (marked ? ' xfilter-on' : '');
    b.title = marked ? 'Remove bot mark' : 'Mark as bot';
    b.setAttribute('aria-label', b.title);
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    path.setAttribute('d', ROBOT);
    svg.append(path);
    b.append(svg);
    const native = row.querySelector('svg');
    if (native && !marked) b.style.setProperty('--xf-grey', getComputedStyle(native).color);
    const size = native?.getBoundingClientRect().width;
    if (size > 10) b.style.setProperty('--xf-size', size + 'px'); // larger on an opened post
    row.append(b);
  }

  function paint(a, rec, why, key, ctx) {
    const marked = !!rec && state.bots.has(rec.author.handle.toLowerCase());
    const mode = !why ? 'none' : opened.has(key) ? 'open' : 'closed';
    const sign = [key, mode, why, marked].join('|');
    const painted = !rec || (mode === 'none' || a.querySelector(':scope > .xfilter-bar'))
      && (mode === 'closed' || a.querySelector('.xfilter-act'));
    if (a.dataset.xfilterSign === sign && painted) return;
    a.dataset.xfilterSign = sign;
    a.dataset.xfilter = mode;
    a.querySelectorAll(':scope > .xfilter-bar, .xfilter-act').forEach(x => x.remove());
    if (!rec) return;
    if (mode !== 'closed') addIcon(a, marked, () => marked ? unmark(rec.author.handle) : mark(rec, ctx, why));
    if (mode === 'none') return;
    const bar = document.createElement('div');
    bar.className = 'xfilter-bar';
    const text = document.createElement('span');
    text.textContent = `@${rec.author.handle} · ${why}`;
    bar.append(text);
    if (marked) bar.append(button('Unmark bot', () => unmark(rec.author.handle)));
    else bar.append(button('Mark bot', () => mark(rec, ctx, why)), state.always.has(rec.author.handle.toLowerCase())
      ? button('Unhide account', () => choose('never', rec.author.handle))
      : button('Never hide', () => choose('never', rec.author.handle)));
    // The whole line opens and closes the post, by click or keyboard.
    const toggle = e => {
      e.preventDefault(); e.stopPropagation();
      if (opened.has(key)) opened.delete(key); else opened.add(key);
      scan();
    };
    bar.tabIndex = 0;
    bar.setAttribute('role', 'button');
    bar.setAttribute('aria-expanded', String(mode === 'open'));
    bar.addEventListener('click', toggle);
    bar.addEventListener('keydown', e => {
      if (e.target === bar && (e.key === 'Enter' || e.key === ' ')) toggle(e);
    });
    a.prepend(bar);
  }

  function scan() {
    const ctx = context();
    if (!ctx || document.hidden) return;
    const found = [];
    for (const a of document.querySelectorAll('article[data-testid="tweet"]')) {
      const rec = readArticle(a);
      if (!rec) { if (a.dataset.xfilter) paint(a, null, null, ''); continue; }
      rec.ad = !a.querySelector('a[href*="/status/"] time');
      trackThread(rec, ctx);
      found.push([a, rec]);
    }
    const batch = [];
    for (const [a, rec] of found) {
      const key = ctx + ':' + rec.id;
      const why = verdict(rec, ctx);
      paint(a, rec, why, key, ctx);
      const r = a.getBoundingClientRect();
      if (seen.has(key) || !settings || rec.author.protected || r.height === 0 || r.bottom < 0 || r.top > innerHeight) continue;
      seen.add(key);
      batch.push({ ...rec, context: ctx, order: order++, collapsed: why, seen_at: new Date().toISOString() });
    }
    if (batch.length) send({ batch });
  }

  // Alt+click any post to always hide its author.
  document.addEventListener('click', e => {
    if (!e.altKey) return;
    const a = e.target.closest?.('article[data-testid="tweet"]');
    const rec = a && readArticle(a);
    if (!rec) return;
    e.preventDefault(); e.stopPropagation();
    choose('always', rec.author.handle);
  }, true);

  window.addEventListener('message', e => {
    if (e.source !== window || e.origin !== location.origin || e.data?.xfilter !== 'store') return;
    const d = e.data;
    const before = [...state.never, ...state.always, ...state.bots], after = [...d.never, ...d.always, ...d.bots];
    const changed = [...before, ...after].filter(h => state.never.has(h) !== d.never.includes(h) || state.always.has(h) !== d.always.includes(h) || state.bots.has(h) !== d.bots.includes(h));
    settings = d.settings;
    state.never = new Set(d.never); state.always = new Set(d.always); state.bots = new Set(d.bots);
    for (const h of d.answerers) state.answerers.add(h);
    for (const r of d.stories || []) addStory(r);
    forget(changed);
    scan();
  });

  let queued = false;
  const soon = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; scan(); }); } };
  new MutationObserver(ms => {
    if (ms.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && !/xfilter-/.test(n.getAttribute('class'))))) soon();
  }).observe(document, { childList: true, subtree: true });
  setInterval(scan, 500);
  send({ hello: true });
})();
