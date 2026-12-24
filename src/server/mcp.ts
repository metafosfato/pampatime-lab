import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { z } from 'zod';
import { catalog, stageSchema, type Review } from '../shared.js';
import { DomainError, ScheduleStore } from './store.js';
import { exampleOperations } from './seed.js';

const result = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value) }] });

function call(operation: () => unknown) {
  try { return result(operation()); }
  catch (error) {
    if (error instanceof DomainError) return { ...result({ code: error.code, message: error.message, details: error.details }), isError: true };
    return { ...result({ code: 'INTERNAL_ERROR', message: 'Não foi possível executar a ferramenta.' }), isError: true };
  }
}

export function createMcpServer(store: ScheduleStore) {
  const server = new McpServer({ name: 'pampatime-lab', version: '1.0.0' });
  server.registerTool('consultar_grade', {
    description: 'Consultar a versão oficial, os horários e o catálogo fictício. Esta ferramenta é somente leitura.',
    inputSchema: {}, annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  }, () => call(() => { const workspace = store.workspace(); return { version: workspace.version, lessons: workspace.lessons, catalog }; }));
  server.registerTool('abrir_sessao', {
    description: 'Abrir uma sessão de propostas vinculada à versão atual da grade, sem alterar a grade oficial.',
    inputSchema: { title: z.string().trim().min(1).max(80) }, annotations: { destructiveHint: false, openWorldHint: false },
  }, input => call(() => store.open(input.title)));
  server.registerTool('propor_alteracao', {
    description: 'Registrar proposta de criação ou mudança de aula. Use uma chave requestId por intenção. A proposta pode ter conflito e nunca publica a alteração.',
    inputSchema: stageSchema.shape, annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, input => call(() => store.stage(input.sessionId, input.requestId, input.operation)));
  server.registerTool('consultar_sessao', {
    description: 'Consultar uma sessão, suas propostas e conflitos, sem publicar alterações.',
    inputSchema: { sessionId: z.string().min(1).max(100) }, annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  }, input => call(() => store.review(input.sessionId)));
  server.registerTool('finalizar_sessao', {
    description: 'Enviar a sessão para revisão humana. A aprovação só pode ser feita no painel do revisor.',
    inputSchema: { sessionId: z.string().min(1).max(100) }, annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, input => call(() => store.finish(input.sessionId)));
  return server;
}

export async function connectAgent(url: string, token: string) {
  const client = new Client({ name: 'pampatime-lab-agent', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: `Bearer ${token}` } } });
  await client.connect(transport);
  return client;
}

export async function invokeTool<T>(client: Client, name: string, args: Record<string, unknown>): Promise<T> {
  const response = await client.callTool({ name, arguments: args });
  const content = Array.isArray(response.content) ? response.content : [];
  const first = content.find(item => item.type === 'text');
  const value = first?.type === 'text' ? JSON.parse(first.text) : null;
  if (response.isError) throw new DomainError(value?.code ?? 'MCP_ERROR', value?.message ?? 'Falha na ferramenta MCP.');
  return value as T;
}

export async function simulateAgent(url: string, token: string): Promise<Review> {
  const client = await connectAgent(url, token);
  try {
    await invokeTool(client, 'consultar_grade', {});
    const session = await invokeTool<Review>(client, 'abrir_sessao', { title: 'Reorganização de aulas' });
    for (const [index, operation] of exampleOperations.entries()) {
      await invokeTool(client, 'propor_alteracao', { sessionId: session.id, requestId: `cenario-${index + 1}`, operation });
    }
    return await invokeTool<Review>(client, 'finalizar_sessao', { sessionId: session.id });
  } finally { await client.close(); }
}
