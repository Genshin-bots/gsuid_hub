import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { McpServerStatus } from './api';
import {
  DEFAULT_MCP_SERVER_PATH,
  DEFAULT_MCP_SERVER_PORT,
  buildMcpServerCopyUrl,
  buildMcpServerEndpoint,
  formatMcpServerTransportLabel,
  normalizeMcpServerPath,
  normalizeMcpServerTransport,
  resolveMcpServerAuthMode,
  resolveMcpServerPort,
} from './mcpServerUtils';

const dir = dirname(fileURLToPath(import.meta.url));

function collectLeafKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...collectLeafKeys(v as Record<string, unknown>, next));
    } else {
      keys.push(next);
    }
  }
  return keys.sort();
}

function loadLocale(locale: string): Record<string, unknown> {
  const raw = readFileSync(
    join(dir, '..', 'i18n', 'locales', locale, 'gsCoreAiMcpServer.json'),
    'utf8',
  );
  return JSON.parse(raw) as Record<string, unknown>;
}

describe('mcpServerUtils', () => {
  it('normalizes legacy sse and empty transport to http, keeping stdio', () => {
    expect(normalizeMcpServerTransport('http')).toBe('http');
    expect(normalizeMcpServerTransport('sse')).toBe('http');
    expect(normalizeMcpServerTransport('')).toBe('http');
    expect(normalizeMcpServerTransport(undefined)).toBe('http');
    expect(normalizeMcpServerTransport('stdio')).toBe('stdio');
    expect(normalizeMcpServerTransport(' STDIO ')).toBe('stdio');
  });

  it('normalizes mount paths with leading slash and no trailing slash', () => {
    expect(normalizeMcpServerPath('')).toBe(DEFAULT_MCP_SERVER_PATH);
    expect(normalizeMcpServerPath('api/mcp/')).toBe('/api/mcp');
    expect(normalizeMcpServerPath('/mcp/')).toBe('/mcp');
    expect(normalizeMcpServerPath('/')).toBe('/');
  });

  it('resolves main core port with 8765 default instead of removed 8766', () => {
    expect(DEFAULT_MCP_SERVER_PORT).toBe(8765);
    expect(resolveMcpServerPort(8799, '8765')).toBe(8799);
    expect(resolveMcpServerPort(undefined, '9000')).toBe(9000);
    expect(resolveMcpServerPort(undefined, '')).toBe(8765);
    expect(resolveMcpServerPort(0, 'invalid')).toBe(8765);
  });

  it('formats Streamable HTTP and stdio labels and endpoints', () => {
    expect(formatMcpServerTransportLabel('http', 8765)).toBe('Streamable HTTP :8765');
    expect(formatMcpServerTransportLabel('stdio', 8765)).toBe('stdio');
    expect(buildMcpServerEndpoint('http', 8765, '/api/mcp/')).toBe('http(s)://<host>:8765/api/mcp');
    expect(buildMcpServerEndpoint('stdio', 8765, '/api/mcp')).toBe('stdin / stdout');
    expect(buildMcpServerCopyUrl(8765, '/api/mcp', 'https://bot.example.com/', false)).toBe(
      'https://bot.example.com/api/mcp',
    );
    expect(buildMcpServerCopyUrl(8765, '/api/mcp', 'http://localhost:8080', true)).toBe(
      'http://127.0.0.1:8765/api/mcp',
    );
  });

  it('resolves auth mode from runtime status or fallback api key', () => {
    const status: McpServerStatus = {
      ai_enabled: true,
      configured_enabled: true,
      running: true,
      http_mounted: true,
      transport: 'http',
      configured_transport: 'http',
      port: 8765,
      path: '/api/mcp',
      configured_path: '/api/mcp',
      auth_mode: 'plugin',
      has_static_api_key: false,
      plugin_verifier_count: 1,
      exported_tool_count: 10,
      restart_required: false,
    };
    expect(resolveMcpServerAuthMode(status, '')).toBe('plugin');
    expect(resolveMcpServerAuthMode(null, '')).toBe('open');
    expect(resolveMcpServerAuthMode(null, 'secret')).toBe('api_key');
  });

  it('keeps gsCoreAiMcpServer i18n keys aligned across zh-CN, en-US, and ja-JP', () => {
    const zh = loadLocale('zh-CN');
    const en = loadLocale('en-US');
    const ja = loadLocale('ja-JP');
    const zhKeys = collectLeafKeys(zh);
    expect(collectLeafKeys(en)).toEqual(zhKeys);
    expect(collectLeafKeys(ja)).toEqual(zhKeys);
    for (const pack of [zh, en, ja]) {
      const serialized = JSON.stringify(pack);
      expect(serialized).not.toContain('8766');
    }
  });
});
