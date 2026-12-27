import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { dojoUnavailable, dojoStatus } from './src/lib/dojo-boundary.ts';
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

  // The old provider entry points stay addressable but cannot dispatch.
  // The shared isolated Dojo has not been qualified for this site.
  app.get('/api/ai/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(dojoStatus());
  });
  app.use('/api/ai', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(503).json(dojoUnavailable());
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

  // ─── Voice availability and non-AI screening sockets ────────────────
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

  wss.on('connection', (clientWs: WebSocket) => {
    // No audio frames are read or proxy sessions opened.
    clientWs.send(JSON.stringify({ type: 'error', ...dojoUnavailable(), message: dojoUnavailable().error }));
    clientWs.close(1013, 'Dojo is not available');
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
