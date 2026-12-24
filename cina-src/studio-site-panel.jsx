// studio-site-panel.jsx — Studio Public Site Command Center (Cina.html#site).
// Fully wired to the Page Builder (cina:builder-draft-v2 / cina:studio-pages-v2),
// Blog Notebook (cina:studio-notebook), Merch Store & Settings (cina:studio-store / cina:store-settings),
// and Newsletter + Contact Inbox (cina:site-newsletters / cina:site-newsletter-draft / cina:site-inbox-v1).

const { useState: usSP, useEffect: ueSP, useMemo: umSP } = React;

const SP_PAGES_LS = "cina:studio-pages-v2";
const SP_DRAFT_LS = "cina:builder-draft-v2";
const SP_STORE_LS = "cina:studio-store";
const SP_STORE_CFG_LS = "cina:store-settings";
const SP_NOTEBOOK_LS = "cina:studio-notebook";
const SP_INBOX_LS = "cina:site-inbox-v1";
const SP_NL_SENT_LS = "cina:site-newsletters";
function spCreatorId() {
  try {
    const h = window.location.hash || "";
    const m = h.match(/#\/?(?:build|site)\/([^/?#]+)/i);
    if (m && m[1]) return decodeURIComponent(m[1]);
    return (window.CINA && window.CINA.creatorId) || localStorage.getItem("cina:active-studio") || "voss";
  } catch {
    return "voss";
  }
}

const SP_PALETTES = [
  { id: "darkroom",  name: "Darkroom",        bg: "#0A0A0C", ink: "#F3EFEA", accent: "#E48D3C", mood: "Obsidian & warm amber" },
  { id: "criterion", name: "Criterion",       bg: "#101214", ink: "#F4F5F7", accent: "#D9B46F", mood: "Archival slate & champagne" },
  { id: "paper",     name: "Gallery Paper",   bg: "#F6F3EE", ink: "#171614", accent: "#B8472A", mood: "Alabaster & vermilion" },
  { id: "silver",    name: "Silver Gelatin",  bg: "#0E0E10", ink: "#EDEDEF", accent: "#C4C9D4", mood: "Pure monochrome" },
  { id: "oxblood",   name: "Oxblood Print",   bg: "#12090B", ink: "#F5EAEB", accent: "#DF6A5E", mood: "Safelight noir & crimson" },
  { id: "sage",      name: "Atelier Moss",    bg: "#0D1210", ink: "#EDF2EE", accent: "#8BC198", mood: "Mineral green & bone" },
  { id: "cobalt",    name: "Midnight Cobalt", bg: "#080C18", ink: "#EEF2FA", accent: "#6CA0F6", mood: "Deep marine & sapphire" },
  { id: "bone",      name: "Warm Newsprint",  bg: "#EFECE6", ink: "#191816", accent: "#2B5948", mood: "Broadsheet & forest green" },
  { id: "emerald",   name: "Celluloid Acid",  bg: "#070D0A", ink: "#ECFFF3", accent: "#3ED598", mood: "Nocturne emerald & mint" },
  { id: "plum",      name: "Velvet Giallo",   bg: "#110B14", ink: "#F6EEF9", accent: "#E06C9F", mood: "Technicolor plum & rose" },
];

const SP_FONTS = {
  display:     { label: "Fraunces",            cat: "Serif",   css: "'Fraunces', Georgia, serif",            gf: "Fraunces:ital,opsz,wght@0,9..144,300..900;1,9..144,300..900" },
  playfair:    { label: "Playfair Display",    cat: "Serif",   css: "'Playfair Display', Georgia, serif",    gf: "Playfair+Display:ital,wght@0,400..900;1,400..900" },
  instrument:  { label: "Instrument Serif",    cat: "Serif",   css: "'Instrument Serif', Georgia, serif",    gf: "Instrument+Serif:ital@0;1" },
  cormorant:   { label: "Cormorant Garamond",  cat: "Serif",   css: "'Cormorant Garamond', Georgia, serif",  gf: "Cormorant+Garamond:ital,wght@0,400..700;1,400..700" },
  bodoni:      { label: "Bodoni Moda",         cat: "Serif",   css: "'Bodoni Moda', Georgia, serif",         gf: "Bodoni+Moda:ital,opsz,wght@0,6..96,400..900;1,6..96,400..900" },
  dmserif:     { label: "DM Serif Display",    cat: "Serif",   css: "'DM Serif Display', Georgia, serif",    gf: "DM+Serif+Display:ital@0;1" },
  newsreader:  { label: "Newsreader",          cat: "Serif",   css: "'Newsreader', Georgia, serif",          gf: "Newsreader:ital,opsz,wght@0,6..72,300..700;1,6..72,300..700" },
  spectral:    { label: "Spectral",            cat: "Serif",   css: "'Spectral', Georgia, serif",            gf: "Spectral:ital,wght@0,300;0,400;0,600;1,300;1,400;1,600" },
  crimson:     { label: "Crimson Pro",         cat: "Serif",   css: "'Crimson Pro', Georgia, serif",         gf: "Crimson+Pro:ital,wght@0,300..700;1,300..700" },
  ebgaramond:  { label: "EB Garamond",         cat: "Serif",   css: "'EB Garamond', Georgia, serif",         gf: "EB+Garamond:ital,wght@0,400..800;1,400..800" },
  prata:       { label: "Prata",               cat: "Serif",   css: "'Prata', Georgia, serif",               gf: "Prata" },
  cinzel:      { label: "Cinzel",              cat: "Display", css: "'Cinzel', Georgia, serif",              gf: "Cinzel:wght@400..800" },
  syne:        { label: "Syne",                cat: "Display", css: "'Syne', sans-serif",                    gf: "Syne:wght@400..800" },
  unbounded:   { label: "Unbounded",           cat: "Display", css: "'Unbounded', sans-serif",               gf: "Unbounded:wght@300..800" },
  bricolage:   { label: "Bricolage Grotesque", cat: "Display", css: "'Bricolage Grotesque', sans-serif",     gf: "Bricolage+Grotesque:opsz,wght@12..96,300..800" },
  bebas:       { label: "Bebas Neue",          cat: "Display", css: "'Bebas Neue', sans-serif",              gf: "Bebas+Neue" },
  anton:       { label: "Anton",               cat: "Display", css: "'Anton', sans-serif",                   gf: "Anton" },
  sans:        { label: "Plus Jakarta Sans",   cat: "Sans",    css: "'Plus Jakarta Sans', sans-serif",       gf: "Plus+Jakarta+Sans:ital,wght@0,300..800;1,300..800" },
  plusjakarta: { label: "Plus Jakarta Sans",   cat: "Sans",    css: "'Plus Jakarta Sans', sans-serif",       gf: "Plus+Jakarta+Sans:ital,wght@0,300..800;1,300..800" },
  outfit:      { label: "Outfit",              cat: "Sans",    css: "'Outfit', sans-serif",                  gf: "Outfit:wght@300..800" },
  sora:        { label: "Sora",                cat: "Sans",    css: "'Sora', sans-serif",                    gf: "Sora:wght@300..800" },
  grotesk:     { label: "Space Grotesk",       cat: "Sans",    css: "'Space Grotesk', sans-serif",           gf: "Space+Grotesk:wght@300..700" },
  archivo:     { label: "Archivo",             cat: "Sans",    css: "'Archivo', sans-serif",                 gf: "Archivo:ital,wght@0,300..800;1,300..800" },
  manrope:     { label: "Manrope",             cat: "Sans",    css: "'Manrope', sans-serif",                 gf: "Manrope:wght@300..800" },
  dmsans:      { label: "DM Sans",             cat: "Sans",    css: "'DM Sans', sans-serif",                 gf: "DM+Sans:ital,opsz,wght@0,9..40,300..700;1,9..40,300..700" },
  worksans:    { label: "Work Sans",           cat: "Sans",    css: "'Work Sans', sans-serif",               gf: "Work+Sans:ital,wght@0,300..700;1,300..700" },
  inter:       { label: "Inter",               cat: "Sans",    css: "'Inter', sans-serif",                   gf: "Inter:wght@300..800" },
  mono:        { label: "JetBrains Mono",      cat: "Mono",    css: "'JetBrains Mono', monospace",           gf: "JetBrains+Mono:wght@400;500;700" },
  spacemono:   { label: "Space Mono",          cat: "Mono",    css: "'Space Mono', monospace",               gf: "Space+Mono:ital,wght@0,400;0,700;1,400" },
  ibmmono:     { label: "IBM Plex Mono",       cat: "Mono",    css: "'IBM Plex Mono', monospace",            gf: "IBM+Plex+Mono:wght@400;500;700" },
};

const SP_STARTER_PRESETS = [
  {
    id: "monolith",
    name: "Awwwards Monolith",
    desc: "Syne display, obsidian canvas, editorial grain & full-bleed motion.",
    themePatch: { bg: "#0A0A0C", ink: "#F3EFEA", accent: "#E48D3C", headlineFont: "syne", bodyFont: "manrope", fontScale: 1.05, radius: 0, btnStyle: "solid", btnRadius: 0 },
    header: { preset: "editorial-split", sticky: true, transparent: true },
    footer: { preset: "directory" },
  },
  {
    id: "broadsheet",
    name: "Gallery Broadsheet",
    desc: "Bodoni Moda & Newsreader on archival warm paper with vermilion accents.",
    themePatch: { bg: "#F6F3EE", ink: "#171614", accent: "#B8472A", headlineFont: "bodoni", bodyFont: "newsreader", fontScale: 1.0, radius: 0, btnStyle: "outline", btnRadius: 0 },
    header: { preset: "wordmark-centered", sticky: true, transparent: false },
    footer: { preset: "directory" },
  },
  {
    id: "avant",
    name: "Avant-Garde Noir",
    desc: "Unbounded display with Space Mono indices & slate-champagne contrast.",
    themePatch: { bg: "#101214", ink: "#F4F5F7", accent: "#D9B46F", headlineFont: "unbounded", bodyFont: "spacemono", fontScale: 0.96, radius: 2, btnStyle: "solid", btnRadius: 2 },
    header: { preset: "minimal-sticky", sticky: true, transparent: true },
    footer: { preset: "single-line" },
  },
  {
    id: "darkroom",
    name: "Director's Darkroom",
    desc: "Fraunces italic signature look tailored for narrative cinema & stills.",
    themePatch: { bg: "#0A0A0C", ink: "#F3EFEA", accent: "#E48D3C", headlineFont: "display", bodyFont: "sans", fontScale: 1.0, radius: 2, btnStyle: "solid", btnRadius: 2 },
    header: { preset: "wordmark-right", sticky: true, transparent: true },
    footer: { preset: "stacked-mono" },
  },
];

const SP_DEFAULT_PRODUCTS = [
  {
    id: "m-poster-ll",
    creatorId: spCreatorId(),
    title: "Last Light · Archival Silkscreen",
    price: 42,
    compareAtPrice: 54,
    type: "POSTER",
    badge: "LIMITED",
    status: "active",
    swatch: "#A83B2E",
    desc: "Three-color hand-pulled screenprint on 310gsm Hahnemühle cotton rag, 24×36 in.",
    colors: [{ name: "Oxblood Red", hex: "#A83B2E" }, { name: "Silver Gelatin", hex: "#9E9B95" }],
    variants: ["24×36 in · Unframed", "24×36 in · Oak Frame"],
    subscribable: false,
  },
  {
    id: "m-ost-vinyl",
    creatorId: spCreatorId(),
    title: "Last Light · Original Score 2LP (180g)",
    price: 48,
    compareAtPrice: null,
    type: "VINYL",
    badge: "180G WAX",
    status: "active",
    swatch: "#E48D3C",
    desc: "Gatefold sleeve with production stills & director liner notes. Mastered at 45 RPM.",
    colors: [{ name: "Amber Wax", hex: "#E48D3C" }, { name: "Obsidian", hex: "#1B1B1F" }],
    variants: ["2LP Amber Edition", "2LP Standard Black"],
    subscribable: false,
  },
  {
    id: "m-darkroom-tee",
    creatorId: spCreatorId(),
    title: "Safelight Unit Heavyweight Tee",
    price: 36,
    compareAtPrice: null,
    type: "APPAREL",
    badge: "",
    status: "active",
    swatch: "#2B2D33",
    desc: "290gsm combed heavyweight cotton, garment-dyed charcoal with chest unit stamp.",
    colors: [{ name: "Charcoal", hex: "#2B2D33" }, { name: "Bone", hex: "#E6E0D4" }],
    variants: ["Small", "Medium", "Large", "XL"],
    subscribable: false,
  },
  {
    id: "m-script-book",
    creatorId: spCreatorId(),
    title: "Shooting Script & Annotations Vol. I",
    price: 28,
    compareAtPrice: null,
    type: "BOOK",
    badge: "SIGNED",
    status: "active",
    swatch: "#5E7B8C",
    desc: "212-page Smyth-sewn paperback with camera diagrams, lighting plots, and director margin notes.",
    colors: [{ name: "Slate Cloth", hex: "#5E7B8C" }],
    variants: ["Softcover First Pressing"],
    subscribable: true,
  },
];

const SP_DEFAULT_STORE_SETTINGS = {
  currency: "USD",
  symbol: "$",
  flatShipping: 8,
  freeShippingOver: 75,
  taxRatePct: 8.5,
  promoCode: "SAFELIGHT10",
  promoPct: 10,
  fulfillmentNote: "Archival tubes & mailers · ships worldwide in 3–5 business days",
  allowPrintful: false,
};

const SP_DEFAULT_NOTEBOOK = [
  {
    id: "nb-safelight",
    title: "Why we shoot on safelight",
    dek: "It's not nostalgia. It's that the wait teaches you what the frame is going to become.",
    category: "Cinematography",
    date: "2026-05-22",
    status: "published",
    coverFilmId: "ll",
    blocks: [
      { id: "b1", type: "text", value: "Digital monitors show you the image before you've earned it. Under amber safelight there is a thirty-second pause where the negative sits in developer and the frame exists only as an intention." },
      { id: "b2", type: "quote", value: "The pause between exposure and proof is where the pace of a film is actually decided." },
      { id: "b3", type: "text", value: "On Last Light we limited playback to daily assembly reviews. Every operator stopped chasing instant reassurance and started watching the room instead of the LUT." },
    ],
  },
  {
    id: "nb-casting",
    title: "Continuity & character locks across 81 cuts",
    dek: "How persistent performance references changed blocking on multi-branch cinema.",
    category: "Directing",
    date: "2026-05-14",
    status: "published",
    coverFilmId: "frequency",
    blocks: [
      { id: "b1", type: "text", value: "Traditional continuity tracks props and eyelines. Branched cinema tracks emotional carry-over when a scene forks into four parallel endings." },
      { id: "b2", type: "heading", value: "Locking micro-expressions" },
      { id: "b3", type: "text", value: "By pairing reference sheets with consistent key-light angles, a single turn of the head reads authentically regardless of which branch the audience inhabits." },
    ],
  },
  {
    id: "nb-score",
    title: "Score lessons from Last Light",
    dek: "Notes on writing for the held close-up: three rules we broke and one we kept.",
    category: "Score Notes",
    date: "2026-05-03",
    status: "published",
    coverFilmId: "marauder",
    blocks: [
      { id: "b1", type: "text", value: "Rule one: never score the stare. When a character holds eye contact past four seconds, bowed strings only shrink the tension." },
      { id: "b2", type: "text", value: "Silence is not an empty bar — it is an instrument with its own decay tail." },
    ],
  },
];

const SP_SECTION_TYPES = [
  ["hero-parallax", "Parallax Hero"],
  ["hero", "Editorial Hero"],
  ["hero-split", "Split Hero"],
  ["marquee", "Ticker Ribbon"],
  ["featured", "Featured Film"],
  ["films", "Catalog Grid"],
  ["branched-shelf", "Branched Cinema"],
  ["upcoming", "Schedule / Premieres"],
  ["store", "Merch Storefront"],
  ["blog", "Notebook Feed"],
  ["stats", "Key Metrics"],
  ["press", "Critic Quotes"],
  ["newsletter", "Newsletter Signup"],
  ["contact", "Contact & Inquiry"],
  ["about", "About Statement"],
  ["footer", "Site Footer"],
];

function spInjectFont(keyOrName) {
  if (typeof document === "undefined") return "var(--f-display)";
  const raw = String(keyOrName || "display").trim();
  const preset = SP_FONTS[raw];
  if (preset) {
    const id = "sp-gf-" + raw;
    if (preset.gf && !document.getElementById(id)) {
      const l = document.createElement("link");
      l.id = id;
      l.rel = "stylesheet";
      l.href = "https://fonts.googleapis.com/css2?family=" + preset.gf + "&display=swap";
      document.head.appendChild(l);
    }
    return preset.css;
  }
  const clean = raw.replace(/['"]/g, "").trim();
  if (!clean) return SP_FONTS.display.css;
  const safeId = "sp-gf-" + clean.toLowerCase().replace(/[^a-z0-9]/g, "-");
  if (!document.getElementById(safeId)) {
    const l = document.createElement("link");
    l.id = safeId;
    l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=" + encodeURIComponent(clean).replace(/%20/g, "+") + ":ital,wght@0,400;0,600;0,700;1,400&display=swap";
    document.head.appendChild(l);
  }
  return `'${clean}', Georgia, sans-serif`;
}

function spDefaultSite() {
  const homeSections = [
    { id: "s-hero", type: "hero-parallax", title: "Home", inMenu: false, props: { kicker: "DARKROOM FILMS", title: "Voss Studio", sub: "Six films. One safelight. Long stares.", bgImage: "noir-rain", overlay: 0.58, cta: { label: "Watch the work", href: "#films" } } },
    { id: "s-marquee", type: "marquee", title: "Ticker", inMenu: false, props: { text: "WORK CURRENTLY ON THE WALL · STILL DEVELOPING · DO NOT EXPOSE TO LIGHT", speed: 22 } },
    { id: "s-stats", type: "stats", title: "Metrics", inMenu: false, props: { stats: [{ k: "Films", v: "6" }, { k: "Years", v: "11" }, { k: "Holders", v: "212" }, { k: "Followers", v: "84k" }] } },
    { id: "s-featured", type: "featured", title: "Featured", inMenu: false, props: { filmId: "ll" } },
    { id: "s-films", type: "films", title: "Films", inMenu: true, props: { creatorId: spCreatorId(), layout: "poster", count: 6 } },
    { id: "s-store", type: "store", title: "Store", inMenu: true, props: { headline: "Wear the work", layout: "grid", showPrice: true } },
    { id: "s-upcoming", type: "upcoming", title: "Upcoming", inMenu: true, props: { headline: "What's coming", items: [] } },
    { id: "s-news", type: "blog", title: "Notebook", inMenu: true, props: { headline: "Notebook" } },
    { id: "s-about", type: "about", title: "About", inMenu: false, props: { text: "Soren Voss makes films one frame at a time under safelight." } },
    { id: "s-newsletter", type: "newsletter", title: "Newsletter", inMenu: false, props: { headline: "A frame, once a month.", sub: "No spoilers. No selling. One image and a paragraph." } },
    { id: "s-contact", type: "contact", title: "Contact", inMenu: true, props: { email: "studio@voss.cina", agent: "WME · Sara Lim", formEnabled: true, formHeadline: "Send a note", formSubline: "Reach the studio directly." } },
    { id: "s-footer", type: "footer", title: "Footer", inMenu: false, props: {} },
  ];
  return {
    domain: "voss.cina",
    customDomain: "",
    studioName: "Voss Studio",
    tier: "pro",
    logo: { kind: "wordmark", text: "Voss Studio" },
    theme: {
      bg: "#0A0A0C",
      ink: "#F3EFEA",
      accent: "#E48D3C",
      headlineFont: "display",
      bodyFont: "sans",
      fontScale: 1.0,
      spacing: 1.0,
      radius: 2,
      btnStyle: "solid",
      btnRadius: 2,
      grain: 0.35,
      columnWidth: 1180,
    },
    header: { preset: "wordmark-right", sticky: true, transparent: true },
    footer: { preset: "stacked-mono" },
    seo: { title: "Voss Studio · Films & Editions", description: "Official studio site — streaming releases, limited editions, schedule, and production notes." },
    activePageId: "home",
    pages: [
      { id: "home", title: "Home", slug: "", isHome: true, inMenu: true, seo: { title: "Voss Studio · Official Site", description: "Official studio website, film catalog, merch editions, and screenings." }, sections: homeSections },
      { id: "pg-work", title: "Work", slug: "work", isHome: false, inMenu: true, seo: { title: "Work · Voss Studio", description: "Selected features and interactive releases." }, sections: homeSections.slice(0, 5) },
      { id: "pg-store", title: "Store", slug: "store", isHome: false, inMenu: true, seo: { title: "Store · Merch & Editions", description: "Archival prints, vinyl scores, and studio editions." }, sections: [{ id: "s-sh", type: "hero", title: "Store Hero", props: { kicker: "STUDIO OBJECTS", title: "Editions & Merch", sub: "Numbered pressings and prints." } }, homeSections[5], homeSections[11]] },
      { id: "pg-about", title: "About", slug: "about", isHome: false, inMenu: true, seo: { title: "About · Voss Studio", description: "Studio manifesto and contact." }, sections: [homeSections[8], homeSections[10], homeSections[11]] },
    ],
    sections: homeSections,
  };
}

function spNormalizeSite(raw) {
  const base = spDefaultSite();
  if (!raw || typeof raw !== "object") return base;
  const theme = { ...base.theme, ...(raw.theme || {}) };
  let pages = Array.isArray(raw.pages) && raw.pages.length ? raw.pages : null;
  if (!pages) {
    const secs = Array.isArray(raw.sections) && raw.sections.length ? raw.sections : base.sections;
    pages = [{ id: "home", title: "Home", slug: "", isHome: true, inMenu: true, seo: base.seo, sections: secs }, ...base.pages.slice(1)];
  }
  const activePageId = pages.some(p => p.id === raw.activePageId) ? raw.activePageId : (pages.find(p => p.isHome) || pages[0]).id;
  const active = pages.find(p => p.id === activePageId) || pages[0];
  return { ...base, ...raw, theme, pages, activePageId, sections: active ? active.sections : [] };
}

function spLoadSite() {
  const cid = spCreatorId();
  let publishedDoc = null;
  let draftDoc = null;
  try {
    const pubAll = JSON.parse(localStorage.getItem(SP_PAGES_LS) || "{}");
    if (pubAll && pubAll[cid]) publishedDoc = pubAll[cid];
  } catch {}
  try {
    const drAll = JSON.parse(localStorage.getItem(SP_DRAFT_LS) || "{}");
    if (drAll && drAll[cid]) draftDoc = drAll[cid];
  } catch {}
  const page = spNormalizeSite(draftDoc || publishedDoc);
  return { page, published: !!publishedDoc };
}

function _spPushRemoteSite(cid, bodyObj) {
  try {
    const headers = { "Content-Type": "application/json" };
    if (window.__cinaAuthToken) headers["x-cina-auth-token"] = window.__cinaAuthToken;
    const body = JSON.stringify(bodyObj);
    const req = window.CinaCloudAuth?.authFetch
      ? window.CinaCloudAuth.authFetch(`/api/sites/${encodeURIComponent(cid)}`, { method: "PUT", headers, body })
      : fetch(`/api/sites/${encodeURIComponent(cid)}`, { method: "PUT", headers, body });
    req.catch(() => {});
  } catch {}
}

function spSaveDraft(page) {
  const cid = spCreatorId();
  try {
    const dr = JSON.parse(localStorage.getItem(SP_DRAFT_LS) || "{}");
    dr[cid] = page;
    localStorage.setItem(SP_DRAFT_LS, JSON.stringify(dr));
  } catch {}
  _spPushRemoteSite(cid, { draft: page });
}

function spPublishSite(page) {
  const cid = spCreatorId();
  try {
    const pub = JSON.parse(localStorage.getItem(SP_PAGES_LS) || "{}");
    pub[cid] = page;
    localStorage.setItem(SP_PAGES_LS, JSON.stringify(pub));
    spSaveDraft(page);
  } catch {}
  _spPushRemoteSite(cid, { draft: page, published: page });
}

function spLoadStore() {
  try {
    const raw = localStorage.getItem(SP_STORE_LS);
    if (raw === null) {
      localStorage.setItem(SP_STORE_LS, JSON.stringify(SP_DEFAULT_PRODUCTS));
      return SP_DEFAULT_PRODUCTS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : SP_DEFAULT_PRODUCTS;
  } catch {
    return SP_DEFAULT_PRODUCTS;
  }
}

function spSaveStore(list) {
  try {
    localStorage.setItem(SP_STORE_LS, JSON.stringify(list));
    window.dispatchEvent(new Event("cina:store-changed"));
  } catch {}
}

function spLoadStoreSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(SP_STORE_CFG_LS) || "null");
    if (raw && typeof raw === "object") return { ...SP_DEFAULT_STORE_SETTINGS, ...raw };
  } catch {}
  return { ...SP_DEFAULT_STORE_SETTINGS };
}

function spSaveStoreSettings(cfg) {
  try {
    localStorage.setItem(SP_STORE_CFG_LS, JSON.stringify(cfg));
    window.dispatchEvent(new Event("cina:store-changed"));
  } catch {}
}

function spLoadNotebook() {
  try {
    const raw = localStorage.getItem(SP_NOTEBOOK_LS);
    if (raw === null) {
      localStorage.setItem(SP_NOTEBOOK_LS, JSON.stringify(SP_DEFAULT_NOTEBOOK));
      return SP_DEFAULT_NOTEBOOK;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : SP_DEFAULT_NOTEBOOK;
  } catch {
    return SP_DEFAULT_NOTEBOOK;
  }
}

function spSaveNotebook(list) {
  try {
    localStorage.setItem(SP_NOTEBOOK_LS, JSON.stringify(list));
    window.dispatchEvent(new Event("cina:notebook-changed"));
  } catch {}
}

function spLoadInbox() {
  try {
    const raw = JSON.parse(localStorage.getItem(SP_INBOX_LS) || "null");
    return {
      messages: Array.isArray(raw?.messages) ? raw.messages : [],
      subscribers: Array.isArray(raw?.subscribers) ? raw.subscribers : [],
    };
  } catch {
    return { messages: [], subscribers: [] };
  }
}

function spSaveInbox(inbox) {
  try {
    localStorage.setItem(SP_INBOX_LS, JSON.stringify(inbox));
    window.dispatchEvent(new Event("cina:site-inbox"));
  } catch {}
}

function spLoadSentNewsletters() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SP_NL_SENT_LS) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function spLoadNlDraft() {
  try {
    const raw = JSON.parse(localStorage.getItem(SP_NL_DRAFT_LS) || "null");
    if (raw && typeof raw === "object") return { subject: raw.subject || "", preheader: raw.preheader || "", body: raw.body || "" };
  } catch {}
  return {
    subject: "Last Light · Notes from the darkroom",
    preheader: "New archival prints, scoring notes, and early screening dates.",
    body: "A quiet dispatch from Voss Studio.\n\nThis month we pressed a small run of the 180g score vinyl and published a breakdown on how we kept subtle facial continuity across branching timelines.\n\nSee you in the screening room,\nElias Voss",
  };
}

function spContrastRatio(hex1, hex2) {
  const lum = (hex) => {
    const clean = String(hex || "#000000").replace("#", "");
    const full = clean.length === 3 ? clean.split("").map(c => c + c).join("") : clean.padEnd(6, "0").slice(0, 6);
    const n = parseInt(full, 16) || 0;
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const l1 = lum(hex1), l2 = lum(hex2);
  return ((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(1);
}

const SP_CSS = `
.sp-shell {
  position: absolute;
  inset: 0;
  padding-top: 64px;
  overflow-y: auto;
  overflow-x: hidden;
  background: var(--c-bg);
}
.sp-wrap {
  width: 100%;
  max-width: 1380px;
  margin: 0 auto;
  padding: 20px clamp(16px, 3vw, 40px) 104px;
  box-sizing: border-box;
}
.sp-masthead {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  padding: 16px 0 20px;
  border-bottom: 1px solid var(--c-line);
  flex-wrap: wrap;
}
.sp-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  border-bottom: 1px solid var(--c-line);
  margin-bottom: 22px;
  overflow-x: auto;
  scrollbar-width: none;
}
.sp-tabs::-webkit-scrollbar { display: none; }
.sp-tab {
  position: relative;
  padding: 13px 16px;
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  color: var(--c-ink-3);
  font-family: var(--f-mono);
  font-size: 11px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: color .15s ease, border-color .15s ease;
}
.sp-tab:hover { color: var(--c-ink); }
.sp-tab[data-active="1"] {
  color: var(--c-ink);
  border-bottom-color: var(--c-amber);
  font-weight: 600;
}
.sp-grid-2 {
  display: grid;
  grid-template-columns: minmax(0, 57%) minmax(0, 43%);
  gap: 20px;
  align-items: start;
}
.sp-grid-split {
  display: grid;
  grid-template-columns: minmax(0, 35%) minmax(0, 65%);
  gap: 20px;
  align-items: start;
}
.sp-grid-even {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.sp-card {
  background: var(--c-panel);
  border: 1px solid var(--c-line);
  border-radius: 3px;
  padding: clamp(16px, 2vw, 24px);
  min-width: 0;
  box-sizing: border-box;
}
.sp-inp {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  background: var(--c-bg);
  border: 1px solid var(--c-line-2);
  border-radius: 2px;
  padding: 9px 12px;
  color: var(--c-ink);
  font-size: 13.5px;
  font-family: var(--f-sans);
  outline: none;
}
.sp-inp:focus { border-color: var(--c-amber); }
.sp-btn {
  padding: 8px 14px;
  background: transparent;
  border: 1px solid var(--c-line-2);
  border-radius: 2px;
  color: var(--c-ink-2);
  font-family: var(--f-mono);
  font-size: 10.5px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  cursor: pointer;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  text-decoration: none;
  box-sizing: border-box;
}
.sp-btn:hover { border-color: var(--c-ink-2); color: var(--c-ink); }
.sp-btn-primary {
  background: var(--c-amber);
  color: var(--c-on-amber);
  border-color: var(--c-amber);
  font-weight: 700;
}
.sp-btn-primary:hover { filter: brightness(1.06); color: var(--c-on-amber); border-color: var(--c-amber); }
@media (max-width: 980px) {
  .sp-grid-2, .sp-grid-split, .sp-grid-even {
    grid-template-columns: minmax(0, 1fr);
  }
}
`;

const spLabelStyle = {
  fontFamily: "var(--f-mono)",
  fontSize: "10.5px",
  color: "var(--c-ink-4)",
  letterSpacing: "0.15em",
  textTransform: "uppercase",
};

function SpField({ label, right, children }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
        <span style={spLabelStyle}>{label}</span>
        {right}
      </div>
      {children}
    </label>
  );
}

function StudioSitePanel() {
  const initSite = umSP(spLoadSite, []);
  const [page, setPage] = usSP(initSite.page);
  const [published, setPublished] = usSP(initSite.published);
  const [dirty, setDirty] = usSP(false);
  const [tab, setTab] = usSP("overview"); // "overview" | "blog" | "store" | "newsletter" | "design"

  // Data collections synced across Studio & Page Builder
  const [posts, setPosts] = usSP(spLoadNotebook);
  const [products, setProducts] = usSP(spLoadStore);
  const [storeCfg, setStoreCfg] = usSP(spLoadStoreSettings);
  const [inbox, setInbox] = usSP(spLoadInbox);
  const [sentNls, setSentNls] = usSP(spLoadSentNewsletters);
  const [nlDraft, setNlDraft] = usSP(spLoadNlDraft);

  // Overview & AI Architect state
  const [aiPrompt, setAiPrompt] = usSP("");
  const [aiBusy, setAiBusy] = usSP(false);
  const [aiError, setAiError] = usSP("");
  const [aiNotice, setAiNotice] = usSP("");
  const [newPageTitle, setNewPageTitle] = usSP("");
  const [newPageKind, setNewPageKind] = usSP("about");
  const [addSecType, setAddSecType] = usSP("stats");

  // Blog Writer state
  const [postFilter, setPostFilter] = usSP("all");
  const [postQuery, setPostQuery] = usSP("");
  const [activePostId, setActivePostId] = usSP(() => (spLoadNotebook()[0] || {}).id || null);
  const [aiBlogBusy, setAiBlogBusy] = usSP(false);
  const [aiBlogError, setAiBlogError] = usSP("");

  // Store Manager state
  const [storeSubTab, setStoreSubTab] = usSP("catalog"); // "catalog" | "options"
  const [prodQuery, setProdQuery] = usSP("");
  const [prodFilter, setProdFilter] = usSP("all");
  const [activeProdId, setActiveProdId] = usSP(() => (spLoadStore()[0] || {}).id || null);
  const [newVariantText, setNewVariantText] = usSP("");

  // Newsletter & Inbox state
  const [nlSubTab, setNlSubTab] = usSP("compose"); // "compose" | "subscribers" | "inbox"
  const [subEmail, setSubEmail] = usSP("");
  const [subName, setSubName] = usSP("");
  const [subQuery, setSubQuery] = usSP("");
  const [inboxFilter, setInboxFilter] = usSP("all");
  const [aiNlBusy, setAiNlBusy] = usSP(false);
  const [aiNlError, setAiNlError] = usSP("");
  const [nlStatus, setNlStatus] = usSP("");
  const [replyDrafts, setReplyDrafts] = usSP({});

  // Design tab font inputs
  const [customHeadFont, setCustomHeadFont] = usSP("");
  const [customBodyFont, setCustomBodyFont] = usSP("");

  // Listen for AI Site Architect dispatches or external localStorage updates
  ueSP(() => {
    const syncAll = () => {
      setPosts(spLoadNotebook());
      setProducts(spLoadStore());
      setStoreCfg(spLoadStoreSettings());
      setInbox(spLoadInbox());
      setSentNls(spLoadSentNewsletters());
      setNlDraft(spLoadNlDraft());
    };
    const onAiSite = (ev) => {
      const plan = ev?.detail;
      if (!plan) return;
      setPage(prev => {
        const next = typeof structuredClone === "function" ? structuredClone(prev) : JSON.parse(JSON.stringify(prev));
        if (plan.studioName) {
          next.studioName = plan.studioName;
          next.logo = { ...(next.logo || { kind: "wordmark" }), text: plan.studioName };
        }
        if (plan.theme) next.theme = { ...next.theme, ...plan.theme };
        if (plan.header) next.header = { ...next.header, ...plan.header };
        if (plan.footer) next.footer = { ...next.footer, ...plan.footer };
        if (Array.isArray(plan.sections) && plan.sections.length) {
          next.pages = (next.pages || []).map(pg => pg.id === next.activePageId ? { ...pg, sections: plan.sections } : pg);
          next.sections = plan.sections;
        }
        spSaveDraft(next);
        return next;
      });
      setDirty(true);
      syncAll();
    };
    window.addEventListener("cina:store-changed", syncAll);
    window.addEventListener("cina:notebook-changed", syncAll);
    window.addEventListener("cina:site-inbox", syncAll);
    window.addEventListener("cina:newsletter-changed", syncAll);
    window.addEventListener("cina:ai-apply-site", onAiSite);
    (async () => {
      try {
        const cid = spCreatorId();
        const res = await fetch(`/api/sites/${encodeURIComponent(cid)}`);
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        if (data && (data.draft || data.published)) {
          const hasLocalDraft = (() => {
            try { return Boolean(JSON.parse(localStorage.getItem(SP_DRAFT_LS) || "{}")?.[cid]); } catch { return false; }
          })();
          if (!hasLocalDraft) setPage(spNormalizeSite(data.draft || data.published));
          if (data.published) setPublished(true);
        }
      } catch {}
    })();
    return () => {
      window.removeEventListener("cina:store-changed", syncAll);
      window.removeEventListener("cina:notebook-changed", syncAll);
      window.removeEventListener("cina:site-inbox", syncAll);
      window.removeEventListener("cina:newsletter-changed", syncAll);
      window.removeEventListener("cina:ai-apply-site", onAiSite);
    };
  }, []);

  // Load Google fonts when theme fonts change
  ueSP(() => {
    if (page?.theme?.headlineFont) spInjectFont(page.theme.headlineFont);
    if (page?.theme?.bodyFont) spInjectFont(page.theme.bodyFont);
  }, [page?.theme?.headlineFont, page?.theme?.bodyFont]);

  const updateSite = (fn) => {
    setPage(prev => {
      const copy = typeof structuredClone === "function" ? structuredClone(prev) : JSON.parse(JSON.stringify(prev));
      const next = fn(copy);
      const activePg = (next.pages || []).find(p => p.id === next.activePageId) || next.pages?.[0];
      if (activePg) next.sections = activePg.sections || [];
      spSaveDraft(next);
      return next;
    });
    setDirty(true);
  };

  const handlePublish = () => {
    spPublishSite(page);
    setPublished(true);
    setDirty(false);
    if (window.toast) window.toast({ title: "SITE PUBLISHED", text: `${page.domain || "voss.cina"} is live with latest edits.`, kind: "good" });
  };

  const activePage = (page.pages || []).find(p => p.id === page.activePageId) || page.pages?.[0] || { id: "home", title: "Home", sections: page.sections || [] };
  const activeSections = activePage.sections || [];
  const menuItems = activeSections.filter(s => s.inMenu);

  const setActiveSections = (updater) => updateSite(p => {
    p.pages = (p.pages || []).map(pg => pg.id === p.activePageId ? { ...pg, sections: updater(pg.sections || []) } : pg);
    return p;
  });

  // ── AI Site Architect API Call ──────────────────────────────────────────
  const runAiBuildSite = async (overridePrompt) => {
    const prompt = String(overridePrompt || aiPrompt || "").trim();
    if (!prompt) {
      setAiError("Describe the aesthetic, studio focus, typography, and sections you want built.");
      return;
    }
    setAiBusy(true);
    setAiError("");
    setAiNotice("");
    try {
      const res = await fetch("/api/ai/site-builder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, currentSite: page }),
      });
      const respData = await res.json();
      if (!res.ok) throw new Error(respData?.error || `HTTP ${res.status}`);
      const data = respData.plan || respData;

      // Sync blogPosts, storeProducts, newsletterDraft if returned
      if (Array.isArray(data.blogPosts) && data.blogPosts.length) {
        const mapped = data.blogPosts.map((bp, i) => {
          const paras = String(bp.body || bp.dek || "").split(/\n+/).filter(Boolean);
          return {
            id: bp.id || `ai-nb-${Date.now()}-${i}`,
            title: bp.title || "Untitled Note",
            dek: bp.dek || "",
            category: bp.category || "Essay",
            date: bp.date || new Date().toISOString().slice(0, 10),
            status: "published",
            blocks: Array.isArray(bp.blocks) && bp.blocks.length
              ? bp.blocks
              : (paras.length ? paras : [bp.dek || ""]).map((t, k) => ({ id: `b-${i}-${k}`, type: "text", value: String(t) })),
          };
        });
        const nextPosts = [...mapped, ...posts];
        setPosts(nextPosts);
        spSaveNotebook(nextPosts);
        if (mapped[0]) setActivePostId(mapped[0].id);
      }
      if (Array.isArray(data.storeProducts) && data.storeProducts.length) {
        const mappedP = data.storeProducts.map((pr, i) => ({
          id: pr.id || `ai-m-${Date.now()}-${i}`,
          creatorId: spCreatorId(),
          title: pr.title || "Limited Edition",
          price: Number(pr.price) || 40,
          type: (pr.type || "EDITION").toUpperCase(),
          badge: pr.badge || "NEW",
          status: "active",
          swatch: pr.swatch || data.theme?.accent || page.theme?.accent || "#E48D3C",
          desc: pr.desc || "",
          variants: pr.variants || ["Standard Edition"],
        }));
        const nextStore = [...mappedP, ...products];
        setProducts(nextStore);
        spSaveStore(nextStore);
        if (mappedP[0]) setActiveProdId(mappedP[0].id);
      }
      if (data.newsletterDraft && (data.newsletterDraft.subject || data.newsletterDraft.body)) {
        const nd = {
          subject: data.newsletterDraft.subject || nlDraft.subject,
          preheader: data.newsletterDraft.preheader || nlDraft.preheader,
          body: data.newsletterDraft.body || nlDraft.body,
        };
        setNlDraft(nd);
        try { localStorage.setItem(SP_NL_DRAFT_LS, JSON.stringify(nd)); } catch {}
      }

      updateSite(p => {
        if (data.studioName) {
          p.studioName = data.studioName;
          p.logo = { ...(p.logo || { kind: "wordmark" }), text: data.studioName };
        }
        if (data.theme) p.theme = { ...p.theme, ...data.theme };
        if (data.header) p.header = { ...p.header, ...data.header };
        if (data.footer) p.footer = { ...p.footer, ...data.footer };
        if (Array.isArray(data.sections) && data.sections.length) {
          p.pages = (p.pages || []).map(pg => pg.id === p.activePageId ? { ...pg, sections: data.sections } : pg);
        }
        return p;
      });
      setAiNotice(data.summary || `Rebuilt ${page.studioName} (${activePage.title}) with custom typography, palette, and sections.`);
      setAiPrompt("");
    } catch (err) {
      setAiError(err?.message || "Failed to generate site plan.");
    } finally {
      setAiBusy(false);
    }
  };

  // ── Multi-Page Actions ──────────────────────────────────────────────────
  const createPage = () => {
    const title = newPageTitle.trim();
    if (!title) return;
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "page";
    const id = "pg-" + Math.random().toString(36).slice(2, 7);
    const starter = [
      { id: "s-" + Date.now() + "1", type: "hero", title: title, inMenu: false, props: { kicker: newPageKind.toUpperCase(), title, sub: `Curated ${title.toLowerCase()} showcase for ${page.studioName}.` } },
      { id: "s-" + Date.now() + "2", type: newPageKind === "store" ? "store" : newPageKind === "notebook" ? "blog" : newPageKind === "work" ? "films" : "about", title: title, inMenu: false, props: {} },
      { id: "s-" + Date.now() + "3", type: "footer", title: "Footer", inMenu: false, props: {} },
    ];
    updateSite(p => {
      p.pages = [...(p.pages || []), { id, title, slug, isHome: false, inMenu: true, seo: { title: `${title} · ${p.studioName}`, description: "" }, sections: starter }];
      p.activePageId = id;
      return p;
    });
    setNewPageTitle("");
  };

  const deletePage = (id) => {
    updateSite(p => {
      const target = (p.pages || []).find(pg => pg.id === id);
      if (!target || target.isHome || p.pages.length <= 1) return p;
      p.pages = p.pages.filter(pg => pg.id !== id);
      if (p.activePageId === id) p.activePageId = p.pages[0].id;
      return p;
    });
  };

  // ── Blog Writer Handlers ────────────────────────────────────────────────
  const persistPosts = (next) => {
    setPosts(next);
    spSaveNotebook(next);
  };
  const activePost = posts.find(p => p.id === activePostId) || posts[0] || null;
  const filteredPosts = posts.filter(p => {
    if (postFilter !== "all" && p.status !== postFilter) return false;
    if (postQuery.trim()) {
      const q = postQuery.toLowerCase();
      return String(p.title || "").toLowerCase().includes(q) || String(p.dek || "").toLowerCase().includes(q);
    }
    return true;
  });

  const createNewPost = () => {
    const id = "nb-" + Math.random().toString(36).slice(2, 7);
    const np = {
      id,
      title: "Untitled Production Note",
      dek: "A brief deck or opening observation from set.",
      category: "Essay",
      date: new Date().toISOString().slice(0, 10),
      status: "draft",
      blocks: [{ id: "b1", type: "text", value: "" }],
    };
    const next = [np, ...posts];
    persistPosts(next);
    setActivePostId(id);
  };

  const updateActivePost = (patch) => {
    if (!activePost) return;
    persistPosts(posts.map(p => p.id === activePost.id ? { ...p, ...patch } : p));
  };

  const deleteActivePost = () => {
    if (!activePost) return;
    const next = posts.filter(p => p.id !== activePost.id);
    persistPosts(next);
    setActivePostId((next[0] || {}).id || null);
  };

  const draftBlogWithAi = async () => {
    if (!activePost) return;
    setAiBlogBusy(true);
    setAiBlogError("");
    try {
      const res = await fetch("/api/ai/concierge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: `Write a refined, thoughtful, publication-ready 3-paragraph film studio notebook essay for "${page.studioName}" titled "${activePost.title}" (category: ${activePost.category || "Essay"}). Avoid hype or emojis. Return JSON ONLY with keys: "dek" (1 sentence subtitle) and "paragraphs" (array of 3 concise paragraphs).`,
          route: "Studio Blog Writer",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const text = String(data?.reply || data?.text || "");
      const m = text.match(/\{[\s\S]*\}/);
      if (m) {
        const parsed = JSON.parse(m[0]);
        const paras = Array.isArray(parsed.paragraphs) ? parsed.paragraphs : [text];
        updateActivePost({
          dek: parsed.dek || activePost.dek,
          blocks: paras.map((v, i) => ({ id: "b-" + Date.now() + i, type: "text", value: String(v) })),
        });
      } else if (text.trim()) {
        const parts = text.split(/\n{2,}/).filter(Boolean);
        updateActivePost({
          blocks: parts.map((v, i) => ({ id: "b-" + Date.now() + i, type: "text", value: v.trim() })),
        });
      }
    } catch (err) {
      setAiBlogError(err?.message || "Failed to generate essay draft.");
    } finally {
      setAiBlogBusy(false);
    }
  };

  // ── Store & Options Handlers ────────────────────────────────────────────
  const persistProducts = (next) => {
    setProducts(next);
    spSaveStore(next);
  };
  const activeProd = products.find(p => p.id === activeProdId) || products[0] || null;
  const filteredProds = products.filter(p => {
    if (prodFilter !== "all" && (p.status || "draft") !== prodFilter) return false;
    if (prodQuery.trim()) {
      const q = prodQuery.toLowerCase();
      return String(p.title || "").toLowerCase().includes(q) || String(p.type || "").toLowerCase().includes(q);
    }
    return true;
  });

  const createNewProduct = () => {
    const id = "m-" + Math.random().toString(36).slice(2, 7);
    const prod = {
      id,
      creatorId: spCreatorId(),
      title: "Archival Studio Edition",
      price: 45,
      compareAtPrice: null,
      type: "POSTER",
      badge: "NEW",
      status: "active",
      swatch: page.theme?.accent || "#E48D3C",
      desc: "Numbered studio edition prepared for direct fulfillment.",
      colors: [{ name: "Default", hex: page.theme?.accent || "#E48D3C" }],
      variants: ["Standard Edition"],
      subscribable: false,
    };
    const next = [prod, ...products];
    persistProducts(next);
    setActiveProdId(id);
  };

  const updateActiveProd = (patch) => {
    if (!activeProd) return;
    persistProducts(products.map(p => p.id === activeProd.id ? { ...p, ...patch } : p));
  };

  const deleteActiveProd = () => {
    if (!activeProd) return;
    const next = products.filter(p => p.id !== activeProd.id);
    persistProducts(next);
    setActiveProdId((next[0] || {}).id || null);
  };

  const updateStoreCfg = (patch) => {
    const next = { ...storeCfg, ...patch };
    setStoreCfg(next);
    spSaveStoreSettings(next);
  };

  // ── Newsletter & Inbox Handlers ─────────────────────────────────────────
  const updateNlDraft = (patch) => {
    const next = { ...nlDraft, ...patch };
    setNlDraft(next);
    try { localStorage.setItem(SP_NL_DRAFT_LS, JSON.stringify(next)); } catch {}
  };

  const draftNlWithAi = async () => {
    setAiNlBusy(true);
    setAiNlError("");
    setNlStatus("");
    try {
      const recentPost = posts.find(p => p.status === "published");
      const res = await fetch("/api/ai/concierge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: `Compose a warm, literary monthly dispatch newsletter for studio "${page.studioName}" (${page.domain}). Mention recent post "${recentPost?.title || "new work"}" and storefront editions. Return JSON ONLY: {"subject": "...", "preheader": "...", "body": "..."}.`,
          route: "Studio Newsletter Composer",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const txt = String(data?.reply || "");
      const m = txt.match(/\{[\s\S]*\}/);
      if (m) {
        const parsed = JSON.parse(m[0]);
        updateNlDraft({
          subject: parsed.subject || nlDraft.subject,
          preheader: parsed.preheader || nlDraft.preheader,
          body: parsed.body || nlDraft.body,
        });
      } else if (txt.trim()) {
        updateNlDraft({ body: txt.trim() });
      }
    } catch (err) {
      setAiNlError(err?.message || "Failed to generate newsletter draft.");
    } finally {
      setAiNlBusy(false);
    }
  };

  const sendNewsletter = () => {
    if (!nlDraft.subject.trim() || !nlDraft.body.trim()) {
      setNlStatus("Add a subject and message body before dispatching.");
      return;
    }
    const issue = {
      id: "nl-" + Date.now(),
      subject: nlDraft.subject.trim(),
      preheader: nlDraft.preheader.trim(),
      body: nlDraft.body.trim(),
      recipients: inbox.subscribers.length,
      sentAt: new Date().toISOString(),
    };
    const next = [issue, ...sentNls];
    setSentNls(next);
    try {
      localStorage.setItem(SP_NL_SENT_LS, JSON.stringify(next));
      window.dispatchEvent(new Event("cina:newsletter-changed"));
    } catch {}
    setNlStatus(`Dispatched "${issue.subject}" to ${issue.recipients} subscriber${issue.recipients === 1 ? "" : "s"}.`);
  };

  const addSubscriber = (e) => {
    e.preventDefault();
    const email = subEmail.trim().toLowerCase();
    if (!email || !email.includes("@")) return;
    if (inbox.subscribers.some(s => s.email.toLowerCase() === email)) {
      setSubEmail("");
      return;
    }
    const next = {
      ...inbox,
      subscribers: [{ email, name: subName.trim(), at: Date.now() }, ...inbox.subscribers],
    };
    setInbox(next);
    spSaveInbox(next);
    setSubEmail("");
    setSubName("");
  };

  const removeSubscriber = (email) => {
    const next = { ...inbox, subscribers: inbox.subscribers.filter(s => s.email !== email) };
    setInbox(next);
    spSaveInbox(next);
  };

  const exportSubscribersCsv = () => {
    const rows = [["Email", "Name", "Joined"]];
    inbox.subscribers.forEach(s => {
      rows.push([
        `"${String(s.email || "").replace(/"/g, '""')}"`,
        `"${String(s.name || "").replace(/"/g, '""')}"`,
        s.at ? new Date(s.at).toISOString().slice(0, 10) : "",
      ]);
    });
    const blob = new Blob([rows.map(r => r.join(",")).join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(page.domain || "voss").replace(/\./g, "-")}-subscribers.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleMsgRead = (idx) => {
    const next = {
      ...inbox,
      messages: inbox.messages.map((m, i) => i === idx ? { ...m, read: !m.read } : m),
    };
    setInbox(next);
    spSaveInbox(next);
  };

  const saveReplyNote = (idx) => {
    const note = String(replyDrafts[idx] || "").trim();
    if (!note) return;
    const next = {
      ...inbox,
      messages: inbox.messages.map((m, i) => i === idx ? { ...m, read: true, replyNote: note, repliedAt: Date.now() } : m),
    };
    setInbox(next);
    spSaveInbox(next);
  };

  const deleteMessage = (idx) => {
    const next = { ...inbox, messages: inbox.messages.filter((_, i) => i !== idx) };
    setInbox(next);
    spSaveInbox(next);
  };

  const unreadCount = inbox.messages.filter(m => !m.read).length;
  const wordCount = activePost ? (activePost.blocks || []).reduce((n, b) => n + (String(b.value || "").split(/\s+/).filter(Boolean).length), 0) : 0;
  const readMins = Math.max(1, Math.round(wordCount / 200));
  const curSymbol = storeCfg.symbol || "$";

  // Simulated bag preview math
  const simSub = Number(activeProd?.price || 48);
  const simShip = simSub >= Number(storeCfg.freeShippingOver || 75) ? 0 : Number(storeCfg.flatShipping || 0);
  const simDisc = storeCfg.promoCode ? Math.round(simSub * (Number(storeCfg.promoPct || 0) / 100) * 100) / 100 : 0;
  const simTax = Math.round(Math.max(0, simSub - simDisc) * (Number(storeCfg.taxRatePct || 0) / 100) * 100) / 100;
  const simTotal = Math.max(0, simSub - simDisc + simShip + simTax).toFixed(2);

  return (
    <div className="sp-shell" data-screen-label="Studio · Site Command Center">
      <style id="sp-responsive-css">{SP_CSS}</style>
      <div className="sp-wrap">

        {/* ── Masthead Bar ── */}
        <header className="sp-masthead">
          <div style={{ minWidth: 0, flex: "1 1 320px" }}>
            <div style={{ ...spLabelStyle, color: "var(--c-amber)", marginBottom: 8 }}>PUBLIC SITE COMMAND CENTER</div>
            <h1 className="t-display" style={{ fontStyle: "italic", fontWeight: 400, fontSize: "clamp(1.9rem, min(3.2vw, 41.6px), 2.75rem)", margin: 0, lineHeight: 1.04, letterSpacing: "-0.02em", color: "var(--c-ink)" }}>
              {page.studioName || "Your Studio"}
            </h1>
            <div className="t-mono" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginTop: 10, fontSize: "10.5px", letterSpacing: "0.14em", color: "var(--c-ink-3)", fontVariantNumeric: "tabular-nums" }}>
              <span style={{ color: published && !dirty ? "var(--c-good)" : "var(--c-amber)", fontWeight: 700 }}>
                {published ? (dirty ? "LIVE · UNSAVED CHANGES" : "PUBLISHED LIVE") : "DRAFT · UNPUBLISHED"}
              </span>
              <span aria-hidden="true">·</span>
              <span>{(page.customDomain || page.domain || "voss.cina").toUpperCase()}</span>
              <span aria-hidden="true">·</span>
              <span>{(page.pages || []).length} PAGES</span>
              <span aria-hidden="true">·</span>
              <span>{posts.length} POSTS</span>
              <span aria-hidden="true">·</span>
              <span>{products.length} PRODUCTS</span>
              <span aria-hidden="true">·</span>
              <span>{inbox.subscribers.length} SUBSCRIBERS</span>
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <button
              type="button"
              onClick={() => { if (window.openCinaAiChat) window.openCinaAiChat(); else setTab("overview"); }}
              className="sp-btn"
              style={{ borderColor: "rgba(228,141,60,.45)", color: "var(--c-amber)" }}
            >
              Chat with AI Architect
            </button>
            <button
              type="button"
              onClick={handlePublish}
              className="sp-btn"
              style={{ borderColor: "var(--c-good)", color: published && !dirty ? "var(--c-good)" : "var(--c-ink)" }}
            >
              {published ? (dirty ? "Publish Changes" : "Published") : "Publish Live"}
            </button>
            <a href="index.html#/site/voss" className="sp-btn">View live ↗</a>
            <a href="index.html#/build" className="sp-btn sp-btn-primary">Open page builder →</a>
          </div>
        </header>

        {/* ── 5 Primary Workflow Tabs ── */}
        <nav className="sp-tabs" role="tablist" aria-label="Site workflows">
          {[
            ["overview",   "Overview & AI"],
            ["blog",       `Blog Writer · ${posts.length}`],
            ["store",      `Store & Options · ${products.length}`],
            ["newsletter", `Newsletter & Inbox · ${inbox.subscribers.length + unreadCount}`],
            ["design",     "Design & Domain"],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              data-active={tab === k ? "1" : "0"}
              className="sp-tab"
              onClick={() => setTab(k)}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* ════════════════════════════════════════════════════════════════ */}
        {/* TAB 1 · OVERVIEW, AI SITE ARCHITECT, MULTI-PAGE & SECTIONS        */}
        {/* ════════════════════════════════════════════════════════════════ */}
        {tab === "overview" && (
          <div className="sp-grid-2">
            <div style={{ display: "flex", flexDirection: "column", gap: 20, minWidth: 0 }}>
              {/* AI Site Architect */}
              <section className="sp-card">
                <div style={{ ...spLabelStyle, color: "var(--c-amber)", marginBottom: 6 }}>AI SITE ARCHITECT</div>
                <h2 className="t-display" style={{ fontStyle: "italic", fontWeight: 400, fontSize: "1.5rem", margin: "0 0 6px" }}>Build your entire website from a creative brief.</h2>
                <p style={{ margin: "0 0 14px", fontSize: 13.5, color: "var(--c-ink-3)", lineHeight: 1.5 }}>
                  Describe your cinema aesthetic, typography mood, palette, merch editions, and story direction. AI will compose layout sections, apply Google Fonts, and seed your blog and storefront.
                </p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
                  {[
                    ["Editorial Noir", "Build a warm obsidian film studio site using Instrument Serif headings, amber highlights, featured cinema, notebook feed, and merch drop storefront."],
                    ["Swiss Broadsheet", "Design a gallery-paper museum broadsheet site with Bodoni Moda titles, vermilion accents, stats strip, press quotes, and subscriber dispatch."],
                    ["Brutalist Auteur", "Create an avant-garde dark site with Unbounded headlines, Space Mono body copy, branched film rooms, actor vault, and collector editions."],
                    ["Flagship Merch", "Transform this studio site into a boutique cinema merch flagship in Criterion slate & champagne with featured poster drops and checkout preview."],
                  ].map(([lbl, pText]) => (
                    <button key={lbl} type="button" onClick={() => setAiPrompt(pText)} className="sp-btn" style={{ padding: "5px 10px", fontSize: "10px" }}>
                      {lbl}
                    </button>
                  ))}
                </div>
                <textarea
                  value={aiPrompt}
                  onChange={e => setAiPrompt(e.target.value)}
                  rows={3}
                  placeholder="e.g. 'Design a Criterion-inspired film house with Playfair Display headings, midnight cobalt surface, featured trailer spotlight, 3 blog essays, and signed vinyl merch.'"
                  className="sp-inp"
                  style={{ resize: "vertical", marginBottom: 12, lineHeight: 1.5 }}
                />
                {aiError && <div style={{ marginBottom: 10, padding: "8px 12px", border: "1px solid var(--c-bad)", color: "var(--c-bad)", fontSize: 12 }}>{aiError}</div>}
                {aiNotice && <div style={{ marginBottom: 10, padding: "8px 12px", border: "1px solid var(--c-good)", color: "var(--c-good)", fontSize: 12 }}>{aiNotice}</div>}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                  <button type="button" onClick={() => runAiBuildSite()} disabled={aiBusy} className="sp-btn sp-btn-primary">
                    {aiBusy ? "Architecting site…" : "Generate site with AI →"}
                  </button>
                  <button type="button" onClick={() => window.openCinaAiChat && window.openCinaAiChat()} className="sp-btn">
                    Open corner AI chat
                  </button>
                </div>
              </section>

              {/* Sections & Live Menu */}
              <section className="sp-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
                  <div>
                    <div style={{ ...spLabelStyle, color: "var(--c-amber)", marginBottom: 4 }}>SECTIONS · {activePage.title.toUpperCase()}</div>
                    <h2 className="t-display" style={{ fontStyle: "italic", fontWeight: 400, fontSize: "1.4rem", margin: 0 }}>Page sections & top menu</h2>
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <select value={addSecType} onChange={e => setAddSecType(e.target.value)} className="sp-inp" style={{ width: "auto", padding: "6px 10px", fontSize: 12 }}>
                      {SP_SECTION_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                    <button
                      type="button"
                      className="sp-btn"
                      onClick={() => {
                        const found = SP_SECTION_TYPES.find(([k]) => k === addSecType);
                        setActiveSections(list => [...list, {
                          id: "s-" + Math.random().toString(36).slice(2, 7),
                          type: addSecType,
                          title: found ? found[1] : addSecType,
                          inMenu: false,
                          props: {},
                        }]);
                      }}
                    >
                      + Add section
                    </button>
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column" }}>
                  {activeSections.map((s, idx) => (
                    <div key={s.id} style={{ display: "grid", gridTemplateColumns: "28px minmax(0, 1fr) auto auto", gap: 10, alignItems: "center", padding: "9px 0", borderTop: idx === 0 ? "none" : "1px solid var(--c-line)" }}>
                      <span className="t-mono" style={{ fontSize: 11, color: "var(--c-ink-4)", fontVariantNumeric: "tabular-nums" }}>{String(idx + 1).padStart(2, "0")}</span>
                      <div style={{ minWidth: 0 }}>
                        <input
                          value={s.title || ""}
                          placeholder={s.type}
                          onChange={e => setActiveSections(list => list.map(it => it.id === s.id ? { ...it, title: e.target.value } : it))}
                          className="sp-inp"
                          style={{ padding: "5px 8px", borderColor: "transparent", background: "transparent", fontWeight: 500 }}
                          onFocus={e => { e.target.style.borderColor = "var(--c-line-2)"; e.target.style.background = "var(--c-bg)"; }}
                          onBlur={e => { e.target.style.borderColor = "transparent"; e.target.style.background = "transparent"; }}
                        />
                        <div style={{ ...spLabelStyle, paddingLeft: 8, marginTop: 2 }}>{s.type}</div>
                      </div>
                      <label style={{ ...spLabelStyle, color: s.inMenu ? "var(--c-amber)" : "var(--c-ink-4)", display: "flex", alignItems: "center", gap: 6, cursor: "pointer", userSelect: "none" }}>
                        <input
                          type="checkbox"
                          checked={!!s.inMenu}
                          onChange={e => setActiveSections(list => list.map(it => it.id === s.id ? { ...it, inMenu: e.target.checked } : it))}
                          style={{ accentColor: "var(--c-amber)" }}
                        />
                        NAV
                      </label>
                      <div style={{ display: "flex", gap: 4 }}>
                        <button type="button" className="sp-btn" style={{ padding: "4px 8px" }} title="Move up" onClick={() => setActiveSections(list => {
                          if (idx <= 0) return list;
                          const n = [...list];
                          [n[idx - 1], n[idx]] = [n[idx], n[idx - 1]];
                          return n;
                        })}>↑</button>
                        <button type="button" className="sp-btn" style={{ padding: "4px 8px" }} title="Move down" onClick={() => setActiveSections(list => {
                          if (idx >= list.length - 1) return list;
                          const n = [...list];
                          [n[idx], n[idx + 1]] = [n[idx + 1], n[idx]];
                          return n;
                        })}>↓</button>
                        {activeSections.length > 1 && (
                          <button type="button" className="sp-btn" style={{ padding: "4px 8px", color: "var(--c-ink-4)" }} title="Remove section" onClick={() => setActiveSections(list => list.filter(it => it.id !== s.id))}>×</button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div style={{ marginTop: 14, padding: "12px 14px", background: "var(--c-bg)", border: "1px solid var(--c-line)", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16 }}>
                  <span style={spLabelStyle}>TOP NAV PREVIEW</span>
                  {menuItems.length
                    ? menuItems.map(s => <span key={s.id} className="t-mono" style={{ fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--c-ink)" }}>{s.title || s.type}</span>)
                    : <span style={{ fontSize: 12.5, color: "var(--c-ink-4)" }}>Toggle NAV on any section to pin it to your site header.</span>}
                </div>
              </section>
            </div>

            {/* Right column: Multi-page manager + Awwwards presets + Snapshot stats */}
            <div style={{ display: "flex", flexDirection: "column", gap: 20, minWidth: 0 }}>
              <section className="sp-card">
                <div style={{ ...spLabelStyle, color: "var(--c-amber)", marginBottom: 4 }}>MULTI-PAGE ROUTING</div>
                <h2 className="t-display" style={{ fontStyle: "italic", fontWeight: 400, fontSize: "1.4rem", margin: "0 0 12px" }}>Site pages</h2>

                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
                  {(page.pages || []).map(pg => {
                    const isAct = pg.id === activePage.id;
                    return (
                      <div key={pg.id} style={{ padding: "10px 12px", background: isAct ? "rgba(228,141,60,.08)" : "var(--c-bg)", border: `1px solid ${isAct ? "var(--c-amber)" : "var(--c-line)"}`, display: "flex", alignItems: "center", gap: 10 }}>
                        <button
                          type="button"
                          onClick={() => updateSite(p => { p.activePageId = pg.id; return p; })}
                          style={{ flex: 1, minWidth: 0, textAlign: "left", background: "transparent", border: "none", color: "var(--c-ink)", cursor: "pointer", padding: 0 }}
                        >
                          <div style={{ fontSize: 14, fontWeight: 600 }}>{pg.title} <span className="t-mono" style={{ fontSize: 10.5, color: "var(--c-ink-4)", marginLeft: 6 }}>/{pg.slug || ""}</span></div>
                          <div style={{ ...spLabelStyle, marginTop: 2 }}>{(pg.sections || []).length} SECTIONS</div>
                        </button>
                        <label style={{ ...spLabelStyle, color: pg.inMenu ? "var(--c-amber)" : "var(--c-ink-4)", display: "flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={!!pg.inMenu}
                            onChange={e => updateSite(p => { p.pages = p.pages.map(x => x.id === pg.id ? { ...x, inMenu: e.target.checked } : x); return p; })}
                            style={{ accentColor: "var(--c-amber)" }}
                          />
                          MENU
                        </label>
                        {!pg.isHome && (
                          <button type="button" className="sp-btn" style={{ padding: "4px 8px" }} onClick={() => deletePage(pg.id)} title="Delete page">×</button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto auto", gap: 6 }}>
                  <input value={newPageTitle} onChange={e => setNewPageTitle(e.target.value)} placeholder="New page name (e.g. Screenings)" className="sp-inp" />
                  <select value={newPageKind} onChange={e => setNewPageKind(e.target.value)} className="sp-inp" style={{ width: "auto" }}>
                    <option value="work">Work</option>
                    <option value="store">Store</option>
                    <option value="notebook">Notebook</option>
                    <option value="about">About</option>
                    <option value="contact">Contact</option>
                  </select>
                  <button type="button" onClick={createPage} className="sp-btn">+ Add</button>
                </div>
              </section>

              <section className="sp-card">
                <div style={{ ...spLabelStyle, color: "var(--c-amber)", marginBottom: 4 }}>AWWWARDS STARTER SYSTEMS</div>
                <h2 className="t-display" style={{ fontStyle: "italic", fontWeight: 400, fontSize: "1.4rem", margin: "0 0 12px" }}>One-click visual systems</h2>
                <div className="sp-grid-even">
                  {SP_STARTER_PRESETS.map(st => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        updateSite(p => {
                          p.theme = { ...p.theme, ...st.themePatch };
                          p.header = { ...p.header, ...st.header };
                          p.footer = { ...p.footer, ...st.footer };
                          return p;
                        });
                        setAiNotice(`Applied "${st.name}" system (${st.themePatch.headlineFont} / ${st.themePatch.bodyFont}).`);
                      }}
                      style={{
                        textAlign: "left",
                        padding: 12,
                        background: "var(--c-bg)",
                        border: "1px solid var(--c-line)",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--c-ink)" }}>{st.name}</span>
                        <span style={{ display: "inline-flex", gap: 4 }}>
                          <span style={{ width: 10, height: 10, background: st.themePatch.bg, border: "1px solid var(--c-line-2)" }} />
                          <span style={{ width: 10, height: 10, background: st.themePatch.accent }} />
                        </span>
                      </div>
                      <span style={{ fontSize: 12, color: "var(--c-ink-3)", lineHeight: 1.4 }}>{st.desc}</span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="sp-card">
                <div style={{ ...spLabelStyle, marginBottom: 10 }}>CONNECTED STUDIO SYSTEMS</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {[
                    ["Blog Notebook", `${posts.filter(p => p.status === "published").length} published · ${posts.filter(p => p.status === "draft").length} drafts`, "blog", "Open writer →"],
                    ["Store & Checkout", `${products.filter(p => p.status === "active").length} active items · ${storeCfg.currency} · ${storeCfg.promoCode || "No promo"}`, "store", "Manage store →"],
                    ["Newsletter & Inbox", `${inbox.subscribers.length} subscribers · ${sentNls.length} sent · ${unreadCount} unread notes`, "newsletter", "Compose & read →"],
                  ].map(([title, sub, targetTab, actionLabel]) => (
                    <div key={title} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, paddingTop: 10, borderTop: "1px solid var(--c-line)" }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--c-ink)" }}>{title}</div>
                        <div style={{ fontSize: 12, color: "var(--c-ink-3)", marginTop: 2 }}>{sub}</div>
                      </div>
                      <button type="button" onClick={() => setTab(targetTab)} className="sp-btn">{actionLabel}</button>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════ */}
        {/* TAB 2 · BLOG WRITER (FULL ARTICLE & BLOCK COMPOSER)             */}
        {/* ════════════════════════════════════════════════════════════════ */}
        {tab === "blog" && (
          <div className="sp-grid-split">
            {/* Left Article Roster */}
            <aside className="sp-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12 }}>
                <div style={spLabelStyle}>NOTEBOOK ARCHIVE</div>
                <button type="button" onClick={createNewPost} className="sp-btn sp-btn-primary">+ New post</button>
              </div>
              <input value={postQuery} onChange={e => setPostQuery(e.target.value)} placeholder="Search articles…" className="sp-inp" style={{ marginBottom: 10 }} />
              <div style={{ display: "flex", gap: 4, marginBottom: 14 }}>
                {[["all", "All"], ["published", "Published"], ["draft", "Drafts"]].map(([k, l]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setPostFilter(k)}
                    className="sp-btn"
                    style={{
                      flex: 1,
                      padding: "6px 8px",
                      borderColor: postFilter === k ? "var(--c-amber)" : "var(--c-line)",
                      color: postFilter === k ? "var(--c-amber)" : "var(--c-ink-3)",
                    }}
                  >{l}</button>
                ))}
              </div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                {filteredPosts.length === 0 && (
                  <div style={{ padding: "18px 0", fontSize: 13, color: "var(--c-ink-4)" }}>No matching posts. Create a new post to begin writing.</div>
                )}
                {filteredPosts.map(p => {
                  const isAct = activePost && p.id === activePost.id;
                  const words = (p.blocks || []).reduce((n, b) => n + String(b.value || "").split(/\s+/).filter(Boolean).length, 0);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setActivePostId(p.id)}
                      style={{
                        textAlign: "left",
                        padding: "12px 10px",
                        background: isAct ? "rgba(228,141,60,.08)" : "transparent",
                        border: "none",
                        borderTop: "1px solid var(--c-line)",
                        cursor: "pointer",
                        color: "var(--c-ink)",
                      }}
                    >
                      <div style={{ fontFamily: "var(--f-display)", fontStyle: "italic", fontSize: 16, lineHeight: 1.2, marginBottom: 4 }}>{p.title || "Untitled"}</div>
                      <div className="t-mono" style={{ fontSize: 10, letterSpacing: "0.12em", color: isAct ? "var(--c-amber)" : "var(--c-ink-4)", textTransform: "uppercase", fontVariantNumeric: "tabular-nums" }}>
                        {(p.status || "draft")} · {p.category || "Essay"} · {p.date || "Undated"} · {Math.max(1, Math.round(words / 200))} min
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Right Article Editor */}
            <section className="sp-card">
              {!activePost ? (
                <div style={{ padding: "32px 0", textAlign: "center", color: "var(--c-ink-3)" }}>
                  <p style={{ marginBottom: 14 }}>Select an article on the left or create a new post.</p>
                  <button type="button" onClick={createNewPost} className="sp-btn sp-btn-primary">+ Create first article</button>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, paddingBottom: 14, borderBottom: "1px solid var(--c-line)" }}>
                    <div className="t-mono" style={{ fontSize: 11, letterSpacing: "0.14em", color: "var(--c-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                      {wordCount} WORDS · {readMins} MIN READ · {activePost.status === "published" ? "LIVE ON SITE" : "SAVED DRAFT"}
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      <button type="button" onClick={draftBlogWithAi} disabled={aiBlogBusy} className="sp-btn" style={{ borderColor: "rgba(228,141,60,.45)", color: "var(--c-amber)" }}>
                        {aiBlogBusy ? "Writing…" : "Draft essay with AI"}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateActivePost({ status: activePost.status === "published" ? "draft" : "published" })}
                        className="sp-btn sp-btn-primary"
                      >
                        {activePost.status === "published" ? "Unpublish to Draft" : "Publish to Site"}
                      </button>
                      <button type="button" onClick={deleteActivePost} className="sp-btn" style={{ color: "var(--c-bad)", borderColor: "rgba(229,72,47,.35)" }}>Delete</button>
                    </div>
                  </div>

                  {aiBlogError && <div style={{ padding: "8px 12px", border: "1px solid var(--c-bad)", color: "var(--c-bad)", fontSize: 12 }}>{aiBlogError}</div>}

                  <SpField label="Article Headline">
                    <input value={activePost.title || ""} onChange={e => updateActivePost({ title: e.target.value })} className="sp-inp" style={{ fontFamily: "var(--f-display)", fontStyle: "italic", fontSize: 22 }} />
                  </SpField>

                  <SpField label="Subtitle / Dek">
                    <input value={activePost.dek || ""} onChange={e => updateActivePost({ dek: e.target.value })} className="sp-inp" />
                  </SpField>

                  <div className="sp-grid-even">
                    <SpField label="Category">
                      <select value={activePost.category || "Essay"} onChange={e => updateActivePost({ category: e.target.value })} className="sp-inp">
                        {["Essay", "Cinematography", "Directing", "Score Notes", "Casting", "Announcement"].map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </SpField>
                    <SpField label="Publish Date">
                      <input type="date" value={activePost.date || ""} onChange={e => updateActivePost({ date: e.target.value })} className="sp-inp" />
                    </SpField>
                  </div>

                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                      <span style={spLabelStyle}>MANUSCRIPT BLOCKS</span>
                      <div style={{ display: "flex", gap: 6 }}>
                        {[["text", "+ Paragraph"], ["heading", "+ Subheading"], ["quote", "+ Pull Quote"]].map(([bType, bLabel]) => (
                          <button
                            key={bType}
                            type="button"
                            className="sp-btn"
                            style={{ padding: "5px 10px" }}
                            onClick={() => updateActivePost({ blocks: [...(activePost.blocks || []), { id: "b-" + Date.now() + Math.random().toString(36).slice(2, 5), type: bType, value: "" }] })}
                          >{bLabel}</button>
                        ))}
                      </div>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      {(activePost.blocks || []).map((b, bi) => (
                        <div key={b.id || bi} style={{ background: "var(--c-bg)", border: "1px solid var(--c-line)", padding: 10 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                            <span style={{ ...spLabelStyle, color: "var(--c-amber)" }}>{b.type === "quote" ? "PULL QUOTE" : b.type === "heading" ? "SUBHEADING" : "PARAGRAPH"}</span>
                            <div style={{ display: "flex", gap: 4 }}>
                              <button type="button" className="sp-btn" style={{ padding: "2px 7px" }} onClick={() => {
                                if (bi <= 0) return;
                                const n = [...activePost.blocks];
                                [n[bi - 1], n[bi]] = [n[bi], n[bi - 1]];
                                updateActivePost({ blocks: n });
                              }}>↑</button>
                              <button type="button" className="sp-btn" style={{ padding: "2px 7px" }} onClick={() => {
                                if (bi >= activePost.blocks.length - 1) return;
                                const n = [...activePost.blocks];
                                [n[bi], n[bi + 1]] = [n[bi + 1], n[bi]];
                                updateActivePost({ blocks: n });
                              }}>↓</button>
                              <button type="button" className="sp-btn" style={{ padding: "2px 7px" }} onClick={() => updateActivePost({ blocks: activePost.blocks.filter((_, j) => j !== bi) })}>×</button>
                            </div>
                          </div>
                          {b.type === "heading" ? (
                            <input
                              value={b.value || ""}
                              placeholder="Section subheading…"
                              onChange={e => updateActivePost({ blocks: activePost.blocks.map((x, j) => j === bi ? { ...x, value: e.target.value } : x) })}
                              className="sp-inp"
                              style={{ fontWeight: 600, fontSize: 16 }}
                            />
                          ) : (
                            <textarea
                              value={b.value || ""}
                              rows={b.type === "quote" ? 2 : 4}
                              placeholder={b.type === "quote" ? "Editorial pull quote…" : "Write paragraph prose…"}
                              onChange={e => updateActivePost({ blocks: activePost.blocks.map((x, j) => j === bi ? { ...x, value: e.target.value } : x) })}
                              className="sp-inp"
                              style={{ fontStyle: b.type === "quote" ? "italic" : "normal", resize: "vertical", lineHeight: 1.6 }}
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════ */}
        {/* TAB 3 · STORE CATALOG & CHECKOUT OPTIONS                        */}
        {/* ════════════════════════════════════════════════════════════════ */}
        {tab === "store" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" onClick={() => setStoreSubTab("catalog")} className={`sp-btn ${storeSubTab === "catalog" ? "sp-btn-primary" : ""}`}>
                Merch Catalog ({products.length})
              </button>
              <button type="button" onClick={() => setStoreSubTab("options")} className={`sp-btn ${storeSubTab === "options" ? "sp-btn-primary" : ""}`}>
                Store Options, Shipping, Tax & Promos
              </button>
              <a href="index.html#/site/voss" className="sp-btn" style={{ marginLeft: "auto" }}>Test Storefront & Bag ↗</a>
            </div>

            {storeSubTab === "catalog" ? (
              <div className="sp-grid-split">
                <aside className="sp-card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12 }}>
                    <div style={spLabelStyle}>MERCH CATALOG</div>
                    <button type="button" onClick={createNewProduct} className="sp-btn sp-btn-primary">+ New item</button>
                  </div>
                  <input value={prodQuery} onChange={e => setProdQuery(e.target.value)} placeholder="Filter products…" className="sp-inp" style={{ marginBottom: 10 }} />
                  <div style={{ display: "flex", gap: 4, marginBottom: 14 }}>
                    {[["all", "All"], ["active", "Active"], ["draft", "Draft"]].map(([k, l]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setProdFilter(k)}
                        className="sp-btn"
                        style={{ flex: 1, padding: "6px 8px", borderColor: prodFilter === k ? "var(--c-amber)" : "var(--c-line)", color: prodFilter === k ? "var(--c-amber)" : "var(--c-ink-3)" }}
                      >{l}</button>
                    ))}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    {filteredProds.map(pr => {
                      const isAct = activeProd && pr.id === activeProd.id;
                      return (
                        <button
                          key={pr.id}
                          type="button"
                          onClick={() => setActiveProdId(pr.id)}
                          style={{
                            textAlign: "left",
                            display: "grid",
                            gridTemplateColumns: "34px minmax(0, 1fr) auto",
                            gap: 10,
                            alignItems: "center",
                            padding: "10px 8px",
                            background: isAct ? "rgba(228,141,60,.08)" : "transparent",
                            border: "none",
                            borderTop: "1px solid var(--c-line)",
                            cursor: "pointer",
                            color: "var(--c-ink)",
                          }}
                        >
                          <span style={{ width: 34, height: 34, background: pr.swatch || "var(--c-amber)", border: "1px solid var(--c-line-2)" }} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13.5, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{pr.title || "Untitled"}</div>
                            <div style={{ ...spLabelStyle, marginTop: 2 }}>{pr.type || "ITEM"} · {pr.status || "draft"}</div>
                          </div>
                          <span className="t-mono" style={{ fontSize: 13, fontVariantNumeric: "tabular-nums" }}>{curSymbol}{Number(pr.price || 0).toFixed(0)}</span>
                        </button>
                      );
                    })}
                  </div>
                </aside>

                <section className="sp-card">
                  {!activeProd ? (
                    <div style={{ padding: "32px 0", textAlign: "center", color: "var(--c-ink-3)" }}>Select or create a product edition.</div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, paddingBottom: 14, borderBottom: "1px solid var(--c-line)" }}>
                        <div style={spLabelStyle}>EDIT PRODUCT EDITION · SYNCED LIVE</div>
                        <div style={{ display: "flex", gap: 8 }}>
                          <button
                            type="button"
                            onClick={() => updateActiveProd({ status: activeProd.status === "active" ? "draft" : "active" })}
                            className="sp-btn sp-btn-primary"
                          >
                            {activeProd.status === "active" ? "Active in Storefront" : "Publish Product"}
                          </button>
                          <button type="button" onClick={deleteActiveProd} className="sp-btn" style={{ color: "var(--c-bad)", borderColor: "rgba(229,72,47,.35)" }}>Delete</button>
                        </div>
                      </div>

                      <SpField label="Product Title">
                        <input value={activeProd.title || ""} onChange={e => updateActiveProd({ title: e.target.value })} className="sp-inp" />
                      </SpField>

                      <div className="sp-grid-even">
                        <SpField label={`Price (${curSymbol})`}>
                          <input type="number" min="0" step="1" value={activeProd.price ?? 0} onChange={e => updateActiveProd({ price: Math.max(0, Number(e.target.value) || 0) })} className="sp-inp" />
                        </SpField>
                        <SpField label={`Compare-At Price (${curSymbol})`}>
                          <input type="number" min="0" step="1" value={activeProd.compareAtPrice ?? ""} placeholder="Optional" onChange={e => updateActiveProd({ compareAtPrice: e.target.value ? Number(e.target.value) : null })} className="sp-inp" />
                        </SpField>
                      </div>

                      <div className="sp-grid-even">
                        <SpField label="Category Type">
                          <select value={activeProd.type || "POSTER"} onChange={e => updateActiveProd({ type: e.target.value })} className="sp-inp">
                            {["POSTER", "VINYL", "APPAREL", "BOOK", "EDITION", "PASS"].map(t => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </SpField>
                        <SpField label="Edition Callout">
                          <input value={activeProd.badge || ""} placeholder="e.g. LIMITED, SIGNED" onChange={e => updateActiveProd({ badge: e.target.value })} className="sp-inp" />
                        </SpField>
                      </div>

                      <div className="sp-grid-even">
                        <SpField label="Card Swatch Tone">
                          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                            <input type="color" value={activeProd.swatch || "#E48D3C"} onChange={e => updateActiveProd({ swatch: e.target.value })} style={{ width: 42, height: 38, border: "1px solid var(--c-line-2)", background: "var(--c-bg)", cursor: "pointer" }} />
                            <input value={activeProd.swatch || "#E48D3C"} onChange={e => updateActiveProd({ swatch: e.target.value })} className="sp-inp" />
                          </div>
                        </SpField>
                        <SpField label="Image URL (Optional)">
                          <input value={(activeProd.images && activeProd.images[0]) || activeProd.image || ""} placeholder="https://... or leave blank for studio artwork" onChange={e => updateActiveProd({ image: e.target.value || null, images: e.target.value ? [e.target.value] : [] })} className="sp-inp" />
                        </SpField>
                      </div>

                      <SpField label="Description & Specs">
                        <textarea value={activeProd.desc || ""} rows={3} onChange={e => updateActiveProd({ desc: e.target.value })} className="sp-inp" style={{ resize: "vertical" }} />
                      </SpField>

                      <div>
                        <span style={{ ...spLabelStyle, display: "block", marginBottom: 8 }}>EDITIONS / SIZES ({(activeProd.variants || []).length})</span>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                          {(activeProd.variants || []).map((v, vi) => (
                            <span key={vi} className="t-mono" style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 10px", background: "var(--c-bg)", border: "1px solid var(--c-line-2)", fontSize: 11 }}>
                              {v}
                              <button type="button" onClick={() => updateActiveProd({ variants: activeProd.variants.filter((_, j) => j !== vi) })} style={{ background: "none", border: "none", color: "var(--c-ink-3)", cursor: "pointer", padding: 0 }}>×</button>
                            </span>
                          ))}
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <input value={newVariantText} onChange={e => setNewVariantText(e.target.value)} placeholder="Add size or variant (e.g. Framed Oak)" className="sp-inp" />
                          <button type="button" onClick={() => { if (!newVariantText.trim()) return; updateActiveProd({ variants: [...(activeProd.variants || []), newVariantText.trim()] }); setNewVariantText(""); }} className="sp-btn">+ Add variant</button>
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              </div>
            ) : (
              /* Store Options & Checkout Rules */
              <div className="sp-grid-2">
                <section className="sp-card" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  <div>
                    <div style={{ ...spLabelStyle, color: "var(--c-amber)", marginBottom: 4 }}>STOREFRONT CHECKOUT RULES</div>
                    <h2 className="t-display" style={{ fontStyle: "italic", fontWeight: 400, fontSize: "1.4rem", margin: 0 }}>Currency, shipping, tax & promo codes</h2>
                  </div>

                  <div className="sp-grid-even">
                    <SpField label="Store Currency">
                      <select
                        value={storeCfg.currency}
                        onChange={e => {
                          const map = { USD: "$", EUR: "€", GBP: "£", JPY: "¥" };
                          updateStoreCfg({ currency: e.target.value, symbol: map[e.target.value] || "$" });
                        }}
                        className="sp-inp"
                      >
                        <option value="USD">USD ($) · US Dollar</option>
                        <option value="EUR">EUR (€) · Euro</option>
                        <option value="GBP">GBP (£) · British Pound</option>
                        <option value="JPY">JPY (¥) · Japanese Yen</option>
                      </select>
                    </SpField>
                    <SpField label="Estimated Tax (%)">
                      <input type="number" min="0" max="30" step="0.5" value={storeCfg.taxRatePct} onChange={e => updateStoreCfg({ taxRatePct: Math.max(0, Number(e.target.value) || 0) })} className="sp-inp" />
                    </SpField>
                  </div>

                  <div className="sp-grid-even">
                    <SpField label={`Flat Shipping Rate (${curSymbol})`}>
                      <input type="number" min="0" step="1" value={storeCfg.flatShipping} onChange={e => updateStoreCfg({ flatShipping: Math.max(0, Number(e.target.value) || 0) })} className="sp-inp" />
                    </SpField>
                    <SpField label={`Free Shipping Over (${curSymbol})`}>
                      <input type="number" min="0" step="1" value={storeCfg.freeShippingOver} onChange={e => updateStoreCfg({ freeShippingOver: Math.max(0, Number(e.target.value) || 0) })} className="sp-inp" />
                    </SpField>
                  </div>

                  <div className="sp-grid-even">
                    <SpField label="Active Promo Code">
                      <input value={storeCfg.promoCode || ""} placeholder="e.g. SAFELIGHT10" onChange={e => updateStoreCfg({ promoCode: e.target.value.toUpperCase() })} className="sp-inp" />
                    </SpField>
                    <SpField label="Promo Discount (%)">
                      <input type="number" min="0" max="90" step="1" value={storeCfg.promoPct} onChange={e => updateStoreCfg({ promoPct: Math.min(90, Math.max(0, Number(e.target.value) || 0)) })} className="sp-inp" />
                    </SpField>
                  </div>

                  <SpField label="Fulfillment & Packaging Notice (Displayed in Checkout Drawer)">
                    <textarea value={storeCfg.fulfillmentNote || ""} rows={2} onChange={e => updateStoreCfg({ fulfillmentNote: e.target.value })} className="sp-inp" style={{ resize: "vertical" }} />
                  </SpField>

                  <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", padding: "10px 12px", background: "var(--c-bg)", border: "1px solid var(--c-line)" }}>
                    <input type="checkbox" checked={!!storeCfg.allowPrintful} onChange={e => updateStoreCfg({ allowPrintful: e.target.checked })} style={{ accentColor: "var(--c-amber)" }} />
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 500 }}>Print-on-Demand & Archival Drop Routing</div>
                      <div style={{ fontSize: 12, color: "var(--c-ink-3)" }}>Route poster & apparel apparel variants to automated lab fulfillment.</div>
                    </div>
                  </label>
                </section>

                <section className="sp-card">
                  <div style={{ ...spLabelStyle, color: "var(--c-amber)", marginBottom: 4 }}>LIVE CHECKOUT DRAWER PREVIEW</div>
                  <h2 className="t-display" style={{ fontStyle: "italic", fontWeight: 400, fontSize: "1.4rem", margin: "0 0 14px" }}>Cart math verification</h2>
                  <div style={{ padding: 16, background: "var(--c-bg)", border: "1px solid var(--c-line)", display: "flex", flexDirection: "column", gap: 10, fontVariantNumeric: "tabular-nums" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                      <span style={{ color: "var(--c-ink-3)" }}>Sample item ({activeProd?.title || "Edition"})</span>
                      <span>{curSymbol}{simSub.toFixed(2)}</span>
                    </div>
                    {storeCfg.promoCode && (
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: "var(--c-good)" }}>
                        <span>Promo `{storeCfg.promoCode}` (-{storeCfg.promoPct}%)</span>
                        <span>-{curSymbol}{simDisc.toFixed(2)}</span>
                      </div>
                    )}
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                      <span style={{ color: "var(--c-ink-3)" }}>Shipping {simShip === 0 ? "(Free threshold met)" : `(Free at ${curSymbol}${storeCfg.freeShippingOver})`}</span>
                      <span>{simShip === 0 ? "FREE" : curSymbol + simShip.toFixed(2)}</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                      <span style={{ color: "var(--c-ink-3)" }}>Estimated tax ({storeCfg.taxRatePct}%)</span>
                      <span>{curSymbol}{simTax.toFixed(2)}</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 16, fontWeight: 700, paddingTop: 10, borderTop: "1px solid var(--c-line)" }}>
                      <span>Estimated Checkout Total</span>
                      <span style={{ color: "var(--c-amber)" }}>{curSymbol}{simTotal}</span>
                    </div>
                    <div style={{ fontSize: 12, color: "var(--c-ink-4)", marginTop: 4 }}>{storeCfg.fulfillmentNote}</div>
                  </div>
                </section>
              </div>
            )}
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════ */}
        {/* TAB 4 · NEWSLETTER COMPOSER, SUBSCRIBERS & CONTACT INBOX        */}
        {/* ════════════════════════════════════════════════════════════════ */}
        {tab === "newsletter" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {[
                ["compose",     `Issue Composer & Sent (${sentNls.length})`],
                ["subscribers", `Subscriber Roster (${inbox.subscribers.length})`],
                ["inbox",       `Contact Form Inbox (${inbox.messages.length}${unreadCount ? ` · ${unreadCount} unread` : ""})`],
              ].map(([k, l]) => (
                <button key={k} type="button" onClick={() => setNlSubTab(k)} className={`sp-btn ${nlSubTab === k ? "sp-btn-primary" : ""}`}>{l}</button>
              ))}
            </div>

            {nlSubTab === "compose" && (
              <div className="sp-grid-2">
                <section className="sp-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <div>
                      <div style={{ ...spLabelStyle, color: "var(--c-amber)", marginBottom: 4 }}>NEWSLETTER CAMPAIGN</div>
                      <h2 className="t-display" style={{ fontStyle: "italic", fontWeight: 400, fontSize: "1.4rem", margin: 0 }}>Compose dispatch</h2>
                    </div>
                    <button type="button" onClick={draftNlWithAi} disabled={aiNlBusy} className="sp-btn" style={{ borderColor: "rgba(228,141,60,.45)", color: "var(--c-amber)" }}>
                      {aiNlBusy ? "Drafting…" : "Draft issue with AI"}
                    </button>
                  </div>

                  {aiNlError && <div style={{ padding: "8px 12px", border: "1px solid var(--c-bad)", color: "var(--c-bad)", fontSize: 12 }}>{aiNlError}</div>}
                  {nlStatus && <div style={{ padding: "8px 12px", border: "1px solid var(--c-good)", color: "var(--c-good)", fontSize: 12 }}>{nlStatus}</div>}

                  <SpField label="Email Subject">
                    <input value={nlDraft.subject} onChange={e => updateNlDraft({ subject: e.target.value })} className="sp-inp" />
                  </SpField>
                  <SpField label="Preheader Snippet">
                    <input value={nlDraft.preheader} onChange={e => updateNlDraft({ preheader: e.target.value })} className="sp-inp" />
                  </SpField>
                  <SpField label="Dispatch Body">
                    <textarea value={nlDraft.body} rows={9} onChange={e => updateNlDraft({ body: e.target.value })} className="sp-inp" style={{ resize: "vertical", lineHeight: 1.6 }} />
                  </SpField>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <button type="button" onClick={sendNewsletter} className="sp-btn sp-btn-primary">
                      Send issue to {inbox.subscribers.length} subscriber{inbox.subscribers.length === 1 ? "" : "s"} →
                    </button>
                    <span className="t-mono" style={{ fontSize: 11, color: "var(--c-ink-4)" }}>Draft auto-saved locally</span>
                  </div>
                </section>

                <section className="sp-card">
                  <div style={{ ...spLabelStyle, color: "var(--c-amber)", marginBottom: 4 }}>ARCHIVE</div>
                  <h2 className="t-display" style={{ fontStyle: "italic", fontWeight: 400, fontSize: "1.4rem", margin: "0 0 14px" }}>Sent dispatches</h2>
                  {sentNls.length === 0 ? (
                    <div style={{ padding: "18px 14px", border: "1px dashed var(--c-line-2)", fontSize: 13, color: "var(--c-ink-4)", lineHeight: 1.5 }}>
                      No issues dispatched yet. Send a newsletter from the composer to archive it here.
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      {sentNls.map(it => (
                        <div key={it.id} style={{ padding: 12, background: "var(--c-bg)", border: "1px solid var(--c-line)" }}>
                          <div style={{ fontWeight: 600, fontSize: 14, color: "var(--c-ink)" }}>{it.subject}</div>
                          <div className="t-mono" style={{ fontSize: 10.5, color: "var(--c-amber)", marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
                            {new Date(it.sentAt).toLocaleDateString()} · {it.recipients} RECIPIENTS
                          </div>
                          {it.preheader && <div style={{ fontSize: 12.5, color: "var(--c-ink-3)", marginTop: 4 }}>{it.preheader}</div>}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {nlSubTab === "subscribers" && (
              <section className="sp-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
                  <div>
                    <div style={{ ...spLabelStyle, color: "var(--c-amber)", marginBottom: 4 }}>AUDIENCE LIST</div>
                    <h2 className="t-display" style={{ fontStyle: "italic", fontWeight: 400, fontSize: "1.4rem", margin: 0 }}>Subscribers ({inbox.subscribers.length})</h2>
                  </div>
                  <button type="button" onClick={exportSubscribersCsv} disabled={inbox.subscribers.length === 0} className="sp-btn">Export CSV</button>
                </div>

                <form onSubmit={addSubscriber} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 1fr) auto", gap: 8, marginBottom: 14 }}>
                  <input type="email" required value={subEmail} onChange={e => setSubEmail(e.target.value)} placeholder="subscriber@domain.com" className="sp-inp" />
                  <input value={subName} onChange={e => setSubName(e.target.value)} placeholder="Name (optional)" className="sp-inp" />
                  <button type="submit" className="sp-btn sp-btn-primary">+ Add subscriber</button>
                </form>

                <input value={subQuery} onChange={e => setSubQuery(e.target.value)} placeholder="Search subscribers…" className="sp-inp" style={{ marginBottom: 12 }} />

                {inbox.subscribers.length === 0 ? (
                  <div style={{ padding: "18px 14px", border: "1px dashed var(--c-line-2)", fontSize: 13, color: "var(--c-ink-4)" }}>
                    Signups from your site's Newsletter block appear here automatically, or add subscribers above.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    {inbox.subscribers
                      .filter(s => !subQuery.trim() || String(s.email + " " + (s.name || "")).toLowerCase().includes(subQuery.toLowerCase()))
                      .map(s => (
                        <div key={s.email} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "10px 0", borderTop: "1px solid var(--c-line)" }}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13.5, fontWeight: 500 }}>{s.email}</div>
                            <div style={{ ...spLabelStyle, marginTop: 2 }}>{s.name || "Reader"} · Joined {s.at ? new Date(s.at).toLocaleDateString() : "recently"}</div>
                          </div>
                          <button type="button" onClick={() => removeSubscriber(s.email)} className="sp-btn" style={{ padding: "4px 10px" }}>Remove</button>
                        </div>
                      ))}
                  </div>
                )}
              </section>
            )}

            {nlSubTab === "inbox" && (
              <section className="sp-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
                  <div>
                    <div style={{ ...spLabelStyle, color: "var(--c-amber)", marginBottom: 4 }}>PRESS & STUDIO INQUIRIES</div>
                    <h2 className="t-display" style={{ fontStyle: "italic", fontWeight: 400, fontSize: "1.4rem", margin: 0 }}>Contact Inbox ({inbox.messages.length})</h2>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button type="button" onClick={() => setInboxFilter("all")} className={`sp-btn ${inboxFilter === "all" ? "sp-btn-primary" : ""}`}>All</button>
                    <button type="button" onClick={() => setInboxFilter("unread")} className={`sp-btn ${inboxFilter === "unread" ? "sp-btn-primary" : ""}`}>Unread ({unreadCount})</button>
                  </div>
                </div>

                {inbox.messages.length === 0 ? (
                  <div style={{ padding: "20px 14px", border: "1px dashed var(--c-line-2)", fontSize: 13, color: "var(--c-ink-4)" }}>
                    No messages yet. Notes sent through your live Contact section arrive here with sender email and reply tracking.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {inbox.messages.map((m, idx) => {
                      if (inboxFilter === "unread" && m.read) return null;
                      return (
                        <div key={m.at || idx} style={{ padding: 14, background: "var(--c-bg)", border: `1px solid ${m.read ? "var(--c-line)" : "var(--c-amber)"}` }}>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 8 }}>
                            <strong style={{ fontSize: 14 }}>{m.name || "Anonymous"}</strong>
                            <span className="t-mono" style={{ fontSize: 11, color: "var(--c-ink-3)" }}>{m.email}</span>
                            <span className="t-mono" style={{ fontSize: 10.5, color: m.read ? "var(--c-ink-4)" : "var(--c-amber)", marginLeft: "auto" }}>
                              {m.read ? "READ" : "UNREAD"} · {m.at ? new Date(m.at).toLocaleDateString() : ""}
                            </span>
                          </div>
                          {m.msg && <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "var(--c-ink-2)", lineHeight: 1.55 }}>{m.msg}</p>}
                          {m.replyNote && (
                            <div style={{ padding: "8px 10px", marginBottom: 10, background: "rgba(95,165,106,.08)", border: "1px solid rgba(95,165,106,.3)", fontSize: 12.5, color: "var(--c-good)" }}>
                              Reply logged: {m.replyNote}
                            </div>
                          )}
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                            <input
                              value={replyDrafts[idx] ?? ""}
                              onChange={e => setReplyDrafts({ ...replyDrafts, [idx]: e.target.value })}
                              placeholder="Log a reply note…"
                              className="sp-inp"
                              style={{ flex: "1 1 220px", padding: "6px 10px" }}
                            />
                            <button type="button" onClick={() => saveReplyNote(idx)} className="sp-btn sp-btn-primary">Log reply</button>
                            <button type="button" onClick={() => toggleMsgRead(idx)} className="sp-btn">{m.read ? "Mark unread" : "Mark read"}</button>
                            <button type="button" onClick={() => deleteMessage(idx)} className="sp-btn" style={{ color: "var(--c-bad)" }}>Delete</button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════ */}
        {/* TAB 5 · DESIGN SYSTEM, ALL GOOGLE FONTS & DOMAIN / SEO          */}
        {/* ════════════════════════════════════════════════════════════════ */}
        {tab === "design" && (
          <div className="sp-grid-2">
            <div style={{ display: "flex", flexDirection: "column", gap: 20, minWidth: 0 }}>
              <section className="sp-card">
                <div style={{ ...spLabelStyle, color: "var(--c-amber)", marginBottom: 4 }}>COLOR SYSTEM</div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
                  <h2 className="t-display" style={{ fontStyle: "italic", fontWeight: 400, fontSize: "1.4rem", margin: 0 }}>Palettes & custom tokens</h2>
                  <span className="t-mono" style={{ fontSize: 11, color: "var(--c-good)", fontVariantNumeric: "tabular-nums" }}>
                    CONTRAST {spContrastRatio(page.theme.bg, page.theme.ink)}:1
                  </span>
                </div>

                <div className="sp-grid-even" style={{ marginBottom: 16 }}>
                  {SP_PALETTES.map(pal => {
                    const isAct = String(page.theme.bg).toLowerCase() === pal.bg.toLowerCase() && String(page.theme.accent).toLowerCase() === pal.accent.toLowerCase();
                    return (
                      <button
                        key={pal.id}
                        type="button"
                        onClick={() => updateSite(p => { p.theme = { ...p.theme, bg: pal.bg, ink: pal.ink, accent: pal.accent }; return p; })}
                        style={{
                          textAlign: "left",
                          padding: "10px 12px",
                          background: pal.bg,
                          color: pal.ink,
                          border: `1px solid ${isAct ? pal.accent : "rgba(255,255,255,0.14)"}`,
                          outline: isAct ? `1px solid ${pal.accent}` : "none",
                          cursor: "pointer",
                          display: "flex",
                          flexDirection: "column",
                          gap: 3,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span className="t-mono" style={{ fontSize: 10.5, letterSpacing: "0.14em", textTransform: "uppercase", fontWeight: 700 }}>{pal.name}</span>
                          <span style={{ display: "inline-flex", gap: 4 }}>
                            <span style={{ width: 9, height: 9, background: pal.ink }} />
                            <span style={{ width: 9, height: 9, background: pal.accent }} />
                          </span>
                        </div>
                        <span style={{ fontSize: 11.5, opacity: 0.72 }}>{pal.mood}</span>
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
                  {[["bg", "Background"], ["ink", "Text Ink"], ["accent", "Accent"]].map(([k, l]) => (
                    <SpField key={k} label={l}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, background: "var(--c-bg)", border: "1px solid var(--c-line-2)", padding: "4px 6px" }}>
                        <input type="color" value={page.theme[k]} onChange={e => updateSite(p => { p.theme[k] = e.target.value; return p; })} style={{ width: 26, height: 26, border: "none", background: "transparent", cursor: "pointer", flexShrink: 0 }} />
                        <input value={page.theme[k]} onChange={e => updateSite(p => { p.theme[k] = e.target.value; return p; })} style={{ flex: 1, minWidth: 0, border: "none", background: "transparent", color: "var(--c-ink)", fontFamily: "var(--f-mono)", fontSize: 11, outline: "none" }} />
                      </div>
                    </SpField>
                  ))}
                </div>
              </section>

              <section className="sp-card">
                <div style={{ ...spLabelStyle, color: "var(--c-amber)", marginBottom: 4 }}>GOOGLE FONTS LIBRARY</div>
                <h2 className="t-display" style={{ fontStyle: "italic", fontWeight: 400, fontSize: "1.4rem", margin: "0 0 12px" }}>Display & body typography</h2>

                <div className="sp-grid-even" style={{ marginBottom: 14 }}>
                  <SpField label="Headline Font">
                    <select value={SP_FONTS[page.theme.headlineFont] ? page.theme.headlineFont : ""} onChange={e => e.target.value && updateSite(p => { p.theme.headlineFont = e.target.value; return p; })} className="sp-inp">
                      {!SP_FONTS[page.theme.headlineFont] && <option value="">Custom: {page.theme.headlineFont}</option>}
                      {Object.entries(SP_FONTS).map(([k, f]) => <option key={k} value={k}>{f.label} ({f.cat})</option>)}
                    </select>
                  </SpField>
                  <SpField label="Body Font">
                    <select value={SP_FONTS[page.theme.bodyFont] ? page.theme.bodyFont : ""} onChange={e => e.target.value && updateSite(p => { p.theme.bodyFont = e.target.value; return p; })} className="sp-inp">
                      {!SP_FONTS[page.theme.bodyFont] && <option value="">Custom: {page.theme.bodyFont}</option>}
                      {Object.entries(SP_FONTS).map(([k, f]) => <option key={k} value={k}>{f.label} ({f.cat})</option>)}
                    </select>
                  </SpField>
                </div>

                <div className="sp-grid-even" style={{ marginBottom: 14 }}>
                  <SpField label="Load Any Google Font (Headline)">
                    <div style={{ display: "flex", gap: 6 }}>
                      <input value={customHeadFont} onChange={e => setCustomHeadFont(e.target.value)} placeholder="e.g. Libre Baskerville" className="sp-inp" />
                      <button type="button" onClick={() => { if (!customHeadFont.trim()) return; spInjectFont(customHeadFont.trim()); updateSite(p => { p.theme.headlineFont = customHeadFont.trim(); return p; }); }} className="sp-btn">Apply</button>
                    </div>
                  </SpField>
                  <SpField label="Load Any Google Font (Body)">
                    <div style={{ display: "flex", gap: 6 }}>
                      <input value={customBodyFont} onChange={e => setCustomBodyFont(e.target.value)} placeholder="e.g. Source Sans 3" className="sp-inp" />
                      <button type="button" onClick={() => { if (!customBodyFont.trim()) return; spInjectFont(customBodyFont.trim()); updateSite(p => { p.theme.bodyFont = customBodyFont.trim(); return p; }); }} className="sp-btn">Apply</button>
                    </div>
                  </SpField>
                </div>

                {/* Live Type Specimen Preview */}
                <div style={{ padding: 18, background: page.theme.bg, color: page.theme.ink, border: "1px solid var(--c-line)" }}>
                  <div style={{ fontFamily: "var(--f-mono)", fontSize: 10, letterSpacing: "0.14em", color: page.theme.accent, marginBottom: 6 }}>LIVE SPECIMEN PREVIEW</div>
                  <div style={{ fontFamily: spInjectFont(page.theme.headlineFont), fontStyle: "italic", fontSize: 28, lineHeight: 1.1 }}>{page.studioName} · The Held Image</div>
                  <p style={{ fontFamily: spInjectFont(page.theme.bodyFont), fontSize: 13.5, opacity: 0.78, margin: "8px 0 0", lineHeight: 1.55 }}>
                    Consistent typography pairs expressive display contrast with disciplined reading measure across every screen.
                  </p>
                </div>
              </section>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 20, minWidth: 0 }}>
              <section className="sp-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ ...spLabelStyle, color: "var(--c-amber)" }}>IDENTITY, DOMAIN & SEO</div>
                <SpField label="Studio Name">
                  <input value={page.studioName || ""} onChange={e => updateSite(p => { p.studioName = e.target.value; p.logo = { ...(p.logo || { kind: "wordmark" }), text: e.target.value }; return p; })} className="sp-inp" />
                </SpField>
                <div className="sp-grid-even">
                  <SpField label="Cina Subdomain">
                    <input value={page.domain || ""} onChange={e => updateSite(p => { p.domain = e.target.value; return p; })} className="sp-inp" />
                  </SpField>
                  <SpField label="Custom Apex Domain">
                    <input value={page.customDomain || ""} placeholder="films.yourdomain.com" onChange={e => updateSite(p => { p.customDomain = e.target.value; return p; })} className="sp-inp" />
                  </SpField>
                </div>
                <SpField label="Site SEO Title">
                  <input value={page.seo?.title || ""} onChange={e => updateSite(p => { p.seo = { ...(p.seo || {}), title: e.target.value }; return p; })} className="sp-inp" />
                </SpField>
                <SpField label="Site Meta Description">
                  <textarea value={page.seo?.description || ""} rows={3} onChange={e => updateSite(p => { p.seo = { ...(p.seo || {}), description: e.target.value }; return p; })} className="sp-inp" style={{ resize: "vertical" }} />
                </SpField>
              </section>

              <section className="sp-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ ...spLabelStyle, color: "var(--c-amber)" }}>CHROME & SHAPE CONTROLS</div>
                <div className="sp-grid-even">
                  <SpField label="Header Layout">
                    <select value={page.header?.preset || "wordmark-right"} onChange={e => updateSite(p => { p.header = { ...(p.header || {}), preset: e.target.value }; return p; })} className="sp-inp">
                      <option value="wordmark-right">Wordmark Left · Links Right</option>
                      <option value="wordmark-centered">Centered Signature</option>
                      <option value="wordmark-center">Centered (Classic)</option>
                      <option value="editorial-split">Editorial Broadsheet</option>
                      <option value="split-bar">Split Bar with CTA</option>
                      <option value="minimal-sticky">Minimal Sticky Bar</option>
                      <option value="stacked-serif">Stacked Serif</option>
                      <option value="sidebar-mark">Sidebar Mark</option>
                      <option value="hamburger">Compact Drawer</option>
                      <option value="logo-only">Wordmark Only</option>
                    </select>
                  </SpField>
                  <SpField label="Footer Layout">
                    <select value={page.footer?.preset || "stacked-mono"} onChange={e => updateSite(p => { p.footer = { ...(p.footer || {}), preset: e.target.value }; return p; })} className="sp-inp">
                      <option value="stacked-mono">Stacked Editorial</option>
                      <option value="directory">3-Column Directory</option>
                      <option value="single-line">Single-Line Colophon</option>
                    </select>
                  </SpField>
                </div>

                <div className="sp-grid-even">
                  <SpField label="Button Style">
                    <select value={page.theme?.btnStyle || "solid"} onChange={e => updateSite(p => { p.theme.btnStyle = e.target.value; return p; })} className="sp-inp">
                      <option value="solid">Solid Filled</option>
                      <option value="outline">Hairline Outline</option>
                      <option value="underline">Editorial Link</option>
                    </select>
                  </SpField>
                  <SpField label={`Font Scale (${(page.theme?.fontScale || 1).toFixed(2)}×)`}>
                    <input type="range" min="0.85" max="1.25" step="0.02" value={page.theme?.fontScale || 1.0} onChange={e => updateSite(p => { p.theme.fontScale = Number(e.target.value); return p; })} style={{ width: "100%", accentColor: "var(--c-amber)" }} />
                  </SpField>
                </div>
              </section>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}

Object.assign(window, { StudioSitePanel });
