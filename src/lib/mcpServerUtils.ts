import type { McpServerAuthMode, McpServerStatus } from './api';

export const DEFAULT_MCP_SERVER_PORT = 8765;
export const DEFAULT_MCP_SERVER_PATH = '/api/mcp';

export type NormalizedMcpServerTransport = 'http' | 'stdio';

export function normalizeMcpServerTransport(raw: unknown): NormalizedMcpServerTransport {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return value === 'stdio' ? 'stdio' : 'http';
}

export function normalizeMcpServerPath(raw: unknown): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return DEFAULT_MCP_SERVER_PATH;
  const withLeadingSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  if (withLeadingSlash.length > 1 && withLeadingSlash.endsWith('/')) {
    return withLeadingSlash.replace(/\/+$/, '') || '/';
  }
  return withLeadingSlash;
}

export function resolveMcpServerPort(statusPort: number | undefined, corePortRaw: unknown): number {
  if (typeof statusPort === 'number' && Number.isInteger(statusPort) && statusPort > 0) {
    return statusPort;
  }
  const parsed = Number.parseInt(String(corePortRaw ?? '').trim(), 10);
  if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
    return parsed;
  }
  return DEFAULT_MCP_SERVER_PORT;
}

export function resolveMcpServerAuthMode(
  status: McpServerStatus | null,
  savedApiKey: string,
): McpServerAuthMode {
  if (status) {
    return status.auth_mode;
  }
  return savedApiKey.trim() ? 'api_key' : 'open';
}

export function formatMcpServerTransportLabel(
  transport: NormalizedMcpServerTransport,
  port: number,
): string {
  if (transport === 'stdio') return 'stdio';
  return `Streamable HTTP :${port}`;
}

export function buildMcpServerEndpoint(
  transport: NormalizedMcpServerTransport,
  port: number,
  path: string,
): string {
  if (transport === 'stdio') return 'stdin / stdout';
  return `http(s)://<host>:${port}${normalizeMcpServerPath(path)}`;
}

export function buildMcpServerCopyUrl(
  port: number,
  path: string,
  origin?: string,
  isDev = false,
): string {
  const normalizedPath = normalizeMcpServerPath(path);
  const cleanOrigin = (origin ?? '').trim().replace(/\/+$/, '');
  if (cleanOrigin && !isDev) {
    return `${cleanOrigin}${normalizedPath}`;
  }
  return `http://127.0.0.1:${port}${normalizedPath}`;
}
