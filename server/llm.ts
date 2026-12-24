import type { StudioSettings } from '../shared/types.js';

export type OpenAIContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface OpenAIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | OpenAIContentPart[];
}

export async function listLocalModels(settings: StudioSettings): Promise<string[]> {
  const base = settings.llmBaseUrl.replace(/\/+$/, '');
  const res = await fetch(`${base}/models`, {
    headers: settings.llmApiKey ? { Authorization: `Bearer ${settings.llmApiKey}` } : {},
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new Error(`Model list failed (${res.status}): ${await res.text()}`);
  }
  const data = (await res.json()) as { data?: { id: string }[]; models?: { name: string }[] };
  if (Array.isArray(data.data)) {
    return data.data.map((m) => m.id).filter(Boolean);
  }
  if (Array.isArray(data.models)) {
    return data.models.map((m) => m.name).filter(Boolean);
  }
  return [];
}

export async function* streamChatCompletion(
  settings: StudioSettings,
  messages: OpenAIMessage[]
): AsyncGenerator<string, void, unknown> {
  const base = settings.llmBaseUrl.replace(/\/+$/, '');
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(settings.llmApiKey ? { Authorization: `Bearer ${settings.llmApiKey}` } : {}),
    },
    body: JSON.stringify({
      model: settings.model,
      messages,
      temperature: settings.temperature,
      max_tokens: settings.maxTokens,
      stream: true,
    }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Local LLM error (${res.status}): ${errBody || res.statusText}`);
  }

  if (!res.body) {
    throw new Error('Local LLM returned an empty response body');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || !line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') return;
      try {
        const parsed = JSON.parse(payload) as {
          choices?: { delta?: { content?: string }; message?: { content?: string } }[];
        };
        const token = parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.message?.content;
        if (token) {
          yield token;
        }
      } catch {
        // Ignore partial or non-JSON SSE keep-alive lines
      }
    }
  }
}
