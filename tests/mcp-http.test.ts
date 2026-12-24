import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { type AddressInfo } from 'node:net';
import { createApp } from '../src/server/app.js';
import { connectAgent, invokeTool } from '../src/server/mcp.js';
import { ScheduleStore } from '../src/server/store.js';
import type { Review, Workspace } from '../src/shared.js';
import { exampleOperations, seedLessons } from '../src/server/seed.js';

const agentToken = 'test-agent-token-fictional';
const reviewerCode = 'test-reviewer-code-fictional';

test('real MCP HTTP client proposes; only authenticated reviewer can merge; conflicting selection is atomic', async () => {
  const store = new ScheduleStore();
  const server = createApp({ store, agentToken, reviewerCode }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (path: string, body: unknown, headers: Record<string,string> = {}) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  let agent: Awaited<ReturnType<typeof connectAgent>> | undefined;
  try {
    assert.equal((await post('/mcp', {})).status, 401);
    agent = await connectAgent(base + '/mcp', agentToken);
    const tools = await agent.listTools();
    assert.deepEqual(tools.tools.map(tool => tool.name).sort(), ['abrir_sessao', 'consultar_grade', 'consultar_sessao', 'finalizar_sessao', 'propor_alteracao']);
    const read = await invokeTool<{ version: number; lessons: unknown[] }>(agent, 'consultar_grade', {});
    assert.equal(read.version, 1); assert.equal(read.lessons.length, seedLessons.length);
    const session = await invokeTool<Review>(agent, 'abrir_sessao', { title: 'Propostas de teste' });
    for (const [index, operation] of exampleOperations.entries()) await invokeTool(agent, 'propor_alteracao', { sessionId: session.id, requestId: `test-${index}`, operation });
    const ready = await invokeTool<Review>(agent, 'finalizar_sessao', { sessionId: session.id });
    assert.equal(ready.state, 'READY');
    const [blocked, accepted, moved] = ready.proposals;
    const decision = { revision: ready.revision, selected: [accepted.id, moved.id] };
    assert.equal((await post(`/api/sessions/${ready.id}/merge`, decision, { Authorization: `Bearer ${agentToken}` })).status, 401);
    assert.equal((await post('/api/reviewer/login', { code: agentToken })).status, 401);
    assert.equal((await post('/api/reviewer/login', { code: reviewerCode }, { Origin: 'https://elsewhere.example' })).status, 403);
    const login = await post('/api/reviewer/login', { code: reviewerCode });
    assert.equal(login.status, 200);
    const sessionCookie = login.headers.get('set-cookie')!;
    assert.match(sessionCookie, /HttpOnly/i); assert.match(sessionCookie, /SameSite=Strict/i);
    const headers = { Cookie: sessionCookie.split(';')[0] };
    const conflict = await post(`/api/sessions/${ready.id}/merge`, { ...decision, selected: [blocked.id, accepted.id] }, headers);
    assert.equal(conflict.status, 409);
    assert.equal(store.workspace().version, 1);
    const merged = await post(`/api/sessions/${ready.id}/merge`, decision, headers);
    assert.equal(merged.status, 200);
    assert.equal((await merged.json() as Review).state, 'MERGED');
    const workspace = await fetch(base + '/api/workspace', { headers }).then(response => response.json()) as Workspace;
    assert.equal(workspace.reviewer, true);
    assert.equal(workspace.version, 2);
    assert.equal(workspace.lessons.length, seedLessons.length + 1);
    assert.equal(workspace.audit.filter(entry => entry.actor === 'Revisor').length, 1);
    assert.equal((await post('/api/demo/reset', { confirm: false }, headers)).status, 400);
    assert.equal((await post('/api/demo/reset', { confirm: true }, headers)).status, 200);
    assert.equal(store.workspace().version, 1);
    const demonstration = await post('/api/demo/session', {});
    assert.equal(demonstration.status, 201);
    assert.equal((await demonstration.json() as Review).proposals.length, 3);
  } finally {
    await agent?.close();
    server.closeAllConnections();
    await new Promise<void>(done => server.close(() => done()));
    store.close();
  }
});
