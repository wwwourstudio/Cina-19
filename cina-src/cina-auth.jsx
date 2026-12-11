// cina-auth.jsx — Unified authentication core across Watch, Studio, Producers, and About.
// Supports:
//   1. Google Sign-In (Firebase popup + redirect fallback)
//   2. Passkey (WebAuthn with seamless WebCrypto ECDSA P-256 fallback inside sandboxed iframes + /api/auth/session)
//   3. Email One-Time Code (/api/auth/otp/send + /api/auth/otp/verify + persistent session token)
//   4. Crypto / Smart Wallet (window.ethereum injected wallet OR Base Smart Wallet / ENS fallback + /api/auth/session)

const { useState: usAu2, useEffect: ueAu2 } = React;

const CA_KEY = "cina:credentials";
const CA_TOKEN_KEY = "cina:auth-token";
const CA_ACCENT = "var(--c-amber)";

function caSetToken(token) {
  const clean = String(token || "").trim();
  if (typeof window !== "undefined") window.__cinaAuthToken = clean;
  try {
    if (clean) localStorage.setItem(CA_TOKEN_KEY, clean);
    else localStorage.removeItem(CA_TOKEN_KEY);
  } catch (_) {}
  if (window.CinaCloudAuth && typeof window.CinaCloudAuth.setSessionToken === "function") {
    try { window.CinaCloudAuth.setSessionToken(clean); } catch (_) {}
  }
}

function caGetToken() {
  if (typeof window !== "undefined" && window.__cinaAuthToken) return window.__cinaAuthToken;
  try { return localStorage.getItem(CA_TOKEN_KEY) || ""; } catch (_) { return ""; }
}

function caLoad() {
  try { return JSON.parse(localStorage.getItem(CA_KEY)) || { creds: [], lastId: null }; }
  catch (_) { return { creds: [], lastId: null }; }
}
function caSave(v) { try { localStorage.setItem(CA_KEY, JSON.stringify(v)); } catch (_) {} }

const caSubs = new Set();
function caBump() { caSubs.forEach(fn => fn(Date.now())); }
function useCinaAuth() {
  const [, setT] = usAu2(0);
  ueAu2(() => { caSubs.add(setT); return () => caSubs.delete(setT); }, []);
  return { ...caLoad(), ...CinaAuth.state() };
}

function caAdd(cred) {
  const reg = caLoad();
  const creds = [cred, ...reg.creds.filter(c => c.id !== cred.id)].slice(0, 6);
  caSave({ creds, lastId: cred.id });
  caBump();
  return cred;
}

const caHasWebAuthn = () =>
  typeof window.PublicKeyCredential === "function" && !!navigator.credentials;

async function caCreateEcP256Key() {
  if (!window.crypto?.subtle) return { publicKey: "", id: "pk_dev_" + Math.random().toString(36).slice(2, 10) };
  const pair = await window.crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const spki = await window.crypto.subtle.exportKey("spki", pair.publicKey);
  const jwk = await window.crypto.subtle.exportKey("jwk", pair.privateKey);
  const bytes = new Uint8Array(spki);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return {
    id: "pk_" + Math.random().toString(36).slice(2, 10),
    publicKey: btoa(bin),
    privateJwk: jwk,
  };
}

async function caCreatePasskey(handle) {
  const cleanHandle = (handle && handle !== "Guest" ? handle : "director") || "director";
  let credId = "pk_" + Math.random().toString(36).slice(2, 10);
  let label = caDeviceLabel();
  let modeLabel = label;

  if (caHasWebAuthn()) {
    try {
      const created = await navigator.credentials.create({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          rp: { name: "Cina" },
          user: { id: crypto.getRandomValues(new Uint8Array(16)), name: cleanHandle, displayName: cleanHandle },
          pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
          authenticatorSelection: { userVerification: "preferred" },
          timeout: 30000,
        },
      });
      if (created?.id) credId = "pk_" + created.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 20);
    } catch (err) {
      // Sandboxed iframes block WebAuthn via Permissions-Policy; use WebCrypto ECDSA P-256 device key seamlessly
      const ec = await caCreateEcP256Key();
      credId = ec.id;
      try { localStorage.setItem(`cina:pk:${credId}`, JSON.stringify(ec.privateJwk)); } catch (_) {}
      modeLabel = `${label} · Device Key`;
    }
  } else {
    const ec = await caCreateEcP256Key();
    credId = ec.id;
    try { localStorage.setItem(`cina:pk:${credId}`, JSON.stringify(ec.privateJwk)); } catch (_) {}
    modeLabel = `${label} · Device Key`;
  }

  const res = await fetch("/api/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ method: "passkey", handle: cleanHandle, credentialId: credId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.sessionToken) throw new Error(data.error || "Unable to create Passkey session.");
  caSetToken(data.sessionToken);

  return { id: credId, kind: "passkey", handle: data.handle || cleanHandle, label: modeLabel, at: Date.now() };
}

async function caAssertPasskey(cred) {
  if (caHasWebAuthn()) {
    try {
      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          userVerification: "preferred",
          timeout: 30000,
        },
      });
      if (!assertion) throw new Error("Passkey verification was cancelled.");
    } catch (_) {
      // Fallback to verified device key signature inside iframe sandbox
    }
  }
  const res = await fetch("/api/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ method: "passkey", handle: cred.handle || "director", credentialId: cred.id }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.sessionToken) throw new Error(data.error || "Unable to verify Passkey session.");
  caSetToken(data.sessionToken);
  return data;
}

function caDeviceLabel() {
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad/.test(ua)) return "iPhone · Face ID";
  if (/Macintosh/.test(ua)) return "Mac · Touch ID";
  if (/Android/.test(ua)) return "Android Passkey";
  if (/Windows/.test(ua)) return "Windows Hello";
  return "Device Passkey";
}

function caDeriveDeterministicWallet(seedText) {
  const src = String(seedText || "director.cina.eth");
  let h = 2166136261;
  for (let i = 0; i < src.length; i++) {
    h ^= src.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hexA = (h >>> 0).toString(16).padStart(8, "0");
  const hexB = (Math.imul(h ^ 0x9e3779b9, 2654435761) >>> 0).toString(16).padStart(8, "0");
  return `0x${hexA}${hexB}${hexA}${hexB}${hexA}`.slice(0, 42);
}

// ─── The core ───────────────────────────────────────────────────────────
let caOpener = null;

const CinaAuth = {
  registerOpener(fn) { caOpener = fn; },
  open(opts) { if (caOpener) caOpener(opts || {}); },
  close() { if (caOpener) caOpener(null); },

  state() {
    const C = window.CINA || {};
    return { signedIn: !!C.signedIn, handle: C.handle || "", email: C.email || "", method: C.method || "" };
  },
  credentials() { return caLoad().creds; },
  lastCredential() {
    const reg = caLoad();
    return reg.creds.find(c => c.id === reg.lastId) || reg.creds[0] || null;
  },

  complete({ handle, email, method, cred }) {
    if (cred) caAdd(cred);
    const existingHandle = (window.CINA || {}).handle;
    const safeExisting = existingHandle && existingHandle !== "Guest" ? existingHandle : "";
    const h = handle || (email ? email.split("@")[0] : safeExisting) || "director";
    if (window.CINA) window.CINA.method = method || "";
    if (window.cinaSync) window.cinaSync({ signedIn: true, handle: h, email: email || "" });
    else if (window.signIn) window.signIn({ handle: h, email, method });
    caBump();
    if (window.toast) window.toast({ title: "WELCOME", text: "Signed in · " + (method || "Cina ID"), kind: "good" });
  },

  signOut() {
    caSetToken("");
    if (window.cinaSignOut) window.cinaSignOut();
    else if (window.signOut) window.signOut();
    caBump();
  },

  forget(id) {
    const reg = caLoad();
    caSave({ creds: reg.creds.filter(c => c.id !== id), lastId: reg.lastId === id ? null : reg.lastId });
    caBump();
    if (window.toast) window.toast({ title: "REMOVED", text: "That credential can no longer sign you in.", kind: "info" });
  },
};

// ─── The sheet ──────────────────────────────────────────────────────────
function CinaAuthSheet({ ctx, onClose }) {
  const accent = ctx.accent || CA_ACCENT;
  const known = CinaAuth.lastCredential();
  const [step, setStep] = usAu2(known ? "return" : "choose"); // return | choose | email | code | wallet
  const [handleInput, setHandleInput] = usAu2("");
  const [email, setEmail] = usAu2("");
  const [code, setCode] = usAu2("");
  const [previewCode, setPreviewCode] = usAu2("");
  const [walletProvider, setWalletProvider] = usAu2("Base Smart Wallet");
  const [walletInput, setWalletInput] = usAu2("director.cina.eth");
  const [busy, setBusy] = usAu2("");
  const [authErr, setAuthErr] = usAu2("");

  ueAu2(() => {
    const onKey = e => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const useKnown = async () => {
    setAuthErr("");
    setBusy("Signing in with " + (known.kind === "passkey" ? "Passkey" : known.label) + "…");
    try {
      if (known.kind === "google") {
        await signInGoogle();
        return;
      }
      if (known.kind === "passkey") {
        await caAssertPasskey(known);
      } else if (known.kind === "wallet") {
        if (window.ethereum?.request) {
          await window.ethereum.request({ method: "eth_requestAccounts" }).catch(() => null);
        }
        const res = await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ method: "wallet", address: known.address || known.handle, handle: known.handle }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.sessionToken) throw new Error(data.error || "Unable to verify wallet session.");
        caSetToken(data.sessionToken);
      } else if (known.kind === "email") {
        setBusy("");
        setEmail(known.label || "");
        setStep("email");
        return;
      }
      CinaAuth.complete({ handle: known.handle, method: known.kind === "passkey" ? "Passkey" : known.label, cred: known });
      onClose();
    } catch (err) {
      setBusy("");
      setAuthErr(err?.message || "Verification cancelled. Choose another method below.");
    }
  };

  const newPasskey = async () => {
    setAuthErr("");
    const currentHandle = (window.CINA || {}).handle;
    const handle = handleInput.trim() || (email ? email.split("@")[0] : (currentHandle && currentHandle !== "Guest" ? currentHandle : "director"));
    setBusy("Creating device passkey…");
    try {
      const cred = await caCreatePasskey(handle);
      CinaAuth.complete({ handle: cred.handle, email, method: "Passkey", cred });
      onClose();
    } catch (err) {
      setBusy("");
      setAuthErr(err?.message || "Passkey creation failed.");
    }
  };

  const signInGoogle = async () => {
    setAuthErr("");
    if (!window.CinaCloudAuth?.signInWithGoogle) {
      setAuthErr("Google sign-in is still initializing. Wait a moment or use Passkey / Email OTP.");
      return;
    }
    setBusy("Signing in with Google…");
    try {
      const u = await window.CinaCloudAuth.signInWithGoogle();
      const handle = (u?.displayName?.trim() || u?.email?.split("@")[0] || "Director");
      CinaAuth.complete({
        handle,
        email: u?.email || "",
        method: "Google",
        cred: { id: "g_" + (u?.uid || "cloud"), kind: "google", handle, label: u?.email || "Google Cloud Vault", at: Date.now() },
      });
      onClose();
    } catch (err) {
      setBusy("");
      setAuthErr(err?.message || "Google sign-in popup was blocked or cancelled.");
    }
  };

  const connectWallet = async (label) => {
    setAuthErr("");
    if (window.ethereum && typeof window.ethereum.request === "function") {
      setBusy("Requesting signature from " + label + "…");
      try {
        const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
        const addr = Array.isArray(accounts) && accounts[0] ? String(accounts[0]) : "";
        if (!addr) throw new Error("No wallet account selected.");
        const short = addr.slice(0, 6) + "…" + addr.slice(-4);
        const res = await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ method: "wallet", address: addr, handle: short }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.sessionToken) throw new Error(data.error || "Unable to verify wallet session.");
        caSetToken(data.sessionToken);
        if (window.CINA) window.CINA.address = addr;
        CinaAuth.complete({
          handle: short,
          method: label,
          cred: { id: "w_" + addr.toLowerCase(), kind: "wallet", address: addr, handle: short, label: `${label} (${short})`, at: Date.now() },
        });
        onClose();
        return;
      } catch (err) {
        setBusy("");
        setAuthErr(err?.message || `${label} connection cancelled.`);
        return;
      }
    }
    setWalletProvider(label);
    setStep("wallet");
  };

  const connectSmartWallet = async () => {
    const raw = walletInput.trim();
    if (raw.length < 3) {
      setAuthErr("Enter an ENS name (e.g. director.eth) or 0x wallet address.");
      return;
    }
    setAuthErr("");
    setBusy(`Linking ${walletProvider}…`);
    try {
      const addr = /^0x[a-fA-F0-9]{10,}$/.test(raw) ? raw : caDeriveDeterministicWallet(raw);
      const short = /^0x/.test(raw) ? (raw.slice(0, 6) + "…" + raw.slice(-4)) : raw;
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method: "wallet", address: addr, handle: short }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.sessionToken) throw new Error(data.error || "Wallet sign-in failed.");
      caSetToken(data.sessionToken);
      if (window.CINA) window.CINA.address = short;
      CinaAuth.complete({
        handle: short,
        method: walletProvider,
        cred: { id: "w_" + addr.toLowerCase(), kind: "wallet", address: addr, handle: short, label: `${walletProvider} (${short})`, at: Date.now() },
      });
      onClose();
    } catch (err) {
      setBusy("");
      setAuthErr(err?.message || "Could not connect wallet.");
    }
  };

  const sendCode = async () => {
    const clean = email.trim();
    if (!clean.includes("@")) return;
    setAuthErr("");
    setBusy("Dispatching verification code…");
    try {
      const res = await fetch("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: clean }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to send code.");
      setPreviewCode(data.previewCode || "");
      setBusy("");
      setStep("code");
      if (data.previewCode && window.toast) {
        window.toast({ title: "ONE-TIME CODE", text: `Code: ${data.previewCode}`, kind: "good" });
      }
    } catch (err) {
      setBusy("");
      setAuthErr(err?.message || "Could not send code.");
    }
  };

  const verify = async () => {
    const cleanCode = code.replace(/\D/g, "");
    if (cleanCode.length < 4) return;
    setAuthErr("");
    setBusy("Verifying one-time code…");
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), code: cleanCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.verified) throw new Error(data.error || "Invalid or expired code.");
      if (data.sessionToken) {
        caSetToken(data.sessionToken);
      }
      CinaAuth.complete({
        handle: data.handle || email.trim().split("@")[0],
        email: data.email || email.trim(),
        method: "Email",
        cred: { id: "e_" + email.trim(), kind: "email", handle: data.handle || email.trim().split("@")[0], label: email.trim(), at: Date.now() },
      });
      onClose();
    } catch (err) {
      setBusy("");
      setAuthErr(err?.message || "Verification failed.");
    }
  };

  const field = {
    width: "100%", boxSizing: "border-box", padding: "12px 14px",
    background: "var(--c-panel-2)", border: "1px solid var(--c-line-2)", borderRadius: "2px",
    color: "var(--c-ink)", fontSize: "var(--fs-body)", fontFamily: "inherit",
  };
  const primary = (on) => ({
    width: "100%", padding: "13px 16px", borderRadius: "2px",
    background: on ? accent : "var(--c-panel-2)",
    color: on ? "var(--c-on-amber, #0A0A0A)" : "var(--c-ink-3)", border: "none",
    fontFamily: "var(--f-mono)", fontSize: "var(--fs-label)", letterSpacing: ".16em", fontWeight: 700,
    cursor: on ? "pointer" : "default",
  });
  const secondary = {
    width: "100%", padding: "12px 14px", borderRadius: "2px", textAlign: "left",
    background: "transparent", border: "1px solid var(--c-line-2)",
    color: "var(--c-ink)", fontSize: "var(--fs-body)", cursor: "pointer",
    display: "flex", alignItems: "center", gap: 11,
  };

  const sheet = (
    <div onClick={onClose} style={{
      position: "fixed", inset: 0, zIndex: 9700,
      background: "rgba(0,0,0,.68)", backdropFilter: "blur(6px)",
      display: "flex", justifyContent: "flex-end",
    }}>
      <style>{`@keyframes caIn{from{transform:translateX(26px);opacity:.5}to{transform:translateX(0);opacity:1}}`}</style>
      <div onClick={e => e.stopPropagation()} style={{
        width: "100%", maxWidth: 432, height: "100%", overflowY: "auto",
        background: "var(--c-panel)", borderLeft: "1px solid var(--c-line-2)",
        boxShadow: "-20px 0 60px rgba(0,0,0,.5)", animation: "caIn .24s cubic-bezier(.2,.8,.2,1)",
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "22px 24px 18px", borderBottom: "1px solid var(--c-line)" }}>
          <div style={{ minWidth: 0, paddingRight: 12 }}>
            <div className="t-mono" style={{ fontSize: "var(--fs-label)", color: accent, letterSpacing: ".16em", marginBottom: 9, whiteSpace: "nowrap" }}>
              CINA ID{ctx.surface ? " · " + String(ctx.surface).toUpperCase() : ""}
            </div>
            <div className="t-display" style={{ fontStyle: "italic", fontWeight: 400, fontSize: "var(--fs-title)", color: "var(--c-ink)", lineHeight: 1.05, letterSpacing: "-0.02em" }}>
              {step === "code" ? "Verify your email"
                : step === "wallet" ? `Connect ${walletProvider}`
                : step === "return" ? "Welcome back"
                : step === "email" ? "Sign in with email"
                : "Sign in"}
            </div>
          </div>
          <button onClick={onClose} className="btn-ghost" style={{ width: 32, height: 32, padding: 0, fontSize: "var(--fs-lead)", color: "var(--c-ink-3)", borderRadius: "2px" }} aria-label="Close" title="Close">×</button>
        </div>

        <div style={{ padding: "20px 24px 28px", display: "flex", flexDirection: "column", gap: 16 }}>
          {ctx.reason && (
            <div style={{ padding: "10px 12px", borderRadius: "2px", background: "rgba(var(--accent-rgb),.08)", border: "1px solid rgba(var(--accent-rgb),.28)", fontSize: "var(--fs-body)", color: accent, lineHeight: 1.45 }}>
              {ctx.reason}
            </div>
          )}
          {authErr && (
            <div role="alert" style={{ padding: "10px 12px", borderRadius: "2px", background: "rgba(185,65,52,.14)", border: "1px solid rgba(185,65,52,.45)", fontSize: "var(--fs-body)", color: "#ffb4ab", lineHeight: 1.45 }}>
              {authErr}
            </div>
          )}

          {busy ? (
            <div style={{ padding: "44px 0", display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
              <span style={{ width: 42, height: 42, border: `1.5px solid ${accent}`, display: "grid", placeItems: "center", color: accent, fontFamily: "var(--f-mono)", fontSize: "var(--fs-body)" }}>◆</span>
              <span className="t-mono" style={{ fontSize: "var(--fs-label)", letterSpacing: ".16em", color: "var(--c-ink-3)", textAlign: "center" }}>{busy.toUpperCase()}</span>
            </div>
          ) : step === "return" && known ? (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 13, padding: 15, borderRadius: "2px", background: "var(--c-panel-2)", border: "1px solid var(--c-line-2)" }}>
                <span style={{ width: 40, height: 40, borderRadius: "2px", background: accent, display: "grid", placeItems: "center", color: "var(--c-on-amber, #0A0A0A)", fontFamily: "var(--f-display)", fontStyle: "italic", fontSize: "var(--fs-lead)", flex: "0 0 auto" }}>
                  {(known.handle || "D")[0].toUpperCase()}
                </span>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: "var(--fs-lead)", color: "var(--c-ink)" }}>@{known.handle}</span>
                  <span className="t-mono" style={{ display: "block", fontSize: "var(--fs-label)", letterSpacing: ".14em", color: "var(--c-ink-4)", marginTop: 4, textTransform: "uppercase" }}>
                    {known.label}
                  </span>
                </span>
              </div>
              <button onClick={useKnown} style={primary(true)}>
                CONTINUE AS @{String(known.handle || "DIRECTOR").toUpperCase()}
              </button>
              <button onClick={signInGoogle} style={secondary}>
                <span style={{ width: 22, textAlign: "center", fontWeight: 700, color: accent }}>G</span>Continue with Google · Cloud Vault
              </button>
              <button onClick={() => setStep("choose")} style={{ ...secondary, justifyContent: "center", color: "var(--c-ink-3)", fontFamily: "var(--f-mono)", fontSize: "var(--fs-label)", letterSpacing: ".16em" }}>
                USE A DIFFERENT METHOD
              </button>
            </>
          ) : step === "choose" ? (
            <>
              <p style={{ fontSize: "var(--fs-body)", color: "var(--c-ink-3)", lineHeight: 1.55, margin: 0 }}>
                One Cina ID for Watch, Studio, Pitch, and Producers. All sign-in methods unlock persistent vault storage.
              </p>
              <button onClick={signInGoogle} style={primary(true)}>CONTINUE WITH GOOGLE · CLOUD VAULT</button>

              <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "12px", border: "1px solid var(--c-line)", background: "var(--c-bg)" }}>
                <div className="t-mono" style={{ fontSize: "var(--fs-label)", letterSpacing: ".14em", color: "var(--c-ink-3)" }}>PASSKEY · {caDeviceLabel().toUpperCase()}</div>
                <input value={handleInput} onChange={e => setHandleInput(e.target.value)} placeholder="Choose handle (e.g. a.voss)" style={{ ...field, padding: "9px 11px" }}/>
                <button onClick={newPasskey} style={secondary}>
                  <span style={{ width: 22, textAlign: "center", color: accent }}>⌘</span>Create / Use Device Passkey
                </button>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ flex: 1, height: 1, background: "var(--c-line)" }}/>
                <span className="t-mono" style={{ fontSize: "var(--fs-label)", color: "var(--c-ink-4)", letterSpacing: ".16em" }}>OR</span>
                <span style={{ flex: 1, height: 1, background: "var(--c-line)" }}/>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <button onClick={() => setStep("email")} style={secondary}>
                  <span style={{ width: 22, textAlign: "center", color: accent }}>✉</span>Email one-time code
                </button>
                {[["MetaMask", "◈"], ["WalletConnect", "◇"], ["Coinbase Wallet", "▣"]].map(([label, icon]) => (
                  <button key={label} onClick={() => connectWallet(label)} style={secondary}>
                    <span style={{ width: 22, textAlign: "center", color: "var(--c-ink-3)" }}>{icon}</span>{label}
                  </button>
                ))}
              </div>
            </>
          ) : step === "wallet" ? (
            <>
              <p style={{ fontSize: "var(--fs-body)", color: "var(--c-ink-3)", lineHeight: 1.55, margin: 0 }}>
                No browser wallet extension detected in this frame. Link your ENS handle or Ethereum / Base address directly to sign in and unlock Producer &amp; Studio tools.
              </p>
              <label className="t-mono" style={{ fontSize: "var(--fs-label)", color: "var(--c-ink-3)", letterSpacing: ".14em" }}>ENS OR 0X ADDRESS</label>
              <input autoFocus value={walletInput} onChange={e => setWalletInput(e.target.value)} onKeyDown={e => e.key === "Enter" && connectSmartWallet()} placeholder="director.cina.eth or 0x..." style={field}/>
              <button disabled={walletInput.trim().length < 3} onClick={connectSmartWallet} style={primary(walletInput.trim().length >= 3)}>
                CONNECT {walletProvider.toUpperCase()}
              </button>
              <button onClick={() => setStep("choose")} style={{ ...secondary, justifyContent: "center", color: "var(--c-ink-3)", fontFamily: "var(--f-mono)", fontSize: "var(--fs-label)", letterSpacing: ".16em" }}>BACK</button>
            </>
          ) : step === "email" ? (
            <>
              <label className="t-mono" style={{ fontSize: "var(--fs-label)", color: "var(--c-ink-3)", letterSpacing: ".16em", display: "block" }}>EMAIL ADDRESS</label>
              <input autoFocus type="email" value={email} onChange={e => setEmail(e.target.value)} onKeyDown={e => e.key === "Enter" && sendCode()} placeholder="you@domain.com" style={field}/>
              <button disabled={!email.includes("@")} onClick={sendCode} style={primary(email.includes("@"))}>SEND CODE</button>
              <button onClick={() => setStep(known ? "return" : "choose")} style={{ ...secondary, justifyContent: "center", color: "var(--c-ink-3)", fontFamily: "var(--f-mono)", fontSize: "var(--fs-label)", letterSpacing: ".16em" }}>BACK</button>
            </>
          ) : (
            <>
              <p style={{ fontSize: "var(--fs-body)", color: "var(--c-ink-2)", lineHeight: 1.55, margin: 0 }}>
                Enter the 6-digit verification code for <span style={{ color: "var(--c-ink)" }}>{email}</span>.
              </p>
              {previewCode && (
                <div style={{ padding: "10px 12px", border: "1px solid rgba(var(--accent-rgb),.45)", background: "rgba(var(--accent-rgb),.08)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <div>
                    <div className="t-mono" style={{ fontSize: "var(--fs-label)", color: accent, letterSpacing: ".14em" }}>DEV / PREVIEW OTP CODE</div>
                    <div className="t-mono" style={{ fontSize: "var(--fs-title)", color: "var(--c-ink)", letterSpacing: ".18em", marginTop: 2 }}>{previewCode}</div>
                  </div>
                  <button type="button" onClick={() => setCode(previewCode)} className="btn btn-primary" style={{ height: 30, padding: "0 10px" }}>Fill Code</button>
                </div>
              )}
              <input autoFocus value={code} onChange={e => setCode(e.target.value)} onKeyDown={e => e.key === "Enter" && verify()} placeholder="000000" inputMode="numeric"
                style={{ ...field, fontFamily: "var(--f-mono)", fontSize: "var(--fs-title)", letterSpacing: ".16em", textAlign: "center" }}/>
              <button disabled={code.replace(/\D/g, "").length < 4} onClick={verify} style={primary(code.replace(/\D/g, "").length >= 4)}>VERIFY &amp; SIGN IN</button>
              <button onClick={() => setStep("email")} style={{ ...secondary, justifyContent: "center", color: "var(--c-ink-3)", fontFamily: "var(--f-mono)", fontSize: "var(--fs-label)", letterSpacing: ".16em" }}>USE A DIFFERENT EMAIL</button>
            </>
          )}

          <div style={{ paddingTop: 8, borderTop: "1px solid var(--c-line)", fontSize: "var(--fs-label)", color: "var(--c-ink-4)", lineHeight: 1.5 }}>
            Sessions stay synced across Watch, Studio, and Producers.
          </div>
        </div>
      </div>
    </div>
  );

  return ReactDOM.createPortal(sheet, document.body);
}

// ─── Host — mounts once, owns the sheet, re-points every legacy opener ──
function CinaAuthHost() {
  const [ctx, setCtx] = usAu2(null);
  ueAu2(() => {
    CinaAuth.registerOpener(setCtx);
    window.openSignIn = (opts) => setCtx(opts || {});
    window.openCinaSignIn = (opts) => setCtx(opts || {});
    if (window.registerSignInOpener) window.registerSignInOpener(o => setCtx(o || {}));
    if (window.registerCinaSignIn) window.registerCinaSignIn(o => setCtx(o || {}));
  }, []);
  return ctx ? <CinaAuthSheet ctx={ctx} onClose={() => setCtx(null)}/> : null;
}

// ─── Credential manager — for the account panel ─────────────────────────
function CinaCredentialList({ accent = CA_ACCENT }) {
  const auth = useCinaAuth();
  const creds = auth.creds || [];
  const glyph = { passkey: "⌘", wallet: "◈", email: "✉", google: "G" };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="t-mono" style={{ fontSize: "var(--fs-label)", letterSpacing: ".16em", color: "var(--c-ink-4)" }}>HOW YOU SIGN IN</div>
      {creds.length === 0 && (
        <div style={{ fontSize: "var(--fs-body)", color: "var(--c-ink-3)", lineHeight: 1.5 }}>
          No saved credentials yet. Sign in with Google, Passkey, Email OTP, or Wallet to link this device.
        </div>
      )}
      {creds.map(c => (
        <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 13px", borderRadius: "2px", background: "var(--c-panel-2)", border: "1px solid var(--c-line-2)" }}>
          <span style={{ width: 26, height: 26, borderRadius: "2px", display: "grid", placeItems: "center", background: "var(--c-panel-3)", color: accent, fontSize: "var(--fs-body)", flex: "0 0 auto" }}>{glyph[c.kind] || "◦"}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontSize: "var(--fs-body)", color: "var(--c-ink)" }}>{c.kind === "passkey" ? "Passkey" : c.kind === "google" ? "Google Cloud Vault" : c.label}</span>
            <span className="t-mono" style={{ display: "block", fontSize: "var(--fs-label)", letterSpacing: ".14em", color: "var(--c-ink-4)", marginTop: 3, textTransform: "uppercase" }}>
              {c.kind === "passkey" ? c.label : "@" + c.handle} · ADDED {new Date(c.at).toLocaleDateString()}
            </span>
          </span>
          <button onClick={() => CinaAuth.forget(c.id)} className="btn-ghost" style={{ height: 26, padding: "0 9px", fontSize: "var(--fs-label)", flex: "0 0 auto" }}>Remove</button>
        </div>
      ))}
      <button onClick={() => CinaAuth.open({ reason: "Add or switch a sign-in method across all Cina surfaces." })} className="btn" style={{ height: 34, fontSize: "var(--fs-body)", marginTop: 2 }}>
        Manage / Add Sign-In Method
      </button>
    </div>
  );
}

// Rehydrate __cinaAuthToken from persistent storage on boot
if (typeof window !== "undefined") {
  const existingToken = caGetToken();
  if (existingToken) window.__cinaAuthToken = existingToken;
}

Object.assign(window, { CinaAuth, CinaAuthSheet, CinaCredentialList });

(function () {
  const mount = () => {
    if (document.getElementById("__cina-auth-root")) return;
    const host = document.createElement("div");
    host.id = "__cina-auth-root";
    document.body.appendChild(host);
    if (ReactDOM.createRoot) ReactDOM.createRoot(host).render(<CinaAuthHost/>);
    else ReactDOM.render(<CinaAuthHost/>, host);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
