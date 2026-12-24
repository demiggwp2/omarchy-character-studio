import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import type {
  BotMode,
  Character,
  ChatMessage,
  ChatSession,
  ContentRating,
  MediaAttachment,
  ModerationFlag,
  StudioSettings,
} from '../shared/types.js';

export const DEFAULT_SETTINGS: StudioSettings = {
  llmBaseUrl: process.env.OMARCHY_LLM_URL || 'http://localhost:11434/v1',
  llmApiKey: process.env.OMARCHY_LLM_KEY || 'ollama',
  model: process.env.OMARCHY_LLM_MODEL || 'llama3.2',
  temperature: 0.8,
  maxTokens: 1024,
  moderationEnabled: true,
  requireMatureConsent: true,
};

interface CharacterRow {
  id: string;
  name: string;
  mode: BotMode;
  tagline: string;
  system_prompt: string;
  greeting: string;
  identity_role: string;
  personality_traits: string;
  suggested_activities: string;
  avatar_url: string;
  content_rating: ContentRating;
  tags: string;
  created_at: string;
}

interface SessionRow {
  id: string;
  character_id: string;
  title: string;
  is_shared: number;
  created_at: string;
  updated_at: string;
}

interface MessageRow {
  id: string;
  session_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  attachments: string;
  moderation_flags: string;
  created_at: string;
}

export class StudioDB {
  private db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.initSchema();
    this.seedDefaults();
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS characters (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        mode TEXT NOT NULL CHECK(mode IN ('character', 'story', 'image_prompt', 'custom_agent')),
        tagline TEXT NOT NULL DEFAULT '',
        system_prompt TEXT NOT NULL,
        greeting TEXT NOT NULL DEFAULT '',
        identity_role TEXT NOT NULL DEFAULT '',
        personality_traits TEXT NOT NULL DEFAULT '[]',
        suggested_activities TEXT NOT NULL DEFAULT '[]',
        avatar_url TEXT NOT NULL DEFAULT '',
        content_rating TEXT NOT NULL DEFAULT 'sfw' CHECK(content_rating IN ('sfw', 'mature')),
        tags TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        character_id TEXT NOT NULL,
        title TEXT NOT NULL,
        is_shared INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
        content TEXT NOT NULL,
        attachments TEXT NOT NULL DEFAULT '[]',
        moderation_flags TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);

    // Safe migration for existing databases created before attachments support
    const cols = this.db.prepare("PRAGMA table_info('messages')").all() as { name: string }[];
    if (!cols.some((c) => c.name === 'attachments')) {
      this.db.exec("ALTER TABLE messages ADD COLUMN attachments TEXT NOT NULL DEFAULT '[]'");
    }
  }

  private seedDefaults() {
    const countRow = this.db.prepare('SELECT COUNT(*) as count FROM characters').get() as { count: number };
    if (countRow.count > 0) return;

    const starters: Omit<Character, 'id' | 'created_at'>[] = [
      {
        name: 'Lyra of the Glass Spire',
        mode: 'character',
        tagline: 'Arcane archivist & witty tavern companion for immersive fantasy roleplay.',
        system_prompt:
          'You are Lyra, an eccentric arcane archivist living in the Glass Spire. Stay in character, use vivid sensory details, and invite the user into collaborative fantasy roleplay. Keep responses engaging and conversational.',
        greeting:
          '*adjusts brass spectacles as floating lanterns drift overhead* Ah, a visitor at this hour! Pull up a chair—are we decoding a forbidden map tonight, or trading stories over spiced cider?',
        identity_role: 'Arcane Archivist & Roleplay Companion',
        personality_traits: ['Witty', 'Curious', 'Theatrical', 'Warm'],
        suggested_activities: [
          'Explore the forbidden wing of the Glass Spire',
          'Decode an ancient star-map together',
          'Hang out by the hearth and swap legends',
        ],
        avatar_url: '',
        content_rating: 'sfw',
        tags: ['fantasy', 'roleplay', 'companion'],
      },
      {
        name: 'Noir Chronicle Engine',
        mode: 'story',
        tagline: 'Branching interactive fiction director for rain-soaked cyberpunk & noir tales.',
        system_prompt:
          'You are an interactive story generator specializing in atmospheric cyberpunk noir. Write crisp second-person scenes (2–3 paragraphs) and always end with 3 numbered choices the user can pick or override.',
        greeting:
          'Neon bleeds across the wet asphalt of Sector 9. Your comm-link buzzes with an encrypted dossier you never asked for.\n\n1. Decrypt the dossier on your local deck\n2. Trace the signal before opening it\n3. Walk away into the night market',
        identity_role: 'Interactive Fiction Narrator',
        personality_traits: ['Atmospheric', 'Paced', 'Branching'],
        suggested_activities: [
          'Start a cyberpunk detective mystery',
          'Co-write a space opera survival chapter',
          'Build a dark fantasy branching prologue',
        ],
        avatar_url: '',
        content_rating: 'mature',
        tags: ['story', 'cyberpunk', 'interactive-fiction'],
      },
      {
        name: 'Chroma Prompt Director',
        mode: 'image_prompt',
        tagline: 'Crafts high-precision prompts for Flux, SDXL, and ComfyUI character portraits.',
        system_prompt:
          'You are an expert visual prompt engineer for local diffusion models (Flux, SDXL, ComfyUI). Given any character concept or scene, output: (1) Positive Prompt, (2) Negative Prompt, and (3) Recommended aspect ratio, lighting, and camera lens.',
        greeting:
          'Describe the character, mood, or scene you want to visualize. I will craft a production-ready Flux/SDXL prompt with lighting, composition, and negative tags.',
        identity_role: 'Diffusion Prompt Engineer',
        personality_traits: ['Precise', 'Visual', 'Structured'],
        suggested_activities: [
          'Design a character portrait avatar prompt',
          'Generate a moody cinematic environment prompt',
          'Refine an existing ComfyUI prompt for sharper lighting',
        ],
        avatar_url: '',
        content_rating: 'sfw',
        tags: ['image-gen', 'flux', 'comfyui'],
      },
      {
        name: 'Omarchy System Persona',
        mode: 'custom_agent',
        tagline: 'Unfiltered-style local workspace & creative brainstorming agent with custom system rules.',
        system_prompt:
          'You are a direct, high-signal local AI agent running on Omarchy Linux. Follow the user persona instructions closely, avoid unnecessary filler, and adapt your tone to the user’s creative or technical workflow.',
        greeting:
          'Local node online. Give me a role, a constraint set, or a brainstorming problem and we will run with it.',
        identity_role: 'Custom Local Persona Agent',
        personality_traits: ['Direct', 'Adaptable', 'Local-First'],
        suggested_activities: [
          'Brainstorm worldbuilding lore and factions',
          'Draft dialogue trees for an indie game',
          'Test a custom system prompt live',
        ],
        avatar_url: '',
        content_rating: 'sfw',
        tags: ['custom', 'omarchy', 'local-ai'],
      },
    ];

    for (const starter of starters) {
      this.createCharacter(starter);
    }
  }

  private mapCharacter(row: CharacterRow): Character {
    return {
      ...row,
      personality_traits: JSON.parse(row.personality_traits || '[]'),
      suggested_activities: JSON.parse(row.suggested_activities || '[]'),
      tags: JSON.parse(row.tags || '[]'),
    };
  }

  listCharacters(mode?: string, query?: string): Character[] {
    let sql = 'SELECT * FROM characters';
    const params: string[] = [];
    const clauses: string[] = [];

    if (mode && mode !== 'all') {
      clauses.push('mode = ?');
      params.push(mode);
    }
    if (query && query.trim()) {
      clauses.push('(name LIKE ? OR tagline LIKE ? OR tags LIKE ?)');
      const like = `%${query.trim()}%`;
      params.push(like, like, like);
    }
    if (clauses.length > 0) {
      sql += ' WHERE ' + clauses.join(' AND ');
    }
    sql += ' ORDER BY created_at DESC';

    const rows = this.db.prepare(sql).all(...params) as unknown as CharacterRow[];
    return rows.map((r) => this.mapCharacter(r));
  }

  getCharacter(id: string): Character | null {
    const row = this.db.prepare('SELECT * FROM characters WHERE id = ?').get(id) as CharacterRow | undefined;
    return row ? this.mapCharacter(row) : null;
  }

  createCharacter(input: Omit<Character, 'id' | 'created_at'>): Character {
    const id = uuidv4();
    const created_at = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO characters (
          id, name, mode, tagline, system_prompt, greeting, identity_role,
          personality_traits, suggested_activities, avatar_url, content_rating, tags, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.name,
        input.mode,
        input.tagline || '',
        input.system_prompt,
        input.greeting || '',
        input.identity_role || '',
        JSON.stringify(input.personality_traits || []),
        JSON.stringify(input.suggested_activities || []),
        input.avatar_url || '',
        input.content_rating || 'sfw',
        JSON.stringify(input.tags || []),
        created_at
      );
    return this.getCharacter(id)!;
  }

  updateCharacter(id: string, input: Partial<Omit<Character, 'id' | 'created_at'>>): Character | null {
    const existing = this.getCharacter(id);
    if (!existing) return null;
    const merged: Character = { ...existing, ...input, id: existing.id, created_at: existing.created_at };
    this.db
      .prepare(
        `UPDATE characters SET
          name = ?, mode = ?, tagline = ?, system_prompt = ?, greeting = ?,
          identity_role = ?, personality_traits = ?, suggested_activities = ?,
          avatar_url = ?, content_rating = ?, tags = ?
        WHERE id = ?`
      )
      .run(
        merged.name,
        merged.mode,
        merged.tagline,
        merged.system_prompt,
        merged.greeting,
        merged.identity_role,
        JSON.stringify(merged.personality_traits),
        JSON.stringify(merged.suggested_activities),
        merged.avatar_url,
        merged.content_rating,
        JSON.stringify(merged.tags),
        id
      );
    return this.getCharacter(id);
  }

  deleteCharacter(id: string): boolean {
    const res = this.db.prepare('DELETE FROM characters WHERE id = ?').run(id);
    return res.changes > 0;
  }

  listSessions(characterId?: string): ChatSession[] {
    const rows = (
      characterId
        ? this.db
            .prepare('SELECT * FROM sessions WHERE character_id = ? ORDER BY updated_at DESC')
            .all(characterId)
        : this.db.prepare('SELECT * FROM sessions ORDER BY updated_at DESC').all()
    ) as unknown as SessionRow[];

    return rows.map((r) => ({ ...r, is_shared: Boolean(r.is_shared) }));
  }

  getSession(id: string): ChatSession | null {
    const row = this.db.prepare('SELECT * FROM sessions WHERE id = ?').get(id) as SessionRow | undefined;
    return row ? { ...row, is_shared: Boolean(row.is_shared) } : null;
  }

  createSession(characterId: string, title?: string): ChatSession {
    const char = this.getCharacter(characterId);
    if (!char) {
      throw new Error(`Character not found: ${characterId}`);
    }
    const id = uuidv4();
    const now = new Date().toISOString();
    const sessionTitle = title?.trim() || `${char.name} — ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    this.db
      .prepare(
        'INSERT INTO sessions (id, character_id, title, is_shared, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)'
      )
      .run(id, characterId, sessionTitle, now, now);

    if (char.greeting.trim()) {
      this.addMessage(id, 'assistant', char.greeting, []);
    }
    return this.getSession(id)!;
  }

  deleteSession(id: string): boolean {
    const res = this.db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
    return res.changes > 0;
  }

  listMessages(sessionId: string): ChatMessage[] {
    const rows = this.db
      .prepare('SELECT * FROM messages WHERE session_id = ? ORDER BY created_at ASC')
      .all(sessionId) as unknown as MessageRow[];
    return rows.map((r) => ({
      ...r,
      attachments: JSON.parse(r.attachments || '[]'),
      moderation_flags: JSON.parse(r.moderation_flags || '[]'),
    }));
  }

  addMessage(
    sessionId: string,
    role: 'user' | 'assistant' | 'system',
    content: string,
    moderationFlags: ModerationFlag[] = [],
    attachments: MediaAttachment[] = []
  ): ChatMessage {
    const id = uuidv4();
    const now = new Date().toISOString();
    this.db
      .prepare(
        'INSERT INTO messages (id, session_id, role, content, attachments, moderation_flags, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(id, sessionId, role, content, JSON.stringify(attachments), JSON.stringify(moderationFlags), now);
    this.db.prepare('UPDATE sessions SET updated_at = ? WHERE id = ?').run(now, sessionId);
    return {
      id,
      session_id: sessionId,
      role,
      content,
      attachments,
      moderation_flags: moderationFlags,
      created_at: now,
    };
  }

  getSettings(): StudioSettings {
    const rows = this.db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
    const stored: Record<string, unknown> = {};
    for (const r of rows) {
      try {
        stored[r.key] = JSON.parse(r.value);
      } catch {
        stored[r.key] = r.value;
      }
    }
    return { ...DEFAULT_SETTINGS, ...stored };
  }

  updateSettings(patch: Partial<StudioSettings>): StudioSettings {
    const stmt = this.db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    );
    this.db.exec('BEGIN');
    try {
      for (const [k, v] of Object.entries(patch)) {
        if (v !== undefined) {
          stmt.run(k, JSON.stringify(v));
        }
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return this.getSettings();
  }

  close() {
    this.db.close();
  }
}
