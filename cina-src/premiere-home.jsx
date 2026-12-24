// premiere-home.jsx — Watch Screening Room Home.
// Full-bleed Tonight's Programme stage with interactive 4-film selector strip,
// zero-radius discovery filter bar, live cinema rooms bento, and curated rails.

function pmHomePicks() {
  const notes = window.PROGRAMMER_NOTES || {};
  return (window.CATALOG || []).filter(f => notes[f.id]).sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 4)
    .map(f => ({ id: f.id, film: f, note: notes[f.id].split(/(?<=[.!?])\s/)[0] }));
}

function PmHomeHero() {
  const picks = umPm(pmHomePicks, []);
  const [i, setI] = usPm(0);
  const [paused, setPaused] = usPm(false);
  const [trailerFilm, setTrailerFilm] = usPm(null);

  uePm(() => {
    if (paused || trailerFilm || picks.length < 2) return;
    const t = setTimeout(() => setI(x => (x + 1) % picks.length), 8000);
    return () => clearTimeout(t);
  }, [i, paused, trailerFilm, picks.length]);

  const { film, note } = picks[i] || {};
  if (!film) return null;
  const isSeries = film.kind === "series";
  const play = isSeries ? "Start Season" : film.free ? "Watch Free" : `Watch · $${film.rent}`;
  const who = (window.PROGRAMMER && window.PROGRAMMER.name) || "Ada Beresford";

  return (
    <section className="pm-hero pm-hero--home" data-cina-hero onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      {trailerFilm && typeof TrailerModal === "function" && <TrailerModal film={trailerFilm} onClose={() => setTrailerFilm(null)}/>}
      {picks.map((p, k) => (
        <div key={p.id} className={"pm-hero__img" + (k === i ? " is-on" : "")} style={{ opacity: k === i ? 1 : 0 }}>
          <FrameThumb kind={p.film.thumb} usePhoto/>
        </div>
      ))}
      <div className="pm-hero__scrim"></div>
      <div className="pm-hero__body">
        <div className="pm-wrap">
          <div className="pm-hero__grid">
            <div className="pm-hero__main" key={film.id}>
              <span className="pm-k" style={{ color: "var(--c-ink-2)" }}>
                <b>Tonight's Programme · 0{i + 1} / 0{picks.length}</b>
              </span>
              <h1 className="pm-xl">{film.title}</h1>
              <div className="pm-hero__meta">
                <span>{pmCreatorName(film)}</span>
                <span>{(film.genre || [])[0]}</span>
                <span>{isSeries ? `Season ${film.season} · ${film.totalEpisodes} EP` : film.runtime}</span>
                <span style={{ color: "var(--c-amber)" }}>★ {film.rating}</span>
              </div>
              <p className="pm-lede">{film.logline}</p>
              <div className="pm-actions">
                <button className="pm-btn pm-btn--primary" onClick={() => pmGo(pmDest(film))}>
                  <Icon name="play" size={13}/>{play}
                </button>
                {typeof TrailerModal === "function" && (
                  <button className="pm-btn pm-btn--glass" onClick={() => setTrailerFilm(film)}>
                    <Icon name="film" size={14}/>Trailer
                  </button>
                )}
                <PmWatchlistBtn film={film} glass/>
                {window.openCreateParty && (
                  <button className="pm-btn pm-btn--glass pm-btn--icon" title="Watch together in a synced room" aria-label="Start a watch party" onClick={() => openCreateParty(film)}>
                    <Icon name="users" size={15}/>
                  </button>
                )}
              </div>
              <div className="pm-hero__note" key={film.id + "-n"} style={{ animation: "pmRise .55s .08s ease both" }}>
                <p className="pm-note">“{note}”<cite>{who} · Lead Programmer</cite></p>
              </div>
            </div>

            <div className="pm-prog-strip" role="tablist" aria-label="Tonight's 4 featured films">
              <div className="pm-prog-strip__head">
                <span>On the Marquee</span>
                <span style={{ color: "var(--c-ink-4)" }}>01 — 0{picks.length}</span>
              </div>
              {picks.map((p, k) => {
                const active = k === i;
                return (
                  <button
                    key={p.id}
                    role="tab"
                    aria-selected={active}
                    className="pm-prog-item"
                    data-on={active ? "1" : "0"}
                    data-paused={active && paused ? "1" : "0"}
                    onClick={() => setI(k)}
                    onDoubleClick={() => pmGo(pmDest(p.film))}
                  >
                    <span className="pm-k" style={{ color: active ? "var(--c-amber)" : "var(--c-ink-4)" }}>
                      0{k + 1}
                    </span>
                    <span className="pm-prog-item__thumb">
                      <FrameThumb kind={p.film.thumb} usePhoto/>
                    </span>
                    <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0, textAlign: "left" }}>
                      <span style={{ fontSize: "0.86rem", fontWeight: active ? 600 : 500, color: active ? "var(--c-ink)" : "var(--c-ink-2)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {p.film.title}
                      </span>
                      <span style={{ fontFamily: "var(--f-mono)", fontSize: "0.64rem", letterSpacing: ".08em", color: "var(--c-ink-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {pmCreatorName(p.film)} · {p.film.kind === "series" ? `S${p.film.season}` : p.film.runtime}
                      </span>
                    </span>
                    <span className="pm-prog-item__bar"><span/></span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const PM_UPCOMING_SLATE = [
  {
    id: "up-stillwater",
    title: "Stillwater Echo",
    director: "Elias Voss",
    studio: "Darkroom",
    genre: "Noir Thriller",
    releaseDate: "2026-12-04",
    format: "Feature · 1h 54m",
    thumb: "noir-f",
    color: tkc("cat-3"),
    logline: "An acoustic archivist uncovers a 1978 tape reel recorded inside an abandoned hydro-station beneath Oslo.",
  },
  {
    id: "up-orbital",
    title: "Orbital Nine",
    director: "Lin Hara",
    studio: "Atlas",
    genre: "Sci-Fi",
    releaseDate: "2026-12-18",
    format: "Series · 6 EP",
    thumb: "sci-ship",
    color: tkc("cat-6"),
    logline: "Nine relay technicians maintain an ice-ring beacon whose optical telemetry begins arriving twelve minutes early.",
  },
  {
    id: "up-redmesa",
    title: "Red Mesa",
    director: "Yara Kim",
    studio: "Plains",
    genre: "Western",
    releaseDate: "2027-01-09",
    format: "Feature · 2h 08m",
    thumb: "west-canyon",
    color: tkc("amber-d"),
    logline: "Two estranged sisters ride south to reclaim their surveyor father’s ledger before the winter thaw seals the pass.",
  },
  {
    id: "up-magnetic",
    title: "Magnetic South",
    director: "Tao Reng",
    studio: "Tape",
    genre: "Synth Noir",
    releaseDate: "2027-01-23",
    format: "Feature · 1h 42m",
    thumb: "sci-neon",
    color: tkc("cat-2"),
    logline: "A late-night cassette restorer traces a bootleg broadcast across rain-slicked harbor highways.",
  },
  {
    id: "up-wintertable",
    title: "Winter Table",
    director: "Mira Sten",
    studio: "Kitchen",
    genre: "Drama",
    releaseDate: "2027-02-06",
    format: "Feature · 1h 49m",
    thumb: "window-rain",
    color: tkc("cat-5"),
    logline: "Over one snowbound weekend in Gothenburg, four neighbors cook through a cellar of unlabeled preserves.",
  },
  {
    id: "up-emberline",
    title: "Emberline",
    director: "Soren Vail",
    studio: "Darkroom",
    genre: "Thriller",
    releaseDate: "2027-02-20",
    format: "Limited · 4 EP",
    thumb: "alley-night",
    color: tkc("blood"),
    logline: "When a coastal timber town goes dark, an insurance photographer documents every frame before dawn.",
  },
];

function pmTitleCase(str) {
  const s = String(str || "").trim();
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

function pmResolveStudio(film, studios, creators) {
  const parts = String(film?.creator || "").split("·");
  if (parts.length > 1 && parts[1].trim()) return parts[1].trim();
  const house = (studios || []).find(s => (s.members || []).includes(film?.creatorId));
  if (house && house.name) return pmTitleCase(house.name);
  const creator = (creators || []).find(c => c.id === film?.creatorId);
  if (creator && creator.theme) return pmTitleCase(creator.theme);
  return "Independent";
}

function pmFormatFutureDate(iso) {
  try {
    const dt = new Date(iso + "T12:00:00");
    return dt.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" }).toUpperCase();
  } catch {
    return iso;
  }
}

function pmDaysUntil(iso) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const target = new Date(iso + "T00:00:00").getTime();
  return Math.max(1, Math.ceil((target - today) / 86400000));
}

function pmFormatWatchedAgo(ts) {
  if (!ts) return "Recently";
  const diffMin = Math.max(1, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 2) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function PmExpandableTrailerModal({ film, studioLabel, onClose }) {
  const DUR = 102; // 1:42 preview reel
  const [playing, setPlaying] = usPm(true);
  const [sec, setSec] = usPm(0);
  const [muted, setMuted] = usPm(true);
  const [theater, setTheater] = usPm(false);

  uePm(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose && onClose();
      else if (e.key === " ") {
        const tag = (e.target && e.target.tagName) || "";
        if (!/INPUT|TEXTAREA|BUTTON/.test(tag)) { e.preventDefault(); setPlaying(p => !p); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  uePm(() => {
    if (!playing) return;
    const h = setInterval(() => {
      setSec(s => (s + 1 > DUR ? 0 : s + 1));
    }, 1000);
    return () => clearInterval(h);
  }, [playing]);

  if (!film) return null;

  const fmtTime = (n) => {
    const m = Math.floor(n / 60);
    const r = Math.floor(n % 60);
    return `${m}:${String(r).padStart(2, "0")}`;
  };

  const director = pmCreatorName(film);
  const progNote = window.PROGRAMMER_NOTES && window.PROGRAMMER_NOTES[film.id];
  const rawCast = (window.getCastForFilm && window.getCastForFilm(film.id)) || [];
  const castList = rawCast.length > 0
    ? rawCast.map(entry => (entry && entry.actor ? entry : { actor: entry, role: null })).filter(x => x.actor)
    : (window.CAST || []).slice(0, 4).map(actor => ({
        actor,
        role: (actor.roles || []).find(r => r.filmId === film.id) || (actor.roles || [])[0] || null,
      }));
  const isSeries = film.kind === "series";
  const ctaLabel = isSeries ? "Open Series" : film.free ? "Watch Free" : `Watch · $${film.rent || "4.99"}`;
  const mediaSrc = film.trailerUrl || film.videoUrl || (typeof film.video === "string" ? film.video : null);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Trailer preview for ${film.title}`}
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 920,
        background: "rgba(5,5,7,0.88)",
        backdropFilter: "blur(14px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: theater ? "1.5vh 2vw" : "3vh 4vw",
        overflowY: "auto",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: theater ? "min(96vw, 1280px)" : "min(92vw, 920px)",
          maxHeight: "94vh",
          overflowY: "auto",
          background: "var(--c-panel)",
          border: "1px solid var(--c-line-2)",
          borderRadius: "2px",
          boxShadow: "0 36px 90px rgba(0,0,0,0.85)",
          transition: "max-width 0.25s cubic-bezier(.16,1,.3,1)",
        }}
      >
        {/* Top bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "1rem",
            padding: "0.75rem 1.15rem",
            borderBottom: "1px solid var(--c-line)",
            background: "var(--c-panel-2)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", minWidth: 0 }}>
            <span className="pm-k" style={{ color: "var(--c-amber)", flexShrink: 0 }}>
              <b>Expandable Trailer</b>
            </span>
            <span className="pm-k" style={{ color: "var(--c-ink-4)" }}>/</span>
            <span style={{
              fontFamily: "var(--f-sans)",
              fontSize: "var(--fs-body)",
              fontWeight: 600,
              color: "var(--c-ink)",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}>
              {film.title}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexShrink: 0 }}>
            <button
              type="button"
              className="pm-btn pm-btn--sm"
              onClick={() => setTheater(v => !v)}
              aria-pressed={theater}
              title={theater ? "Restore compact modal size" : "Expand trailer player"}
            >
              {theater ? "Compact view" : "Expand player"}
            </button>
            <button
              type="button"
              className="pm-btn pm-btn--sm"
              onClick={onClose}
              aria-label="Close trailer modal"
            >
              × Close
            </button>
          </div>
        </div>

        {/* Playable Trailer Viewport */}
        <div
          style={{
            position: "relative",
            width: "100%",
            aspectRatio: theater ? "21 / 9" : "16 / 9",
            background: film.color || "#070709",
            overflow: "hidden",
            borderBottom: "1px solid var(--c-line)",
            transition: "aspect-ratio 0.25s ease",
          }}
        >
          {mediaSrc ? (
            <video
              src={mediaSrc}
              autoPlay={playing}
              muted={muted}
              loop
              playsInline
              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
            />
          ) : (
            <div
              onClick={() => setPlaying(p => !p)}
              style={{
                position: "absolute",
                inset: 0,
                cursor: "pointer",
                transform: playing ? `scale(${1.02 + (sec % 20) * 0.002})` : "scale(1)",
                transition: "transform 1.1s linear",
              }}
            >
              <FrameThumb kind={film.thumb} usePhoto/>
            </div>
          )}

          {/* Atmospheric scrim */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              background: "linear-gradient(180deg, rgba(6,6,8,0.45) 0%, rgba(6,6,8,0.08) 42%, rgba(6,6,8,0.88) 100%)",
            }}
          />

          {/* Top left live telemetry */}
          <div style={{
            position: "absolute",
            top: "0.85rem",
            left: "1rem",
            right: "1rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            pointerEvents: "none",
          }}>
            <span className="t-mono" style={{
              fontSize: "0.64rem",
              letterSpacing: "0.14em",
              color: playing ? "var(--c-amber)" : "var(--c-ink-3)",
              background: "rgba(8,8,10,0.78)",
              border: "1px solid rgba(255,255,255,0.16)",
              padding: "0.22rem 0.55rem",
              borderRadius: "2px",
            }}>
              {playing ? "PREVIEW PLAYING" : "PAUSED"}
            </span>
            <span className="t-mono t-num" style={{
              fontSize: "0.64rem",
              letterSpacing: "0.12em",
              color: "var(--c-ink-2)",
              background: "rgba(8,8,10,0.78)",
              border: "1px solid rgba(255,255,255,0.16)",
              padding: "0.22rem 0.55rem",
              borderRadius: "2px",
            }}>
              {fmtTime(sec)} / {fmtTime(DUR)}
            </span>
          </div>

          {/* Bottom player transport & scrubber */}
          <div style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            padding: "0.85rem 1.1rem 0.9rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.55rem",
          }}>
            <input
              type="range"
              min={0}
              max={DUR}
              value={sec}
              onChange={(e) => setSec(parseInt(e.target.value, 10) || 0)}
              aria-label="Scrub trailer timeline"
              style={{ width: "100%", accentColor: tkc("amber"), cursor: "pointer", margin: 0 }}
            />
            <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
              <button
                type="button"
                className="pm-btn pm-btn--sm pm-btn--primary"
                onClick={() => setPlaying(p => !p)}
              >
                <Icon name={playing ? "pause" : "play"} size={11}/>
                {playing ? "Pause Trailer" : "Play Trailer"}
              </button>
              <button
                type="button"
                className="pm-btn pm-btn--sm pm-btn--glass"
                onClick={() => setMuted(m => !m)}
              >
                {muted ? "Unmute" : "Mute"}
              </button>
              <span style={{ flex: 1 }}/>
              <button
                type="button"
                className="pm-btn pm-btn--sm pm-btn--glass"
                onClick={() => pmGo(pmDest(film))}
              >
                {ctaLabel} →
              </button>
            </div>
          </div>
        </div>

        {/* Content body: Full Logline + Cast List */}
        <div style={{ padding: "1.45rem 1.4rem 1.6rem", display: "grid", gridTemplateColumns: "minmax(0, 1.35fr) minmax(0, 1fr)", gap: "1.6rem" }}>
          {/* Left column: Title, Metadata, Full Logline & Actions */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem", minWidth: 0 }}>
            <div>
              <div className="pm-k" style={{ color: "var(--c-amber)", marginBottom: "0.35rem" }}>
                {[director, studioLabel || film.creator, film.year].filter(Boolean).join(" · ")}
              </div>
              <h2 style={{
                margin: 0,
                fontFamily: "var(--f-display)",
                fontStyle: "italic",
                fontSize: "clamp(1.65rem, min(2.5vw, 32.5px), 2.3rem)",
                fontWeight: 500,
                lineHeight: 1.05,
                letterSpacing: "-0.02em",
                color: "var(--c-ink)",
              }}>
                {film.title}
              </h2>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem 0.9rem", fontFamily: "var(--f-mono)", fontSize: "var(--fs-label)", color: "var(--c-ink-3)", letterSpacing: ".08em", textTransform: "uppercase" }}>
              {(film.genre || []).slice(0, 3).map(g => <span key={g}>{g}</span>)}
              <span>·</span>
              <span>{isSeries ? `Season ${film.season} · ${film.totalEpisodes} EP` : (film.runtime || "Feature")}</span>
              {film.rating && <><span>·</span><span style={{ color: "var(--c-amber)" }}>★ {film.rating}</span></>}
            </div>

            <div>
              <div className="pm-k" style={{ color: "var(--c-ink-4)", marginBottom: "0.35rem" }}>Full Logline</div>
              <p style={{ margin: 0, fontSize: "0.96rem", lineHeight: 1.62, color: "var(--c-ink-2)", textWrap: "pretty" }}>
                {film.logline || "An original independent work screening exclusively on Cina."}
              </p>
              {progNote && (
                <p style={{ margin: "0.75rem 0 0", paddingTop: "0.65rem", borderTop: "1px solid var(--c-line)", fontFamily: "var(--f-display)", fontStyle: "italic", fontSize: "0.95rem", lineHeight: 1.5, color: "var(--c-ink-3)" }}>
                  “{progNote}”
                </p>
              )}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.6rem", paddingTop: "0.4rem" }}>
              <button
                type="button"
                className="pm-btn pm-btn--primary"
                onClick={() => pmGo(pmDest(film))}
              >
                <Icon name="play" size={13}/>{ctaLabel}
              </button>
              <PmWatchlistBtn film={film}/>
              {window.openCreateParty && (
                <button
                  type="button"
                  className="pm-btn"
                  onClick={() => { onClose && onClose(); openCreateParty(film); }}
                >
                  <Icon name="users" size={14}/>Watch Party
                </button>
              )}
            </div>
          </div>

          {/* Right column: Full Cast List */}
          <div style={{
            display: "flex",
            flexDirection: "column",
            gap: "0.65rem",
            paddingLeft: "1.2rem",
            borderLeft: "1px solid var(--c-line)",
            minWidth: 0,
          }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "0.5rem" }}>
              <span className="pm-k" style={{ color: "var(--c-ink)" }}>
                <b>Principal Cast</b>
              </span>
              <span className="pm-k t-num" style={{ color: "var(--c-ink-4)" }}>
                {castList.length} credited
              </span>
            </div>

            {castList.length === 0 ? (
              <div style={{ fontSize: "var(--fs-body)", color: "var(--c-ink-3)", padding: "0.75rem 0" }}>
                Ensemble credits available in the film dossier.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.55rem" }}>
                {castList.map(({ actor, role }, idx) => {
                  const credit = role || (actor.roles || []).find(r => r.filmId === film.id) || null;
                  const roleLabel = window.cinaFormatRole
                    ? window.cinaFormatRole(credit, actor)
                    : (typeof credit === "string" ? credit : credit?.as)
                      || (typeof actor.role === "string" ? actor.role : actor.role?.as)
                      || actor.archetype
                      || (credit?.lead ? "Lead Performer" : "Featured Performer");
                  return (
                    <button
                      key={actor.id || actor.name || idx}
                      type="button"
                      onClick={() => { onClose && onClose(); pmGo(`/cast/${actor.id}`); }}
                      style={{
                        all: "unset",
                        boxSizing: "border-box",
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        gap: "0.75rem",
                        padding: "0.45rem 0.55rem",
                        background: "var(--c-bg)",
                        border: "1px solid var(--c-line)",
                        borderRadius: "2px",
                        cursor: "pointer",
                        transition: "border-color 0.15s ease",
                      }}
                    >
                      <div style={{ width: 38, height: 38, borderRadius: "2px", overflow: "hidden", background: "var(--c-panel-2)", flexShrink: 0 }}>
                        {actor.photo ? (
                          <img src={actor.photo} alt={actor.name} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}/>
                        ) : window.CastPortrait ? (
                          <CastPortrait actor={actor} size={38}/>
                        ) : null}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: "var(--fs-body)", fontWeight: 600, color: "var(--c-ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {String(actor.name || "Cina Performer")}
                        </div>
                        <div className="pm-k" style={{ color: "var(--c-ink-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {String(roleLabel)}
                        </div>
                      </div>
                      <span style={{ color: "var(--c-amber)", fontSize: "0.85rem", flexShrink: 0 }}>→</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
window.ExpandableTrailerModal = PmExpandableTrailerModal;

function PmFeaturedCinemaIndex({ catalog, studios, creators }) {
  usePmState();
  const [query, setQuery] = usPm("");
  const [formatFilter, setFormatFilter] = usPm("all"); // all | film | series | branched
  const [studioFilter, setStudioFilter] = usPm("all");
  const [selectedGenres, setSelectedGenres] = usPm([]);
  const [filtersOpen, setFiltersOpen] = usPm(false);
  const [expanded, setExpanded] = usPm(false);
  const [trailerItem, setTrailerItem] = usPm(null);

  const enriched = umPm(() => {
    return (catalog || []).map(f => {
      const director = pmCreatorName(f);
      const studio = pmResolveStudio(f, studios, creators);
      const searchBlob = [
        f.title,
        director,
        f.creator,
        studio,
        ...(f.genre || []),
        ...(f.moods || []),
        ...(f.tags || []),
        f.logline,
        f.year,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return { film: f, director, studio, searchBlob };
    });
  }, [catalog, studios, creators]);

  const studioOptions = umPm(() => {
    const counts = {};
    enriched.forEach(item => {
      counts[item.studio] = (counts[item.studio] || 0) + 1;
    });
    return ["all", ...Object.keys(counts).sort((a, b) => counts[b] - counts[a])];
  }, [enriched]);

  const genreOptions = umPm(() => {
    const counts = {};
    enriched.forEach(item => {
      const seen = new Set();
      (item.film.genre || []).forEach(g => {
        if (!g || seen.has(g)) return;
        seen.add(g);
        counts[g] = (counts[g] || 0) + 1;
      });
    });
    return Object.keys(counts)
      .sort((a, b) => counts[b] - counts[a] || a.localeCompare(b))
      .map(genre => ({ genre, count: counts[genre] }));
  }, [enriched]);

  const primaryGenres = umPm(() => {
    const preferred = ["Drama", "Sci-Fi", "Thriller", "Noir"];
    const available = new Set(genreOptions.map(g => g.genre));
    const list = preferred.filter(g => available.has(g));
    if (list.length < 4) {
      genreOptions.forEach(g => {
        if (list.length < 4 && !list.includes(g.genre)) list.push(g.genre);
      });
    }
    return list;
  }, [genreOptions]);

  const toggleGenre = (genre) => {
    setSelectedGenres(prev =>
      prev.includes(genre) ? prev.filter(g => g !== genre) : [...prev, genre]
    );
  };

  const clearAll = () => {
    setQuery("");
    setFormatFilter("all");
    setStudioFilter("all");
    setSelectedGenres([]);
  };

  const trimmedQuery = query.trim().toLowerCase();
  const matched = umPm(() => {
    const tokens = trimmedQuery.split(/\s+/).filter(Boolean);
    return enriched.filter(item => {
      if (formatFilter === "film" && item.film.kind === "series") return false;
      if (formatFilter === "series" && item.film.kind !== "series") return false;
      if (formatFilter === "branched" && !(item.film.branched || (window.BRANCH_FILMS && window.BRANCH_FILMS[item.film.id]))) return false;
      if (studioFilter !== "all" && item.studio !== studioFilter) return false;
      if (selectedGenres.length > 0) {
        const genres = item.film.genre || [];
        if (!selectedGenres.some(g => genres.includes(g))) return false;
      }
      if (!tokens.length) return true;
      return tokens.every(tok => item.searchBlob.includes(tok));
    });
  }, [enriched, trimmedQuery, formatFilter, studioFilter, selectedGenres]);

  const hasFilter = Boolean(trimmedQuery || formatFilter !== "all" || studioFilter !== "all" || selectedGenres.length > 0);
  const visible = hasFilter || expanded ? matched : matched.slice(0, 10);
  const activeExtraCount = (studioFilter !== "all" ? 1 : 0) + selectedGenres.length;

  return (
    <PmSection
      id="featured-cinema"
      title="Featured Cinema"
      note={
        hasFilter
          ? `${matched.length} of ${enriched.length} titles matched`
          : `${enriched.length} works in the archive`
      }
      link={hasFilter ? "Reset filters" : expanded ? "Show fewer" : matched.length > 10 ? `View all ${matched.length}` : undefined}
      onLink={() => {
        if (hasFilter) clearAll();
        else setExpanded(e => !e);
      }}
    >
      {/* Compact Single-Row Editorial Filter Bar + Inline Search */}
      <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem", marginBottom: "1.5rem" }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem 1.25rem",
            borderBottom: "1px solid var(--c-line)",
            paddingBottom: "0.2rem",
          }}
        >
          {/* Left: Clean hairline format + top genre tabs */}
          <div
            role="tablist"
            aria-label="Filter Featured Cinema"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.15rem",
              overflowX: "auto",
              scrollbarWidth: "none",
              minWidth: 0,
              flex: "1 1 auto",
            }}
          >
            {[
              ["all", "All"],
              ["film", "Films"],
              ["series", "Series"],
              ["branched", "Branched"],
            ].map(([val, label]) => {
              const active = formatFilter === val && selectedGenres.length === 0 && studioFilter === "all";
              const selected = formatFilter === val && (val !== "all" || (selectedGenres.length === 0 && studioFilter === "all"));
              return (
                <button
                  key={val}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className="pm-chip"
                  data-on={active || (val !== "all" && formatFilter === val) ? "1" : "0"}
                  onClick={() => {
                    if (val === "all") clearAll();
                    else setFormatFilter(val);
                  }}
                >
                  {label}
                </button>
              );
            })}

            <span className="pm-sep" aria-hidden="true"/>

            <button
              type="button"
              className="pm-chip"
              aria-expanded={filtersOpen}
              data-on={filtersOpen || activeExtraCount > 0 ? "1" : "0"}
              onClick={() => setFiltersOpen(o => !o)}
              style={{ color: activeExtraCount > 0 ? "var(--c-amber)" : "var(--c-ink-3)" }}
            >
              <span>Filters{activeExtraCount > 0 ? ` (${activeExtraCount})` : ""}</span>
              <Icon name={filtersOpen ? "chev-u" : "chev-d"} size={12}/>
            </button>
          </div>

          {/* Right: Compact architectural search field */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              width: "min(100%, 18rem)",
              padding: "0.35rem 0",
              borderBottom: query ? "1px solid var(--c-amber)" : "1px solid transparent",
              color: "var(--c-ink-3)",
              flexShrink: 0,
            }}
          >
            <Icon name="search" size={14}/>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title or director…"
              aria-label="Search Featured Cinema"
              style={{
                all: "unset",
                flex: 1,
                minWidth: 0,
                fontFamily: "var(--f-sans)",
                fontSize: "0.86rem",
                color: "var(--c-ink)",
              }}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                style={{
                  all: "unset",
                  cursor: "pointer",
                  color: "var(--c-ink-3)",
                  fontSize: "0.85rem",
                  padding: "0 0.25rem",
                }}
              >
                ×
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Studio & Extended Genre Tray — closed by default */}
        {filtersOpen && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.5fr)",
              gap: "1rem 2rem",
              padding: "1rem 1.15rem",
              background: "var(--c-panel)",
              border: "1px solid var(--c-line)",
              borderRadius: "2px",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "0.55rem" }}>
              <span className="pm-k" style={{ color: "var(--c-ink-3)" }}>Production Houses</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem" }}>
                {studioOptions.map(st => {
                  const active = studioFilter === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStudioFilter(st)}
                      style={{
                        padding: "0.32rem 0.65rem",
                        background: active ? "rgba(var(--accent-rgb), 0.14)" : "transparent",
                        border: `1px solid ${active ? "var(--c-amber)" : "var(--c-line-2)"}`,
                        borderRadius: "2px",
                        color: active ? "var(--c-amber)" : "var(--c-ink-2)",
                        fontFamily: "var(--f-sans)",
                        fontSize: "0.78rem",
                        cursor: "pointer",
                      }}
                    >
                      {st === "all" ? "All Houses" : st}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "0.55rem" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}>
                <span className="pm-k" style={{ color: "var(--c-ink-3)" }}>All Genres</span>
                {selectedGenres.length > 0 && (
                  <button
                    type="button"
                    className="pm-link"
                    style={{ fontSize: "0.74rem", color: "var(--c-amber)" }}
                    onClick={() => setSelectedGenres([])}
                  >
                    Clear ({selectedGenres.length})
                  </button>
                )}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem" }}>
                {genreOptions.map(({ genre, count }) => {
                  const active = selectedGenres.includes(genre);
                  return (
                    <button
                      key={genre}
                      type="button"
                      onClick={() => toggleGenre(genre)}
                      style={{
                        padding: "0.32rem 0.65rem",
                        background: active ? "rgba(var(--accent-rgb), 0.14)" : "transparent",
                        border: `1px solid ${active ? "var(--c-amber)" : "var(--c-line-2)"}`,
                        borderRadius: "2px",
                        color: active ? "var(--c-amber)" : "var(--c-ink-2)",
                        fontFamily: "var(--f-sans)",
                        fontSize: "0.78rem",
                        cursor: "pointer",
                      }}
                    >
                      {genre} <span style={{ color: "var(--c-ink-4)", marginLeft: 4 }}>{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Clean Theatrical Poster Grid */}
      {visible.length === 0 ? (
        <PmEmpty
          title="No matching films in the archive."
          body="Try clearing your search or broadening your genre and house selection."
        >
          <button type="button" className="pm-btn" onClick={clearAll}>
            Reset filters
          </button>
        </PmEmpty>
      ) : (
        <div className="pm-grid">
          {visible.map(({ film, studio }) => (
            <PmPoster
              key={film.id}
              film={film}
              studioLabel={studio}
              onClick={() => setTrailerItem({ film, studio })}
            />
          ))}
        </div>
      )}

      {trailerItem && (
        <PmExpandableTrailerModal
          film={trailerItem.film}
          studioLabel={trailerItem.studio}
          onClose={() => setTrailerItem(null)}
        />
      )}
    </PmSection>
  );
}

function PmWatchlistSection({ catalog, studios, creators }) {
  useSession && useSession();
  usePmState();
  const [trailerItem, setTrailerItem] = usPm(null);
  const [, setTick] = usPm(0);

  uePm(() => {
    const h = () => setTick(n => n + 1);
    window.addEventListener("cina:watchlist-changed", h);
    window.addEventListener("storage", h);
    return () => {
      window.removeEventListener("cina:watchlist-changed", h);
      window.removeEventListener("storage", h);
    };
  }, []);

  const savedIds = (window.SESSION && Array.isArray(window.SESSION.watchlist)) ? window.SESSION.watchlist : [];
  const savedItems = umPm(() => {
    return savedIds
      .map(id => (catalog || []).find(f => f.id === id))
      .filter(Boolean)
      .map(film => ({
        film,
        studio: pmResolveStudio(film, studios, creators),
      }));
  }, [savedIds.join(","), catalog, studios, creators]);

  return (
    <PmSection
      id="watchlist-section"
      title="Your Watchlist"
      note={
        savedItems.length > 0
          ? `${savedItems.length} saved ${savedItems.length === 1 ? "title" : "titles"}`
          : "Personal screening queue"
      }
      link={savedItems.length > 0 ? "Manage List" : undefined}
      onLink={() => pmGo("/watchlist")}
    >
      {savedItems.length === 0 ? (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem 1.5rem",
            padding: "1.1rem 1.25rem",
            background: "var(--c-panel)",
            border: "1px solid var(--c-line)",
            borderRadius: "2px",
          }}
        >
          <span style={{ fontSize: "var(--fs-body)", color: "var(--c-ink-2)" }}>
            Hover any film above and tap the heart to save it to your personal screening queue.
          </span>
          <button
            type="button"
            className="pm-btn pm-btn--sm"
            onClick={() => pmScrollTo && pmScrollTo("featured-cinema")}
          >
            Browse Archive
          </button>
        </div>
      ) : (
        <div className="pm-grid">
          {savedItems.map(({ film, studio }) => (
            <PmPoster
              key={"home-wl-" + film.id}
              film={film}
              studioLabel={studio}
              onClick={() => setTrailerItem({ film, studio })}
            />
          ))}
        </div>
      )}

      {trailerItem && (
        <PmExpandableTrailerModal
          film={trailerItem.film}
          studioLabel={trailerItem.studio}
          onClose={() => setTrailerItem(null)}
        />
      )}
    </PmSection>
  );
}

function PmUpcomingPremieres({ catalog, studios, creators }) {
  usePmState();

  const premieres = umPm(() => {
    const nowMs = Date.now();
    const list = [...PM_UPCOMING_SLATE];
    const seen = new Set(list.map(x => x.title.toLowerCase()));

    (studios || []).forEach(st => {
      (st.upcoming || []).forEach(u => {
        const dtMs = new Date(u.date + "T12:00:00").getTime();
        if (!Number.isFinite(dtMs) || dtMs <= nowMs) return;
        if (seen.has(String(u.title || "").toLowerCase())) return;
        seen.add(String(u.title || "").toLowerCase());
        const cr = (creators || []).find(c => c.id === u.creatorId);
        list.push({
          id: "st-" + st.id + "-" + u.id,
          title: u.title,
          director: cr ? cr.name : st.name,
          studio: pmTitleCase(st.name),
          genre: u.kind === "series" ? "Series" : "Feature Film",
          releaseDate: u.date,
          format: u.kind === "series" ? "Upcoming Series" : "Upcoming Feature",
          thumb: st.bgImage || "darkroom-wide",
          color: st.color || tkc("panel-2"),
          logline: st.tagline || "Scheduled studio premiere on Cina.",
        });
      });
    });

    (catalog || []).forEach(f => {
      const iso = f.releaseDate || (f.nextDrop ? f.nextDrop.slice(0, 10) : null);
      if (!iso) return;
      const dtMs = new Date(iso + "T12:00:00").getTime();
      if (!Number.isFinite(dtMs) || dtMs <= nowMs) return;
      if (seen.has(String(f.title || "").toLowerCase())) return;
      seen.add(String(f.title || "").toLowerCase());
      list.push({
        id: "cat-" + f.id,
        title: f.title,
        director: pmCreatorName(f),
        studio: pmResolveStudio(f, studios, creators),
        genre: (f.genre || [])[0] || "Cinema",
        releaseDate: iso,
        format: f.kind === "series" ? `Series · S${f.season}` : f.runtime,
        thumb: f.thumb,
        color: f.color,
        logline: f.logline,
      });
    });

    return list.sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));
  }, [catalog, studios, creators]);

  return (
    <PmRailSection
      title="Upcoming Premieres"
      note={`${premieres.length} scheduled world premieres`}
      col="still"
      link="Festival Slate"
      onLink={() => pmGo("/festival")}
    >
      {premieres.map(item => {
        const remKey = "premiere:" + item.id;
        const notified = pmHasReminder(remKey);
        const daysLeft = pmDaysUntil(item.releaseDate);
        return (
          <div key={item.id} className="pm-card" style={{ cursor: "default" }}>
            <div className="pm-card__img" style={{ aspectRatio: "16 / 9", background: item.color }}>
              <PmImg kind={item.thumb}/>
              <div className="pm-card__over">
                <span className="pm-card__ot">{item.title}</span>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}>
                <span className="pm-k t-num" style={{ color: "var(--c-amber)" }}>
                  {pmFormatFutureDate(item.releaseDate)} · {daysLeft}d
                </span>
                <button
                  type="button"
                  className="pm-link"
                  style={{ fontSize: "0.76rem", color: notified ? "var(--c-amber)" : "var(--c-ink-2)" }}
                  aria-pressed={notified}
                  onClick={() => pmToggleReminder(remKey, {
                    label: `${item.title} (${item.director})`,
                    date: item.releaseDate,
                    studio: item.studio,
                  })}
                >
                  <Icon name={notified ? "check" : "bell"} size={12}/>
                  <span>{notified ? "Notified" : "Notify"}</span>
                </button>
              </div>
              <span className="pm-card__m">{item.director} · {item.studio} · {item.format}</span>
              <p className="pm-card__s" style={{ margin: 0 }}>{item.logline}</p>
            </div>
          </div>
        );
      })}
    </PmRailSection>
  );
}

class PmSectionGuard extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <section className="pm-sec pm-wrap">
          <div className="pm-panel" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem" }}>
            <span className="pm-k">Section unavailable — continuing archive render.</span>
            <button type="button" className="pm-btn pm-btn--sm" onClick={() => this.setState({ hasError: false })}>Retry</button>
          </div>
        </section>
      );
    }
    return this.props.children;
  }
}

function PmHome() {
  const S = window.SHELVES || [], C = window.CATALOG || [];

  const sh = (id) => S.find(s => s.id === id);
  const films = (id) => (sh(id)?.filmIds || []).map(pmFilm).filter(Boolean);
  const continuing = C.filter(f => pmProgress(f) > 0);
  const top = [...C].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 10);
  const rooms = Object.values(window.BRANCH_FILMS || {}).map(t => ({ t, film: pmFilm(t.filmId) })).filter(x => x.film).sort((a, b) => (b.t.roomSize || 0) - (a.t.roomSize || 0));
  const ed = typeof window.pmNextEdition === "function" ? pmNextEdition() : null;
  const studios = window.STUDIOS || [];
  const creators = window.CREATORS || [];

  const leadRoom = rooms[0];
  const liveViewers = rooms.reduce((acc, r) => acc + (r.t.roomSize || 0), 0);

  return (
    <div className="pm" data-screen-label="Home">
      <PmSectionGuard><PmHomeHero/></PmSectionGuard>

      <div className="pm-over">
        {continuing.length > 0 && (
          <PmSectionGuard>
            <PmRailSection title="Continue watching" note="Pick up right at your frame" col="still" link="My Library" onLink={() => pmGo("/library")}>
              {continuing.map(f => {
                const ep = f.kind === "series" ? f.series.find(e => e.watched > 0 && e.watched < 1) : null;
                return (
                  <PmStill
                    key={f.id}
                    film={f}
                    progress={pmProgress(f)}
                    thumb={ep?.thumb}
                    meta={ep ? `S${f.season} · E${ep.ep} · ${ep.title}` : `${f.runtime} · ${pmCreatorName(f)}`}
                    onClick={() => pmGo(ep ? `/series/${f.id}/ep/${ep.ep}` : `/film/${f.id}`)}
                  />
                );
              })}
            </PmRailSection>
          </PmSectionGuard>
        )}

        <PmSectionGuard><PmFeaturedCinemaIndex catalog={C} studios={studios} creators={creators}/></PmSectionGuard>

        <PmSectionGuard><PmWatchlistSection catalog={C} studios={studios} creators={creators}/></PmSectionGuard>

        <PmSectionGuard>
          <PmRailSection title="Top 10 this week" note="Most watched across independent houses" col="rank">
            {top.map((f, k) => <PmRankCard key={f.id} film={f} n={k + 1}/>)}
          </PmRailSection>
        </PmSectionGuard>

        <PmSectionGuard>
          <PmSection title="Screening Rooms" note="Interactive forks, synced rooms & monthly festival">
            <div className="pm-home-bento">
              <button className="pm-bento-card" onClick={() => pmGo(leadRoom ? `/branches/${leadRoom.t.filmId}` : "/branches")}>
                <div className="pm-bento-card__bg"><FrameThumb kind={leadRoom?.film?.thumb || C[0]?.thumb} usePhoto/></div>
                <div className="pm-bento-card__scrim"/>
                <div className="pm-bento-card__body">
                  <span className="pm-k"><b>Branched Cinema</b> · {liveViewers.toLocaleString()} watching</span>
                  <span className="pm-h2">{leadRoom ? leadRoom.t.title : "Audience-Voted Forks"}</span>
                  <span className="pm-card__m" style={{ whiteSpace: "normal" }}>
                    Vote live when a screening reaches a narrative crossroads.
                  </span>
                </div>
              </button>

              <button className="pm-bento-card" onClick={() => pmGo("/rooms")}>
                <div className="pm-bento-card__bg"><FrameThumb kind={(pmFilm("ll") || C[1] || C[0])?.thumb} usePhoto/></div>
                <div className="pm-bento-card__scrim"/>
                <div className="pm-bento-card__body">
                  <span className="pm-k"><b>Watch Parties</b> · Open lobbies</span>
                  <span className="pm-h2">Watch Together, In Sync</span>
                  <span className="pm-card__m" style={{ whiteSpace: "normal" }}>
                    Host a private screening room or join a live lobby.
                  </span>
                </div>
              </button>

              {ed && (
                <button className="pm-bento-card" onClick={() => pmGo("/festival")}>
                  <div className="pm-bento-card__bg"><FrameThumb kind={(films("new")[0] || C[2] || C[0])?.thumb} usePhoto/></div>
                  <div className="pm-bento-card__scrim"/>
                  <div className="pm-bento-card__body">
                    <span className="pm-k"><b>Edition {String(ed.number).padStart(2, "0")}</b> · {ed.date.toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                    <span className="pm-h2">Cina Film Festival</span>
                    <span className="pm-card__m" style={{ whiteSpace: "normal" }}>
                      Twelve world premieres screened in sequence with director rooms.
                    </span>
                  </div>
                </button>
              )}
            </div>
          </PmSection>
        </PmSectionGuard>

        <PmSectionGuard><PmUpcomingPremieres catalog={C} studios={studios} creators={creators}/></PmSectionGuard>

        {studios.length > 0 && (
          <PmSectionGuard>
            <PmRailSection title="Director-Owned Houses" note="Subscribe directly to independent studios" col="studio" link="All Studios" onLink={() => pmGo("/studios")}>
              {studios.map(s => <PmStudioCard key={s.id} studio={s}/>)}
            </PmRailSection>
          </PmSectionGuard>
        )}
      </div>
    </div>
  );
}

Object.assign(window, { PmHome });
