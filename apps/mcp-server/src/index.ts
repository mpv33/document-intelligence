#!/usr/bin/env node
import process from 'node:process';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { DocumentIntelligenceClient } from 'document-intelligence-sdk';
import { createMcpServer } from './server';

/**
 * Environment:
 *   DI_API_URL        API root, default http://localhost:3001/api/v1
 *   DI_API_KEY        API key (dik_live_…). Its scopes decide which tools are exposed.
 *   DI_MCP_READ_ONLY  "true" hides write tools even for a read-write key. It can only narrow, never widen.
 */
async function main() {
  const apiKey = process.env.DI_API_KEY?.trim();
  if (!apiKey) {
    process.stderr.write('DI_API_KEY is required. Create a key in the Developer console.\n');
    process.exit(1);
  }
  const apiUrl = process.env.DI_API_URL?.trim() || 'http://localhost:3001/api/v1';

  const me = await new DocumentIntelligenceClient({ baseUrl: apiUrl, apiKey }).developer.me();
  if (!me.authenticated) {
    process.stderr.write('DI_API_KEY was rejected by the API. Check the key and DI_API_URL.\n');
    process.exit(1);
  }
  const keyCanWrite = me.scopes.includes('write') || me.scopes.includes('admin');

  const server = createMcpServer({
    apiUrl,
    apiKey,
    readOnly: !keyCanWrite || process.env.DI_MCP_READ_ONLY === 'true',
  });

  await server.connect(new StdioServerTransport());
  process.stderr.write(`document-intelligence MCP server running on stdio (${keyCanWrite ? 'read-write' : 'read-only'} key)\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`MCP server failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
