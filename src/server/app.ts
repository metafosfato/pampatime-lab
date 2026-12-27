import { randomBytes, timingSafeEqual } from 'node:crypto';
import { resolve } from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { decisionSchema } from '../shared.js';
import { createMcpServer, simulateAgent } from './mcp.js';
import { LoginRateLimiter, type LoginRateLimitOptions } from './rate-limit.js';
import { DomainError, ScheduleStore } from './store.js';

export type AppOptions = { store: ScheduleStore; agentToken: string; reviewerCode: string; staticDir?: string; loginRateLimit?: LoginRateLimitOptions };
const cookieName = 'pampa_reviewer';
const safeEqual = (left: string, right: string) => Buffer.byteLength(left) === Buffer.byteLength(right) && timingSafeEqual(Buffer.from(left), Buffer.from(right));
const cookie = (request: Request, name: string) => request.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`))?.slice(name.length + 1) ?? '';

export function createApp({ store, agentToken, reviewerCode, staticDir = resolve('dist/client'), loginRateLimit }: AppOptions) {
  if (agentToken.length < 12 || reviewerCode.length < 12 || safeEqual(agentToken, reviewerCode)) throw new Error('Configure credenciais distintas de pelo menos 12 caracteres.');
  const app = express();
  app.disable('x-powered-by');
  let reviewSession = randomBytes(32).toString('hex');
  const loginLimiter = new LoginRateLimiter(loginRateLimit);
  app.use(express.json({ limit: '32kb' }));
  app.use((_req, res, next) => { res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer'); next(); });

  const isReviewer = (req: Request) => safeEqual(cookie(req, cookieName), reviewSession);
  const checkOrigin = (req: Request, _res: Response, next: NextFunction) => {
    const origin = req.get('origin');
    const port = req.socket.localPort;
    if (origin && origin !== `http://127.0.0.1:${port}` && origin !== `http://localhost:${port}`) return next(new DomainError('ORIGIN_DENIED', 'Origem não permitida.', 403));
    next();
  };
  const requireReviewer = (req: Request, _res: Response, next: NextFunction) => {
    if (!isReviewer(req)) return next(new DomainError('REVIEWER_REQUIRED', 'Entre como revisor para alterar a grade oficial.', 401));
    next();
  };

  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  app.get('/api/workspace', (req, res) => res.json(store.workspace(isReviewer(req))));
  app.get('/api/health', (_req, res) => res.json({ status: 'ok', mode: 'synthetic-local' }));
  app.post('/api/reviewer/login', checkOrigin, (req, res) => {
    const clientKey = req.socket.remoteAddress ?? 'local';
    const rate = loginLimiter.check(clientKey);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: `Muitas tentativas de entrada. Aguarde ${rate.retryAfterSeconds}s para tentar novamente.`,
          details: { retryAfterSeconds: rate.retryAfterSeconds },
        },
      });
      return;
    }
    const { code } = z.object({ code: z.string().max(128) }).parse(req.body);
    if (!safeEqual(code, reviewerCode)) {
      loginLimiter.recordFailure(clientKey);
      throw new DomainError('INVALID_CODE', 'Código de revisão inválido.', 401);
    }
    loginLimiter.reset(clientKey);
    res.cookie(cookieName, reviewSession, { httpOnly: true, sameSite: 'strict', path: '/', maxAge: 8 * 60 * 60 * 1000 });
    res.json({ reviewer: true });
  });
  app.post('/api/reviewer/logout', checkOrigin, requireReviewer, (_req, res) => {
    reviewSession = randomBytes(32).toString('hex');
    res.clearCookie(cookieName, { httpOnly: true, sameSite: 'strict', path: '/' });
    res.json({ reviewer: false });
  });

  app.post('/api/demo/session', checkOrigin, async (req, res) => {
    const existing = store.workspace().sessions.find(session => session.state === 'READY' && !session.stale);
    if (existing) return res.json(existing);
    const output = await simulateAgent(`http://127.0.0.1:${req.socket.localPort}/mcp`, agentToken);
    res.status(201).json(output);
  });
  app.post('/api/sessions/:id/merge', checkOrigin, requireReviewer, (req, res) => {
    const { revision, selected } = decisionSchema.parse(req.body);
    res.json(store.merge(z.string().uuid().parse(req.params.id), revision, selected));
  });
  app.post('/api/sessions/:id/discard', checkOrigin, requireReviewer, (req, res) => {
    const { revision } = z.object({ revision: z.number().int().nonnegative() }).parse(req.body);
    res.json(store.discard(z.string().uuid().parse(req.params.id), revision));
  });
  app.post('/api/demo/reset', checkOrigin, requireReviewer, (req, res) => {
    z.object({ confirm: z.literal(true) }).parse(req.body);
    store.reset();
    res.json(store.workspace(isReviewer(req)));
  });

  app.post('/mcp', checkOrigin, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const provided = req.get('authorization') ?? '';
    if (!safeEqual(provided, `Bearer ${agentToken}`)) {
      res.status(401).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Credencial MCP inválida.' }, id: null });
      return;
    }
    const server = createMcpServer(store);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.once('close', () => { void server.close().catch(() => undefined); });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch {
      await server.close().catch(() => undefined);
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Erro interno do servidor MCP.' }, id: null });
    }
  });
  app.all('/mcp', (_req, res) => { res.setHeader('Allow', 'POST'); res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Método não suportado.' }, id: null }); });
  app.use('/api', (_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Rota não encontrada.' } }));
  app.use(express.static(staticDir));
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof z.ZodError) return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Confira os dados informados.', details: error.issues } });
    if (error instanceof DomainError) return res.status(error.status).json({ error: { code: error.code, message: error.message, details: error.details } });
    return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Ocorreu um erro inesperado.' } });
  });
  return app;
}
