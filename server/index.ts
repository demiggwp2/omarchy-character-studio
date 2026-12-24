import cors from 'cors';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { StudioDB } from './db.js';
import { listLocalModels, streamChatCompletion, type OpenAIContentPart, type OpenAIMessage } from './llm.js';
import { analyzeLocalModeration } from './moderation.js';
import type { MediaAttachment } from '../shared/types.js';

export interface CreateAppOptions {
  dbPath?: string;
  avatarsDir?: string;
  uploadsDir?: string;
  staticDir?: string;
}

export function createApp(options: CreateAppOptions = {}) {
  const dataDir = path.resolve(process.cwd(), 'data');
  const dbPath = options.dbPath ?? path.join(dataDir, 'studio.db');
  const avatarsDir = options.avatarsDir ?? path.join(dataDir, 'avatars');
  const uploadsDir = options.uploadsDir ?? path.join(dataDir, 'uploads');
  const staticDir = options.staticDir ?? path.resolve(process.cwd(), 'dist', 'client');

  fs.mkdirSync(avatarsDir, { recursive: true });
  fs.mkdirSync(uploadsDir, { recursive: true });

  const db = new StudioDB(dbPath);
  const app = express();
  // Models (keyed by base URL + model name) that rejected image input; later turns skip images for them.
  const textOnlyModels = new Set<string>();

  app.use(cors());
  app.use(express.json({ limit: '10mb' }));
  app.use('/avatars', express.static(avatarsDir));
  app.use('/uploads', express.static(uploadsDir));

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, avatarsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '.png').slice(0, 10) || '.png';
      cb(null, `${uuidv4()}${ext}`);
    },
  });
  const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });

  const mediaStorage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').slice(0, 10) || '.bin';
      cb(null, `${uuidv4()}${ext}`);
    },
  });
  const mediaUpload = multer({ storage: mediaStorage, limits: { fileSize: 50 * 1024 * 1024 } });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'omarchy-character-studio' });
  });

  // Characters CRUD
  app.get('/api/characters', (req, res) => {
    const mode = typeof req.query.mode === 'string' ? req.query.mode : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    res.json(db.listCharacters(mode, q));
  });

  app.get('/api/characters/:id', (req, res) => {
    const char = db.getCharacter(req.params.id);
    if (!char) return res.status(404).json({ error: 'Character not found' });
    res.json(char);
  });

  app.post('/api/characters', (req, res) => {
    const { name, mode, system_prompt } = req.body || {};
    if (!name || !mode || !system_prompt) {
      return res.status(400).json({ error: 'name, mode, and system_prompt are required' });
    }
    const created = db.createCharacter({
      name: String(name),
      mode,
      tagline: String(req.body.tagline || ''),
      system_prompt: String(system_prompt),
      greeting: String(req.body.greeting || ''),
      identity_role: String(req.body.identity_role || ''),
      personality_traits: Array.isArray(req.body.personality_traits) ? req.body.personality_traits : [],
      suggested_activities: Array.isArray(req.body.suggested_activities) ? req.body.suggested_activities : [],
      avatar_url: String(req.body.avatar_url || ''),
      content_rating: req.body.content_rating === 'mature' ? 'mature' : 'sfw',
      tags: Array.isArray(req.body.tags) ? req.body.tags : [],
    });
    res.status(201).json(created);
  });

  app.put('/api/characters/:id', (req, res) => {
    const updated = db.updateCharacter(req.params.id, req.body || {});
    if (!updated) return res.status(404).json({ error: 'Character not found' });
    res.json(updated);
  });

  app.delete('/api/characters/:id', (req, res) => {
    const ok = db.deleteCharacter(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Character not found' });
    res.json({ deleted: true });
  });

  // Avatar upload
  app.post('/api/avatars/upload', upload.single('avatar'), (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'No avatar file provided' });
    }
    res.status(201).json({ avatar_url: `/avatars/${req.file.filename}` });
  });

  // Chat media upload (images & videos)
  app.post('/api/media/upload', mediaUpload.single('file'), (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'No media file provided' });
    }
    const mime = req.file.mimetype || 'application/octet-stream';
    if (!mime.startsWith('image/') && !mime.startsWith('video/')) {
      fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: 'Only image and video files are supported' });
    }
    const attachment: MediaAttachment = {
      url: `/uploads/${req.file.filename}`,
      mimeType: mime,
      name: req.file.originalname || req.file.filename,
      kind: mime.startsWith('video/') ? 'video' : 'image',
    };
    res.status(201).json(attachment);
  });

  // Sessions & Messages
  app.get('/api/sessions', (req, res) => {
    const characterId = typeof req.query.characterId === 'string' ? req.query.characterId : undefined;
    res.json(db.listSessions(characterId));
  });

  app.post('/api/sessions', (req, res) => {
    const { characterId, title } = req.body || {};
    if (!characterId) return res.status(400).json({ error: 'characterId is required' });
    try {
      const session = db.createSession(String(characterId), typeof title === 'string' ? title : undefined);
      res.status(201).json(session);
    } catch (err) {
      res.status(404).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/sessions/:id', (req, res) => {
    const ok = db.deleteSession(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Session not found' });
    res.json({ deleted: true });
  });

  app.get('/api/sessions/:id/messages', (req, res) => {
    const session = db.getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    res.json(db.listMessages(req.params.id));
  });

  // Streaming Chat (SSE)
  app.post('/api/sessions/:id/chat', async (req, res) => {
    const session = db.getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    const char = db.getCharacter(session.character_id);
    if (!char) return res.status(404).json({ error: 'Character not found' });

    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    const attachments: MediaAttachment[] = Array.isArray(req.body?.attachments) ? req.body.attachments : [];
    if (!content && attachments.length === 0) {
      return res.status(400).json({ error: 'content or attachments required' });
    }

    const settings = db.getSettings();
    const userFlags = settings.moderationEnabled ? analyzeLocalModeration(content) : [];
    const userMsg = db.addMessage(session.id, 'user', content, userFlags, attachments);

    const history = db.listMessages(session.id);
    const systemPromptParts = [
      char.system_prompt,
      char.identity_role ? `Identity/Role: ${char.identity_role}` : '',
      char.personality_traits.length ? `Personality Traits: ${char.personality_traits.join(', ')}` : '',
    ].filter(Boolean);

    const toOpenAIMessage = (m: (typeof history)[number], includeImages: boolean): OpenAIMessage => {
      if (!m.attachments || m.attachments.length === 0) {
        return { role: m.role, content: m.content };
      }
      const notes = m.attachments
        .filter((a) => a.kind === 'video' || !includeImages)
        .map((a) =>
          a.kind === 'video'
            ? `[Attached video: ${a.name}]`
            : `[Attached image: ${a.name} — the current model cannot view images, so respond based on the text and the file name]`
        )
        .join('\n');
      const combinedText = [m.content, notes].filter(Boolean).join('\n');
      if (!includeImages) {
        return { role: m.role, content: combinedText };
      }
      const parts: OpenAIContentPart[] = [];
      if (combinedText) {
        parts.push({ type: 'text', text: combinedText });
      }
      for (const att of m.attachments) {
        if (att.kind === 'image' && att.url.startsWith('/uploads/')) {
          const filename = path.basename(att.url);
          const filePath = path.join(uploadsDir, filename);
          if (fs.existsSync(filePath)) {
            const b64 = fs.readFileSync(filePath).toString('base64');
            parts.push({
              type: 'image_url',
              image_url: { url: `data:${att.mimeType};base64,${b64}` },
            });
          }
        }
      }
      return { role: m.role, content: parts.length > 0 ? parts : combinedText };
    };

    const buildMessages = (includeImages: boolean): OpenAIMessage[] => [
      { role: 'system', content: systemPromptParts.join('\n') },
      ...history.map((m) => toOpenAIMessage(m, includeImages)),
    ];

    const historyHasImages = history.some((m) => m.attachments?.some((a) => a.kind === 'image'));
    const modelKnownTextOnly = textOnlyModels.has(`${settings.llmBaseUrl}|${settings.model}`);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.write(`data: ${JSON.stringify({ type: 'user_message', message: userMsg })}\n\n`);

    const textOnlyNotice = `${settings.model} can't view images, so pictures were sent as file names only. Switch to a vision model in Local LLM settings to let the AI see them.`;
    if (historyHasImages && modelKnownTextOnly) {
      res.write(`data: ${JSON.stringify({ type: 'notice', notice: textOnlyNotice })}\n\n`);
    }

    let fullAssistantReply = '';
    const runStream = async (includeImages: boolean) => {
      for await (const token of streamChatCompletion(settings, buildMessages(includeImages))) {
        fullAssistantReply += token;
        res.write(`data: ${JSON.stringify({ type: 'token', token })}\n\n`);
      }
    };

    try {
      const tryImages = historyHasImages && !modelKnownTextOnly;
      try {
        await runStream(tryImages);
      } catch (err) {
        const msg = (err as Error).message || '';
        const rejectedImages =
          tryImages && fullAssistantReply === '' && /\(400\)/.test(msg) && /multimodal|image|vision/i.test(msg);
        if (!rejectedImages) throw err;
        textOnlyModels.add(`${settings.llmBaseUrl}|${settings.model}`);
        res.write(`data: ${JSON.stringify({ type: 'notice', notice: textOnlyNotice })}\n\n`);
        await runStream(false);
      }
      const assistantFlags = settings.moderationEnabled ? analyzeLocalModeration(fullAssistantReply) : [];
      const assistantMsg = db.addMessage(session.id, 'assistant', fullAssistantReply, assistantFlags);
      res.write(`data: ${JSON.stringify({ type: 'done', message: assistantMsg })}\n\n`);
    } catch (err) {
      res.write(`data: ${JSON.stringify({ type: 'error', error: (err as Error).message })}\n\n`);
    } finally {
      res.end();
    }
  });

  // Settings & Local Model Discovery
  app.get('/api/settings', (_req, res) => {
    res.json(db.getSettings());
  });

  app.put('/api/settings', (req, res) => {
    const updated = db.updateSettings(req.body || {});
    res.json(updated);
  });

  app.get('/api/models', async (_req, res) => {
    const settings = db.getSettings();
    try {
      const models = await listLocalModels(settings);
      res.json({ models, baseUrl: settings.llmBaseUrl });
    } catch (err) {
      res.status(502).json({
        models: [],
        baseUrl: settings.llmBaseUrl,
        error: (err as Error).message,
      });
    }
  });

  // Serve built frontend in production
  if (fs.existsSync(staticDir)) {
    app.use(express.static(staticDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/avatars/')) return next();
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  return { app, db };
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('server/index.ts') || process.argv[1].endsWith('server/index.js'));

if (isDirectRun) {
  const port = Number(process.env.PORT || 4177);
  const host = process.env.HOST || '127.0.0.1';
  const { app } = createApp();
  app.listen(port, host, () => {
    console.log(`[omarchy-character-studio] Server running at http://${host}:${port}`);
  });
}
