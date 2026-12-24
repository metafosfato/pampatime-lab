import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createApp } from './app.js';
import { ScheduleStore } from './store.js';

const port = Number(process.env.PORT ?? 4176);
const filename = resolve(process.env.PAMPA_DATABASE ?? 'data/lab.sqlite');
mkdirSync(dirname(filename), { recursive: true });
const reviewerCode = process.env.PAMPA_REVIEW_CODE ?? randomBytes(9).toString('hex');
const agentToken = process.env.PAMPA_MCP_TOKEN ?? randomBytes(24).toString('hex');
const store = new ScheduleStore(filename);
const server = createApp({ store, agentToken, reviewerCode }).listen(port, '127.0.0.1', () => {
  console.log(`\nPampaTime Lab · http://127.0.0.1:${port}`);
  console.log(`Código do revisor: ${reviewerCode}`);
  console.log(`Endpoint MCP: http://127.0.0.1:${port}/mcp`);
  console.log(`Token MCP: ${agentToken}\n`);
});
const shutdown = () => { server.close(() => { store.close(); process.exit(0); }); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
