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

test('Falls back to text-only when the local model rejects images', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ocs-uploads-'));

  let chatCalls = 0;
  let lastBody = '';
  const mockLlm = http.createServer((req, res) => {
    if (req.url === '/v1/chat/completions' && req.method === 'POST') {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        chatCalls++;
        lastBody = body;
        if (body.includes('image_url')) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              error: { message: 'Multimodal data provided, but model does not support multimodal requests.' },
            })
          );
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Text-only reply' } }] })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });
  const llmPort = await startServer(mockLlm);

  const { app, db } = createApp({ dbPath: ':memory:', uploadsDir });
  const appServer = http.createServer(app);
  const appPort = await startServer(appServer);
  const base = `http://127.0.0.1:${appPort}`;

  try {
    await fetch(`${base}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ llmBaseUrl: `http://127.0.0.1:${llmPort}/v1`, model: 'text-only-model' }),
    });

    const chars = (await (await fetch(`${base}/api/characters`)).json()) as { id: string }[];
    const session = (await (
      await fetch(`${base}/api/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ characterId: chars[0].id }),
      })
    ).json()) as { id: string };

    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );
    const form = new FormData();
    form.append('file', new Blob([png], { type: 'image/png' }), 'scene.png');
    const uploadRes = await fetch(`${base}/api/media/upload`, { method: 'POST', body: form });
    assert.equal(uploadRes.status, 201);
    const attachment = await uploadRes.json();

    const chatRes = await fetch(`${base}/api/sessions/${session.id}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'What do you see?', attachments: [attachment] }),
    });
    const sse = await chatRes.text();
    assert.ok(sse.includes('"type":"notice"'), 'should emit a notice');
    assert.ok(sse.includes('Text-only reply'));
    assert.ok(!sse.includes('"type":"error"'));
    assert.equal(chatCalls, 2);
    assert.ok(lastBody.includes('scene.png'));

    // Second message: model is remembered as text-only, no failed image attempt
    const chatRes2 = await fetch(`${base}/api/sessions/${session.id}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'Continue.' }),
    });
    const sse2 = await chatRes2.text();
    assert.ok(sse2.includes('Text-only reply'));
    assert.equal(chatCalls, 3);
  } finally {
    db.close();
    appServer.close();
    mockLlm.close();
    fs.rmSync(uploadsDir, { recursive: true, force: true });
  }
});
