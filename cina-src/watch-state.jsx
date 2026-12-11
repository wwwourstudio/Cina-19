// watch-state.jsx — Global mutable session: auth, watchlist, continue-watching,
// notifications, comments, bids, premiere RSVPs, royalty claims.
// Premium state lives in watch-ads.jsx (usePremium/setPremium there).

const { useState: usSe, useEffect: ueSe } = React;

// ─── Pub/sub for session bumps ────────────────────────────────────────
const _sessSubs = new Set();
function bumpSession() {
  // SESSION is a stable singleton, so consumers can't diff it by identity.
  // A version counter gives memos something real to depend on.
  if (window.SESSION) window.SESSION.v = (window.SESSION.v || 0) + 1;
  _sessSubs.forEach(fn => fn(Date.now()));
}

function useSession() {
  const [, setT] = usSe(0);
  ueSe(() => {
    _sessSubs.add(setT);
    return () => _sessSubs.delete(setT);
  }, []);
  return window.SESSION;
}

// ─── localStorage keys ───────────────────────────────────────────────
const SK = {
  signedIn:   "cina:signed-in",
  email:      "cina:email",
  handle:     "cina:handle",
  watchlist:  "cina:watchlist",
  continued:  "cina:continued",
  ratings:    "cina:ratings",
  comments:   "cina:comments",
  notifsRead: "cina:notifs-read",
  rsvps:      "cina:rsvps",
  bids:       "cina:bids",
  followed:   "cina:followed",
  tips:       "cina:tips",
  payouts:    "cina:claimed-payouts",
};

function _ls(k, init) {
  try { const s = localStorage.getItem(k); return s ? JSON.parse(s) : init; } catch { return init; }
}
function _save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
function _t(opts) { if (window.toast) window.toast(opts); }
function _money(n) { return window.fmtUSD ? window.fmtUSD(n) : "$" + Math.round(n); }

function _watchSid() {
  try {
    let s = localStorage.getItem("cina:client-session-id");
    if (!s || !/^[a-zA-Z0-9_-]{8,64}$/.test(s)) {
      s = "cs_" + Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
      localStorage.setItem("cina:client-session-id", s);
    }
    return s;
  } catch { return "cs_watch_guest"; }
}
let _watchSyncTimer = null;
function _syncWatchToServer() {
  if (_watchSyncTimer) clearTimeout(_watchSyncTimer);
  _watchSyncTimer = setTimeout(() => {
    try {
      const headers = { "Content-Type": "application/json", "x-cina-session": _watchSid() };
      if (window.__cinaAuthToken) headers["x-cina-auth-token"] = window.__cinaAuthToken;
      const body = JSON.stringify({
        watchlist: SESSION.watchlist,
        continued: SESSION.continued,
        ratings: SESSION.ratings,
        rsvps: SESSION.rsvps,
        followed: SESSION.followed,
        comments: SESSION.comments,
        bids: SESSION.bids,
        payouts: SESSION.payouts,
      });
      const req = window.CinaCloudAuth?.authFetch
        ? window.CinaCloudAuth.authFetch("/api/watch/state", { method: "PUT", headers, body })
        : fetch("/api/watch/state", { method: "PUT", headers, body });
      req.catch(() => {});
    } catch {}
  }, 450);
}
async function _hydrateWatchFromServer() {
  try {
    const headers = { "x-cina-session": _watchSid() };
    if (window.__cinaAuthToken) headers["x-cina-auth-token"] = window.__cinaAuthToken;
    const res = window.CinaCloudAuth?.authFetch
      ? await window.CinaCloudAuth.authFetch("/api/watch/state", { headers })
      : await fetch("/api/watch/state", { headers });
    if (!res.ok) return;
    const data = await res.json().catch(() => ({}));
    const st = data && data.state;
    if (!st || typeof st !== "object") return;
    let changed = false;
    if (Array.isArray(st.watchlist) && st.watchlist.length) {
      SESSION.watchlist = st.watchlist;
      _save(SK.watchlist, SESSION.watchlist);
      changed = true;
    }
    if (Array.isArray(st.continued) && st.continued.length) {
      SESSION.continued = st.continued;
      _save(SK.continued, SESSION.continued);
      changed = true;
    }
    if (st.ratings && typeof st.ratings === "object" && Object.keys(st.ratings).length) {
      SESSION.ratings = { ...SESSION.ratings, ...st.ratings };
      _save(SK.ratings, SESSION.ratings);
      changed = true;
    }
    if (Array.isArray(st.followed) && st.followed.length) {
      SESSION.followed = st.followed;
      _save(SK.followed, SESSION.followed);
      changed = true;
    }
    if (Array.isArray(st.rsvps) && st.rsvps.length) {
      SESSION.rsvps = st.rsvps;
      _save(SK.rsvps, SESSION.rsvps);
      changed = true;
    }
    if (changed) bumpSession();
  } catch {}
}

// ─── Build initial SESSION on load ────────────────────────────────────
const SESSION = {
  v: 0,
  // Identity is owned by the shared Cina ID (cina-identity.jsx). Read the
  // canonical signed-in/handle/email from CINA so Watch agrees with every
  // other surface; fall back to legacy localStorage if CINA isn't present.
  signedIn:  window.CINA ? window.CINA.signedIn : _ls(SK.signedIn, false),
  email:     window.CINA ? window.CINA.email    : _ls(SK.email, ""),
  handle:    window.CINA ? window.CINA.handle   : _ls(SK.handle, ""),
  watchlist: _ls(SK.watchlist, (window.USER?.watchlist || []).slice()),
  continued: (() => {
    const defaults = [
      { filmId: "ll", ep: 4, t: 1700, dur: 2640, at: Date.now() - 1000*60*60*3 },
      { filmId: "marauder", ep: 2, t: 1450, dur: 3240, at: Date.now() - 1000*60*60*26 },
      { filmId: "frequency", t: 2200, dur: 5880, at: Date.now() - 1000*60*60*72 },
      { filmId: "drift", t: 7440, dur: 7440, at: Date.now() - 1000*60*60*96 },
      { filmId: "carrion", t: 2940, dur: 5520, at: Date.now() - 1000*60*60*48 },
      { filmId: "thefence", t: 5400, dur: 7320, at: Date.now() - 1000*60*60*110 },
      { filmId: "swallows", t: 8040, dur: 8040, at: Date.now() - 1000*60*60*140 },
    ];
    const saved = _ls(SK.continued, null);
    if (!Array.isArray(saved) || saved.length === 0) return defaults;
    const isLegacySeed = saved.length === 3
      && saved.some(x => x.filmId === "ll" && x.t === 1700)
      && saved.some(x => x.filmId === "marauder" && x.t === 1450)
      && saved.some(x => x.filmId === "frequency" && x.t === 2200);
    return isLegacySeed ? defaults : saved;
  })(),
  ratings:   _ls(SK.ratings, {}),
  comments:  _ls(SK.comments, {
    ll: [
      { id: "c1", author: "marlen.eth",  when: Date.now()-1000*60*22,    body: "The seventh frame moment broke me. Voss is operating on another plane.", likes: 142 },
      { id: "c2", author: "io.cina.eth", when: Date.now()-1000*60*60*3,  body: "If you're not catching the radio cues in episode 3 you're missing half the story.", likes: 88 },
      { id: "c3", author: "kira_yuen",   when: Date.now()-1000*60*60*9,  body: "Episode 5 better not be the last one without Nadya speaking. Five episodes of silence is doing things to me.", likes: 31 },
    ],
  }),
  notifsRead: _ls(SK.notifsRead, []),
  rsvps:      _ls(SK.rsvps, []),
  bids:       _ls(SK.bids, {}),
  followed:   _ls(SK.followed, (window.USER?.followingCreators || []).slice()),
  tips:       _ls(SK.tips, []),
  payouts:    _ls(SK.payouts, []),
};

// ─── Auth ─────────────────────────────────────────────────────────────
function signIn({ email, handle, method }) {
  SESSION.signedIn = true;
  SESSION.email = email || SESSION.email;
  SESSION.handle = handle || SESSION.handle || (email ? email.split("@")[0] : "you");
  _save(SK.signedIn, true); _save(SK.email, SESSION.email); _save(SK.handle, SESSION.handle);
  // Propagate to the shared Cina ID so every surface sees the sign-in.
  if (window.cinaSync) window.cinaSync({ signedIn: true, handle: SESSION.handle, email: SESSION.email });
  bumpSession();
  _t({ title: "WELCOME", text: `Signed in${method ? " · " + method : ""}`, kind: "good" });
}
function signOut() {
  SESSION.signedIn = false;
  _save(SK.signedIn, false);
  if (window.cinaSync) window.cinaSync({ signedIn: false });
  bumpSession();
  _t({ title: "SIGNED OUT", text: "See you on the next drop", kind: "info" });
}

// ─── Watchlist ────────────────────────────────────────────────────────
function isOnWatchlist(filmId) { return Array.isArray(SESSION.watchlist) && SESSION.watchlist.includes(filmId); }
function toggleWatchlist(filmId) {
  if (!filmId) return;
  const list = Array.isArray(SESSION.watchlist) ? SESSION.watchlist : [];
  const on = list.includes(filmId);
  SESSION.watchlist = on ? list.filter(x => x !== filmId) : [filmId, ...list];
  _save(SK.watchlist, SESSION.watchlist);
  _syncWatchToServer();
  bumpSession();
  try { window.dispatchEvent(new Event("cina:watchlist-changed")); } catch {}
  const film = (window.CATALOG || []).find(f => f.id === filmId);
  _t({ title: on ? "REMOVED" : "SAVED TO WATCHLIST", text: on ? `${film?.title || "Title"} removed from your watchlist` : `${film?.title || "Title"} added to your watchlist`, kind: on ? "info" : "good" });
}

// ─── Continue watching ────────────────────────────────────────────────
function getProgress(filmId, ep) {
  if (ep !== undefined) return SESSION.continued.find(c => c.filmId === filmId && c.ep === ep);
  return SESSION.continued.find(c => c.filmId === filmId);
}
function getWatchHistory(filmId) {
  return (SESSION.continued || []).filter(c => c.filmId === filmId);
}
function recordWatchActivity(filmId, tSec, durSec, ep) {
  if (!filmId) return;
  const dur = Math.max(1, Math.round(Number(durSec) || 5400));
  const t = Math.max(0, Math.min(dur, Math.round(Number(tSec) || 0)));
  const nextEntry = {
    filmId,
    ...(ep !== undefined ? { ep } : {}),
    t,
    dur,
    at: Date.now(),
  };
  const rest = (SESSION.continued || []).filter(c => c.filmId !== filmId || (ep !== undefined && c.ep !== ep));
  SESSION.continued = [nextEntry, ...rest];
  _save(SK.continued, SESSION.continued);
  _syncWatchToServer();
  bumpSession();
}

// ─── Notifications ────────────────────────────────────────────────────
function _alertId(a) { return `${a.kind}:${a.text.slice(0,30)}`; }
function unreadNotifs() {
  const all = (window.USER?.alerts || []);
  return all.filter(a => !SESSION.notifsRead.includes(_alertId(a))).length;
}
function markAllNotifsRead() {
  const ids = (window.USER?.alerts || []).map(_alertId);
  SESSION.notifsRead = Array.from(new Set([...SESSION.notifsRead, ...ids]));
  _save(SK.notifsRead, SESSION.notifsRead);
  bumpSession();
}
function markNotifRead(a) {
  const id = _alertId(a);
  if (!SESSION.notifsRead.includes(id)) {
    SESSION.notifsRead = [...SESSION.notifsRead, id];
    _save(SK.notifsRead, SESSION.notifsRead);
    bumpSession();
  }
}
function isNotifRead(a) { return SESSION.notifsRead.includes(_alertId(a)); }

// ─── Ratings + comments ──────────────────────────────────────────────
function setRating(filmId, n) {
  if (!filmId) return;
  const clamped = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
  const next = { ...SESSION.ratings };
  if (clamped === 0) {
    delete next[filmId];
  } else {
    next[filmId] = clamped;
  }
  SESSION.ratings = next;
  _save(SK.ratings, SESSION.ratings);
  _syncWatchToServer();
  bumpSession();
  if (clamped > 0) {
    const film = (window.CATALOG || []).find(f => f.id === filmId);
    _t({ title: "RATED", text: `${film?.title ? film.title + " · " : ""}${clamped}/5 ★`, kind: "good" });
  }
}
function getRating(filmId) { return SESSION.ratings[filmId] || 0; }
function postComment(filmId, body) {
  if (!SESSION.signedIn) { openSignIn(); return; }
  if (!body.trim()) return;
  const next = { ...SESSION.comments };
  const arr = next[filmId] ? [...next[filmId]] : [];
  arr.unshift({ id: "u" + Date.now(), author: SESSION.handle || "you", when: Date.now(), body: body.trim(), likes: 0, mine: true });
  next[filmId] = arr;
  SESSION.comments = next;
  _save(SK.comments, SESSION.comments);
  _syncWatchToServer();
  bumpSession();
}
function likeComment(filmId, commentId) {
  const arr = (SESSION.comments[filmId] || []).map(c => c.id === commentId ? { ...c, likes: c.likes + (c._liked ? -1 : 1), _liked: !c._liked } : c);
  SESSION.comments = { ...SESSION.comments, [filmId]: arr };
  _save(SK.comments, SESSION.comments);
  _syncWatchToServer();
  bumpSession();
}
function getComments(filmId) { return SESSION.comments[filmId] || []; }

// ─── Bids ─────────────────────────────────────────────────────────────
function placeBid(auctionId, usd) {
  if (!SESSION.signedIn) { openSignIn(); return false; }
  SESSION.bids = { ...SESSION.bids, [auctionId]: Math.max(SESSION.bids[auctionId] || 0, usd) };
  _save(SK.bids, SESSION.bids);
  _syncWatchToServer();
  bumpSession();
  _t({ title: "BID PLACED", text: `${_money(usd)} · You're now top bidder`, kind: "good" });
  return true;
}

// ─── Follow / tip creator ─────────────────────────────────────────────
function isFollowing(creatorId) { return SESSION.followed.includes(creatorId); }
function toggleFollow(creatorId) {
  if (!SESSION.signedIn) { openSignIn(); return; }
  const on = isFollowing(creatorId);
  SESSION.followed = on ? SESSION.followed.filter(x => x !== creatorId) : [...SESSION.followed, creatorId];
  _save(SK.followed, SESSION.followed);
  _syncWatchToServer();
  bumpSession();
  _t({ title: on ? "UNFOLLOWED" : "FOLLOWING", text: on ? "" : "We'll alert you on new drops", kind: on ? "info" : "good" });
}
function recordTip(creatorId, amount) {
  if (!SESSION.signedIn) { openSignIn(); return; }
  SESSION.tips = [...SESSION.tips, { creatorId, amount, at: Date.now() }];
  _save(SK.tips, SESSION.tips);
  if (window.USER) window.USER.walletUSD = Math.max(0, (window.USER.walletUSD || 0) - amount);
  _syncWatchToServer();
  bumpSession();
  _t({ title: "TIP SENT", text: `${_money(amount)} to creator`, kind: "good" });
}

// ─── Royalty payouts ──────────────────────────────────────────────────
function claimPayout(bucket, amount) {
  if (SESSION.payouts.includes(bucket)) {
    _t({ title: "ALREADY CLAIMED", text: "This payout is already in your wallet", kind: "info" });
    return;
  }
  SESSION.payouts = [...SESSION.payouts, bucket];
  _save(SK.payouts, SESSION.payouts);
  if (window.USER) window.USER.walletUSD = (window.USER.walletUSD || 0) + amount;
  _syncWatchToServer();
  bumpSession();
  _t({ title: "CLAIMED", text: `+${_money(amount)} into wallet`, kind: "good" });
}

// ─── Modal openers (registered by the host) ──────────────────────────
let _signInOpener = null;
function registerSignInOpener(fn) { _signInOpener = fn; }
function openSignIn(opts) { if (_signInOpener) _signInOpener(opts || {}); else _t({title:"SIGN IN", text:"Sign-in not available yet."}); }

let _tipOpener = null;
function registerTipOpener(fn) { _tipOpener = fn; }
function openTipModal(creator) { if (_tipOpener) _tipOpener(creator); }

let _buyCryptoOpener = null;
function registerBuyCryptoOpener(fn) { _buyCryptoOpener = fn; }
function openBuyCrypto(opts) { if (_buyCryptoOpener) _buyCryptoOpener(opts || {}); else window.navigate?.("/wallet/buy"); }

let _claimOpener = null;
function registerClaimOpener(fn) { _claimOpener = fn; }
function openClaim(opts) { if (_claimOpener) _claimOpener(opts || {}); }

let _bidOpener = null;
function registerBidOpener(fn) { _bidOpener = fn; }
function openBidModal(auction) { if (_bidOpener) _bidOpener(auction); }

let _partyOpener = null;
function registerPartyOpener(fn) { _partyOpener = fn; }
function openCreateParty(film) { if (_partyOpener) _partyOpener(film); }

// Hydrate watch session in background once runtime loads
if (typeof window !== "undefined") {
  setTimeout(() => { _hydrateWatchFromServer(); }, 250);
  window.addEventListener("cina:cloud-auth", () => { _hydrateWatchFromServer(); });
}

// Expose globally
Object.assign(window, { SESSION, useSession, bumpSession, signIn, signOut, isOnWatchlist, toggleWatchlist, getProgress, getWatchHistory, recordWatchActivity, unreadNotifs, markAllNotifsRead, markNotifRead, isNotifRead, setRating, getRating, postComment, likeComment, getComments, placeBid, isFollowing, toggleFollow, recordTip, claimPayout, openSignIn, registerSignInOpener, openTipModal, registerTipOpener, openBuyCrypto, registerBuyCryptoOpener, openClaim, registerClaimOpener, openBidModal, registerBidOpener, openCreateParty, registerPartyOpener });
