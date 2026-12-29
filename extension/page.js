// Runs inside X's page. Reads posts X has already loaded and collapses low-value ones; never clicks, scrolls or makes requests.
(() => {
  const seen = new Set();
  let order = 0;
  const rules = globalThis.XfilterRules;
  let settings = null; // sent by store.js; nothing is collapsed until it arrives
  const state = { given: new Map(), cards: new Map(), ids: new Map(), names: new Map(), imported: new Set(), bots: new Set(), never: new Set(), always: new Set(), answerers: new Set(), stories: [] };
  const verdicts = new Map(); // context:id -> { why, handle, id }, so a post doesn't change while you read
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
        id: u.id_str ?? null, handle: u.screen_name, name: u.name, bio: u.description || '', blue: !!u.is_blue_verified,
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
      verdicts.set(key, { why, handle: rec.author.handle.toLowerCase(), id: rec.author.id });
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
  const LISTS = ['bots', 'never', 'always'];
  // The user's own bot mark. Imported marks don't count: those can be overruled with one click.
  const ownBot = rec => {
    const h = rules.listed(state.bots, rec.author, state);
    return h && !state.imported.has(h) ? h : null;
  };

  // Puts an account in one list, or in none, and tells store.js to save it.
  function move(rec, list, saved) {
    const h = rec.author.handle.toLowerCase(), id = rec.author.id;
    const drop = [h];
    for (const l of LISTS) {
      const old = rules.listed(state[l], rec.author, state); // may be listed under an older name
      if (old) drop.push(old);
    }
    for (const x of drop) {
      for (const l of LISTS) state[l].delete(x);
      state.imported.delete(x);
    }
    if (list) {
      state[list].add(h);
      state.ids.delete(h);
      if (id) { state.ids.set(h, id); state.names.set(id, h); }
    }
    send({ move: { list, handle: h, id: id || null, drop, saved } });
    forget(drop, id);
    scan();
  }

  // Accounts listed before permanent ids were saved get theirs the next time they appear.
  function learn(rec) {
    const h = rec.author.handle.toLowerCase(), id = rec.author.id;
    if (!id || state.ids.has(h) || !LISTS.some(l => state[l].has(h))) return;
    state.ids.set(h, id); state.names.set(id, h);
    send({ learn: { handle: h, id } });
  }

  // Re-judge only these accounts; everything else on screen stays as it is.
  function forget(handles, ...ids) {
    const hs = new Set(handles), is = new Set(ids.filter(Boolean));
    for (const [k, v] of verdicts) if (hs.has(v.handle) || is.has(v.id)) verdicts.delete(k);
  }

  function forgetPosts(ids) {
    for (const k of verdicts.keys()) if (ids.includes(k.slice(k.lastIndexOf(':') + 1))) verdicts.delete(k);
  }

  // The post and the rule that applied are saved with each choice, to show which rules get it wrong.
  const detail = (rec, ctx, why) => ({ marked_at: new Date().toISOString(), context: ctx, rule_at_mark: why || null, post: rec.author.protected ? { ...rec, text: '' } : rec });
  const mark = (rec, ctx, why) => move(rec, 'bots', detail(rec, ctx, why));
  const unmark = rec => move(rec, null);
  function choose(list, rec, ctx, why) {
    if (!ownBot(rec)) move(rec, list, detail(rec, ctx, why)); // your own bot mark is only removed with Unmark
  }

  // A card is for one post. Clicking the same card again takes it back.
  function giveCard(card, rec, ctx, why) {
    const now = state.given.get(rec.id) === card ? null : card;
    if (now) state.given.set(rec.id, now); else state.given.delete(rec.id);
    opened.delete(ctx + ':' + rec.id); // a yellow card closes the post again
    forgetPosts([rec.id]);
    send({ card: { card: now, saved: detail(rec, ctx, why) } }); // store.js answers with the new totals
    scan();
  }

  // A robot icon at the end of X's own reply/repost/like row, matching its size and colour.
  const ROBOT = 'M12 2.5v3M7 5.5h10a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3zM1.5 10.5v3M22.5 10.5v3M9 10v2M15 10v2M9 15.2h6M8 21.5h8';
  const CARD = 'M7.5 3h9a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z';
  const CARDS = {
    yellow: { d: CARD + 'M12 8v5M12 16v.1', title: 'Yellow card: collapse this post, and count it against the account' },
    green: { d: CARD + 'M9 12.2l2.2 2.2 4-4.4', title: 'Green card: good post' },
  };
  function addIcon(a, className, title, d, on, fn) {
    const row = a.querySelector('[data-testid="reply"]')?.closest('[role="group"]');
    if (!row) return;
    const b = button('', fn);
    b.className = className + (on ? ' xfilter-on' : '');
    b.title = title;
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', b.title);
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    path.setAttribute('d', d);
    svg.append(path);
    b.append(svg);
    const native = row.querySelector('svg');
    if (native && !on) b.style.setProperty('--xf-grey', getComputedStyle(native).color);
    const size = native?.getBoundingClientRect().width;
    if (size > 10) b.style.setProperty('--xf-size', size + 'px'); // larger on an opened post
    row.append(b);
  }

  function paint(a, rec, why, key, ctx) {
    const marked = !!rec && !!ownBot(rec);
    const mode = !why ? 'none' : opened.has(key) ? 'open' : 'closed';
    const card = rec && state.given.get(rec.id), sum = rec && rules.cardsOf(rec.author, state);
    const sign = [key, mode, why, marked, card, sum?.yellow, sum?.green].join('|');
    const painted = !rec || (mode === 'none' || a.querySelector(':scope > .xfilter-bar'))
      && (mode === 'closed' || a.querySelector('.xfilter-act'));
    if (a.dataset.xfilterSign === sign && painted) return;
    a.dataset.xfilterSign = sign;
    a.dataset.xfilter = mode;
    a.querySelectorAll(':scope > .xfilter-bar, .xfilter-act, .xfilter-card').forEach(x => x.remove());
    if (!rec) return;
    if (mode !== 'closed') {
      if (!rec.ad) for (const [c, { d, title }] of Object.entries(CARDS)) {
        const so_far = sum ? ` (this account: ${sum.yellow} yellow, ${sum.green} green)` : '';
        addIcon(a, 'xfilter-card xfilter-' + c, (card === c ? 'Take back this card' : title) + so_far, d, card === c, () => giveCard(c, rec, ctx, why));
      }
      addIcon(a, 'xfilter-act', marked ? 'Remove bot mark' : 'Mark as bot', ROBOT, marked, () => marked ? unmark(rec) : mark(rec, ctx, why));
    }
    if (mode === 'none') return;
    const bar = document.createElement('div');
    bar.className = 'xfilter-bar';
    const text = document.createElement('span');
    text.textContent = `@${rec.author.handle} · ${why}`;
    bar.append(text);
    if (marked) bar.append(button('Unmark bot', () => unmark(rec)));
    else bar.append(button('Mark bot', () => mark(rec, ctx, why)), why === rules.YELLOW
      ? button('Take back card', () => giveCard('yellow', rec, ctx, why))
      : rules.listed(state.always, rec.author, state)
        ? button('Unhide account', () => choose('never', rec, ctx, why))
        : button('Never hide', () => choose('never', rec, ctx, why)));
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
      if (settings) learn(rec);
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
    const ctx = context();
    choose('always', rec, ctx, verdicts.get(ctx + ':' + rec.id)?.why);
  }, true);

  window.addEventListener('message', e => {
    if (e.source !== window || e.origin !== location.origin || e.data?.xfilter !== 'store') return;
    const d = e.data;
    const lists = { bots: new Set(d.bots), never: new Set(d.never), always: new Set(d.always) };
    const changed = LISTS.flatMap(l => [
      ...[...state[l]].filter(h => !lists[l].has(h)), ...[...lists[l]].filter(h => !state[l].has(h)),
    ]);
    // Accounts whose cards now add up to something else are judged again.
    const before = state.cards;
    state.cards = new Map(d.cards.flatMap(c => [...(c.id ? [[c.id, c]] : []), ['@' + c.handle, c]]));
    for (const k of new Set([...before.keys(), ...state.cards.keys()])) {
      const was = before.get(k), is = state.cards.get(k);
      if (was?.standing !== is?.standing) changed.push((is || was).handle, ...((is || was).id ? [(is || was).id] : []));
    }
    const old = state.given;
    state.given = new Map(d.given);
    forgetPosts([...new Set([...old.keys(), ...state.given.keys()])].filter(id => old.get(id) !== state.given.get(id)));
    const oldIds = changed.map(h => state.ids.get(h));
    settings = d.settings;
    Object.assign(state, lists);
    state.imported = new Set(d.imported);
    state.ids = new Map(d.ids);
    state.names = new Map(d.ids.map(([h, id]) => [id, h]));
    for (const h of d.answerers) state.answerers.add(h);
    for (const r of d.stories || []) addStory(r);
    forget(changed, ...changed, ...oldIds, ...changed.map(h => state.ids.get(h)));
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
