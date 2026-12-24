import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Modality, ThinkingLevel, Type, type FunctionDeclaration, type FunctionResponse, type LiveServerMessage } from '@google/genai';
import { optionalAuth, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  hashOtpCode,
  isValidEmail,
  issueSignedEmailSession,
  issueSignedSession,
  normalizeEmail,
  verifySignedSession,
} from './src/lib/session-token.ts';
import {
  createFormSubmission,
  createOrAppendChatTurn,
  createSiteOrder,
  createUserProject,
  deleteAuthOtp,
  deleteUserAsset,
  deleteUserProject,
  getAuthOtp,
  getProducerHoldingsState,
  getSiteConfig,
  getThreadMessages,
  getWatchUserState,
  incrementAuthOtpAttempts,
  listFormSubmissions,
  listOrdersBySession,
  listUserAssets,
  listUserProjects,
  listUserScoutReports,
  listUserThreads,
  saveAuthOtp,
  saveScoutReport,
  saveUserAsset,
  syncOrFetchUser,
  upsertProducerHoldingsState,
  upsertSiteConfig,
  upsertWatchUserState,
} from './src/db/queries.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProduction = process.env.NODE_ENV === 'production';
const cliPortIdx = process.argv.indexOf('--port');
const cliPort =
  cliPortIdx !== -1 && process.argv[cliPortIdx + 1]
    ? Number(process.argv[cliPortIdx + 1])
    : null;
const PORT = cliPort || (isProduction ? Number(process.env.PORT || 3000) : 3000);

function getGenAI(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is missing. Please verify your attached API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseDataUrl(input: string): { mimeType: string; data: string } | null {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  const match = trimmed.match(/^data:([^;,]+);base64,([\s\S]+)$/);
  if (match) {
    return {
      mimeType: match[1].trim(),
      data: match[2].replace(/\s+/g, ''),
    };
  }
  return null;
}

function formatGeminiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error || 'Unknown Gemini API error');
  const upper = raw.toUpperCase();

  if (upper.includes('GEMINI_API_KEY IS MISSING')) {
    return { status: 503, message: 'AI generation is awaiting a Gemini API key in Settings > Secrets.' };
  }
  if (upper.includes('PERMISSION_DENIED') || upper.includes('API_KEY_INVALID') || upper.includes('403')) {
    return {
      status: 403,
      message: 'API key permission rejected. Check or select a valid key in Settings > Secrets.',
    };
  }
  if (upper.includes('RESOURCE_EXHAUSTED') || upper.includes('429')) {
    return {
      status: 429,
      message: 'AI quota temporarily reached. Try again shortly or upgrade your key in Settings > Secrets.',
    };
  }
  console.error('Gemini route failure:', raw);
  return {
    status: 500,
    message: 'Unable to complete the AI request right now. Please try again shortly.',
  };
}

function createRateLimiter(opts: { windowMs: number; max: number; message: string }) {
  const buckets = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const ipRaw = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim()
      || req.ip
      || req.socket.remoteAddress
      || 'unknown';
    const ip = String(ipRaw).slice(0, 64);
    const now = Date.now();
    const cutoff = now - opts.windowMs;
    const prev = buckets.get(ip) || [];
    const active = prev.filter((ts) => ts > cutoff);
    if (active.length >= opts.max) {
      res.status(429).json({ error: opts.message });
      return;
    }
    active.push(now);
    buckets.set(ip, active);
    if (buckets.size > 4000) {
      for (const [k, stamps] of buckets.entries()) {
        if (!stamps.some((ts) => ts > cutoff)) buckets.delete(k);
      }
    }
    next();
  };
}

function normalizeStudioId(raw: unknown): string {
  const cleaned = String(raw || '').trim().toLowerCase();
  return /^[a-z0-9_-]{1,48}$/.test(cleaned) ? cleaned : '';
}

function resolveSessionKey(req: AuthRequest): string | null {
  if (req.user?.uid) return `uid:${req.user.uid}`;
  const otpToken = String(req.headers['x-cina-auth-token'] || '').trim();
  if (otpToken) {
    const verified = verifySignedSession(otpToken);
    if (verified) return verified.uid.includes(':') ? verified.uid : `email:${verified.email}`;
  }
  const sidRaw = String(req.headers['x-cina-session'] || '').trim();
  if (/^[a-zA-Z0-9_-]{8,64}$/.test(sidRaw)) {
    return `anon:${sidRaw}`;
  }
  return null;
}

const PERSONA_PROMPTS: Record<string, string> = {
  showrunner:
    'You are an acclaimed cinema showrunner and screenplay architect inside Cina Studio. Craft vivid dramatic beats, subtext-rich dialogue, scene breakdowns, and branching narrative arcs with concise, high-taste precision.',
  cinematographer:
    'You are an award-winning Director of Photography and visual worldbuilder inside Cina Studio. Specify focal lengths, lighting ratios, camera movement, film stock textures, blocking, and color palettes.',
  producer:
    'You are an executive film producer, festival strategist, and financing architect inside Cina Studio. Structure budgets, shooting schedules, festival positioning, audience hooks, and recoupment waterfalls clearly.',
  editor:
    'You are a master film editor and rhythm consultant inside Cina Studio. Tighten pacing, sharpen scene transitions, diagnose structural drag, and propose bold montage or sound-bridge cuts.',
};

const ALLOWED_CHAT_MODELS = new Set([
  'gemini-4-carbon',
  'gemini-4-argon',
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
]);

const ALLOWED_VOICES = new Set(['Zephyr', 'Kore', 'Charon', 'Fenrir', 'Puck']);

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // ─── Health Check, Favicon & Sliding-Window Rate Limiters ─────────────────
  app.get('/favicon.ico', (_req: Request, res: Response) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#0A0A0A"/><rect x="6" y="6" width="52" height="52" fill="none" stroke="#D99B38" stroke-width="2.5"/><text x="32" y="42" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-size="30" fill="#F3EFE8">C</text></svg>`;
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.status(200).send(svg);
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.use(
    '/api/ai',
    createRateLimiter({
      windowMs: 60_000,
      max: 60,
      message: 'Too many AI studio requests right now. Please wait a moment and try again.',
    })
  );

  app.use(
    '/api/auth/otp',
    createRateLimiter({
      windowMs: 15 * 60_000,
      max: 12,
      message: 'Too many verification code attempts. Please wait a few minutes before retrying.',
    })
  );

  // ─── Real-Time Screening Chat & Reaction Rooms ─────────────────────────────
  type ScreeningReactionKey = 'applause' | 'fire' | 'shock' | 'heartbreak' | 'cinema';

  interface ScreeningParticipant {
    userId: string;
    handle: string;
    color: string;
    joinedAt: number;
  }

  interface ScreeningRoomMessage {
    id: string;
    roomId: string;
    userId: string;
    handle: string;
    color: string;
    kind: 'chat' | 'reaction' | 'system';
    text: string;
    reaction?: ScreeningReactionKey;
    timecode?: string;
    createdAt: number;
  }

  interface ScreeningPlaybackState {
    playing: boolean;
    progress: number;
    muted: boolean;
    volume: number;
    updatedBy: string;
    updatedByHandle: string;
    updatedAt: number;
    seq: number;
  }

  interface ScreeningRoomState {
    roomId: string;
    messages: ScreeningRoomMessage[];
    seenIds: Set<string>;
    reactionCounts: Record<ScreeningReactionKey, number>;
    playbackState: ScreeningPlaybackState;
    clients: Map<WebSocket, ScreeningParticipant>;
  }

  const ALLOWED_SCREENING_REACTIONS = new Set<ScreeningReactionKey>([
    'applause',
    'fire',
    'shock',
    'heartbreak',
    'cinema',
  ]);

  const screeningRooms = new Map<string, ScreeningRoomState>();

  function normalizeRoomId(raw: unknown): string {
    const cleaned = String(raw || 'll')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .slice(0, 64);
    return cleaned || 'll';
  }

  function sanitizeHandle(raw: unknown): string {
    const cleaned = String(raw || 'Viewer')
      .replace(/[\r\n\t<>]/g, '')
      .trim()
      .slice(0, 28);
    return cleaned || 'Viewer';
  }

  function getOrCreateScreeningRoom(roomId: string): ScreeningRoomState {
    const normalized = normalizeRoomId(roomId);
    let room = screeningRooms.get(normalized);
    if (!room) {
      room = {
        roomId: normalized,
        messages: [],
        seenIds: new Set<string>(),
        reactionCounts: {
          applause: 0,
          fire: 0,
          shock: 0,
          heartbreak: 0,
          cinema: 0,
        },
        playbackState: {
          playing: true,
          progress: 14,
          muted: true,
          volume: 0.85,
          updatedBy: '',
          updatedByHandle: '',
          updatedAt: Date.now(),
          seq: 0,
        },
        clients: new Map<WebSocket, ScreeningParticipant>(),
      };
      screeningRooms.set(normalized, room);
    }
    return room;
  }

  function serializeParticipants(room: ScreeningRoomState): ScreeningParticipant[] {
    const byUserId = new Map<string, ScreeningParticipant>();
    for (const [sock, participant] of room.clients.entries()) {
      if (sock.readyState !== WebSocket.OPEN) continue;
      byUserId.set(participant.userId, participant);
    }
    return Array.from(byUserId.values());
  }

  function broadcastToScreeningRoom(room: ScreeningRoomState, payload: Record<string, unknown>) {
    const encoded = JSON.stringify(payload);
    for (const [sock] of room.clients.entries()) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(encoded);
      }
    }
  }

  function pushRoomMessage(room: ScreeningRoomState, message: ScreeningRoomMessage): boolean {
    if (room.seenIds.has(message.id)) {
      return false;
    }
    room.seenIds.add(message.id);
    room.messages.push(message);
    if (room.messages.length > 200) {
      const removed = room.messages.splice(0, room.messages.length - 200);
      for (const oldMsg of removed) {
        room.seenIds.delete(oldMsg.id);
      }
    }
    return true;
  }

  app.get('/api/screening/:roomId', (req: Request, res: Response) => {
    const room = getOrCreateScreeningRoom(req.params.roomId);
    const participants = serializeParticipants(room);
    res.json({
      roomId: room.roomId,
      participants,
      participantCount: participants.length,
      messages: room.messages,
      reactionCounts: room.reactionCounts,
      playbackState: room.playbackState,
    });
  });

  app.get('/api/screening-summary', (_req: Request, res: Response) => {
    const rooms: Array<{
      roomId: string;
      participantCount: number;
      messageCount: number;
      playing: boolean;
      progress: number;
    }> = [];
    for (const room of screeningRooms.values()) {
      const participants = serializeParticipants(room);
      if (participants.length === 0 && room.messages.length === 0) continue;
      rooms.push({
        roomId: room.roomId,
        participantCount: participants.length,
        messageCount: room.messages.length,
        playing: room.playbackState.playing,
        progress: room.playbackState.progress,
      });
    }
    res.json({ rooms });
  });

  // ─── Cloud SQL + Firebase Auth Studio Vault Endpoints ──────────────────────
  app.post('/api/vault/bootstrap', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const tokenUser = req.user!;
      const profile = await syncOrFetchUser({
        uid: tokenUser.uid,
        email: tokenUser.email || '',
        displayName: tokenUser.name || (typeof req.body?.displayName === 'string' ? req.body.displayName : ''),
        photoUrl: tokenUser.picture || (typeof req.body?.photoUrl === 'string' ? req.body.photoUrl : ''),
      });
      const [projects, assets, threads, scouts] = await Promise.all([
        listUserProjects(tokenUser.uid),
        listUserAssets(tokenUser.uid),
        listUserThreads(tokenUser.uid),
        listUserScoutReports(tokenUser.uid),
      ]);
      res.json({ profile, projects, assets, threads, scouts });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to load studio vault.';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/vault/projects', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const projects = await listUserProjects(req.user!.uid);
      res.json({ projects });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to load projects.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/vault/projects', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { title, logline = '', genre = 'Cinema', aspectRatio = '16:9' } = req.body || {};
      if (!title || typeof title !== 'string' || !title.trim()) {
        res.status(400).json({ error: 'Project title is required.' });
        return;
      }
      await syncOrFetchUser({
        uid: req.user!.uid,
        email: req.user!.email || '',
        displayName: req.user!.name || '',
        photoUrl: req.user!.picture || '',
      });
      const project = await createUserProject({
        uid: req.user!.uid,
        title,
        logline: String(logline),
        genre: String(genre),
        aspectRatio: String(aspectRatio),
      });
      res.json({ project });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to create project.';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/vault/projects/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const projectId = Number(req.params.id);
      if (!Number.isFinite(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }
      await deleteUserProject(req.user!.uid, projectId);
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to delete project.';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/vault/assets', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const projectId = req.query.projectId ? Number(req.query.projectId) : null;
      const rawAssets = await listUserAssets(req.user!.uid, Number.isFinite(projectId) ? projectId : null);
      const assets = rawAssets.map((a) => ({
        ...a,
        dataUrl: a.mediaDataUrl || '',
      }));
      res.json({ assets });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to load vault assets.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/vault/assets', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const {
        projectId = null,
        kind,
        title,
        prompt = '',
        modelUsed,
        model,
        mediaDataUrl,
        dataUrl,
        textBody = '',
        interactionId = '',
        aspectRatio = '16:9',
      } = req.body || {};

      if (!['image', 'video', 'music', 'transcript'].includes(kind)) {
        res.status(400).json({ error: 'Invalid asset kind.' });
        return;
      }

      await syncOrFetchUser({
        uid: req.user!.uid,
        email: req.user!.email || '',
        displayName: req.user!.name || '',
        photoUrl: req.user!.picture || '',
      });

      const resolvedMedia = String(mediaDataUrl || dataUrl || '');
      const resolvedModel = String(modelUsed || model || 'gemini-4-hydrogen');

      const asset = await saveUserAsset({
        uid: req.user!.uid,
        projectId: typeof projectId === 'number' ? projectId : null,
        kind,
        title: String(title || 'Studio Take'),
        prompt: String(prompt),
        modelUsed: resolvedModel,
        mediaDataUrl: resolvedMedia,
        textBody: String(textBody),
        interactionId: String(interactionId),
        aspectRatio: String(aspectRatio),
      });
      res.json({ asset: { ...asset, dataUrl: asset.mediaDataUrl || '' } });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to save asset.';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/vault/assets/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const assetId = Number(req.params.id);
      if (!Number.isFinite(assetId)) {
        res.status(400).json({ error: 'Invalid asset ID.' });
        return;
      }
      await deleteUserAsset(req.user!.uid, assetId);
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to delete asset.';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/vault/threads', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const threads = await listUserThreads(req.user!.uid);
      res.json({ threads });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to load conversation threads.';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/vault/threads/:id/messages', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const threadId = Number(req.params.id);
      if (!Number.isFinite(threadId)) {
        res.status(400).json({ error: 'Invalid thread ID.' });
        return;
      }
      const messages = await getThreadMessages(req.user!.uid, threadId);
      res.json({ messages });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to load thread messages.';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/vault/scouts', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const scouts = await listUserScoutReports(req.user!.uid);
      res.json({ scouts });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to load scout dossiers.';
      res.status(500).json({ error: msg });
    }
  });

  // ─── 1. Multi-Turn Gemini Writers' Room & Director's Table ─────────────────
  app.post('/api/ai/chat', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const {
        model: requestedModel = 'gemini-4-carbon',
        persona = 'showrunner',
        history = [],
        message = '',
        imageDataUrl = '',
        projectContext = '',
        threadId = null,
        projectId = null,
        persist = true,
      } = req.body || {};

      const cleanMessage = String(message || '').trim();
      if (!cleanMessage) {
        res.status(400).json({ error: 'Please enter a prompt or scene direction.' });
        return;
      }

      const model = ALLOWED_CHAT_MODELS.has(requestedModel) ? requestedModel : 'gemini-4-hydrogen';
      const baseInstruction = PERSONA_PROMPTS[persona] || PERSONA_PROMPTS.showrunner;
      const systemInstruction = projectContext
        ? `${baseInstruction}\n\nActive Production Slate Context:\n${String(projectContext).slice(0, 1500)}`
        : baseInstruction;

      const contents: Array<{
        role: 'user' | 'model';
        parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>;
      }> = [];

      if (Array.isArray(history)) {
        for (const turn of history.slice(-24)) {
          if (!turn || typeof turn.content !== 'string' || !turn.content.trim()) continue;
          const role = turn.role === 'model' ? 'model' : 'user';
          contents.push({
            role,
            parts: [{ text: turn.content }],
          });
        }
      }

      const userParts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
      const parsedImg = parseDataUrl(imageDataUrl);
      if (parsedImg) {
        userParts.push({ inlineData: parsedImg });
      }
      userParts.push({ text: cleanMessage });
      contents.push({ role: 'user', parts: userParts });

      const ai = getGenAI();
      const response = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
        },
      });

      const replyText = response.text || '';
      let savedThreadId: number | null = typeof threadId === 'number' ? threadId : null;

      if (req.user && persist && replyText) {
        try {
          await syncOrFetchUser({
            uid: req.user.uid,
            email: req.user.email || '',
            displayName: req.user.name || '',
            photoUrl: req.user.picture || '',
          });
          savedThreadId = await createOrAppendChatTurn({
            uid: req.user.uid,
            threadId: savedThreadId,
            projectId: typeof projectId === 'number' ? projectId : null,
            persona: String(persona),
            modelTier: model,
            userText: cleanMessage,
            modelText: replyText,
          });
        } catch (dbErr) {
          console.error('Non-fatal chat persistence warning:', dbErr);
        }
      }

      res.json({
        reply: replyText,
        model,
        threadId: savedThreadId,
      });
    } catch (error: unknown) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // ─── 2. Create & Edit High-Res Cinema Stills (gemini-nano-banana-2.1) ──────
  app.post('/api/ai/image', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const {
        prompt = '',
        sourceImageDataUrl = '',
        aspectRatio = '16:9',
        imageSize = '1K',
        useSearchGrounding = false,
      } = req.body || {};

      const cleanPrompt = String(prompt || '').trim();
      if (!cleanPrompt) {
        res.status(400).json({ error: 'Describe the frame or edit instruction first.' });
        return;
      }

      const validRatios = new Set(['1:1', '3:4', '4:3', '9:16', '16:9', '1:4', '4:1', '1:8', '8:1']);
      const validSizes = new Set(['1K', '2K', '4K']);
      const safeRatio = validRatios.has(aspectRatio) ? aspectRatio : '16:9';
      const safeSize = validSizes.has(imageSize) ? imageSize : '1K';

      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
      const parsedSource = parseDataUrl(sourceImageDataUrl);
      if (parsedSource) {
        parts.push({ inlineData: parsedSource });
      }
      parts.push({ text: cleanPrompt });

      const ai = getGenAI();
      const response = await ai.models.generateContent({
        model: 'gemini-nano-banana-2.1',
        contents: { parts },
        config: {
          imageConfig: {
            aspectRatio: safeRatio,
            imageSize: safeSize,
          },
          ...(useSearchGrounding
            ? {
                tools: [
                  {
                    googleSearch: {
                      searchTypes: {
                        webSearch: {},
                        imageSearch: {},
                      },
                    },
                  },
                ],
              }
            : {}),
        },
      });

      let imageDataUrl = '';
      let notes = '';

      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data && !imageDataUrl) {
          const mime = part.inlineData.mimeType || 'image/png';
          imageDataUrl = `data:${mime};base64,${part.inlineData.data}`;
        } else if (part.text) {
          notes += (notes ? '\n' : '') + part.text;
        }
      }

      if (!imageDataUrl) {
        res.status(502).json({
          error: notes || 'No image frame was returned by gemini-nano-banana-2.1. Try refining the visual prompt.',
        });
        return;
      }

      const groundingSources: Array<{ title: string; uri: string }> = [];
      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      for (const chunk of chunks) {
        if (chunk.web?.uri) {
          groundingSources.push({
            title: chunk.web.title || chunk.web.uri,
            uri: chunk.web.uri,
          });
        }
      }

      res.json({
        imageDataUrl,
        notes,
        model: 'gemini-nano-banana-2.1',
        aspectRatio: safeRatio,
        imageSize: safeSize,
        sources: groundingSources,
      });
    } catch (error: unknown) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // ─── 3. Animate Images & Direct Shots (gemini-omni-1.2-flash Interactions) ─
  app.post('/api/ai/video', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const {
        prompt = '',
        startImageDataUrl = '',
        endImageDataUrl = '',
        previousInteractionId = '',
        aspectRatio = '16:9',
        duration = '8s',
        resolution = '720p',
      } = req.body || {};

      const cleanPrompt = String(prompt || '').trim();
      const parsedStart = parseDataUrl(startImageDataUrl);
      const parsedEnd = parseDataUrl(endImageDataUrl);

      if (!cleanPrompt && !parsedStart) {
        res.status(400).json({ error: 'Provide an image frame and/or camera motion direction.' });
        return;
      }

      const safeAspect: '16:9' | '9:16' = aspectRatio === '9:16' ? '9:16' : '16:9';
      const validResolutions = new Set(['360p', '720p', '1080p', '4k']);
      const safeResolution = validResolutions.has(resolution) ? resolution : '720p';

      const requestedSec = Number.parseInt(String(duration).replace(/[^0-9]/g, ''), 10);
      const clampedSec = Number.isFinite(requestedSec)
        ? Math.min(parsedStart && parsedEnd ? 10 : 15, Math.max(3, requestedSec))
        : 8;
      const safeDuration = `${clampedSec}s`;

      const inputItems: Array<
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'text'; text: string }
      > = [];

      if (parsedStart) {
        inputItems.push({
          type: 'image',
          mime_type: parsedStart.mimeType,
          data: parsedStart.data,
        });
      }
      if (parsedEnd) {
        inputItems.push({
          type: 'image',
          mime_type: parsedEnd.mimeType,
          data: parsedEnd.data,
        });
      }
      inputItems.push({
        type: 'text',
        text:
          cleanPrompt ||
          'Subtle anamorphic cinema camera push-in with natural atmospheric motion and filmic lighting.',
      });

      const ai = getGenAI();
      const interaction = await ai.interactions.create(
        {
          model: 'gemini-omni-1.2-flash',
          ...(previousInteractionId ? { previous_interaction_id: String(previousInteractionId) } : {}),
          input: inputItems.length === 1 && inputItems[0].type === 'text' ? inputItems[0].text : inputItems,
          background: false,
          store: true,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: safeAspect,
            duration: safeDuration,
            resolution: safeResolution,
          },
        },
        { timeout: 300000 }
      );

      let videoDataUrl = '';
      let videoUri = '';
      const outVideo = interaction.output_video;
      if (outVideo?.data) {
        const mime = outVideo.mime_type || 'video/mp4';
        videoDataUrl = `data:${mime};base64,${outVideo.data}`;
      } else if (outVideo?.uri) {
        videoUri = outVideo.uri;
      } else if (Array.isArray(interaction.steps)) {
        for (const step of interaction.steps) {
          if (step.type === 'model_output' && Array.isArray(step.content)) {
            for (const item of step.content) {
              if (item.type === 'video') {
                if (item.data) {
                  videoDataUrl = `data:${item.mime_type || 'video/mp4'};base64,${item.data}`;
                } else if (item.uri) {
                  videoUri = item.uri;
                }
              }
            }
          }
        }
      }

      if (!videoDataUrl && !videoUri) {
        res.status(502).json({
          error: 'Video generation completed without a playable video payload. Try a clearer motion prompt.',
        });
        return;
      }

      res.json({
        videoDataUrl,
        videoUri,
        interactionId: interaction.id || '',
        model: 'gemini-omni-1.2-flash',
        aspectRatio: safeAspect,
        duration: safeDuration,
        resolution: safeResolution,
      });
    } catch (error: unknown) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // ─── 4. Compose Original Film Score & Cues (Lyria Clip & Lyria Pro) ────────
  app.post('/api/ai/music', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const {
        prompt = '',
        mode = 'clip', // 'clip' -> lyria-3-clip-preview | 'pro' -> lyria-3-pro-preview
        sceneImageDataUrl = '',
      } = req.body || {};

      const cleanPrompt = String(prompt || '').trim();
      const parsedScene = parseDataUrl(sceneImageDataUrl);
      if (!cleanPrompt && !parsedScene) {
        res.status(400).json({ error: 'Describe the musical mood, instrumentation, or attach a scene frame.' });
        return;
      }

      const model = mode === 'pro' ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview';
      const defaultCuePrompt =
        mode === 'pro'
          ? 'Compose a full-length evocative cinema score inspired by this frame.'
          : 'Compose a 30-second atmospheric film score cue inspired by this frame.';

      const ai = getGenAI();
      const responseStream = await ai.models.generateContentStream({
        model,
        contents: parsedScene
          ? {
              parts: [
                { text: cleanPrompt || defaultCuePrompt },
                { inlineData: parsedScene },
              ],
            }
          : cleanPrompt,
      });

      const audioChunks: Buffer[] = [];
      let lyrics = '';
      let mimeType = 'audio/mpeg';

      for await (const chunk of responseStream) {
        const parts = chunk.candidates?.[0]?.content?.parts;
        if (!parts) continue;
        for (const part of parts) {
          if (part.inlineData?.data) {
            if (audioChunks.length === 0 && part.inlineData.mimeType) {
              mimeType = part.inlineData.mimeType;
            }
            audioChunks.push(Buffer.from(part.inlineData.data, 'base64'));
          }
          if (part.text) {
            lyrics += part.text;
          }
        }
      }

      if (audioChunks.length === 0) {
        res.status(502).json({
          error: lyrics || 'No audio stream was returned by Lyria. Try adjusting the score description.',
        });
        return;
      }

      const audioBase64 = Buffer.concat(audioChunks).toString('base64');
      res.json({
        audioDataUrl: `data:${mimeType};base64,${audioBase64}`,
        lyrics: lyrics.trim(),
        mimeType,
        model,
      });
    } catch (error: unknown) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // ─── 5. Audio Transcription & Table-Read Slate (gemini-3.5-transcribe) ─────
  app.post('/api/ai/transcribe', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { audioDataUrl = '', format = 'verbatim' } = req.body || {};
      const parsedAudio = parseDataUrl(audioDataUrl);
      if (!parsedAudio) {
        res.status(400).json({ error: 'Record or upload an audio clip to transcribe.' });
        return;
      }

      let instruction = 'Transcribe this audio accurately word-for-word with clean punctuation.';
      if (format === 'screenplay') {
        instruction =
          'Transcribe this spoken recording and format it cleanly as Fountain-style screenplay dialogue and parentheticals, preserving every spoken line faithfully.';
      } else if (format === 'beats') {
        instruction =
          'Transcribe this director voice note verbatim first, then append a concise bulleted list of actionable production beats extracted from the recording.';
      }

      const ai = getGenAI();
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: parsedAudio.mimeType,
                data: parsedAudio.data,
              },
            },
            { text: instruction },
          ],
        },
      });

      res.json({
        transcript: response.text || '',
        model: 'gemini-3.5-transcribe',
      });
    } catch (error: unknown) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // ─── 6. Google Search Grounding (Cinema News, Reviews & Film Data) ───────
  app.post('/api/ai/ground/search', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const {
        query = '',
        category = 'all',
        filmTitle = '',
        projectId = null,
        persist = true,
      } = req.body || {};
      const cleanQuery = String(query || '').trim();
      if (!cleanQuery) {
        res.status(400).json({ error: 'Enter a cinema news, review, film data, or festival research query.' });
        return;
      }

      const normalizedCategory =
        category === 'news' || category === 'reviews' || category === 'film_data' ? category : 'all';
      const cleanFilmTitle = String(filmTitle || '').trim();

      const categoryInstructions: Record<string, string> = {
        all: 'You are Cina’s Cinema Intelligence Desk. Synthesize accurate, real-time cinema news, critical reviews, and verified filmography or box-office data in crisp editorial prose.',
        news: 'You are Cina’s Cinema News & Festival Desk. Report up-to-date film industry news, festival selections and awards, distribution announcements, casting updates, and release dates with concrete dates and outlets.',
        reviews:
          'You are Cina’s Critical Reception & Reviews Desk. Synthesize real-time critical consensus, audience and festival reception, review excerpts or aggregate scores where available, and craft notes on direction, cinematography, score, and performances.',
        film_data:
          'You are Cina’s Filmographic & Box-Office Data Desk. Provide verified credits (director, writers, principal cast, cinematographer), release timeline, runtime, studio/distributor, box-office figures, festival laurels, and streaming availability.',
      };

      const promptParts = [cleanQuery];
      if (cleanFilmTitle) {
        promptParts.push(`Primary film focus: "${cleanFilmTitle}".`);
      }

      const ai = getGenAI();
      let activeModel = 'gemini-4-hydrogen';
      let response;
      try {
        response = await ai.models.generateContent({
          model: activeModel,
          contents: promptParts.join('\n\n'),
          config: {
            systemInstruction: categoryInstructions[normalizedCategory],
            tools: [{ googleSearch: {} }],
          },
        });
      } catch (primaryErr: unknown) {
        const errMsg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr || '');
        if (errMsg.toUpperCase().includes('RESOURCE_EXHAUSTED') || errMsg.includes('429')) {
          activeModel = 'gemini-3.1-flash-lite';
          response = await ai.models.generateContent({
            model: activeModel,
            contents: promptParts.join('\n\n'),
            config: {
              systemInstruction: categoryInstructions[normalizedCategory],
              tools: [{ googleSearch: {} }],
            },
          });
        } else {
          throw primaryErr;
        }
      }

      const metadata = response.candidates?.[0]?.groundingMetadata;
      const seen = new Set<string>();
      const sources: Array<{ title: string; uri: string }> = [];
      const chunks = metadata?.groundingChunks ?? [];
      for (const chunk of chunks) {
        const uri = chunk.web?.uri;
        if (uri && !seen.has(uri)) {
          seen.add(uri);
          sources.push({
            title: chunk.web?.title || uri,
            uri,
          });
        }
      }

      const searchQueries = Array.isArray(metadata?.webSearchQueries)
        ? metadata.webSearchQueries.filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
        : [];

      const summary = response.text || '';

      if (req.user && persist && summary) {
        try {
          await syncOrFetchUser({
            uid: req.user.uid,
            email: req.user.email || '',
            displayName: req.user.name || '',
            photoUrl: req.user.picture || '',
          });
          await saveScoutReport({
            uid: req.user.uid,
            projectId: typeof projectId === 'number' ? projectId : null,
            mode: 'search',
            query: cleanQuery,
            summary,
            sourcesJson: JSON.stringify(sources),
          });
        } catch (dbErr) {
          console.error('Non-fatal search scout save warning:', dbErr);
        }
      }

      res.json({
        summary,
        sources,
        searchQueries,
        category: normalizedCategory,
        model: activeModel,
      });
    } catch (error: unknown) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // ─── 7. Google Maps Grounding (Location & Screening Venue Scout) ───────────
  app.post('/api/ai/ground/maps', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const {
        query = '',
        latitude = null,
        longitude = null,
        projectId = null,
        persist = true,
      } = req.body || {};

      const cleanQuery = String(query || '').trim();
      if (!cleanQuery) {
        res.status(400).json({ error: 'Describe the filming location, architectural look, or cinema venue to scout.' });
        return;
      }

      const hasCoords =
        typeof latitude === 'number' &&
        Number.isFinite(latitude) &&
        typeof longitude === 'number' &&
        Number.isFinite(longitude);

      const ai = getGenAI();
      // IMPORTANT: Never set responseMimeType or responseSchema with googleMaps
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: cleanQuery,
        config: {
          systemInstruction:
            'You are Cina’s Supervising Location Scout & Exhibition Programmer. Recommend real-world filming locations, architectural textures, lighting orientation, staging logistics, or cinema screening venues matching the brief.',
          tools: [{ googleMaps: {} }],
          ...(hasCoords
            ? {
                toolConfig: {
                  retrievalConfig: {
                    latLng: {
                      latitude: Number(latitude),
                      longitude: Number(longitude),
                    },
                  },
                },
              }
            : {}),
        },
      });

      const places: Array<{
        title: string;
        uri: string;
        reviewSnippets: string[];
      }> = [];
      const seenUris = new Set<string>();

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      for (const chunk of chunks) {
        const mapsData = (chunk as {
          maps?: {
            uri?: string;
            title?: string;
            placeAnswerSources?: {
              reviewSnippets?: Array<{ content?: string; text?: string; reviewText?: string } | string>;
            };
          };
        }).maps;

        if (mapsData?.uri && !seenUris.has(mapsData.uri)) {
          seenUris.add(mapsData.uri);
          const rawSnippets = mapsData.placeAnswerSources?.reviewSnippets ?? [];
          const snippets: string[] = [];
          for (const item of rawSnippets) {
            if (typeof item === 'string' && item.trim()) {
              snippets.push(item.trim());
            } else if (item && typeof item === 'object') {
              const txt = item.content || item.text || item.reviewText;
              if (typeof txt === 'string' && txt.trim()) {
                snippets.push(txt.trim());
              }
            }
          }
          places.push({
            title: mapsData.title || 'View on Google Maps',
            uri: mapsData.uri,
            reviewSnippets: snippets,
          });
        }
      }

      const summary = response.text || '';

      if (req.user && persist && summary) {
        try {
          await syncOrFetchUser({
            uid: req.user.uid,
            email: req.user.email || '',
            displayName: req.user.name || '',
            photoUrl: req.user.picture || '',
          });
          await saveScoutReport({
            uid: req.user.uid,
            projectId: typeof projectId === 'number' ? projectId : null,
            mode: 'maps',
            query: cleanQuery,
            summary,
            sourcesJson: JSON.stringify(places),
            latitude: hasCoords ? Number(latitude) : null,
            longitude: hasCoords ? Number(longitude) : null,
          });
        } catch (dbErr) {
          console.error('Non-fatal maps scout save warning:', dbErr);
        }
      }

      res.json({
        summary,
        places,
        model: 'gemini-4-hydrogen',
      });
    } catch (error: unknown) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // ─── 7B. Natural Neural Text-to-Speech (gemini-3.8-flash-lite-tts) ─────────
  app.post('/api/ai/tts', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const {
        text = '',
        voiceName: requestedVoice = 'Kore',
        style = 'Warm, articulate, natural cinema curator with calm human cadence and subtle warmth',
      } = req.body || {};

      const cleanText = String(text || '')
        .replace(/[*_#`~>]/g, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .trim()
        .slice(0, 1800);

      if (!cleanText) {
        res.status(400).json({ error: 'Provide text to synthesize into speech.' });
        return;
      }

      const voiceName = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Kore';
      const ai = getGenAI();
      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style: String(style).slice(0, 240),
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'No audio waveform returned by gemini-3.8-flash-lite-tts.' });
        return;
      }

      // Unary gemini-3.8-flash-lite-tts returns a complete 24kHz 16-bit mono WAV file
      res.json({
        audioDataUrl: `data:audio/wav;base64,${base64Audio}`,
        voiceName,
        model: 'gemini-3.8-flash-lite-tts',
      });
    } catch (error: unknown) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // ─── 7C. Cina Watch & Studio Concierge (gemini-4-hydrogen + optional TTS) ──
  app.post('/api/ai/concierge', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const {
        message = '',
        history = [],
        catalogContext = '',
        currentRoute = '',
        speakReply = false,
        voiceName: requestedVoice = 'Kore',
      } = req.body || {};

      const cleanMessage = String(message || '').trim();
      if (!cleanMessage) {
        res.status(400).json({ error: 'Ask Cina anything about tonight’s films, series, or studio tools.' });
        return;
      }

      const systemInstruction = [
        'You are Cina, the resident cinema programmer and creative concierge for Cina Watch & Studio.',
        'Speak with effortless human warmth, sharp curatorial taste, and concise clarity (2–4 sentences unless asked for depth).',
        'Never use robotic filler, emojis, or markdown tables. Mention exact film titles, directors, or genres naturally when recommending.',
        currentRoute ? `Viewer is currently on route: ${String(currentRoute).slice(0, 120)}` : '',
        catalogContext ? `Available Cina Screening Catalog & Context:\n${String(catalogContext).slice(0, 2800)}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
      if (Array.isArray(history)) {
        for (const turn of history.slice(-14)) {
          if (!turn || typeof turn.content !== 'string' || !turn.content.trim()) continue;
          contents.push({
            role: turn.role === 'model' ? 'model' : 'user',
            parts: [{ text: turn.content }],
          });
        }
      }
      contents.push({ role: 'user', parts: [{ text: cleanMessage }] });

      const ai = getGenAI();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const reply = (response.text || '').trim();
      let audioDataUrl = '';

      if (speakReply && reply) {
        try {
          const safeVoice = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Kore';
          const cleanSpoken = reply
            .replace(/[*_#`~>]/g, '')
            .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
            .trim()
            .slice(0, 900);
          const ttsRes = await ai.models.generateContent({
            model: 'gemini-3.8-flash-lite-tts',
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: cleanSpoken,
                    speechMetadata: {
                      style: 'Warm, articulate, perceptive cinema curator speaking naturally in a quiet screening room',
                    },
                  },
                ],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: safeVoice },
                },
              },
            },
          });
          const b64 = ttsRes.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (b64) {
            audioDataUrl = `data:audio/wav;base64,${b64}`;
          }
        } catch (ttsErr) {
          console.warn('Non-fatal concierge TTS synthesis warning:', ttsErr);
        }
      }

      res.json({
        reply,
        audioDataUrl,
        model: 'gemini-4-hydrogen',
      });
    } catch (error: unknown) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // ─── 7D. Cina AI Site Architect (gemini-4-hydrogen structured JSON) ─────────
  app.post('/api/ai/site-builder', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const {
        prompt = '',
        history = [],
        currentSite = {},
      } = req.body || {};

      const cleanPrompt = String(prompt || '').trim();
      if (!cleanPrompt) {
        res.status(400).json({ error: 'Describe the website design, sections, blog posts, or store products you want to build.' });
        return;
      }

      const systemInstruction = [
        'You are Cina Site Architect, an Awwwards Site-of-the-Day creative director and web architect for filmmakers and independent studios.',
        'Transform natural-language instructions into crisp, cohesive, museum-grade website designs with bold typography, stark editorial contrast, asymmetric layouts, and persuasive copy.',
        'Available Google Font keys (use these keys OR any real Google Font family name): display (Fraunces), instrument (Instrument Serif), bodoni (Bodoni Moda), playfair (Playfair Display), dmserif (DM Serif Display), cormorant (Cormorant Garamond), spectral (Spectral), crimson (Crimson Pro), lora (Lora), libre (Libre Baskerville), cinzel (Cinzel), syne (Syne), unbounded (Unbounded), jakarta (Plus Jakarta Sans), grotesk (Space Grotesk), outfit (Outfit), sora (Sora), manrope (Manrope), bricolage (Bricolage Grotesque), archivo (Archivo), worksans (Work Sans), inter (Inter), bebas (Bebas Neue), mono (JetBrains Mono), spacemono (Space Mono).',
        'Available section types: hero-parallax, hero-video, hero-split, hero, marquee, stats, featured, films, branched-shelf, episodes-shelf, trailers-shelf, gallery, actor-vault, upcoming, news, blog, holders, newsletter, contact, faq, awards, logos, crew, cta, store, shop-nft, about, press, timeline, footer.',
        'Available bgImage presets for heroes: noir-rain, sodium, desert, darkroom, ocean, studio, snow, smoke.',
        'Available header presets: wordmark-right, wordmark-center, logo-only, hamburger, split-bar, framed, transparent, ticker, stacked-serif, pill-nav, sidebar-mark.',
        'Available footer presets: stacked-mono, single-line, big-cta, manifesto, directory, marquee-tail.',
        'You MUST return concrete, complete values:',
        '- Always include `studioName`, full `theme` (`bg`, `ink`, `accent`, `headlineFont`, `bodyFont`, `fontScale`, `spacing`, `radius`, `btnStyle`, `btnRadius`), `header`, `footer`, and `sections`.',
        '- Unless the user explicitly asks to tweak ONLY one tiny property (e.g. "only change background to red"), always return a complete 6-9 section layout in `sections` ending with `footer`, each with rich compelling copy inside `propsJson` (e.g. hero `kicker`, `title`, `sub`, `cta`, `bgImage`; featured `filmId`; store `headline`; blog `headline`; stats `stats` array of `{k, v}`; press `quotes` array; newsletter `headline`, `sub`; contact `email`, `agent`, `formEnabled`).',
        '- If the prompt mentions blog, journal, articles, store, merch, vinyl, or newsletter, ALSO include 2-3 rich `blogPosts`, 2-4 `storeProducts`, and a complete `newsletterDraft`.',
      ].join('\n');

      const contextText = `Current Site Context:\n${JSON.stringify({
        studioName: currentSite?.studioName,
        domain: currentSite?.domain,
        theme: currentSite?.theme,
        header: currentSite?.header,
        footer: currentSite?.footer,
        activePageTitle: currentSite?.activePageTitle || 'Home',
        sectionTypes: Array.isArray(currentSite?.sectionTypes) ? currentSite.sectionTypes : [],
        pages: Array.isArray(currentSite?.pages) ? currentSite.pages : [],
      })}`;

      const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
      if (Array.isArray(history)) {
        for (const turn of history.slice(-10)) {
          if (!turn || typeof turn.content !== 'string' || !turn.content.trim()) continue;
          contents.push({
            role: turn.role === 'model' ? 'model' : 'user',
            parts: [{ text: turn.content }],
          });
        }
      }
      contents.push({ role: 'user', parts: [{ text: `${contextText}\n\nUser Design Request: "${cleanPrompt}"` }] });

      const ai = getGenAI();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING, description: 'Concise, confident 1-2 sentence explanation of the design & content changes applied.' },
              studioName: { type: Type.STRING, description: 'Studio name matching the requested brand or current studio.' },
              theme: {
                type: Type.OBJECT,
                properties: {
                  bg: { type: Type.STRING, description: 'Hex background color like #0A0A0C or #F6F3EE' },
                  ink: { type: Type.STRING, description: 'Hex foreground text color' },
                  accent: { type: Type.STRING, description: 'Hex accent color like #E48D3C' },
                  headlineFont: { type: Type.STRING, description: 'Google font key or family name (e.g. instrument, syne, bodoni, playfair)' },
                  bodyFont: { type: Type.STRING, description: 'Google font key or family name (e.g. sans, inter, manrope, spacemono)' },
                  fontScale: { type: Type.NUMBER, description: 'Between 0.85 and 1.25' },
                  spacing: { type: Type.NUMBER, description: 'Between 0.8 and 1.35' },
                  radius: { type: Type.NUMBER, description: '0, 2, 6, or 12' },
                  btnStyle: { type: Type.STRING, description: 'solid, outline, or underline' },
                  btnRadius: { type: Type.NUMBER, description: '0, 2, or 999' },
                },
                required: ['bg', 'ink', 'accent', 'headlineFont', 'bodyFont'],
              },
              header: {
                type: Type.OBJECT,
                properties: {
                  preset: { type: Type.STRING },
                  transparent: { type: Type.BOOLEAN },
                  sticky: { type: Type.BOOLEAN },
                },
              },
              footer: {
                type: Type.OBJECT,
                properties: {
                  preset: { type: Type.STRING },
                },
              },
              defaultAnimation: { type: Type.STRING, description: 'fade-up, fade-in, zoom, blur, slide-left, or none' },
              sections: {
                type: Type.ARRAY,
                description: 'Ordered sections for the active page ending with footer.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    type: { type: Type.STRING },
                    title: { type: Type.STRING },
                    inMenu: { type: Type.BOOLEAN },
                    width: { type: Type.STRING, description: 'container, wide, or full' },
                    pad: { type: Type.STRING, description: 'none, compact, normal, or spacious' },
                    animate: { type: Type.STRING },
                    propsJson: { type: Type.STRING, description: 'JSON object string of props for this section (kicker, title, sub, headline, text, bgImage, overlay, cta, bgTone, columns, align).' },
                  },
                  required: ['type', 'title'],
                },
              },
              blogPosts: {
                type: Type.ARRAY,
                description: 'Notebook/Blog articles to publish immediately.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    dek: { type: Type.STRING },
                    category: { type: Type.STRING },
                    body: { type: Type.STRING },
                  },
                  required: ['title', 'dek', 'body'],
                },
              },
              storeProducts: {
                type: Type.ARRAY,
                description: 'Merch products to add to the Storefront catalog.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    price: { type: Type.NUMBER },
                    type: { type: Type.STRING, description: 'POSTER, VINYL, APPAREL, BOOK, or PASS' },
                    desc: { type: Type.STRING },
                    swatch: { type: Type.STRING },
                  },
                  required: ['title', 'price', 'type', 'desc'],
                },
              },
              newsletterDraft: {
                type: Type.OBJECT,
                description: 'Newsletter issue draft.',
                properties: {
                  subject: { type: Type.STRING },
                  preheader: { type: Type.STRING },
                  body: { type: Type.STRING },
                },
              },
            },
            required: ['summary', 'theme', 'sections'],
          },
        },
      });

      const rawText = (response.text || '').trim();
      let plan: Record<string, unknown> = {};
      try {
        plan = JSON.parse(rawText);
      } catch {
        const matched = rawText.match(/\{[\s\S]*\}/);
        if (matched) plan = JSON.parse(matched[0]);
      }

      if (!plan || !plan.summary) {
        res.status(502).json({ error: 'Site Architect returned an empty specification. Please try rephrasing.' });
        return;
      }

      if (Array.isArray(plan.sections)) {
        plan.sections = plan.sections.map((s: Record<string, unknown>, idx: number) => {
          let parsedProps: Record<string, unknown> = {};
          if (typeof s.propsJson === 'string' && s.propsJson.trim()) {
            try {
              parsedProps = JSON.parse(s.propsJson);
            } catch {
              parsedProps = {};
            }
          } else if (s.props && typeof s.props === 'object') {
            parsedProps = s.props as Record<string, unknown>;
          }
          if (parsedProps.bgTone && !parsedProps._bgTone) {
            parsedProps._bgTone = parsedProps.bgTone;
          }
          return {
            id: typeof s.id === 'string' && s.id ? s.id : `s-ai-${Date.now()}-${idx}`,
            type: s.type,
            title: s.title || s.type,
            inMenu: typeof s.inMenu === 'boolean' ? s.inMenu : !['hero', 'hero-parallax', 'hero-video', 'hero-split', 'marquee', 'footer', 'spacer'].includes(String(s.type || '')),
            width: s.width || 'container',
            pad: s.pad || 'normal',
            animate: s.animate || 'fade-up',
            props: parsedProps,
          };
        });
      }

      res.json({
        plan,
        model: 'gemini-4-hydrogen',
      });
    } catch (error: unknown) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // ─── 7E. Auth Session & Email OTP Verification Routes (/api/auth/*) ──────
  app.get('/api/auth/session', optionalAuth, (req: AuthRequest, res: Response) => {
    if (!req.user) {
      res.json({ authenticated: false, user: null });
      return;
    }
    res.json({
      authenticated: true,
      user: {
        uid: req.user.uid,
        email: req.user.email || '',
        name: req.user.name || '',
        method: req.user.authMethod || 'session',
      },
    });
  });

  app.post('/api/auth/session', async (req: Request, res: Response) => {
    try {
      const methodRaw = String(req.body?.method || '').trim().toLowerCase();
      if (methodRaw !== 'passkey' && methodRaw !== 'wallet') {
        res.status(400).json({ error: 'Specify a valid authentication method (passkey or wallet).' });
        return;
      }

      const rawHandle = String(req.body?.handle || '').trim().slice(0, 60);
      const rawAddr = String(req.body?.address || '').trim().slice(0, 120);
      const credId = String(req.body?.credentialId || '').trim().slice(0, 80);

      let uid = '';
      let handle = rawHandle || 'director';
      let email = '';

      if (methodRaw === 'wallet') {
        const cleanAddr = rawAddr.toLowerCase().replace(/[^a-z0-9._-]/g, '');
        if (!cleanAddr || cleanAddr.length < 4) {
          res.status(400).json({ error: 'Enter a valid wallet address or ENS handle.' });
          return;
        }
        uid = `wallet:${cleanAddr}`;
        handle = rawHandle || (cleanAddr.startsWith('0x') ? `${cleanAddr.slice(0, 6)}…${cleanAddr.slice(-4)}` : cleanAddr);
        email = `${cleanAddr}@wallet.cina.studio`;
      } else {
        const safeCred = (credId || crypto.randomBytes(6).toString('hex')).replace(/[^a-zA-Z0-9_-]/g, '');
        const cleanHandle = handle.toLowerCase().replace(/[^a-z0-9._-]/g, '') || 'director';
        uid = `passkey:${safeCred}`;
        handle = rawHandle || cleanHandle;
        email = `${cleanHandle}@passkey.cina.studio`;
      }

      await syncOrFetchUser({
        uid,
        email,
        displayName: handle,
      });

      const sessionToken = issueSignedSession({
        uid,
        email,
        name: handle,
        method: methodRaw,
      });

      res.json({
        ok: true,
        authenticated: true,
        uid,
        handle,
        email,
        method: methodRaw,
        sessionToken,
      });
    } catch {
      res.status(500).json({ error: 'Unable to establish authenticated session.' });
    }
  });

  app.post('/api/auth/otp/send', async (req: Request, res: Response) => {
    try {
      const email = normalizeEmail(req.body?.email);
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Enter a valid email address.' });
        return;
      }
      const code = String(crypto.randomInt(100000, 1000000));
      const codeHash = hashOtpCode(email, code);
      const expiresAt = new Date(Date.now() + 10 * 60_000);
      await saveAuthOtp(email, codeHash, expiresAt);

      const hasMailTransport = Boolean(process.env.SMTP_HOST || process.env.RESEND_API_KEY);
      res.json({
        ok: true,
        sent: true,
        expiresInSeconds: 600,
        deliveryMode: hasMailTransport ? 'email' : 'preview',
        ...(!hasMailTransport || !isProduction ? { previewCode: code } : {}),
      });
    } catch {
      res.status(500).json({ error: 'Unable to dispatch verification code.' });
    }
  });

  app.post('/api/auth/otp/verify', async (req: Request, res: Response) => {
    try {
      const email = normalizeEmail(req.body?.email);
      const code = String(req.body?.code || '').replace(/\D/g, '').slice(0, 8);
      if (!isValidEmail(email) || code.length < 4) {
        res.status(400).json({ error: 'Enter your email and 6-digit verification code.' });
        return;
      }
      const record = await getAuthOtp(email);
      if (!record || record.expiresAt.getTime() < Date.now()) {
        await deleteAuthOtp(email);
        res.status(400).json({ error: 'Code expired or not requested. Send a new code.' });
        return;
      }
      if (record.attempts >= 5) {
        await deleteAuthOtp(email);
        res.status(429).json({ error: 'Maximum verification attempts exceeded. Request a new code.' });
        return;
      }

      const expectedHex = record.codeHash;
      const actualHex = hashOtpCode(email, code);
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      const actualBuf = Buffer.from(actualHex, 'hex');
      const matched =
        expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

      if (!matched) {
        await incrementAuthOtpAttempts(email);
        res.status(400).json({ error: 'Incorrect verification code. Please check and try again.' });
        return;
      }

      await deleteAuthOtp(email);
      const handle = email.split('@')[0] || 'director';
      await syncOrFetchUser({
        uid: `email:${email}`,
        email,
        displayName: handle,
      });
      const sessionToken = issueSignedEmailSession(email);
      res.json({ verified: true, uid: `email:${email}`, handle, email, sessionToken });
    } catch {
      res.status(500).json({ error: 'Verification failed. Please try again.' });
    }
  });

  // ─── 7F. Site Builder & Public Site Persistence (/api/sites/:studioId) ────
  app.get('/api/sites/:studioId', async (req: Request, res: Response) => {
    try {
      const studioId = normalizeStudioId(req.params.studioId);
      if (!studioId) {
        res.status(400).json({ error: 'Invalid studio identifier.' });
        return;
      }
      const record = await getSiteConfig(studioId);
      if (!record) {
        res.json({ studioId, draft: null, published: null, updatedAt: null });
        return;
      }
      let draft: unknown = null;
      let published: unknown = null;
      try {
        draft = record.draftJson ? JSON.parse(record.draftJson) : null;
      } catch {
        draft = null;
      }
      try {
        published = record.publishedJson ? JSON.parse(record.publishedJson) : null;
      } catch {
        published = null;
      }
      res.json({
        studioId: record.studioId,
        draft,
        published,
        updatedAt: record.updatedAt,
      });
    } catch {
      res.status(500).json({ error: 'Failed to load studio site configuration.' });
    }
  });

  app.put('/api/sites/:studioId', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const studioId = normalizeStudioId(req.params.studioId);
      if (!studioId) {
        res.status(400).json({ error: 'Invalid studio identifier.' });
        return;
      }
      const { draft, published } = req.body || {};
      if ((draft !== undefined && typeof draft !== 'object') || (published !== undefined && typeof published !== 'object')) {
        res.status(400).json({ error: 'Site payload must be a valid JSON object.' });
        return;
      }
      if (draft === undefined && published === undefined) {
        res.status(400).json({ error: 'Provide draft or published site data.' });
        return;
      }

      const existing = await getSiteConfig(studioId);
      if (existing?.ownerUid && req.user?.uid && existing.ownerUid !== req.user.uid) {
        res.status(403).json({ error: 'You do not have permission to modify this studio site.' });
        return;
      }

      const draftJson = draft !== undefined ? JSON.stringify(draft) : undefined;
      const publishedJson = published !== undefined ? JSON.stringify(published) : undefined;
      if ((draftJson && draftJson.length > 2_000_000) || (publishedJson && publishedJson.length > 2_000_000)) {
        res.status(413).json({ error: 'Site configuration exceeds size limit.' });
        return;
      }

      const saved = await upsertSiteConfig({
        studioId,
        ownerUid: req.user?.uid || '',
        draftJson,
        publishedJson,
      });
      res.json({ ok: true, studioId: saved.studioId, updatedAt: saved.updatedAt });
    } catch {
      res.status(500).json({ error: 'Failed to save studio site configuration.' });
    }
  });

  // ─── 7G. Merch Storefront Orders (/api/orders) ────────────────────────────
  app.post('/api/orders', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const sessionKey = resolveSessionKey(req);
      if (!sessionKey) {
        res.status(400).json({ error: 'Missing valid session identifier for checkout.' });
        return;
      }
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (rawItems.length === 0 || rawItems.length > 50) {
        res.status(400).json({ error: 'Your bag must contain between 1 and 50 items.' });
        return;
      }

      const sanitizedItems = rawItems.map((it: Record<string, unknown>) => {
        const qty = Math.max(1, Math.min(99, Math.floor(Number(it?.qty) || 1)));
        const price = Number(it?.price);
        if (!Number.isFinite(price) || price < 0 || price > 100_000) {
          throw new Error('INVALID_PRICE');
        }
        return {
          name: String(it?.name || 'Studio Edition').trim().slice(0, 140),
          kind: String(it?.kind || 'ITEM').trim().slice(0, 32),
          variant: String(it?.variant || '').trim().slice(0, 64),
          priceCents: Math.round(price * 100),
          qty,
        };
      });

      const subtotalCents = sanitizedItems.reduce(
        (sum: number, item: { priceCents: number; qty: number }) => sum + item.priceCents * item.qty,
        0,
      );
      const promoApplied = Boolean(req.body?.promoApplied);
      const promoCode = String(req.body?.promoCode || '').trim().slice(0, 32).toUpperCase();
      const promoPct = promoApplied
        ? Math.max(0, Math.min(50, Number(req.body?.promoPct) || 0))
        : 0;
      const discountCents = Math.round(subtotalCents * (promoPct / 100));
      const discountedSubCents = Math.max(0, subtotalCents - discountCents);

      const freeThresholdCents = Math.max(0, Math.round((Number(req.body?.freeShippingOver) || 0) * 100));
      const flatShippingCents = Math.max(0, Math.min(25_000, Math.round((Number(req.body?.flatShipping) || 0) * 100)));
      const shippingCents =
        discountedSubCents === 0 || (freeThresholdCents > 0 && discountedSubCents >= freeThresholdCents)
          ? 0
          : flatShippingCents;

      const taxRatePct = Math.max(0, Math.min(25, Number(req.body?.taxRatePct) || 0));
      const taxCents = Math.round(discountedSubCents * (taxRatePct / 100));
      const totalCents = discountedSubCents + shippingCents + taxCents;

      const studioId = normalizeStudioId(req.body?.studioId) || 'voss';
      const currency = String(req.body?.currency || 'USD').trim().toUpperCase().slice(0, 6) || 'USD';
      const orderRef = `CN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      const order = await createSiteOrder({
        orderRef,
        studioId,
        sessionKey,
        itemsJson: JSON.stringify(sanitizedItems),
        subtotalCents,
        discountCents,
        shippingCents,
        taxCents,
        totalCents,
        promoCode: promoApplied ? promoCode : '',
        currency,
      });

      res.json({
        ok: true,
        orderRef: order.orderRef,
        subtotalCents: order.subtotalCents,
        discountCents: order.discountCents,
        shippingCents: order.shippingCents,
        taxCents: order.taxCents,
        totalCents: order.totalCents,
        total: Math.round(order.totalCents) / 100,
        currency: order.currency,
        status: order.status,
        createdAt: order.createdAt,
      });
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'INVALID_PRICE') {
        res.status(400).json({ error: 'Order contains an invalid item price.' });
        return;
      }
      res.status(500).json({ error: 'Unable to complete checkout order.' });
    }
  });

  app.get('/api/orders', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const sessionKey = resolveSessionKey(req);
      if (!sessionKey) {
        res.status(401).json({ error: 'Sign in or provide a valid session to view orders.' });
        return;
      }
      const orders = await listOrdersBySession(sessionKey);
      res.json({ orders });
    } catch {
      res.status(500).json({ error: 'Failed to load orders.' });
    }
  });

  // ─── 7H. Contact & Newsletter Submissions (/api/submissions) ──────────────
  app.post('/api/submissions', async (req: Request, res: Response) => {
    try {
      const kindRaw = String(req.body?.kind || 'contact').trim().toLowerCase();
      const kind: 'contact' | 'newsletter' = kindRaw === 'newsletter' ? 'newsletter' : 'contact';
      const email = normalizeEmail(req.body?.email);
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }
      const topic = String(req.body?.topic || (kind === 'newsletter' ? 'newsletter' : 'support'))
        .trim()
        .slice(0, 64);
      const name = String(req.body?.name || '').trim().slice(0, 120);
      const subject = String(req.body?.subject || '').trim().slice(0, 200);
      const message = String(req.body?.message || '').trim().slice(0, 4000);
      const studioId = normalizeStudioId(req.body?.studioId) || 'cina';

      if (kind === 'contact' && message.length < 3) {
        res.status(400).json({ error: 'Please enter a brief message before sending.' });
        return;
      }

      const saved = await createFormSubmission({
        studioId,
        kind,
        topic,
        name,
        email,
        subject,
        message,
      });

      res.json({ ok: true, id: saved.id, kind: saved.kind, createdAt: saved.createdAt });
    } catch {
      res.status(500).json({ error: 'Unable to submit your request right now.' });
    }
  });

  app.get('/api/submissions', requireAuth, async (_req: AuthRequest, res: Response) => {
    try {
      const submissions = await listFormSubmissions();
      res.json({ submissions });
    } catch {
      res.status(500).json({ error: 'Failed to fetch submissions.' });
    }
  });

  // ─── 7I. Watch State Sync (/api/watch/state) ──────────────────────────────
  app.get('/api/watch/state', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const sessionKey = resolveSessionKey(req);
      if (!sessionKey) {
        res.status(401).json({ error: 'Provide a valid session or sign in to sync watch state.' });
        return;
      }
      const record = await getWatchUserState(sessionKey);
      if (!record) {
        res.json({ state: null, updatedAt: null });
        return;
      }
      let state: unknown = null;
      try {
        state = JSON.parse(record.stateJson);
      } catch {
        state = null;
      }
      res.json({ state, updatedAt: record.updatedAt });
    } catch {
      res.status(500).json({ error: 'Failed to read watch state.' });
    }
  });

  app.put('/api/watch/state', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const sessionKey = resolveSessionKey(req);
      if (!sessionKey) {
        res.status(401).json({ error: 'Provide a valid session or sign in to save watch state.' });
        return;
      }
      const payload = req.body?.state ?? req.body;
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        res.status(400).json({ error: 'Watch state payload must be a JSON object.' });
        return;
      }
      const sanitized = {
        watchlist: Array.isArray(payload.watchlist) ? payload.watchlist.slice(0, 200) : [],
        continued: Array.isArray(payload.continued) ? payload.continued.slice(0, 200) : [],
        ratings: payload.ratings && typeof payload.ratings === 'object' ? payload.ratings : {},
        rsvps: Array.isArray(payload.rsvps) ? payload.rsvps.slice(0, 200) : [],
        followed: Array.isArray(payload.followed) ? payload.followed.slice(0, 200) : [],
        comments: payload.comments && typeof payload.comments === 'object' ? payload.comments : {},
        bids: payload.bids && typeof payload.bids === 'object' ? payload.bids : {},
        payouts: Array.isArray(payload.payouts) ? payload.payouts.slice(0, 200) : [],
      };
      const serialized = JSON.stringify(sanitized);
      if (serialized.length > 500_000) {
        res.status(413).json({ error: 'Watch state payload exceeds limit.' });
        return;
      }
      const saved = await upsertWatchUserState(sessionKey, serialized);
      res.json({ ok: true, updatedAt: saved.updatedAt });
    } catch {
      res.status(500).json({ error: 'Failed to save watch state.' });
    }
  });

  // ─── 7J. Producers Market Holdings Sync (/api/producers/holdings) ─────────
  app.get('/api/producers/holdings', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const sessionKey = resolveSessionKey(req);
      if (!sessionKey) {
        res.status(401).json({ error: 'Provide a valid session or sign in to load holdings.' });
        return;
      }
      const record = await getProducerHoldingsState(sessionKey);
      if (!record) {
        res.json({ state: null, updatedAt: null });
        return;
      }
      let state: unknown = null;
      try {
        state = JSON.parse(record.stateJson);
      } catch {
        state = null;
      }
      res.json({ state, updatedAt: record.updatedAt });
    } catch {
      res.status(500).json({ error: 'Failed to load producer holdings.' });
    }
  });

  app.post('/api/producers/holdings', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const sessionKey = resolveSessionKey(req);
      if (!sessionKey) {
        res.status(401).json({ error: 'Provide a valid session or sign in to save holdings.' });
        return;
      }
      const payload = req.body?.state ?? req.body;
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        res.status(400).json({ error: 'Producer holdings payload must be a JSON object.' });
        return;
      }
      const sanitized = {
        holdings: Array.isArray(payload.holdings) ? payload.holdings.slice(0, 200) : [],
        watchlist: Array.isArray(payload.watchlist) ? payload.watchlist.slice(0, 200) : [],
        claims: Array.isArray(payload.claims) ? payload.claims.slice(0, 200) : [],
        listings: Array.isArray(payload.listings) ? payload.listings.slice(0, 200) : [],
        bids: Array.isArray(payload.bids) ? payload.bids.slice(0, 200) : [],
        notifications: Array.isArray(payload.notifications) ? payload.notifications.slice(0, 100) : [],
      };
      const serialized = JSON.stringify(sanitized);
      if (serialized.length > 500_000) {
        res.status(413).json({ error: 'Producer holdings payload exceeds limit.' });
        return;
      }
      const saved = await upsertProducerHoldingsState(sessionKey, serialized);
      res.json({ ok: true, updatedAt: saved.updatedAt });
    } catch {
      res.status(500).json({ error: 'Failed to save producer holdings.' });
    }
  });

  // ─── 8. Gemini Live API Real-Time Voice Bridge (/ws/live) ──────────────────
  const CINA_OMNI_TOOLS: FunctionDeclaration[] = [
    {
      name: 'navigate_app',
      description:
        'Navigate anywhere across Cina Watch, Cina Studio, Producers Market, or Editorial/About pages.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          surface: {
            type: Type.STRING,
            description: 'Target Cina surface: "watch", "studio", "producers", or "about".',
          },
          path: {
            type: Type.STRING,
            description:
              'Route path inside the target surface. Watch examples: "/", "/genre/film", "/genre/series", "/branches", "/rooms", "/festival", "/watchlist", "/library", "/history", "/taste", "/wallet", "/payouts", "/leaderboard", "/tokens", "/auctions", "/cast", "/studios", "/build", "/site/voss", "/account", "/about/blog", "/about/press". Studio station examples: "dashboard", "bible", "script", "vault", "board", "generate", "branch", "editor", "cuts", "score", "titles", "deliver", "mint", "watch", "memory", "autopilot", "pipeline", "chat", "promo", "analytics", "site". Producers examples: "market", "auctions", "watchlist", "portfolio", "activity".',
          },
        },
        required: ['surface', 'path'],
      },
    },
    {
      name: 'search_catalog',
      description:
        'Search the live Cina Watch catalog for films or series matching a title, director, genre, mood, runtime, or branched status.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: 'Keywords, title, director, genre, or mood.' },
          kind: { type: Type.STRING, description: 'Optional filter: "all", "film", or "series".' },
        },
        required: ['query'],
      },
    },
    {
      name: 'open_or_play_film',
      description:
        'Open a specific film or series page or immediately start playing/screening it.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: 'Film or series title, id, or mood/keyword to pick.' },
          autoplay: { type: Type.BOOLEAN, description: 'Set true if the user wants to watch/play right now.' },
        },
        required: ['query'],
      },
    },
    {
      name: 'manage_watchlist',
      description: 'Add, remove, or toggle a film/series in the user My List / Watchlist.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: 'Title or id of film, or "current" for the currently viewed film.' },
          action: { type: Type.STRING, description: '"add", "remove", or "toggle".' },
        },
        required: ['action'],
      },
    },
    {
      name: 'set_display_mood',
      description: 'Switch the app visual display mood/theme immediately.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          mood: {
            type: Type.STRING,
            description: 'One of: "premiere", "programmer", "darkroom", "midnight", "daylight".',
          },
        },
        required: ['mood'],
      },
    },
    {
      name: 'open_ui_modal',
      description:
        'Open user account settings, Workspace Atlas search, Sign In, Credits drawer, Team drawer, or any Cina AI Production Suite station.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          modal: {
            type: Type.STRING,
            description:
              'One of: "settings", "workspace_atlas", "credits", "team", "signin", "ai_chat", "ai_image", "ai_video", "ai_music", "ai_transcribe", "ai_scout", "ai_vault".',
          },
          tab: {
            type: Type.STRING,
            description:
              'When modal is "settings", optional tab: "profile", "appearance", "wallet", "billing", "security", "alerts", "privacy", "studio".',
          },
        },
        required: ['modal'],
      },
    },
    {
      name: 'studio_create_asset',
      description:
        'Run an AI creative production action on behalf of the user: generate a 4K film still, animate a motion video shot, compose a Lyria film score cue, or scout real filming locations via Google Maps.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          tool: {
            type: Type.STRING,
            description: 'One of: "generate_image", "generate_video", "compose_score", "scout_location".',
          },
          prompt: {
            type: Type.STRING,
            description: 'Detailed visual, camera, musical, or location scouting description.',
          },
        },
        required: ['tool', 'prompt'],
      },
    },
    {
      name: 'create_new_film',
      description: 'Start a brand new film or series production inside Cina Studio.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Working film or series title.' },
          logline: { type: Type.STRING, description: 'Short premise or logline.' },
        },
      },
    },
    {
      name: 'end_voice_session',
      description: 'End the live voice orb session when the user says goodbye, stop listening, or close voice.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          reason: { type: Type.STRING, description: 'Brief sign-off reason.' },
        },
      },
    },
  ];

  const wss = new WebSocketServer({ noServer: true });
  const screeningWss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const reqUrl = request.url || '';
    const pathname = reqUrl.split('?')[0];
    if (pathname === '/ws/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (pathname === '/ws/screening') {
      screeningWss.handleUpgrade(request, socket, head, (ws) => {
        screeningWss.emit('connection', ws, request);
      });
    }
  });

  // Heartbeat keepalive to prune stale screening sockets
  const screeningHeartbeat = setInterval(() => {
    for (const client of screeningWss.clients) {
      const tracked = client as WebSocket & { isAlive?: boolean };
      if (tracked.isAlive === false) {
        tracked.terminate();
        continue;
      }
      tracked.isAlive = false;
      tracked.ping();
    }
  }, 30000);

  screeningWss.on('close', () => {
    clearInterval(screeningHeartbeat);
  });

  screeningWss.on('connection', (clientWs: WebSocket, request: http.IncomingMessage) => {
    const trackedWs = clientWs as WebSocket & { isAlive?: boolean };
    trackedWs.isAlive = true;
    trackedWs.on('pong', () => {
      trackedWs.isAlive = true;
    });

    const urlObj = new URL(request.url || '/ws/screening', 'http://localhost');
    let activeRoom: ScreeningRoomState | null = null;
    let currentParticipant: ScreeningParticipant = {
      userId: urlObj.searchParams.get('userId')?.slice(0, 48) || `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      handle: sanitizeHandle(urlObj.searchParams.get('handle') || 'Viewer'),
      color: String(urlObj.searchParams.get('color') || '#e8a33d').slice(0, 24),
      joinedAt: Date.now(),
    };

    const sendSocket = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const leaveActiveRoom = () => {
      if (!activeRoom) return;
      activeRoom.clients.delete(clientWs);
      const participants = serializeParticipants(activeRoom);
      broadcastToScreeningRoom(activeRoom, {
        type: 'presence:update',
        roomId: activeRoom.roomId,
        participants,
      });
      activeRoom = null;
    };

    const joinRoom = (roomIdRaw: unknown, userIdRaw?: unknown, handleRaw?: unknown, colorRaw?: unknown) => {
      const targetRoomId = normalizeRoomId(roomIdRaw);
      if (userIdRaw && typeof userIdRaw === 'string') {
        currentParticipant.userId = userIdRaw.trim().slice(0, 48) || currentParticipant.userId;
      }
      if (handleRaw && typeof handleRaw === 'string') {
        currentParticipant.handle = sanitizeHandle(handleRaw);
      }
      if (colorRaw && typeof colorRaw === 'string') {
        currentParticipant.color = colorRaw.trim().slice(0, 24) || currentParticipant.color;
      }

      if (activeRoom && activeRoom.roomId !== targetRoomId) {
        leaveActiveRoom();
      }

      const room = getOrCreateScreeningRoom(targetRoomId);
      activeRoom = room;
      room.clients.set(clientWs, { ...currentParticipant });

      const participants = serializeParticipants(room);
      sendSocket({
        type: 'room:sync',
        roomId: room.roomId,
        self: currentParticipant,
        participants,
        messages: room.messages,
        reactionCounts: room.reactionCounts,
        playbackState: room.playbackState,
        serverTime: Date.now(),
      });

      broadcastToScreeningRoom(room, {
        type: 'presence:update',
        roomId: room.roomId,
        participants,
      });
    };

    if (urlObj.searchParams.get('roomId')) {
      joinRoom(
        urlObj.searchParams.get('roomId'),
        urlObj.searchParams.get('userId'),
        urlObj.searchParams.get('handle'),
        urlObj.searchParams.get('color')
      );
    }

    clientWs.on('message', (rawData) => {
      let msg: Record<string, unknown> | null = null;
      try {
        msg = JSON.parse(rawData.toString()) as Record<string, unknown>;
      } catch {
        sendSocket({ type: 'error', message: 'Malformed screening socket payload.' });
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'ping': {
          sendSocket({ type: 'pong', serverTime: Date.now() });
          break;
        }
        case 'room:join': {
          joinRoom(msg.roomId, msg.userId, msg.handle, msg.color);
          break;
        }
        case 'profile:update': {
          if (typeof msg.handle === 'string') {
            currentParticipant.handle = sanitizeHandle(msg.handle);
          }
          if (typeof msg.color === 'string' && msg.color.trim()) {
            currentParticipant.color = msg.color.trim().slice(0, 24);
          }
          if (activeRoom) {
            activeRoom.clients.set(clientWs, { ...currentParticipant });
            broadcastToScreeningRoom(activeRoom, {
              type: 'presence:update',
              roomId: activeRoom.roomId,
              participants: serializeParticipants(activeRoom),
            });
          }
          break;
        }
        case 'chat:send': {
          if (!activeRoom) {
            joinRoom(msg.roomId || 'll');
          }
          const room = activeRoom!;
          const text = String(msg.text || '')
            .replace(/[\r\n\t]+/g, ' ')
            .trim()
            .slice(0, 480);
          if (!text) return;

          const messageId =
            typeof msg.id === 'string' && msg.id.trim()
              ? msg.id.trim().slice(0, 64)
              : `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

          const chatMsg: ScreeningRoomMessage = {
            id: messageId,
            roomId: room.roomId,
            userId: currentParticipant.userId,
            handle: currentParticipant.handle,
            color: currentParticipant.color,
            kind: 'chat',
            text,
            timecode: typeof msg.timecode === 'string' ? msg.timecode.trim().slice(0, 16) : undefined,
            createdAt: Date.now(),
          };

          if (pushRoomMessage(room, chatMsg)) {
            broadcastToScreeningRoom(room, {
              type: 'chat:message',
              roomId: room.roomId,
              message: chatMsg,
            });
          }
          break;
        }
        case 'reaction:send': {
          if (!activeRoom) {
            joinRoom(msg.roomId || 'll');
          }
          const room = activeRoom!;
          const reactionKey = String(msg.reaction || '') as ScreeningReactionKey;
          if (!ALLOWED_SCREENING_REACTIONS.has(reactionKey)) return;

          const eventId =
            typeof msg.id === 'string' && msg.id.trim()
              ? msg.id.trim().slice(0, 64)
              : `rx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

          if (room.seenIds.has(eventId)) return;

          room.reactionCounts[reactionKey] = (room.reactionCounts[reactionKey] || 0) + 1;
          const labelMap: Record<ScreeningReactionKey, string> = {
            applause: 'applauded',
            cinema: 'marked pure cinema',
            fire: 'loved this moment',
            shock: 'gasped',
            heartbreak: 'felt that cut',
          };

          const rxMessage: ScreeningRoomMessage = {
            id: eventId,
            roomId: room.roomId,
            userId: currentParticipant.userId,
            handle: currentParticipant.handle,
            color: currentParticipant.color,
            kind: 'reaction',
            reaction: reactionKey,
            text: `${labelMap[reactionKey]}`,
            timecode: typeof msg.timecode === 'string' ? msg.timecode.trim().slice(0, 16) : undefined,
            createdAt: Date.now(),
          };

          pushRoomMessage(room, rxMessage);
          broadcastToScreeningRoom(room, {
            type: 'reaction:event',
            roomId: room.roomId,
            event: rxMessage,
            reactionCounts: room.reactionCounts,
          });
          break;
        }
        case 'playback:sync': {
          if (!activeRoom) {
            joinRoom(msg.roomId || 'll');
          }
          const room = activeRoom!;
          const nextPlaying =
            typeof msg.playing === 'boolean' ? msg.playing : room.playbackState.playing;
          const rawProgress = Number(msg.progress);
          const nextProgress = Number.isFinite(rawProgress)
            ? Math.max(0, Math.min(100, Math.round(rawProgress * 10) / 10))
            : room.playbackState.progress;
          const nextMuted =
            typeof msg.muted === 'boolean' ? msg.muted : room.playbackState.muted;
          const rawVolume = Number(msg.volume);
          const nextVolume = Number.isFinite(rawVolume)
            ? Math.max(0, Math.min(1, Math.round(rawVolume * 100) / 100))
            : room.playbackState.volume;

          room.playbackState = {
            playing: nextPlaying,
            progress: nextProgress,
            muted: nextMuted,
            volume: nextVolume,
            updatedBy: currentParticipant.userId,
            updatedByHandle: currentParticipant.handle,
            updatedAt: Date.now(),
            seq: room.playbackState.seq + 1,
          };

          broadcastToScreeningRoom(room, {
            type: 'playback:state',
            roomId: room.roomId,
            playbackState: room.playbackState,
          });
          break;
        }
        default:
          break;
      }
    });

    clientWs.on('close', () => {
      leaveActiveRoom();
    });
  });

  wss.on('connection', (clientWs: WebSocket, request: http.IncomingMessage) => {
    const urlObj = new URL(request.url || '/ws/live', 'http://localhost');
    const requestedVoice = urlObj.searchParams.get('voice') || 'Kore';
    const voiceName = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Kore';
    const role = urlObj.searchParams.get('role') || 'omni';
    const isOmni = role === 'omni' || role === 'concierge';

    const roleSystemMap: Record<string, string> = {
      omni:
        'You are Cina, the warm, human-sounding creative partner and full-platform voice operator for Cina Watch, Cina Studio, and Producers Market. Speak naturally with subtle cinema warmth in 1 to 3 concise sentences. You can do ANYTHING in the app using your tools: search the catalog, open or play any film or series, add to watchlist, jump to Watch Parties, Festivals, Site Builder, Sales & Payouts, Wallet, Studio stations (Script, Storyboard, Timeline Editor, Score, Vault), change Display Mood, open User Settings tabs, start a new film, generate 4K stills/video/music, or scout real filming locations. Always call tools proactively whenever the user wants action or recommendations—never guess film titles without checking search_catalog first.',
      concierge:
        'You are Cina, the warm, human-sounding creative partner and full-platform voice operator for Cina Watch, Cina Studio, and Producers Market. Use your tools to search films, play content, switch moods, open panels, navigate any station, or trigger Studio AI tools immediately.',
      director:
        'You are a sharp, perceptive creative film co-director in Cina’s Live Rehearsal Room. Speak concisely and naturally like a collaborator on set—brainstorming blocking, camera choices, emotional stakes, and story pivots.',
      scene_partner:
        'You are an expressive dramatic actor running a live table read and improvisation with the director/scene partner. Deliver lines with subtle emotional truth, react in character when prompted, and take adjustments gracefully.',
      pitch_panel:
        'You are a Cannes & Sundance festival programmer and executive financier listening to the filmmaker’s live pitch. Ask incisive, constructive questions that sharpen their logline, visual language, and audience hook.',
    };

    const systemInstruction = roleSystemMap[role] || roleSystemMap.omni;

    const sendSafe = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    let closed = false;
    let liveSessionRef: { close: () => void } | null = null;

    const sessionPromise = (async () => {
      const ai = getGenAI();
      const session = await ai.live.connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction,
          ...(isOmni ? { tools: [{ functionDeclarations: CINA_OMNI_TOOLS }] } : {}),
        },
        callbacks: {
          onopen: () => {
            sendSafe({ type: 'ready', voiceName, model: 'gemini-3.8-live', role });
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              sendSafe({ type: 'inputTranscript', text: content.inputTranscription.text });
            }
            if (content?.outputTranscription?.text) {
              sendSafe({ type: 'outputTranscript', text: content.outputTranscription.text });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendSafe({ type: 'audio', audio: part.inlineData.data });
              }
            }
            if (message.toolCall?.functionCalls && message.toolCall.functionCalls.length > 0) {
              sendSafe({
                type: 'toolCall',
                functionCalls: message.toolCall.functionCalls,
              });
            }
            if (message.toolCallCancellation?.ids && message.toolCallCancellation.ids.length > 0) {
              sendSafe({
                type: 'toolCallCancellation',
                ids: message.toolCallCancellation.ids,
              });
            }
            if (content?.interrupted) {
              sendSafe({ type: 'interrupted' });
            }
            if (content?.turnComplete) {
              sendSafe({ type: 'turnComplete' });
            }
          },
          onerror: (err: unknown) => {
            const formatted = formatGeminiError(err);
            sendSafe({ type: 'error', error: formatted.message });
          },
          onclose: () => {
            sendSafe({ type: 'closed' });
          },
        },
      });
      liveSessionRef = session;
      if (closed) {
        try {
          session.close();
        } catch {
          // ignore
        }
      }
      return session;
    })();

    sessionPromise.catch((err: unknown) => {
      const formatted = formatGeminiError(err);
      sendSafe({ type: 'error', error: formatted.message });
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.close();
      }
    });

    clientWs.on('message', (rawData) => {
      let msg: {
        audio?: string;
        video?: string;
        text?: string;
        toolResponses?: FunctionResponse[];
      } | null = null;
      try {
        msg = JSON.parse(rawData.toString());
      } catch {
        return;
      }
      if (!msg) return;

      sessionPromise
        .then((session) => {
          if (closed) return;
          if (typeof msg?.audio === 'string' && msg.audio) {
            session.sendRealtimeInput({
              audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
            });
          }
          if (typeof msg?.video === 'string' && msg.video) {
            const parsedFrame = parseDataUrl(msg.video);
            session.sendRealtimeInput({
              video: {
                data: parsedFrame ? parsedFrame.data : msg.video,
                mimeType: parsedFrame ? parsedFrame.mimeType : 'image/jpeg',
              },
            });
          }
          if (typeof msg?.text === 'string' && msg.text.trim()) {
            session.sendRealtimeInput({
              text: msg.text.trim(),
            });
          }
          if (Array.isArray(msg?.toolResponses) && msg.toolResponses.length > 0) {
            session.sendToolResponse({
              functionResponses: msg.toolResponses,
            });
          }
        })
        .catch(() => {
          // Handled above on initial connect catch
        });
    });

    clientWs.on('close', () => {
      closed = true;
      if (liveSessionRef) {
        try {
          liveSessionRef.close();
        } catch {
          // ignore
        }
      }
    });
  });

  // ─── Frontend Serving (Vite MPA in Dev, Static dist/ in Production) ────────
  if (!isProduction) {
    const watchBundlePath = path.resolve(__dirname, 'public/bundles/watch.bundle.js');
    if (!fs.existsSync(watchBundlePath)) {
      const { execFileSync } = await import('node:child_process');
      execFileSync(process.execPath, [path.resolve(__dirname, 'scripts/compile-cina.mjs')], {
        cwd: __dirname,
        stdio: 'inherit',
      });
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'mpa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.get(['/Cina', '/cina'], (_req, res) => {
      res.sendFile(path.join(distPath, 'Cina.html'));
    });
    app.get(['/Producers', '/producers'], (_req, res) => {
      res.sendFile(path.join(distPath, 'Producers.html'));
    });
    app.get(['/About', '/about'], (_req, res) => {
      res.sendFile(path.join(distPath, 'About.html'));
    });
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API endpoint not found.' });
        return;
      }
      const fallback = path.join(distPath, 'index.html');
      if (fs.existsSync(fallback)) {
        res.sendFile(fallback);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Cina server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
