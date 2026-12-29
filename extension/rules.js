// Decides whether a post or reply gets collapsed. Pure functions: no page access, so they can be tested alone.
// Thresholds come from 477 labelled posts and 371 replies recorded on 2026-12-29.
globalThis.XfilterRules = (() => {
  const YELLOW = 'you gave this a yellow card';
  const plain = t => (t || '').replace(/https?:\/\/\S+/g, '').replace(/^(\s*@\w+)+/, '').trim();
  const length = t => [...plain(t)].length;

  // Verified, 1,000+ followers, and following about as many accounts as follow back.
  function followBack(a) {
    if (!a.blue || !(a.followers >= 1000)) return false;
    const ratio = a.following / a.followers;
    return ratio >= 0.7 && ratio <= 1.4;
  }

  // Chinese character pairs plus longer words and numbers, used to spot the same story reworded.
  function fingerprint(text) {
    const t = plain(text).toLowerCase();
    const out = new Set((t.match(/[a-z0-9.$%]+/g) || []).filter(w => w.length > 3 || /^\d+$/.test(w)));
    const han = t.match(/[\u4e00-\u9fff]/g) || [];
    for (let i = 1; i < han.length; i++) out.add(han[i - 1] + han[i]);
    return out;
  }
  function similarity(a, b) {
    const [s, l] = a.size < b.size ? [a, b] : [b, a];
    if (s.size < 8) return 0;
    let n = 0;
    for (const x of s) if (l.has(x)) n++;
    return n / s.size;
  }

  // Share of commenters the poster answered. Needs 5+ commenters to count.
  function answersEveryone(posterHandle, rootId, replies) {
    const answered = new Set(replies.filter(r => r.author.handle === posterHandle).map(r => r.reply_to_id));
    const top = replies.filter(r => r.author.handle !== posterHandle && r.reply_to_id === rootId);
    return top.length >= 5 && top.filter(r => answered.has(r.id)).length / top.length >= 0.8;
  }

  // Finds an account in one of the user's lists. X's permanent id wins over the name: a renamed account
  // is still found, and a new person who took an old name is not. Returns the listed name, or null.
  function listed(set, author, state) {
    const h = author.handle.toLowerCase(), id = author.id;
    if (id) {
      const old = state.names.get(id);
      if (old && set.has(old)) return old;
    }
    if (!set.has(h)) return null;
    const known = state.ids.get(h);
    return known && id && known !== id ? null : h;
  }

  // What the user's yellow and green cards add up to for this account, or undefined.
  function cardsOf(author, state) {
    const c = state.cards?.get(author.id) || state.cards?.get('@' + author.handle.toLowerCase());
    return c && !(c.id && author.id && c.id !== author.id) ? c : undefined;
  }

  // Returns a short reason to collapse, or null to leave alone.
  // cards: Map(id or '@name' -> { yellow, green, seen, standing })
  // given: Map(post id -> 'yellow' or 'green')
  // state: { given, cards, ids:Map(name->id), names:Map(id->name), imported:Set, bots:Set, never:Set, always:Set, answerers:Set, stories:[{id, handle, followers, print}] }
  function judge(rec, kind, state) {
    const a = rec.author, h = a.handle.toLowerCase();
    const bot = listed(state.bots, a, state); // a red card given by hand, or imported
    if (bot && !state.imported.has(bot)) return 'you gave this account a red card';
    if (listed(state.always, a, state)) return 'you hid this account';
    if (state.given?.get(rec.id) === 'yellow') return YELLOW; // only this post, whoever wrote it
    if (listed(state.never, a, state)) return null;
    const cards = cardsOf(a, state);
    if (cards?.standing === 'trusted') return null;
    if (cards?.standing === 'red' && a.i_follow === false) return `red card: ${cards.yellow} yellow in ${cards.seen} posts`;
    if (bot && a.i_follow === false) return 'on a list you imported'; // someone else's list never hides who you follow
    if (rec.source !== 'react' || rec.ad) return null;
    if (a.i_follow) return null;
    if (followBack(a)) return `follows ${a.following.toLocaleString('en')} / followed by ${a.followers.toLocaleString('en')}`;
    if (state.answerers.has(h)) return 'replies to almost everyone';
    if (kind === 'reply') return length(rec.text) < 30 ? 'short reply' : null;
    if (length(rec.text) < 80 && !/\d/.test(plain(rec.text))) return 'short, no specifics';
    const print = fingerprint(rec.text);
    // Stories are in the order they were seen. Only an earlier one counts, so two copies can't hide each other.
    const self = state.stories.findIndex(s => s.id === rec.id);
    const earlier = self < 0 ? state.stories : state.stories.slice(0, self);
    const same = earlier.find(s => s.handle !== h && similarity(s.print, print) >= 0.5 &&
      s.followers * 10 > a.followers); // a source 10x bigger may repeat a story
    return same ? `same story as @${same.handle}` : null;
  }

  return { plain, followBack, fingerprint, similarity, answersEveryone, listed, cardsOf, judge, YELLOW };
})();
