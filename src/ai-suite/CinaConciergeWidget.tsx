import React, { useEffect, useRef, useState } from 'react';
import { float32ToPcm16Base64, pcm24Base64ToAudioBuffer } from './liveAudioUtils';
import { mountOrbGpuEngine, type OrbEngineHandle } from '../engines/orbGpuEngine';

export type SuiteStation =
  | 'chat'
  | 'live'
  | 'image'
  | 'video'
  | 'music'
  | 'transcribe'
  | 'scout'
  | 'analytics'
  | 'vault';

export type ConciergeTab = 'chat' | 'live';
type OrbVisualState = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'error';

interface CatalogFilmLite {
  id: string;
  title: string;
  kind?: string;
  genre?: string[];
  runtime?: string;
  rating?: number | string;
  creator?: string;
  logline?: string;
  branched?: boolean;
  trailer?: string;
}

interface LiveToolCall {
  id?: string;
  name?: string;
  args?: Record<string, unknown>;
}

interface SiteArchitectPlan {
  summary?: string;
  studioName?: string;
  theme?: {
    bg?: string;
    ink?: string;
    accent?: string;
    headlineFont?: string;
    bodyFont?: string;
    fontScale?: number;
    spacing?: number;
    radius?: number;
    btnRadius?: number;
    btnStyle?: string;
    grain?: number;
  };
  header?: { preset?: string; sticky?: boolean; transparent?: boolean };
  footer?: { preset?: string };
  defaultAnimation?: string;
  sections?: Array<{
    type: string;
    title?: string;
    inMenu?: boolean;
    width?: string;
    pad?: string;
    animate?: string;
    props?: Record<string, unknown>;
  }>;
  blogPosts?: Array<{ title: string; dek?: string; category?: string; body?: string }>;
  storeProducts?: Array<{ title: string; price?: number; kind?: string; description?: string; badge?: string }>;
  newsletterDraft?: { subject?: string; preheader?: string; body?: string };
}

declare global {
  interface Window {
    openCinaConcierge?: (mode?: ConciergeTab) => void;
    closeCinaConcierge?: () => void;
    toggleCinaConcierge?: (mode?: ConciergeTab) => void;
    openCinaAiChat?: (initialPrompt?: string) => void;
    CATALOG?: CatalogFilmLite[];
    SAVED?: Set<string> | string[];
    toggleSaved?: (id: string) => void;
    navigate?: (route: string) => void;
    CinaCommand?: { run: (text: string) => string | null };
    CinaAppearance?: { set: (patch: { mood?: string }) => void };
    openCinaAccountSettings?: (tab?: string) => void;
    toggleCinaAtlas?: (force?: boolean) => boolean;
    __cinaStudioGo?: (view: string, sub?: string) => void;
    CinaAuth?: { open: (opts?: Record<string, unknown>) => void };
    openSignIn?: () => void;
    toast?: (opts: { title?: string; text?: string; kind?: string }) => void;
    CinaVoice?: {
      on?: (fn: (state: string, level: number) => void) => () => void;
      state?: string;
      stop?: () => void;
      speak?: (text: string, voiceName?: string, onEnd?: () => void) => void;
    };
  }
}

function getCatalogList(): CatalogFilmLite[] {
  return Array.isArray(window.CATALOG) ? window.CATALOG : [];
}

function findMatchingFilms(query: string, kind = 'all'): CatalogFilmLite[] {
  const q = String(query || '').trim().toLowerCase();
  const list = getCatalogList().filter((f) => {
    if (kind === 'film') return f.kind !== 'series';
    if (kind === 'series') return f.kind === 'series';
    return true;
  });
  if (!q) return list.slice(0, 8);

  const tokens = q.split(/\s+/).filter(Boolean);
  const scored = list
    .map((f) => {
      const hay = [
        f.title,
        f.id,
        f.creator,
        (f.genre || []).join(' '),
        f.logline,
        f.branched ? 'branched interactive fork' : '',
        f.kind === 'series' ? 'series episodic show' : 'film movie feature',
      ]
        .join(' ')
        .toLowerCase();

      let score = 0;
      if (f.title?.toLowerCase() === q || f.id?.toLowerCase() === q) score += 100;
      else if (f.title?.toLowerCase().includes(q)) score += 45;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 10;
      }
      if (q.includes('short') && f.runtime && /\b(1\dm|2\dm|3\dm|[0-9]m)\b/i.test(f.runtime)) {
        score += 12;
      }
      return { film: f, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, 8).map((s) => s.film);
}

function navigateSurface(surface: string, path: string): string {
  const cleanSurface = String(surface || 'watch').toLowerCase();
  const rawPath = String(path || '/').trim();
  const currentFile = window.location.pathname.split('/').pop() || 'index.html';
  const onWatch = currentFile === '' || currentFile === 'index.html';
  const onStudio = currentFile.toLowerCase() === 'cina.html';
  const onProducers = currentFile.toLowerCase() === 'producers.html';

  if (cleanSurface === 'studio') {
    const station = rawPath.replace(/^#?\/?/, '');
    const routeSet = new Set(['dashboard', 'promo', 'analytics', 'site', 'new']);
    if (onStudio) {
      if (routeSet.has(station)) {
        window.dispatchEvent(new CustomEvent('cina:setRoute', { detail: station }));
      } else if (window.__cinaStudioGo) {
        window.__cinaStudioGo(station || 'chat');
      } else {
        window.dispatchEvent(new CustomEvent('cina:setRoute', { detail: 'studio' }));
        window.dispatchEvent(new CustomEvent('cina:setView', { detail: station || 'chat' }));
      }
    } else {
      window.location.href = station ? `Cina.html#${station}` : 'Cina.html';
    }
    return `Studio: ${station || 'slate'}`;
  }

  if (cleanSurface === 'producers') {
    const tab = rawPath.replace(/^#?\/?/, '') || 'market';
    if (onProducers) {
      window.location.hash = `#${tab}`;
    } else {
      window.location.href = `Producers.html#${tab}`;
    }
    return `Producers: ${tab}`;
  }

  if (cleanSurface === 'about') {
    if (rawPath === '/' || rawPath === '/manifesto' || rawPath === 'manifesto') {
      window.location.href = 'About.html';
      return 'About Cina Manifesto';
    }
    const aboutHash = rawPath.startsWith('/about') ? rawPath : `/about/${rawPath.replace(/^\/+/, '')}`;
    if (onWatch && window.navigate) {
      window.navigate(aboutHash);
    } else {
      window.location.href = `index.html#${aboutHash}`;
    }
    return aboutHash;
  }

  const watchPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  if (onWatch && window.navigate) {
    window.navigate(watchPath);
  } else {
    window.location.href = `index.html#${watchPath}`;
  }
  return watchPath;
}

async function executeUniversalVoiceTool(
  call: LiveToolCall,
  onEndSession: () => void
): Promise<Record<string, unknown>> {
  const name = call.name || '';
  const args = call.args || {};

  try {
    if (name === 'navigate_app') {
      const surface = String(args.surface || 'watch');
      const path = String(args.path || '/');
      const dest = navigateSurface(surface, path);
      return { ok: true, navigatedTo: dest, surface };
    }

    if (name === 'search_catalog') {
      const query = String(args.query || '');
      const kind = String(args.kind || 'all');
      const matches = findMatchingFilms(query, kind);
      return {
        ok: true,
        count: matches.length,
        matches: matches.map((f) => ({
          id: f.id,
          title: f.title,
          kind: f.kind || 'film',
          genre: f.genre,
          runtime: f.runtime,
          rating: f.rating,
          director: (f.creator || '').split('·')[0].trim(),
          branched: Boolean(f.branched),
          logline: f.logline,
        })),
      };
    }

    if (name === 'open_or_play_film') {
      const query = String(args.query || '');
      const autoplay = Boolean(args.autoplay);
      const matches = findMatchingFilms(query, 'all');
      const target = matches[0];
      if (!target) {
        return { ok: false, error: `No film or series found matching "${query}".` };
      }
      const route =
        target.kind === 'series'
          ? `/series/${target.id}`
          : autoplay && target.branched
          ? `/premiere/${target.id}`
          : `/film/${target.id}`;
      navigateSurface('watch', route);
      if (autoplay) {
        setTimeout(() => {
          const playBtn = document.querySelector<HTMLButtonElement>(
            'button[data-play-main="true"], .pm-hero__play, button[aria-label*="Play" i], button[aria-label*="Watch" i]'
          );
          playBtn?.click();
        }, 420);
      }
      return {
        ok: true,
        opened: target.title,
        id: target.id,
        kind: target.kind || 'film',
        route,
      };
    }

    if (name === 'manage_watchlist') {
      const action = String(args.action || 'toggle').toLowerCase();
      const q = String(args.query || 'current').trim();
      let targetId = '';
      let targetTitle = '';

      if (!q || q.toLowerCase() === 'current') {
        const hashParts = (window.location.hash || '').replace(/^#\/?/, '').split('/');
        if ((hashParts[0] === 'film' || hashParts[0] === 'series' || hashParts[0] === 'premiere') && hashParts[1]) {
          targetId = hashParts[1];
          const f = getCatalogList().find((x) => x.id === targetId);
          targetTitle = f?.title || targetId;
        }
      } else {
        const f = findMatchingFilms(q)[0];
        if (f) {
          targetId = f.id;
          targetTitle = f.title;
        }
      }

      if (!targetId) {
        return { ok: false, error: 'Could not identify which film to update on your watchlist.' };
      }

      const savedSet =
        window.SAVED instanceof Set
          ? window.SAVED
          : new Set(Array.isArray(window.SAVED) ? window.SAVED : []);
      const isSaved = savedSet.has(targetId);
      const shouldToggle =
        action === 'toggle' ||
        (action === 'add' && !isSaved) ||
        (action === 'remove' && isSaved);

      if (shouldToggle && typeof window.toggleSaved === 'function') {
        window.toggleSaved(targetId);
      }

      return {
        ok: true,
        film: targetTitle,
        saved: action === 'add' ? true : action === 'remove' ? false : !isSaved,
      };
    }

    if (name === 'set_display_mood') {
      const mood = String(args.mood || 'premiere').toLowerCase();
      const allowed = new Set(['premiere', 'programmer', 'darkroom', 'midnight', 'daylight']);
      const safeMood = allowed.has(mood) ? mood : 'premiere';
      document.body.dataset.cinaMood = safeMood;
      try {
        localStorage.setItem('cina:mood', safeMood);
      } catch {
        // ignore
      }
      if (window.CinaAppearance?.set) {
        window.CinaAppearance.set({ mood: safeMood });
      }
      return { ok: true, mood: safeMood };
    }

    if (name === 'open_ui_modal') {
      const modal = String(args.modal || '').toLowerCase();
      const tab = String(args.tab || 'profile').toLowerCase();
      if (modal === 'settings') {
        if (window.openCinaAccountSettings) {
          window.openCinaAccountSettings(tab);
        } else {
          navigateSurface('watch', `/account?tab=${encodeURIComponent(tab)}`);
        }
        return { ok: true, opened: 'settings', tab };
      }
      if (modal === 'workspace_atlas') {
        window.toggleCinaAtlas?.(true);
        return { ok: true, opened: 'workspace_atlas' };
      }
      if (modal === 'credits' || modal === 'team') {
        window.dispatchEvent(new CustomEvent('cina:openPanel', { detail: modal }));
        return { ok: true, opened: modal };
      }
      if (modal === 'signin') {
        if (window.CinaAuth?.open) window.CinaAuth.open({});
        else window.openSignIn?.();
        return { ok: true, opened: 'signin' };
      }
      if (modal.startsWith('ai_')) {
        const station = modal.replace('ai_', '') as SuiteStation;
        const map: Record<string, string> = {
          chat: 'chat',
          live: 'chat',
          image: 'board',
          video: 'generate',
          music: 'score',
          transcribe: 'script',
          scout: 'bible',
          vault: 'chat',
          analytics: 'analytics',
        };
        const subMap: Record<string, string> = {
          live: 'live',
          vault: 'vault',
          scout: 'scout',
        };
        if (subMap[station]) {
          try {
            sessionStorage.setItem('cina:pending-studio-sub', JSON.stringify({ view: map[station], sub: subMap[station] }));
          } catch {
            // ignore
          }
        }
        navigateSurface('studio', map[station] || 'chat');
        return { ok: true, opened: modal };
      }
      return { ok: false, error: `Unknown UI modal: ${modal}` };
    }

    if (name === 'studio_create_asset') {
      const tool = String(args.tool || '');
      const prompt = String(args.prompt || '').trim();
      const map: Record<string, SuiteStation> = {
        generate_image: 'image',
        generate_video: 'video',
        compose_score: 'music',
        scout_location: 'scout',
      };
      const station = map[tool] || 'chat';
      const targetView = station === 'image' ? 'board' : station === 'video' ? 'generate' : station === 'music' ? 'score' : 'bible';
      const currentFile = window.location.pathname.split('/').pop() || 'index.html';
      if (currentFile.toLowerCase() === 'cina.html') {
        window.dispatchEvent(new CustomEvent('cina:voiceStudioTrigger', { detail: { tool, prompt, station } }));
        navigateSurface('studio', targetView);
      } else {
        try {
          sessionStorage.setItem('cina:pending-studio-sub', JSON.stringify({ view: targetView, sub: station === 'scout' ? 'scout' : undefined, prompt }));
        } catch {
          // ignore
        }
        navigateSurface('studio', targetView);
      }
      return { ok: true, launchedTool: tool, prompt };
    }

    if (name === 'create_new_film') {
      const title = String(args.title || '').trim();
      const logline = String(args.logline || '').trim();
      const currentFile = window.location.pathname.split('/').pop() || 'index.html';
      if (currentFile.toLowerCase() === 'cina.html') {
        window.dispatchEvent(new CustomEvent('cina:setRoute', { detail: 'new' }));
        window.dispatchEvent(new CustomEvent('cina:newFilmSeed', { detail: { title, logline } }));
      } else {
        window.location.href = 'Cina.html#new';
      }
      return { ok: true, startedNewFilm: title || 'Untitled' };
    }

    if (name === 'end_voice_session') {
      setTimeout(() => onEndSession(), 900);
      return { ok: true, closing: true };
    }

    return { ok: false, error: `Unsupported action: ${name}` };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Action execution failed.',
    };
  }
}

export function applySiteArchitectPlanToStorage(plan: SiteArchitectPlan): void {
  try {
    if (Array.isArray(plan.blogPosts) && plan.blogPosts.length > 0) {
      const existing = JSON.parse(localStorage.getItem('cina:studio-notebook') || '[]');
      const list = Array.isArray(existing) ? existing : [];
      const today = new Date().toISOString().slice(0, 10);
      const added = plan.blogPosts.map((bp, idx) => ({
        id: `post-ai-${Date.now()}-${idx}`,
        title: bp.title || 'Untitled Dispatch',
        dek: bp.dek || '',
        category: bp.category || 'Essay',
        date: today,
        status: 'published',
        coverFilmId: 'll',
        blocks: [{ id: `blk-${idx}`, kind: 'p', value: bp.body || bp.dek || '' }],
      }));
      localStorage.setItem('cina:studio-notebook', JSON.stringify([...added, ...list]));
      window.dispatchEvent(new Event('cina:notebook-changed'));
    }

    if (Array.isArray(plan.storeProducts) && plan.storeProducts.length > 0) {
      const existing = JSON.parse(localStorage.getItem('cina:studio-store') || '[]');
      const list = Array.isArray(existing) ? existing : [];
      const added = plan.storeProducts.map((sp, idx) => ({
        id: `prod-ai-${Date.now()}-${idx}`,
        creatorId: 'voss',
        title: sp.title || 'Studio Edition',
        price: Number(sp.price) || 40,
        type: (sp.kind || 'EDITION').toUpperCase(),
        kind: (sp.kind || 'EDITION').toUpperCase(),
        status: 'active',
        swatch: plan.theme?.accent || '#E48D3C',
        color: plan.theme?.accent || '#E48D3C',
        desc: sp.description || '',
        description: sp.description || '',
        badge: sp.badge || 'NEW',
        variants: ['Standard'],
      }));
      localStorage.setItem('cina:studio-store', JSON.stringify([...added, ...list]));
      window.dispatchEvent(new Event('cina:store-changed'));
    }

    if (plan.newsletterDraft?.subject || plan.newsletterDraft?.body) {
      localStorage.setItem('cina:site-newsletter-draft', JSON.stringify(plan.newsletterDraft));
      window.dispatchEvent(new Event('cina:newsletter-changed'));
    }

    window.dispatchEvent(new CustomEvent('cina:ai-apply-site', { detail: plan }));
  } catch {
    // ignore storage errors
  }
}

function routeInlineStudioChat(initialPrompt?: string): void {
  if (initialPrompt && typeof initialPrompt === 'string') {
    try {
      sessionStorage.setItem('cina:pending-studio-prompt', initialPrompt);
    } catch {
      // ignore
    }
  }
  const currentFile = window.location.pathname.split('/').pop() || 'index.html';
  if (currentFile.toLowerCase() === 'cina.html') {
    const input = document.getElementById('ws-director-input') as HTMLInputElement | null;
    if (input) {
      if (initialPrompt) input.value = initialPrompt;
      input.focus();
      return;
    }
  }
  navigateSurface('studio', 'chat');
}

export const CinaConciergeWidget: React.FC<{
  onOpenChange?: (isOpen: boolean) => void;
}> = ({ onOpenChange }) => {
  const [orbState, setOrbState] = useState<OrbVisualState>('idle');

  const orbStateRef = useRef<OrbVisualState>('idle');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const liveWsRef = useRef<WebSocket | null>(null);
  const liveStreamRef = useRef<MediaStream | null>(null);
  const liveInputCtxRef = useRef<AudioContext | null>(null);
  const liveOutputCtxRef = useRef<AudioContext | null>(null);
  const liveProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const inputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const liveSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const liveNextStartRef = useRef<number>(0);

  const externalBusStateRef = useRef<{ state: string; level: number }>({ state: 'idle', level: 0 });
  const micLevelRef = useRef<number>(0);
  const outLevelRef = useRef<number>(0);

  const setSyncedState = (next: OrbVisualState) => {
    orbStateRef.current = next;
    setOrbState(next);
    const active = next !== 'idle' && next !== 'error';
    onOpenChange?.(active);
  };

  const stopLiveVoice = () => {
    if (liveProcessorRef.current) {
      try {
        liveProcessorRef.current.disconnect();
      } catch {
        // ignore
      }
      liveProcessorRef.current = null;
    }
    if (liveWsRef.current) {
      try {
        liveWsRef.current.close();
      } catch {
        // ignore
      }
      liveWsRef.current = null;
    }
    if (liveStreamRef.current) {
      for (const track of liveStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      liveStreamRef.current = null;
    }
    for (const src of liveSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    liveSourcesRef.current.clear();
    inputAnalyserRef.current = null;
    outputAnalyserRef.current = null;
    if (liveInputCtxRef.current) {
      liveInputCtxRef.current.close().catch(() => {});
      liveInputCtxRef.current = null;
    }
    if (liveOutputCtxRef.current) {
      liveOutputCtxRef.current.close().catch(() => {});
      liveOutputCtxRef.current = null;
    }
    liveNextStartRef.current = 0;
    micLevelRef.current = 0;
    outLevelRef.current = 0;
    setSyncedState('idle');
  };

  const startLiveVoice = async () => {
    if (orbStateRef.current !== 'idle' && orbStateRef.current !== 'error') {
      stopLiveVoice();
      return;
    }

    try {
      const response = await fetch('/api/ai/status', { cache: 'no-store' });
      const status = await response.json();
      if (!(response.ok && status.provider === 'dojo' && status.available === true && status.qualified === true)) {
        throw new Error('Dojo voice is not available. Continue manually.');
      }
    } catch {
      window.toast?.({ title: 'Dojo unavailable', text: 'Dojo voice is not available. Continue manually.', kind: 'bad' });
      return;
    }

    window.CinaVoice?.stop?.();
    setSyncedState('connecting');

    try {
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      liveStreamRef.current = micStream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      liveInputCtxRef.current = inputCtx;
      liveOutputCtxRef.current = outputCtx;
      liveNextStartRef.current = 0;

      const inAnalyser = inputCtx.createAnalyser();
      inAnalyser.fftSize = 128;
      inAnalyser.smoothingTimeConstant = 0.72;
      inputAnalyserRef.current = inAnalyser;

      const outAnalyser = outputCtx.createAnalyser();
      outAnalyser.fftSize = 128;
      outAnalyser.smoothingTimeConstant = 0.68;
      outAnalyser.connect(outputCtx.destination);
      outputAnalyserRef.current = outAnalyser;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/ws/live?voice=Kore&role=omni`;
      const ws = new WebSocket(wsUrl);
      liveWsRef.current = ws;

      ws.onopen = () => {
        const source = inputCtx.createMediaStreamSource(micStream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        liveProcessorRef.current = processor;

        processor.onaudioprocess = (ev) => {
          const activeWs = liveWsRef.current;
          if (!activeWs || activeWs.readyState !== WebSocket.OPEN) return;
          const samples = ev.inputBuffer.getChannelData(0);
          const base64Audio = float32ToPcm16Base64(samples, inputCtx.sampleRate);
          activeWs.send(JSON.stringify({ audio: base64Audio }));
        };

        source.connect(inAnalyser);
        source.connect(processor);
        processor.connect(inputCtx.destination);
      };

      ws.onmessage = async (event) => {
        let msg: {
          type?: string;
          audio?: string;
          error?: string;
          functionCalls?: LiveToolCall[];
        } | null = null;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (!msg) return;

        if (msg.type === 'ready') {
          setSyncedState('listening');
          return;
        }

        if (msg.type === 'audio' && msg.audio && liveOutputCtxRef.current) {
          const outCtx = liveOutputCtxRef.current;
          if (outCtx.state === 'suspended') {
            outCtx.resume().catch(() => {});
          }
          const audioBuffer = pcm24Base64ToAudioBuffer(outCtx, msg.audio);
          if (audioBuffer) {
            setSyncedState('speaking');
            const sourceNode = outCtx.createBufferSource();
            sourceNode.buffer = audioBuffer;
            if (outputAnalyserRef.current) {
              sourceNode.connect(outputAnalyserRef.current);
            } else {
              sourceNode.connect(outCtx.destination);
            }
            const startAt = Math.max(outCtx.currentTime, liveNextStartRef.current);
            sourceNode.start(startAt);
            liveNextStartRef.current = startAt + audioBuffer.duration;
            liveSourcesRef.current.add(sourceNode);
            sourceNode.onended = () => {
              liveSourcesRef.current.delete(sourceNode);
              if (
                liveSourcesRef.current.size === 0 &&
                orbStateRef.current === 'speaking'
              ) {
                setSyncedState('listening');
              }
            };
          }
          return;
        }

        if (msg.type === 'toolCall' && Array.isArray(msg.functionCalls)) {
          setSyncedState('thinking');
          const responses = [];
          for (const call of msg.functionCalls) {
            const result = await executeUniversalVoiceTool(call, stopLiveVoice);
            responses.push({
              id: call.id,
              name: call.name,
              response: result,
            });
          }
          if (liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN) {
            liveWsRef.current.send(JSON.stringify({ toolResponses: responses }));
          }
          if (liveSourcesRef.current.size === 0 && orbStateRef.current === 'thinking') {
            setSyncedState('listening');
          }
          return;
        }

        if (msg.type === 'interrupted' && liveOutputCtxRef.current) {
          for (const node of liveSourcesRef.current) {
            try {
              node.stop();
            } catch {
              // ignore
            }
          }
          liveSourcesRef.current.clear();
          liveNextStartRef.current = liveOutputCtxRef.current.currentTime;
          setSyncedState('listening');
          return;
        }

        if (msg.type === 'turnComplete') {
          if (liveSourcesRef.current.size === 0 && orbStateRef.current !== 'idle') {
            setSyncedState('listening');
          }
          return;
        }

        if (msg.type === 'error') {
          window.toast?.({
            title: 'Cina Voice',
            text: msg.error || 'Voice connection interrupted.',
            kind: 'bad',
          });
          stopLiveVoice();
        }
      };

      ws.onerror = () => {
        window.toast?.({
          title: 'Cina Voice',
          text: 'Unable to start live voice session right now.',
          kind: 'bad',
        });
        stopLiveVoice();
      };

      ws.onclose = () => {
        if (orbStateRef.current !== 'idle') {
          stopLiveVoice();
        }
      };
    } catch (err) {
      window.toast?.({
        title: 'Microphone access needed',
        text: err instanceof Error ? err.message : 'Allow microphone access to talk to Cina.',
        kind: 'bad',
      });
      stopLiveVoice();
    }
  };

  useEffect(() => {
    window.openCinaAiChat = (initialPrompt?: string) => {
      routeInlineStudioChat(initialPrompt);
    };
    window.openCinaConcierge = (mode?: ConciergeTab) => {
      if (mode === 'live') {
        void startLiveVoice();
      } else {
        routeInlineStudioChat();
      }
    };
    window.closeCinaConcierge = () => {
      stopLiveVoice();
    };
    window.toggleCinaConcierge = (mode?: ConciergeTab) => {
      if (mode === 'live' || !mode) {
        if (orbStateRef.current === 'idle' || orbStateRef.current === 'error') {
          void startLiveVoice();
        } else {
          stopLiveVoice();
        }
        return;
      }
      routeInlineStudioChat();
    };

    const unsubVoice = window.CinaVoice?.on?.((st, lvl) => {
      externalBusStateRef.current = { state: st, level: lvl || 0 };
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && orbStateRef.current !== 'idle') {
        stopLiveVoice();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      unsubVoice?.();
      window.removeEventListener('keydown', onKeyDown);
      stopLiveVoice();
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let disposed = false;
    let engine: OrbEngineHandle | null = null;
    let raf = 0;
    const freqBuf = new Uint8Array(64);
    let smoothMic = 0;
    let smoothOut = 0;
    let phase = 0;

    const readRms = (analyser: AnalyserNode | null) => {
      if (!analyser) return 0;
      analyser.getByteFrequencyData(freqBuf);
      let sum = 0;
      const len = Math.min(28, freqBuf.length);
      for (let i = 0; i < len; i++) sum += freqBuf[i];
      return Math.min(1, sum / (len * 140));
    };

    void mountOrbGpuEngine(canvas).then((handle) => {
      if (disposed) {
        handle.destroy();
        return;
      }
      engine = handle;
      const syncState = () => {
        if (disposed || !engine) return;
        const bus = externalBusStateRef.current;
        const liveState = orbStateRef.current;
        const effectiveState: OrbVisualState =
          liveState !== 'idle'
            ? liveState
            : bus.state === 'speaking'
            ? 'speaking'
            : bus.state === 'thinking'
            ? 'thinking'
            : 'idle';

        const rawMic = readRms(inputAnalyserRef.current);
        const rawOut = Math.max(
          readRms(outputAnalyserRef.current),
          bus.state === 'speaking' ? 0.55 + 0.35 * Math.sin(phase * 2.8) : 0
        );

        smoothMic += (rawMic - smoothMic) * 0.24;
        smoothOut += (rawOut - smoothOut) * 0.28;
        micLevelRef.current = smoothMic;
        outLevelRef.current = smoothOut;

        const energy =
          effectiveState === 'speaking'
            ? Math.max(0.28, smoothOut)
            : effectiveState === 'listening'
            ? Math.max(0.14, smoothMic)
            : effectiveState === 'thinking'
            ? 0.24
            : effectiveState === 'connecting'
            ? 0.16
            : 0.05;

        phase += 0.025 + energy * 0.095;
        engine.setState(effectiveState, energy);
        raf = requestAnimationFrame(syncState);
      };
      raf = requestAnimationFrame(syncState);
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      engine?.destroy();
    };
  }, []);

  const isActive = orbState !== 'idle' && orbState !== 'error';
  const label = isActive
    ? orbState === 'connecting'
      ? 'Connecting voice… click to stop'
      : orbState === 'listening'
      ? 'Listening… click to stop'
      : orbState === 'speaking'
      ? 'Speaking… click to stop'
      : 'Thinking… click to stop'
    : 'Start voice companion';

  return (
    <div className="cina-voice-orb-wrap" data-state={orbState}>
      <div className="cina-orb-dock">
        <button
          type="button"
          onClick={() => void startLiveVoice()}
          className={`cina-voice-orb ${isActive ? 'cina-voice-orb--active' : ''}`}
          aria-label={label}
          aria-pressed={isActive}
          title={label}
        >
          <canvas
            ref={canvasRef}
            className="cina-voice-orb__canvas"
            aria-hidden="true"
          />
        </button>
      </div>
    </div>
  );
};
