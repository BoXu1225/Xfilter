// Yellow and green cards the user gives to single posts, and what they add up to for the account.
// Pure functions: no page or storage access, so they can be tested alone.
globalThis.XfilterCards = (() => {
  const RED_AT = 3;    // yellows needed for a red card; each green takes away two
  const TRUST_AT = 3;  // greens needed, beyond the number of yellows, to never hide the account
  const DAYS = 60;     // yellows run out after this; greens don't

  // 'red' (collapse the account), 'trusted' (never hide it) or null.
  function standing({ yellow, green, seen }) {
    if (green - yellow >= TRUST_AT) return 'trusted';
    // Someone who posts a lot isn't sent off for a few bad posts: a third of what was seen must be yellow.
    return yellow - 2 * green >= RED_AT && yellow * 3 >= seen ? 'red' : null;
  }

  // One entry per account with cards: { handle, id, yellow, green, seen, standing, keys, last }
  function tally(all, now = Date.now()) {
    const since = new Date(now - DAYS * 864e5).toISOString();
    const accounts = new Map(), byName = new Map();
    const cards = Object.entries(all).filter(([k, c]) => k.startsWith('c:') && c?.post?.author?.handle)
      .sort(([, a], [, b]) => a.marked_at.localeCompare(b.marked_at));
    for (const [, { post: { author } }] of cards) if (author.id) byName.set(author.handle.toLowerCase(), author.id);
    // X's permanent id if known, else the name.
    const keyOf = a => a.id || byName.get(a.handle.toLowerCase()) || '@' + a.handle.toLowerCase();
    for (const [key, c] of cards) {
      const who = keyOf(c.post.author);
      if (!accounts.has(who)) accounts.set(who, { id: null, yellow: 0, green: 0, posts: new Set(), keys: [] });
      const a = accounts.get(who);
      a.handle = c.post.author.handle.toLowerCase();
      a.id = c.post.author.id || a.id;
      a.last = c;
      a.keys.push(key);
      if (c.card === 'yellow' && c.marked_at <= since) continue;
      a[c.card]++;
      a.posts.add(c.post.id);
    }
    if (accounts.size) for (const [k, r] of Object.entries(all)) {
      if (!k.startsWith('r:') || r.collapsed || r.ad || !(r.seen_at > since) || !r.author?.handle) continue;
      accounts.get(keyOf(r.author))?.posts.add(r.id);
    }
    return [...accounts.values()].map(({ posts, ...a }) => {
      const out = { ...a, seen: posts.size };
      return { ...out, standing: standing(out) };
    });
  }

  return { standing, tally, RED_AT, TRUST_AT };
})();
