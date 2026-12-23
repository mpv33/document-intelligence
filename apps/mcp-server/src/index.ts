#!/usr/bin/env node
import process from 'node:process';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createMcpServer } from './server';

/**
 * Environment:
 *   DI_API_URL        API root, default http://localhost:3001/api/v1
 *   DI_API_KEY        API key (dik_live_…). Its scopes limit what the server can do.
 *   DI_MCP_READ_ONLY  "true" hides write tools (upload, AI, audits, agent runs, approvals)
 */
async function main() {
  const apiKey = process.env.DI_API_KEY?.trim();
  if (!apiKey) {
    process.stderr.write('DI_API_KEY is required. Create a key in the Developer console.\n');
    process.exit(1);
  }

  const server = createMcpServer({
    apiUrl: process.env.DI_API_URL?.trim() || 'http://localhost:3001/api/v1',
    apiKey,
    readOnly: process.env.DI_MCP_READ_ONLY === 'true',
  });

  await server.connect(new StdioServerTransport());
  process.stderr.write('document-intelligence MCP server running on stdio\n');
}

main().catch((error: unknown) => {
  process.stderr.write(`MCP server failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
