import type { Character, ChatMessage, ChatSession, MediaAttachment, StudioSettings } from '../../shared/types';

export async function fetchCharacters(mode?: string, q?: string): Promise<Character[]> {
  const params = new URLSearchParams();
  if (mode && mode !== 'all') params.set('mode', mode);
  if (q) params.set('q', q);
  const res = await fetch(`/api/characters?${params.toString()}`);
  if (!res.ok) throw new Error('Failed to load characters');
  return res.json();
}

export async function createCharacter(payload: Omit<Character, 'id' | 'created_at'>): Promise<Character> {
  const res = await fetch('/api/characters', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to create character');
  return res.json();
}

export async function updateCharacter(
  id: string,
  payload: Partial<Omit<Character, 'id' | 'created_at'>>
): Promise<Character> {
  const res = await fetch(`/api/characters/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to update character');
  return res.json();
}

export async function deleteCharacter(id: string): Promise<void> {
  const res = await fetch(`/api/characters/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete character');
}

export async function uploadAvatar(file: File): Promise<string> {
  const form = new FormData();
  form.append('avatar', file);
  const res = await fetch('/api/avatars/upload', { method: 'POST', body: form });
  if (!res.ok) throw new Error('Failed to upload avatar');
  const data = (await res.json()) as { avatar_url: string };
  return data.avatar_url;
}

export async function uploadMedia(file: File): Promise<MediaAttachment> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch('/api/media/upload', { method: 'POST', body: form });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Upload failed' }));
    throw new Error(err.error || 'Failed to upload media');
  }
  return res.json();
}

export async function fetchSessions(characterId?: string): Promise<ChatSession[]> {
  const params = characterId ? `?characterId=${encodeURIComponent(characterId)}` : '';
  const res = await fetch(`/api/sessions${params}`);
  if (!res.ok) throw new Error('Failed to load sessions');
  return res.json();
}

export async function createSession(characterId: string, title?: string): Promise<ChatSession> {
  const res = await fetch('/api/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ characterId, title }),
  });
  if (!res.ok) throw new Error('Failed to create session');
  return res.json();
}

export async function deleteSession(id: string): Promise<void> {
  const res = await fetch(`/api/sessions/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete session');
}

export async function fetchMessages(sessionId: string): Promise<ChatMessage[]> {
  const res = await fetch(`/api/sessions/${sessionId}/messages`);
  if (!res.ok) throw new Error('Failed to load messages');
  return res.json();
}

export async function fetchSettings(): Promise<StudioSettings> {
  const res = await fetch('/api/settings');
  if (!res.ok) throw new Error('Failed to load settings');
  return res.json();
}

export async function saveSettings(patch: Partial<StudioSettings>): Promise<StudioSettings> {
  const res = await fetch('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error('Failed to save settings');
  return res.json();
}

export async function discoverModels(): Promise<{ models: string[]; baseUrl: string; error?: string }> {
  const res = await fetch('/api/models');
  return res.json();
}

export async function streamChat(
  sessionId: string,
  content: string,
  callbacks: {
    onUserMessage?: (msg: ChatMessage) => void;
    onToken: (token: string) => void;
    onDone: (msg: ChatMessage) => void;
    onError: (err: string) => void;
    onNotice?: (notice: string) => void;
  },
  attachments: MediaAttachment[] = []
) {
  const res = await fetch(`/api/sessions/${sessionId}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content, attachments }),
  });

  if (!res.ok || !res.body) {
    callbacks.onError(`Chat request failed (${res.status})`);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() || '';

    for (const chunk of chunks) {
      const line = chunk.trim();
      if (!line.startsWith('data:')) continue;
      try {
        const event = JSON.parse(line.slice(5).trim());
        if (event.type === 'user_message' && callbacks.onUserMessage) {
          callbacks.onUserMessage(event.message);
        } else if (event.type === 'token') {
          callbacks.onToken(event.token);
        } else if (event.type === 'done') {
          callbacks.onDone(event.message);
        } else if (event.type === 'notice' && callbacks.onNotice) {
          callbacks.onNotice(event.notice);
        } else if (event.type === 'error') {
          callbacks.onError(event.error);
        }
      } catch {
        // ignore malformed chunk
      }
    }
  }
}
