import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../index.js';

function startServer(server: http.Server): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve(typeof addr === 'object' && addr ? addr.port : 0);
    });
  });
}

test('Characters CRUD, sessions, settings, and SSE streaming with mock local LLM', async () => {
  // 1. Start a mock OpenAI-compatible local LLM server
  const mockLlm = http.createServer((req, res) => {
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'omarchy-qwen-local' }] }));
      return;
    }
    if (req.url === '/v1/chat/completions' && req.method === 'POST') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Hello ' } }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'from Omarchy!' } }] })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }
    res.writeHead(404);
    res.end();
  });
  const llmPort = await startServer(mockLlm);

  // 2. Start Omarchy Character Studio with in-memory SQLite
  const { app, db } = createApp({ dbPath: ':memory:' });
  const appServer = http.createServer(app);
  const appPort = await startServer(appServer);
  const base = `http://127.0.0.1:${appPort}`;

  try {
    // Seeded 4 starter characters
    const charsRes = await fetch(`${base}/api/characters`);
    assert.equal(charsRes.status, 200);
    const chars = (await charsRes.json()) as { id: string; mode: string }[];
    assert.equal(chars.length, 4);

    // Create custom character
    const createRes = await fetch(`${base}/api/characters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Bard',
        mode: 'character',
        tagline: 'Sings in terminal ANSI',
        system_prompt: 'You are a bard.',
        greeting: 'Greetings, traveler!',
        identity_role: 'Tavern Bard',
        personality_traits: ['Musical', 'Witty'],
        suggested_activities: ['Compose a ballad'],
        content_rating: 'sfw',
        tags: ['test', 'bard'],
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { id: string; name: string };
    assert.equal(created.name, 'Test Bard');

    // Update settings to point to mock LLM
    const settingsRes = await fetch(`${base}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        llmBaseUrl: `http://127.0.0.1:${llmPort}/v1`,
        model: 'omarchy-qwen-local',
      }),
    });
    assert.equal(settingsRes.status, 200);

    // Discover local models
    const modelsRes = await fetch(`${base}/api/models`);
    assert.equal(modelsRes.status, 200);
    const modelsJson = (await modelsRes.json()) as { models: string[] };
    assert.deepEqual(modelsJson.models, ['omarchy-qwen-local']);

    // Create chat session
    const sessionRes = await fetch(`${base}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ characterId: created.id }),
    });
    assert.equal(sessionRes.status, 201);
    const session = (await sessionRes.json()) as { id: string };

    // Stream a chat message
    const chatRes = await fetch(`${base}/api/sessions/${session.id}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'Sing a quick song!' }),
    });
    assert.equal(chatRes.status, 200);
    const sseText = await chatRes.text();
    assert.ok(sseText.includes('Hello '));
    assert.ok(sseText.includes('from Omarchy!'));

    // Verify persisted messages (greeting + user + assistant)
    const msgsRes = await fetch(`${base}/api/sessions/${session.id}/messages`);
    const msgs = (await msgsRes.json()) as { role: string; content: string }[];
    assert.equal(msgs.length, 3);
    assert.equal(msgs[0].role, 'assistant');
    assert.equal(msgs[1].role, 'user');
    assert.equal(msgs[2].content, 'Hello from Omarchy!');
  } finally {
    db.close();
    appServer.close();
    mockLlm.close();
  }
});
