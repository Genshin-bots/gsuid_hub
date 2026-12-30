/**
 * API Client for GsCore Backend
 * Provides typed API calls for the frontend
 */
import {
  encryptAuthPayload,
  fetchAuthPubkey,
  clearAuthPubkeyCache,
  probeAuthEncryption,
  type EncryptedPayload,
} from './authCrypto';
import { BackendUnreachableError, isUnreachableResponse } from './backendReachability';
import { isEndpointNotFoundError, isMissingConfigItemError } from './pluginSource';
// Demo 模式：<img src> 不走 fetch（mockServer 拦不到），故图片 URL 构造函数在 VITE_DEMO 下
// 直接返回内置 SVG 占位图，避免一墙裂图。普通构建下分支为 dead code，import 会被 tree-shake。
import { demoPluginIcon, demoMemeImageUrl } from './demoMock';
// 会话管理的段 / 消息类型。type-only 导入，编译后不产生运行时依赖，
// 所以不会和 sessionChat 里对 getAuthToken 的引用形成循环。
import type {
  ChatMsg,
  EvidenceObservation,
  SendPayload,
  SessionItem,
  SessionPrefs,
  TargetInfo,
} from './sessionChat';

// Base URL - empty string means relative to current origin
// Can be customized by user in settings (e.g., 127.0.0.1:8765)
let API_BASE = '';

/** 去掉首尾空白和末尾斜杠，避免和 `/api/...` 拼成 `//api`。 */
export const THEME_STORAGE_KEYS = [
  'theme_mode',
  'theme_style',
  'theme_color',
  'theme_bg',
  'theme_blur',
  'theme_background_blur',
  'theme_card_opacity',
  'theme_icon_color',
  'theme_preset',
  'theme_sidebar_layout',
  'theme_border_radius',
  'theme_ui_scale',
  'theme_shadow_intensity',
  'theme_sidebar_default_collapsed',
] as const;

/** 清除 sessionStorage 中缓存的主题配置，避免跨后端残留 */
export function clearThemeSessionStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    for (const key of THEME_STORAGE_KEYS) {
      sessionStorage.removeItem(key);
    }
  } catch {
    // ignore storage access errors
  }
}

/** 校验是否为合法的裸 IPv4 地址（4 段 0-255 数字） */
export function isIPv4Address(host: string): boolean {
  const parts = host.split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => {
    if (!/^\d+$/.test(p)) return false;
    const n = Number(p);
    return n >= 0 && n <= 255;
  });
}

/** 校验是否为合法的 IPv6 地址 */
export function isIPv6Address(host: string): boolean {
  const clean = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  return clean.includes(':') && /^[0-9a-fA-F:]+$/.test(clean);
}

/**
 * 格式化并归一化用户输入的自定义 API Host：
 * - 纯 IP（IPv4 / IPv6）且未携带端口时，默认补上 `:8765`
 * - 已携带其他端口、或已是 8765 端口、或是常规域名/网页地址（非裸 IP），均不补端口
 * - 去掉末尾斜杠
 * - 若无协议，默认以 `http://` 补全；若是 `https://` 则保留
 */
export function normalizeCustomApiHost(host: string): string {
  const raw = host.trim();
  if (!raw) return '';

  let protocol = 'http://';
  let rest = raw;
  const protocolMatch = raw.match(/^([a-z][a-z0-9+.-]*:\/\/)/i);
  if (protocolMatch) {
    protocol = protocolMatch[1];
    rest = raw.slice(protocolMatch[0].length);
  }

  // 去掉 rest 末尾斜杠
  rest = rest.replace(/\/+$/, '');
  if (!rest) return '';

  // 裸 IPv6 若无中括号包裹，补充中括号以便 URL 正确解析
  if (!rest.startsWith('[') && isIPv6Address(rest)) {
    rest = `[${rest}]`;
  }

  try {
    const parsed = new URL(`${protocol}${rest}`);
    const hostname = parsed.hostname;
    const hasPort = Boolean(parsed.port);

    // 纯 IP（IPv4 或 IPv6）且没有端口时，默认补上 8765 端口
    const isBareIp = isIPv4Address(hostname) || isIPv6Address(hostname);
    if (isBareIp && !hasPort) {
      parsed.port = '8765';
    }

    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return (protocolMatch ? raw : `${protocol}${raw}`).replace(/\/+$/, '');
  }
}

// ===================
// Auth encryption support
// ===================
// 探测后端是否支持加密认证。`null` 表示尚未探测，
// 第一次认证请求时会先尝试加密，失败再回落到明文，
// 同时缓存探测结果以决定后续走加密还是明文。
let authEncryptionSupported: boolean | null = null;

// Initialize API_BASE from localStorage
if (typeof window !== 'undefined') {
  let initial = '';
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const fromSearch = searchParams.get('api_host') || searchParams.get('host');
    if (fromSearch) {
      initial = fromSearch;
    } else if (window.location.hash.includes('?')) {
      const hashQuery = window.location.hash.slice(window.location.hash.indexOf('?'));
      const hashParams = new URLSearchParams(hashQuery);
      const fromHash = hashParams.get('api_host') || hashParams.get('host');
      if (fromHash) initial = fromHash;
    }
  } catch {
    // ignore URL parse errors
  }
  const stored = initial || localStorage.getItem('custom_api_host');
  if (stored) {
    API_BASE = normalizeCustomApiHost(stored);
    if (API_BASE !== stored) {
      if (API_BASE) localStorage.setItem('custom_api_host', API_BASE);
      else localStorage.removeItem('custom_api_host');
    }
  }
}

export function getCustomApiHost(): string {
  return API_BASE;
}

/**
 * 后端存的是 `/api/...` 这种站内路径。`<img>` 不走 fetch，自定义 Host 时要自己补上，
 * 否则浏览器会向页面源（dev 下是 Vite）要这张图。
 */
export function resolveApiAssetUrl(url: string | null | undefined): string {
  const value = (url ?? '').trim();
  const host = getCustomApiHost();
  if (!value || !host) return value;
  if (/^(https?:|data:|blob:)/i.test(value)) return value;
  if (!value.startsWith('/api/')) return value;
  return `${host}${value}`;
}

// Get the login path based on the current base URL (supports both dev and production paths)
export function getLoginPath(): string {
  const baseUrl = import.meta.env.BASE_URL || '/';
  // Remove trailing slash and ensure it starts with /
  const base = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
  return `${base}/login`;
}

export function setCustomApiHost(host: string): void {
  const normalized = normalizeCustomApiHost(host);
  if (normalized !== API_BASE) {
    clearThemeSessionStorage();
  }
  API_BASE = normalized;
  // Update the api instance's baseUrl
  api.setBaseUrl(normalized);
  // 切换后端地址时，把认证加密相关缓存清掉，避免复用旧公钥
  clearAuthPubkeyCache();
  authEncryptionSupported = null;
  if (normalized) {
    localStorage.setItem('custom_api_host', normalized);
  } else {
    localStorage.removeItem('custom_api_host');
  }
}

// ===================
// Types
// ===================

export interface ApiResponse<T = unknown> {
  status: number;
  msg: string;
  data: T;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'user';
  avatar?: string;
}

// ===================
// Error message extraction
// ===================

/**
 * 从后端错误响应中提取可展示的消息，供 toast / 错误态回显。
 *
 * 后端存在两类错误响应，必须都能解析：
 *  - 业务封套：`{ status: 1, msg: "..." }`（HTTP 200）
 *  - FastAPI 异常：`{ detail: "..." }` 或校验错误数组 `{ detail: [{ loc, msg, type }] }`（HTTP 4xx/5xx）
 *
 * 解析顺序：`msg` → `detail`(字符串) → `detail`(数组逐条 msg 拼接) → `Error.message` → `fallback`。
 * 永远不要直接写死本地化兜底文案而丢弃后端返回的 `detail`/`msg`。
 */
export function getApiErrorMessage(source: unknown, fallback = 'Request failed'): string {
  if (source == null) return fallback;
  if (typeof source === 'string') return source.trim() || fallback;
  if (source instanceof Error) return source.message || fallback;
  if (typeof source === 'object') {
    const obj = source as Record<string, unknown>;
    if (typeof obj.msg === 'string' && obj.msg.trim()) return obj.msg;
    const detail = obj.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
    if (Array.isArray(detail)) {
      const msgs = detail
        .map((d) =>
          d && typeof d === 'object' && typeof (d as Record<string, unknown>).msg === 'string'
            ? ((d as Record<string, unknown>).msg as string)
            : null,
        )
        .filter((m): m is string => !!m);
      if (msgs.length) return msgs.join('; ');
    }
  }
  return fallback;
}

// ===================
// Token Management
// ===================

let authToken: string | null = null;

// Load token from localStorage on init
if (typeof window !== 'undefined') {
  const stored = localStorage.getItem('auth_token');
  if (stored) {
    authToken = stored;
  }
}

export function setAuthToken(token: string | null) {
  authToken = token;
  if (token) {
    localStorage.setItem('auth_token', token);
  } else {
    localStorage.removeItem('auth_token');
  }
}

export function getAuthToken(): string | null {
  return authToken;
}

/** 401：清 token；非 demo 才整页跳登录。demo 下跳 /hub/login（无 hash）会白屏。 */
function handleUnauthorized(): never {
  setAuthToken(null);
  if (typeof window !== 'undefined') {
    localStorage.removeItem('auth_user');
    if (!import.meta.env.VITE_DEMO) {
      window.location.href = getLoginPath();
    }
  }
  throw new Error('会话已过期，请重新登录');
}

export interface KeyMetrics {
  dau: number;
  dag: number;
  mau: number;
  mag: number;
  retention: string;
  newUsers: number;
  churnedUsers: number;
  dauMauRatio: string;
  dagMagRatio: string;
}

export interface CommandData {
  date: string;
  sentCommands: number;
  receivedCommands: number;
  commandCalls: number;
  imageGenerated: number;
}

export interface UserGroupData {
  date: string;
  users: number;
  groups: number;
}

export interface DailyCommandData {
  command: string;
  count: number;
  plugin?: string;
}

export interface CoreConfig {
  [key: string]: unknown;
}

export interface ServiceConfig {
  enabled: boolean;
  pm: number;
  priority: number;
  area: string;
  black_list: string[];
  white_list: string[];
  bot_white_list: string[];
  bot_black_list: string[];
  prefix: string[];
  force_prefix: string[];
  disable_force_prefix: boolean;
  allow_empty_prefix: boolean;
}

export interface SvCommand {
  type: string;
  keyword: string;
  block: boolean;
  to_me: boolean;
}

export interface SvItem {
  name: string;
  enabled: boolean;
  pm: number;
  priority: number;
  area: string;
  black_list: string[];
  white_list: string[];
  commands?: SvCommand[];
}

export type RuntimeMode = 'in_process' | 'isolated';

export type WorkerState =
  | 'starting'
  | 'running'
  | 'restarting'
  | 'draining'
  | 'crashed'
  | 'stopped';

export interface IsolationDiagnostic {
  code: string;
  level: 'FORBIDDEN' | 'WARN';
  reason: string;
  location: string;
}

export interface WorkerStatusView {
  state: WorkerState;
  pid: number | null;
  rss_mb: number;
  uss_mb: number;
  uptime_s: number;
  restart_count: number;
  last_error: string;
  protocol_version: string;
  max_memory_mb: number;
  auto_restart: boolean;
  concurrency: number;
}

export interface PluginRuntimeInfo {
  runtime_mode: RuntimeMode;
  active_runtime_mode: RuntimeMode;
  can_isolate: boolean;
  can_hot_switch_without_restart: boolean;
  isolation_verdict: string;
  isolation_lock_reason: string;
  isolation_diagnostics: IsolationDiagnostic[];
  worker_status: WorkerStatusView | null;
}

export interface RuntimeModeSwitchRequest {
  runtime_mode: RuntimeMode;
  max_memory_mb?: number;
  auto_restart?: boolean;
  concurrency?: number;
}

export interface Plugin {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  status: string;
  icon?: string;
  commit?: string;
  is_git?: boolean;
  has_remote?: boolean;
  source_kind?: PluginSourceKind;
  upstream_url?: string;
  upstream_host?: string;
  upstream_provider?: UpstreamProvider;
  active_mirror?: MirrorDisplay;
  load_status?: 'loaded' | 'failed' | 'unloaded' | 'disabled';
  last_error?: string | null;
  config: Record<string, PluginConfigItem>;
  config_groups?: PluginConfigGroup[];
  config_names?: string[]; // 配置名称列表，用于判断是否需要显�?toggle group
  service_config?: ServiceConfig;
  sv_list?: SvItem[];
  pages?: PluginPageMeta[];
  runtime_mode?: RuntimeMode;
  active_runtime_mode?: RuntimeMode;
  can_isolate?: boolean;
  can_hot_switch_without_restart?: boolean;
  isolation_verdict?: string;
  isolation_lock_reason?: string;
  isolation_diagnostics?: IsolationDiagnostic[];
  worker_status?: WorkerStatusView | null;
}

// Plugin config item type
export interface PluginConfigItem {
  value: unknown;
  default: unknown;
  type: string;
  title?: string;
  desc?: string;
  options?: string[];
  upload_to?: string;
  filename?: string;
  suffix?: string;
  secret?: boolean;
  regex?: string;
  min_value?: number;
  max_value?: number;
  // gsrepeatgroup 专用：template 描述每个子字段(可再嵌套), value 为各组的值列表
  template?: Record<string, PluginConfigItem>;
  // gsbutton：管理员点击后调用的接口，以及状态行
  endpoint?: string;
  label?: string;
  level?: string;
  confirm?: string;
  status_fields?: { key: string; label: string }[];
  show_progress?: boolean;
  poll_ms?: number;
}

export interface PluginConfigGroup {
  config_name: string;
  config: Record<string, PluginConfigItem>;
}

export interface LogEntry {
  id?: number;
  log_id?: number;
  date?: string;
  level: string;
  source: string;
  message: string;
  timestamp: string;
  details?: { stack?: string };
}

export interface LogResponse {
  count: number;
  rows: LogEntry[];
  page: number;
  per_page: number;
}

export interface LogContextLog {
  log_id: number;
  date: string;
  timestamp: string;
  level: string;
  source: string;
  message: string;
}

export interface LogContextResponse {
  target: LogContextLog;
  before_logs: LogContextLog[];
  after_logs: LogContextLog[];
  before_count: number;
  after_count: number;
  total_in_date: number;
  has_more_before: boolean;
  has_more_after: boolean;
}

export interface ErrorReportListItem {
  id: string;
  filename: string;
  timestamp: string;
  first_timestamp: string;
  count: number;
  level: string;
  event: string;
  pathname: string;
  lineno: number | null;
  size: number;
}

export interface ErrorReportOccurrence {
  filename: string;
  timestamp: string;
}

export interface ErrorReportDetail {
  fingerprint: string;
  count: number;
  report: Record<string, unknown>;
  occurrences: ErrorReportOccurrence[];
}

export interface ErrorReportListPage {
  count: number;
  rows: ErrorReportListItem[];
  page: number;
  per_page: number;
}

export interface SchedulerJob {
  id: string;
  name: string;
  description: string;
  next_run_time: string | null;
  trigger: string;
  trigger_description: string;
  paused: boolean;
}

export interface BackupFile {
  fileName: string;
  downloadUrl: string;
  deleteUrl: string;
  size: number;
  created: string;
}

export interface DatabaseTable {
  name: string;
  count: number;
  description: string;
}

export interface DatabaseColumn {
  name: string;
  title: string;
  type: string;
  nullable: boolean;
  default: unknown;
}

export interface DatabaseTableInfo {
  table_name: string;
  label: string;
  pk_name: string;
  columns: DatabaseColumn[];
}

export interface PluginDatabaseInfo {
  plugin_id: string;
  plugin_name: string;
  tables: DatabaseTableInfo[];
  icon?: string;
}

export interface PaginatedData {
  items: Record<string, unknown>[];
  total: number;
  page: number;
  per_page: number;
}

export interface SystemInfo {
  version: string;
  python_version: string;
  uptime: string;
}

export interface VersionInfo {
  version: string;
  commit: string;
  python: {
    version: string;
    implementation: string;
    compiler: string;
  };
  platform: {
    system: string;
    release: string;
    machine: string;
    processor: string;
  };
  pid: number;
  executable: string;
  dependencies: {
    fastapi: string;
    uvicorn: string;
    pydantic: string;
    sqlalchemy: string;
  };
}

export interface ActiveBotInfo {
  name: string;
  ws_bot_id: string;
  bot_id: string;
  connected: boolean;
}

export interface ActiveBotsInfo {
  count: number;
  names: string[];
  bots: ActiveBotInfo[];
}

// 通用请求超时：fetch 无内置超时，后端不返回时调用方会永远挂起
const REQUEST_TIMEOUT_MS = 60_000;

// ===================
// API Client
// ===================

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  setBaseUrl(url: string): void {
    this.baseUrl = url;
  }

  /**
   * 解析 `{status, msg, data}` 封套，并把「拿不到有效封套」转成 BackendUnreachableError。
   *
   * 代理失败（dev 下 Vite 转发到没启动的 Core）时 Vite 返回 500 + 空 body，
   * 这里会走 `response.json()` 抛 SyntaxError 的老路；转成 BackendUnreachableError
   * 后，调用方才能把它和后端自己的业务错误区分开。
   */
  private async parseEnvelope<T>(response: Response): Promise<ApiResponse<T>> {
    let text: string;
    try {
      text = await response.text();
    } catch {
      throw new BackendUnreachableError(
        `Backend unreachable (unreadable body, HTTP ${response.status})`,
      );
    }

    if (!text.trim()) {
      if (
        !response.ok &&
        isUnreachableResponse({
          status: response.status,
          bodyIsJson: false,
          hasBody: false,
        })
      ) {
        throw new BackendUnreachableError(`Backend unreachable (HTTP ${response.status})`);
      }
      throw new BackendUnreachableError(`Backend returned an empty body (HTTP ${response.status})`);
    }

    let data: ApiResponse<T>;
    try {
      data = JSON.parse(text) as ApiResponse<T>;
    } catch {
      if (
        !response.ok &&
        !isUnreachableResponse({
          status: response.status,
          bodyIsJson: false,
          hasBody: true,
        })
      ) {
        // 非 JSON 的错误响应：把原文回显（与 request() 行为一致）
        throw new Error(text);
      }
      throw new BackendUnreachableError(
        `Backend unreachable (invalid JSON, HTTP ${response.status})`,
      );
    }

    return data;
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;

    // Get auth token
    const token = getAuthToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    // Add Authorization header if token exists
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    // fetch 默认无超时：后端若不返回，调用方会永久挂起（如旧版 dashboard 的轮询接口）
    const timeoutSignal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);

    const response = await fetch(url, {
      ...options,
      signal: options.signal ?? timeoutSignal,
      headers: {
        ...headers,
        ...options.headers,
      },
      credentials: 'include', // Include cookies for authentication
    });

    // Handle 401 Unauthorized - redirect to login（demo 不整页跳，见 handleUnauthorized）
    if (response.status === 401) {
      handleUnauthorized();
    }

    // Handle non-OK responses
    if (!response.ok) {
      // Try to parse error message from response（封套 msg 与 FastAPI detail 都要回显）
      let errorMessage = `HTTP Error: ${response.status}`;
      let bodyIsJson = false;
      let hasBody = false;
      try {
        const text = await response.text();
        hasBody = text.trim().length > 0;
        try {
          const errorData = JSON.parse(text);
          bodyIsJson = true;
          errorMessage = getApiErrorMessage(errorData, errorMessage);
        } catch {
          // Not JSON, use raw text if available
          if (hasBody) {
            errorMessage = text;
          }
        }
      } catch {
        // Ignore parsing errors
      }
      // dev 经 Vite 代理：Core 没启动时 Vite 造一个 500 + 空 body，fetch 不会 reject。
      // 必须在解析层就转成「不可达」，否则登录页会以为后端活着而显示正常表单。
      if (isUnreachableResponse({ status: response.status, bodyIsJson, hasBody })) {
        throw new BackendUnreachableError(`Backend unreachable (HTTP ${response.status})`);
      }
      throw new Error(errorMessage);
    }

    let data: ApiResponse<T>;
    try {
      data = await response.json();
    } catch {
      // 2xx 但 body 不是 JSON：代理异常或后端返回了非 JSON 内容
      throw new BackendUnreachableError(
        `Backend unreachable (invalid JSON, HTTP ${response.status})`,
      );
    }

    if (data.status !== 0) {
      throw new Error(getApiErrorMessage(data, 'API request failed'));
    }

    return data.data;
  }

  get<T>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint, { method: 'GET' });
  }

  post<T>(endpoint: string, body?: unknown): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async postFormData<T>(endpoint: string, formData: FormData): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;

    const token = getAuthToken();
    const headers: Record<string, string> = {};

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: formData,
      credentials: 'include',
    });

    if (response.status === 401) {
      handleUnauthorized();
    }

    if (!response.ok) {
      let errorMessage = `HTTP Error: ${response.status}`;
      try {
        const text = await response.text();
        try {
          const errorData = JSON.parse(text);
          errorMessage = getApiErrorMessage(errorData, errorMessage);
        } catch {
          if (text) {
            errorMessage = text;
          }
        }
      } catch {
        // Ignore parsing errors
      }
      throw new Error(errorMessage);
    }

    const data: ApiResponse<T> = await response.json();

    if (data.status !== 0) {
      throw new Error(getApiErrorMessage(data, 'API request failed'));
    }

    return data.data;
  }

  put<T>(endpoint: string, body?: unknown): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'PUT',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  patch<T>(endpoint: string, body?: unknown): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  delete<T>(endpoint: string, body?: unknown): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'DELETE',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  }

  // POST request that returns raw Blob (for file downloads)
  async postBlob(endpoint: string, body?: unknown): Promise<Blob> {
    const url = `${this.baseUrl}${endpoint}`;

    const token = getAuthToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'include',
    });

    // Handle 401 Unauthorized - redirect to login（demo 不整页跳，见 handleUnauthorized）
    if (response.status === 401) {
      handleUnauthorized();
    }

    if (!response.ok) {
      let errorMessage = `下载失败: HTTP ${response.status}`;
      try {
        const text = await response.text();
        try {
          const errorData = JSON.parse(text);
          errorMessage = getApiErrorMessage(errorData, errorMessage);
        } catch {
          if (text) errorMessage = text;
        }
      } catch {
        /* ignore */
      }
      throw new Error(errorMessage);
    }

    return response.blob();
  }

  // Get raw response with status (for theme config which needs full response)
  async getRaw<T>(endpoint: string): Promise<ApiResponse<T>> {
    const url = `${this.baseUrl}${endpoint}`;

    const token = getAuthToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(url, {
      method: 'GET',
      headers,
      credentials: 'include',
    });

    // Handle 401 Unauthorized - redirect to login（demo 不整页跳，见 handleUnauthorized）
    if (response.status === 401) {
      handleUnauthorized();
    }

    return this.parseEnvelope<T>(response);
  }

  // POST request returning the raw {status, msg, data} envelope without
  // throwing on status !== 0 (for flows where status=1 is an expected signal,
  // e.g. saving a theme preset that already exists and needs overwrite confirm).
  async postRaw<T>(endpoint: string, body?: unknown): Promise<ApiResponse<T>> {
    const url = `${this.baseUrl}${endpoint}`;

    const token = getAuthToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'include',
    });

    // Handle 401 Unauthorized - redirect to login（demo 不整页跳，见 handleUnauthorized）
    if (response.status === 401) {
      handleUnauthorized();
    }

    return this.parseEnvelope<T>(response);
  }

  // DELETE request returning raw {status, msg, data} envelope so callers can
  // inspect backend warnings/errors without discarding msg.
  async deleteRaw<T>(endpoint: string, body?: unknown): Promise<ApiResponse<T>> {
    const url = `${this.baseUrl}${endpoint}`;

    const token = getAuthToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(url, {
      method: 'DELETE',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'include',
    });

    if (response.status === 401) {
      handleUnauthorized();
    }

    return this.parseEnvelope<T>(response);
  }

  // PUT with raw bytes body（分块上传）：无 JSON Content-Type，可传 AbortSignal 取消。
  async putRawBytes<T>(endpoint: string, body: Blob, signal?: AbortSignal): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;

    const token = getAuthToken();
    const headers: Record<string, string> = {};

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(url, {
      method: 'PUT',
      headers,
      body,
      credentials: 'include',
      signal,
    });

    // Handle 401 Unauthorized - redirect to login（demo 不整页跳，见 handleUnauthorized）
    if (response.status === 401) {
      handleUnauthorized();
    }

    const data = await this.parseEnvelope<T>(response);
    if (!response.ok) {
      throw new Error(getApiErrorMessage(data, `HTTP Error: ${response.status}`));
    }
    if (data.status !== 0) {
      throw new Error(getApiErrorMessage(data, 'Upload failed'));
    }
    return data.data;
  }

  // Download file as Blob with auth header
  async downloadBlob(endpoint: string): Promise<Blob> {
    const url = `${this.baseUrl}${endpoint}`;

    const token = getAuthToken();
    const headers: Record<string, string> = {};

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(url, {
      method: 'GET',
      headers,
      credentials: 'include',
    });

    // Handle 401 Unauthorized - redirect to login（demo 不整页跳，见 handleUnauthorized）
    if (response.status === 401) {
      handleUnauthorized();
    }

    if (!response.ok) {
      let errorMessage = `下载失败: HTTP ${response.status}`;
      try {
        const text = await response.text();
        try {
          errorMessage = getApiErrorMessage(JSON.parse(text), errorMessage);
        } catch {
          if (text) errorMessage = text.slice(0, 300);
        }
      } catch {
        // ignore parse failures; keep HTTP status fallback
      }
      throw new Error(errorMessage);
    }

    return response.blob();
  }
}

// Create API client instance
export const api = new ApiClient(API_BASE);

// ===================
// Dashboard APIs
// ===================

export interface BotItem {
  id: string;
  name: string;
}

export const dashboardApi = {
  getMetrics: (botId: string = 'all') =>
    api.get<KeyMetrics>(`/api/dashboard/metrics?bot_id=${botId}`),

  getCommands: (botId: string = 'all') =>
    api.get<CommandData[]>(`/api/dashboard/commands?bot_id=${botId}`),

  getUsersGroups: (botId: string = 'all') =>
    api.get<UserGroupData[]>(`/api/dashboard/users-groups?bot_id=${botId}`),

  getDailyCommands: (date: string, botId: string = 'all') =>
    api.get<DailyCommandData[]>(`/api/dashboard/daily/commands?date=${date}&bot_id=${botId}`),

  getDailyGroupTriggers: (date: string, botId: string = 'all') =>
    api.get<any[]>(`/api/dashboard/daily/group-triggers?date=${date}&bot_id=${botId}`),

  getDailyPersonalTriggers: (date: string, botId: string = 'all') =>
    api.get<any[]>(`/api/dashboard/daily/personal-triggers?date=${date}&bot_id=${botId}`),

  /** 近 N 天每日命令总数（日历选择器；count==0 应禁用） */
  getDailyCommandCounts: (days: number = 60, botId: string = 'all') =>
    api.get<Array<{ date: string; count: number }>>(
      `/api/dashboard/daily/command-counts?days=${days}&bot_id=${encodeURIComponent(botId)}`,
    ),

  getBots: () => api.get<BotItem[]>('/api/dashboard/bots'),
};

// ===================
// Core Config APIs
// ===================

// 后端下发的「枚举类」核心配置项元数据（控件类型 + 可选值 + 展示标签）。
// 前端据此渲染严格下拉，新增可选值只需改后端、无需重新构建前端。
export interface CoreConfigOptionMeta {
  type?: string;
  options: string[];
  labels?: Record<string, string>;
}

export const configApi = {
  getCoreConfig: () => api.get<CoreConfig>('/api/core/config'),

  setCoreConfig: (config: CoreConfig) =>
    api.post<{ status: number; msg: string }>('/api/core/config', config),

  getCoreConfigOptions: () =>
    api.get<Record<string, CoreConfigOptionMeta>>('/api/core/config/options'),
};

// ===================
// Live Chat（控制台实时聊天状态，持久化到 core data 目录）
// ===================

export interface LiveChatIdentityDto {
  userId: string;
  nickname: string;
  avatar: string;
  botSelfId: string;
}

export interface LiveChatConversationDto {
  id: string;
  type: 'group' | 'direct' | string;
  targetId: string;
  name: string;
  messages: unknown[];
  updatedAt: number;
  lastPreview?: string | null;
}

export interface LiveChatStateDto {
  identity: LiveChatIdentityDto;
  conversations: LiveChatConversationDto[];
  activeId?: string | null;
}

export interface LiveChatBootstrapDto {
  masters: string[];
}

export const liveChatApi = {
  /** masters 列表；不含 WS_TOKEN。WS 用登录会话 token。 */
  getBootstrap: () => api.get<LiveChatBootstrapDto>('/api/live-chat/bootstrap'),
  /** 组装完整状态（identity + index + 各会话文件） */
  getState: () => api.get<LiveChatStateDto>('/api/live-chat/state'),
  /** 整包拆分写入多文件 */
  putState: (state: LiveChatStateDto) => api.put<LiveChatStateDto>('/api/live-chat/state', state),
  putIdentity: (identity: LiveChatIdentityDto) =>
    api.put<LiveChatIdentityDto>('/api/live-chat/identity', identity),
  putIndex: (index: {
    activeId?: string | null;
    conversations: Array<Omit<LiveChatConversationDto, 'messages'>>;
  }) => api.put('/api/live-chat/index', index),
  putConversation: (conv: LiveChatConversationDto) =>
    api.put<LiveChatConversationDto>(
      `/api/live-chat/conversations/${encodeURIComponent(conv.id)}`,
      conv,
    ),
  deleteConversation: (id: string) =>
    api.delete(`/api/live-chat/conversations/${encodeURIComponent(id)}`),
};

// ===================
// Plugins APIs (New - separate list and detail endpoints)
// ===================

// 插件列表项（轻量级）
export interface PluginPageMeta {
  id: string;
  plugin: string;
  plugin_id: string;
  path: string;
  title: Record<string, string>;
  description: Record<string, string>;
  confirm_message: Record<string, string>;
  icon?: string;
}

export interface PluginUsageItem {
  name: string;
  triggers: number;
}

export interface PluginUsageRank {
  window_days: number;
  plugins: PluginUsageItem[];
}

export type PluginSourceKind = 'official' | 'fork' | 'third_party' | 'git_local_only' | 'local';
export type UpstreamProvider = 'github' | 'cnb' | 'gitcode' | 'gitlab' | 'gitea' | 'other';
export type MirrorChannel =
  | 'github'
  | 'cnb'
  | 'gitcode'
  | 'ghproxy'
  | 'ssh'
  | 'custom_proxy'
  | 'custom_mirror';
export type MirrorType = 'auto' | 'default' | 'mirror' | 'proxy' | 'ssh';
export type MirrorDisplay =
  | 'github'
  | 'cnb'
  | 'gitcode'
  | 'ghproxy'
  | 'ssh'
  | 'custom_proxy'
  | 'custom_mirror'
  | 'native'
  | 'unknown';
export type ProbeState = 'available' | 'not_synced' | 'unreachable' | 'unknown';

export interface MirrorProbeResult {
  channel: string;
  target_url: string;
  state: ProbeState;
  checked_at: number;
  expires_at?: number;
  detail?: string;
}

export interface PluginListItem {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  status: string;
  icon?: string;
  commit?: string;
  is_git?: boolean;
  has_remote?: boolean;
  source_kind?: PluginSourceKind;
  upstream_url?: string;
  upstream_host?: string;
  upstream_provider?: UpstreamProvider;
  active_mirror?: MirrorDisplay;
  load_status?: 'loaded' | 'failed' | 'unloaded' | 'disabled';
  last_error?: string | null;
  pages?: PluginPageMeta[];
  version?: string;
  kind?: 'plugin' | 'meta';
  provides?: string | null;
  missing_recommended_count?: number;
  unmet_required_count?: number;
  memory_mb?: number | null;
  runtime_mode?: RuntimeMode;
  active_runtime_mode?: RuntimeMode;
  can_isolate?: boolean;
  can_hot_switch_without_restart?: boolean;
  isolation_verdict?: string;
  isolation_lock_reason?: string;
  isolation_diagnostics?: IsolationDiagnostic[];
  worker_status?: WorkerStatusView | null;
}

// ===================
// Plugins APIs
// ===================

export interface StorePlugin {
  id: string;
  name: string;
  description: string;
  version: string;
  author: string;
  tags: string[];
  icon?: string;
  cover?: string;
  avatar?: string;
  link?: string;
  branch?: string;
  type?: string;
  content?: string;
  info?: string;
  installMsg?: string;
  alias?: string[];
  /** 上架时间（ISO 8601）；非商店本地插件与旧后端为 null / 缺失 */
  listed_at?: string | null;
  downloadCount?: number;
  rating?: number;
  installed: boolean;
  hasUpdate: boolean;
  status?: 'installed' | 'update_available' | 'not_installed';
  isFun?: boolean;
  isTool?: boolean;
  isAdapter?: boolean;
  in_store?: boolean;
  is_git?: boolean;
  local_plugin_name?: string | null;
  local_source_kind?: PluginSourceKind | null;
  local_upstream_url?: string;
  local_upstream_host?: string;
  load_status?: 'loaded' | 'failed' | 'unloaded' | 'disabled' | null;
  last_error?: string | null;
  has_icon?: boolean;
  kind?: 'plugin' | 'meta';
  provides?: string | null;
  installed_version?: string;
  missing_recommended_count?: number;
  unmet_required_count?: number;
  required_plugins?: string[];
  recommended_plugins?: string[];
}

export type DepResolveStatus =
  | 'installed'
  | 'outdated'
  | 'not_installed'
  | 'disabled'
  | 'third_party_blocked'
  | 'unresolvable';

export interface InstallPlanTarget {
  id: string;
  name: string;
  description: string;
  author: string;
  link: string;
  branch: string;
  cover: string;
  kind: 'plugin' | 'meta';
  provides: string | null;
  in_store: boolean;
  installed_version: string;
  status: DepResolveStatus;
}

export interface InstallPlanDepItem {
  id: string;
  name: string;
  description: string;
  author: string;
  link: string;
  branch: string;
  cover: string;
  kind: 'plugin' | 'meta';
  provides: string | null;
  in_store: boolean;
  is_third_party: boolean;
  status: DepResolveStatus;
  installed_version: string;
  min_version: string;
  reason: string;
  required_by: string[];
  recommended_by: string[];
  extra_required: InstallPlanDepItem[];
  depth: number;
  default_checked: boolean;
  locked: boolean;
}

export interface PluginInstallPlan {
  target: InstallPlanTarget;
  manifest_source: 'remote_toml' | 'store_index' | 'local_toml' | 'none';
  manifest_warning: string | null;
  can_install: boolean;
  blocking_reasons: string[];
  needs_confirmation: boolean;
  required: InstallPlanDepItem[];
  recommended: InstallPlanDepItem[];
}

export type BundleInstallMode = 'full' | 'recommendations_only' | 'repair_required';

export interface InstallBundleRequest {
  plugin_id?: string;
  url?: string;
  branch?: string;
  mode?: BundleInstallMode;
  selected_recommendations?: string[];
  approved_third_party_repos?: string[];
}

export interface BundleInstallItemResult {
  id: string;
  role: 'required' | 'target' | 'recommended' | 'extra_required';
  action: 'install' | 'upgrade' | 'skip';
  ok: boolean;
  skipped: boolean;
  msg: string;
}

export interface BundleInstallResult {
  target_id: string;
  target_ok: boolean;
  installed_ids: string[];
  upgraded_ids: string[];
  items: BundleInstallItemResult[];
  partial_failure: boolean;
  restart_recommended: boolean;
  post_discovered_recommendations: InstallPlanDepItem[];
}

export interface PluginDependentsInfo {
  plugin_id: string;
  is_meta: boolean;
  provides: string | null;
  required_by: string[];
  recommended_by: string[];
}

export interface PluginDependenciesSnapshot {
  plugin_name: string;
  version: string;
  kind: 'plugin' | 'meta';
  provides: string | null;
  required: InstallPlanDepItem[];
  recommended: InstallPlanDepItem[];
}

/** 插件商店各页签计数（对全量统计，不随翻页/搜索变化） */
export interface PluginStoreCounts {
  all: number;
  installed: number;
  updates: number;
  fun: number;
  tool: number;
  /** 旧后端不返回该字段，前端读取时按 0 兜底 */
  adapter?: number;
  /** 旧后端不返回该字段，前端读取时按 0 兜底 */
  meta?: number;
}

// 插件商城列表响应类型
export interface PluginStoreListResponse {
  /** 当前页插件（服务端已按页签/搜索过滤并切片） */
  plugins: StorePlugin[];
  fun_plugins: string[];
  tool_plugins: string[];
  /** 适配器分组 ID 列表；旧后端不返回该字段 */
  adapter_plugins?: string[];
  /**
   * 后端透传的全部 `*_plugins` 分组（含 fun/tool/adapter 及未来新增分组）。
   * 远端 JSON 新增分组键时无需改接口，前端按 key 自取。
   */
  plugin_groups?: Record<string, string[]>;
  /** 命中筛选的总条数 */
  count?: number;
  /** 全量插件数 */
  total_count?: number;
  /** 各页签计数（总数，不随翻页变化） */
  counts?: PluginStoreCounts;
  /** 后端分页上限；null = 不分页（返回全量） */
  limit?: number | null;
  offset?: number;
  has_more?: boolean;
  /** 后端采用的全局随机排序种子；旧后端不返回该字段 */
  order_seed?: string | null;
  /** 后端实际采用的排序模式（default / stars_desc / stars_asc） */
  sort?: string;
  /** 远程插件商店不可达且降级展示本地已安装插件时为 true */
  store_offline?: boolean;
}

export interface PluginPrefsDto {
  recent_plugins: string[];
  last_edited_plugin: string;
}

export const pluginsApi = {
  // 获取插件列表（轻量级接口�?
  getPluginList: () => api.get<PluginListItem[]>(`/api/plugins/list?_t=${Date.now()}`),

  /** 磁盘上的用户插件（不含框架内置插件），用于判断能否卸载。 */
  getLocalPlugins: () => api.get<{ id: string; name: string }[]>('/api/plugins/local'),

  /** 管理员手动重扫本地插件磁盘快照。 */
  refreshPlugins: () =>
    api.post<{
      total: number;
      git_count: number;
      local_count: number;
      disabled_count?: number;
      failed_count: number;
    }>('/api/plugins/refresh'),

  /** 近几天命令触发热度。后端有缓存；旧后端没有这个接口时调用方自行降级。 */
  getPluginUsage: () => api.get<PluginUsageRank>(`/api/plugins/usage`),

  /** 获取面板持久化的最近使用插件（MRU）与最后编辑插件；旧后端无此接口时调用方降级本地缓存。 */
  getRecentPlugins: () => api.get<PluginPrefsDto>(`/api/plugins/recent`),

  /** 记录最近使用插件；edited=true 时同步更新最后编辑插件。 */
  recordRecentPlugin: (plugin: string, edited = false) =>
    api.post<PluginPrefsDto>(`/api/plugins/recent`, { plugin, edited }),

  // 获取插件详情（包含完整配置）
  getPlugin: (pluginName: string) => api.get<Plugin>(`/api/plugins/${pluginName}?_t=${Date.now()}`),

  // 获取所有插件（兼容旧接口）
  getPlugins: () => api.get<Plugin[]>(`/api/plugins?_t=${Date.now()}`),

  updatePlugin: (pluginName: string, config: Record<string, unknown>) =>
    api.post<{ status: number; msg: string }>(`/api/plugins/${pluginName}`, config),

  togglePlugin: (pluginName: string, enabled: boolean) =>
    api.post<{ status: number; msg: string }>(
      `/api/plugins/${pluginName}/toggle?enabled=${enabled}`,
    ),

  updateServiceConfig: (pluginName: string, config: Record<string, unknown>) =>
    api.post<{ status: number; msg: string }>(`/api/plugins/${pluginName}/service`, config),

  updateSvConfig: (pluginName: string, svName: string, config: Record<string, unknown>) =>
    api.post<{ status: number; msg: string }>(`/api/plugins/${pluginName}/sv/${svName}`, config),

  /**
   * 重新加载插件。
   * 必须用 postRaw：接口响应是 `{status, msg, data?}`，业务成败看顶层 status/msg。
   * 若走 api.post 会只返回 data；旧后端无 data 时为 undefined，页面再读 `.status` 会 TypeError。
   */
  reloadPlugin: (pluginName: string) =>
    api.postRaw<{ plugin_name?: string; ok?: boolean }>(
      `/api/plugins/${encodeURIComponent(pluginName)}/reload`,
    ),

  getPluginDependencies: (pluginName: string) =>
    api.get<PluginDependenciesSnapshot>(
      `/api/plugins/${encodeURIComponent(pluginName)}/dependencies?_t=${Date.now()}`,
    ),

  setRuntimeMode: (pluginName: string, body: RuntimeModeSwitchRequest) =>
    api.postRaw<
      | PluginRuntimeInfo
      | {
          blocked?: boolean;
          isolation_verdict?: string;
          isolation_diagnostics?: IsolationDiagnostic[];
        }
    >(`/api/plugins/${encodeURIComponent(pluginName)}/runtime-mode`, body),

  restartWorker: (pluginName: string) =>
    api.postRaw<WorkerStatusView>(`/api/plugins/${encodeURIComponent(pluginName)}/worker/restart`),
};

/**
 * 无独立插件 ICON 目录、应复用 hub 项目 LOGO（public/ICON.png）的插件名。
 * 与 getBrandIconUrl / DEMO_BRAND_ICON 同源资源：`${BASE_URL}ICON.png`。
 */
const PROJECT_LOGO_PLUGIN_NAMES = new Set(['core_command']);

/**
 * 构建插件 ICON 图片 URL
 * 使用后端 /api/plugins/icon/{plugin_name} 接口获取插件图标
 * @param pluginName 插件名称
 * @returns 图标 URL，可直接用于 <img src>
 */
export function getPluginIconUrl(pluginName: string): string {
  // 核心命令等框架内置插件：无 plugins/<name>/ICON.png，直接用前端 public/ICON.png
  if (PROJECT_LOGO_PLUGIN_NAMES.has(pluginName.trim().toLowerCase())) {
    return `${import.meta.env.BASE_URL}ICON.png`;
  }
  // Demo：插件图标接口 <img> 拦不到，返回内置「字母图标」占位（彩色，避免按钮组/列表发素）。
  if (import.meta.env.VITE_DEMO) return demoPluginIcon(pluginName);
  const token = getAuthToken();
  const baseUrl = `${getCustomApiHost()}/api/plugins/icon/${encodeURIComponent(pluginName)}`;
  return token ? `${baseUrl}?token=${token}` : baseUrl;
}

// ===================
// Framework Config APIs (New - separate list and detail)
// ===================

// 框架配置列表项（轻量级）
export interface FrameworkConfigListItem {
  id: string;
  name: string;
  full_name: string;
}

// 框架配置详情
export interface FrameworkConfigDetail {
  id: string;
  name: string;
  full_name: string;
  config: Record<string, PluginConfigItem>;
}

// 兼容旧接口的 FrameworkConfig 类型
export interface FrameworkConfig {
  id: string;
  name: string;
  full_name: string;
  config: Record<string, PluginConfigItem>;
}

export interface BotPlatformInfo {
  bot_id: string;
  display_name: string;
  plugin_name: string;
  plugin_icon_url: string | null;
  description: string;
  default_send_mode: 'link' | 'base64' | 'link_local' | 'link_remote';
  send_modes: Array<'link' | 'base64' | 'link_local' | 'link_remote'>;
  supports_markdown: boolean;
  supports_buttons: boolean;
  supports_template: boolean;
  builtin: boolean;
}

export const frameworkConfigApi = {
  // 获取框架配置列表（轻量级接口�?
  getFrameworkConfigList: (prefix: string = 'GsCore') =>
    api.get<FrameworkConfigListItem[]>(`/api/framework-config/list?prefix=${prefix}`),

  // 获取已注册 Bot 平台列表（内置 + 插件注册，只读）
  getBotPlatforms: () => api.get<BotPlatformInfo[]>('/api/framework-config/platforms'),

  // 获取框架配置详情
  getFrameworkConfig: (configName: string) =>
    api.get<FrameworkConfigDetail>(`/api/framework-config/${configName}`),

  // 兼容旧接口 - 获取所有框架配置
  getFrameworkConfigs: () => api.get<FrameworkConfig[]>('/api/framework-config'),

  // 更新框架配置
  updateFrameworkConfig: (configName: string, config: Record<string, unknown>) =>
    api.post<{ status: number; msg: string }>(`/api/framework-config/${configName}`, config),

  // 更新单个框架配置�?
  updateFrameworkConfigItem: (configName: string, itemName: string, value: unknown) =>
    api.post<{ status: number; msg: string }>(
      `/api/framework-config/${configName}/item/${itemName}`,
      { value },
    ),
};

// ===================
// OpenAI Config APIs
// ===================

export interface OpenAIConfigOptions {
  base_url: string[];
  model_name: string[];
  model_support: string[];
  model_effort: string[];
  /**
   * 最大输出 Token 上限的离散候选值。后端 Anthropic 等 provider 会返回，
   * UI 用数字下拉框渲染。OpenAI 兼容 provider 通常不返回该字段。
   */
  max_tokens: string[];
  /**
   * 使用量统计模式候选值。后端 OpenAI 系列返回，
   * Anthropic 不返回该字段。
   */
  usage_stats_mode: string[];
  /**
   * 请求方式候选值（chat_completions / responses）。
   * 仅 OpenAI 系列支持，Anthropic 等并不存在这种配置。
   */
  request_method: string[];
  /**
   * 远端 Web Search（off / on）。仅 OpenAI 系列支持。
   */
  remote_web_search?: string[];
  /**
   * 思考回传候选值（auto / off）。仅 OpenAI 系列支持。
   */
  send_back_thinking?: string[];
  /**
   * 终端用户标识透传候选值（off / hashed / raw）。
   * OpenAI 透传 `user` 字段与自定义请求头；Anthropic / Gemini 仅透传归属请求头。
   */
  forward_end_user_id?: string[];
}

export interface OpenAIConfigData {
  base_url: string;
  api_key: string[];
  model_name: string;
  model_support: string[];
  model_effort: string;
  /** 单个配置允许的最大并发请求数（1~10）。 */
  max_concurrency: number;
  /**
   * 最大输出 Token 上限。**仅 Anthropic 等 provider 才有此字段**，
   * UI 在 `provider === 'anthropic'` 时渲染。
   */
  max_tokens?: string;
  /**
   * 使用量统计模式。**仅 OpenAI 系列才有此字段**：
   * `auto / incremental / cumulative` 三选一。
   */
  usage_stats_mode?: string;
  /**
   * 请求方式。**仅 OpenAI 系列才有此字段**：
   * `chat_completions / responses` 二选一。
   */
  request_method?: string;
  /**
   * 远端 Web Search。**仅 OpenAI 系列才有此字段**：
   * `on`（默认；Responses 时用上游内置 web_search）/
   * `off`。Chat Completions 无视本开关，永远走本地 web_search_tool。
   */
  remote_web_search?: string;
  /**
   * 思考回传。**仅 OpenAI 系列才有此字段**：
   * `auto`（pydantic_ai 默认，历史思考以 <think> 标签/厂商字段回发）/
   * `off`（完全不回传思考内容，网关兼容性最好）。
   */
  send_back_thinking?: string;
  /**
   * 终端用户标识透传（OpenAI / Anthropic / Gemini 均支持）：
   * `off`（不携带，默认）/ `hashed`（携带加盐摘要）/ `raw`（携带原始标识）。
   * OpenAI 携带标准 `user` 字段与附加请求头；Anthropic / Gemini 仅经归属解析器附加自定义请求头。
   */
  forward_end_user_id?: string;
  /**
   * `hashed` 模式计算摘要用的盐值（OpenAI / Anthropic / Gemini 均支持），后端标记为
   * secret；留空即无密钥摘要（标识空间小时可被枚举反查，只起混淆作用）。
   */
  end_user_id_salt?: string;
  /**
   * 会话 ID 请求头名称（全 provider 共有）：
   * 非空时每次 LLM 请求携带稳定会话 ID（如 `x-opencode-session`、`CommandCode-Session-Id`），
   * 供上游按会话路由与命中前缀缓存；留空表示不发送。
   */
  session_id_header?: string;
  /**
   * 视频输入格式。**仅 OpenAI 系列才有此字段**：
   * `file`（兼容 LiteLLM / Gemini 中转）/
   * `video_url`（适配 MiMo / 阿里百炼 / OpenRouter 等全模态模型，仅 chat_completions 生效）。
   */
  video_input_format?: string;
  /**
   * 视频采样帧率 (FPS)。**仅 OpenAI 系列才有此字段**：
   * video_url 模式下的抽样帧率。大于 0 时写入同级 fps 字段（如 0.5 或 2.0），0 表示不发送。
   */
  video_fps?: number;
  /**
   * 视频块额外参数 (JSON 字符串)。**仅 OpenAI 系列才有此字段**：
   * video_url 模式下合并进视频块的 JSON 对象。同级合并如 {"media_resolution":"default"}。
   */
  video_part_extra?: string;
  /**
   * 视频内联大小上限 (MB)。**仅 OpenAI 系列才有此字段**：
   * video_url 模式下转为 DataURI 发送的视频原始大小上限 (MB)。超过时自动降级为抽帧或占位。默认 12。
   */
  video_inline_max_mb?: number;
  /**
   * 视频公网 URL 直通。**仅 OpenAI 系列才有此字段**：
   * `off`（先下载转 DataURI，默认，避免临时链接过期导致会话卡死）/
   * `on`（直接透传 URL）。
   */
  video_url_passthrough?: string;
  /** Vertex AI 认证方式：`api_key`（Express Mode）/ `service_account`（IAM JSON 或 ADC）。 */
  auth_mode?: string;
  /** Vertex AI GCP Project ID（`service_account` 模式）。 */
  project?: string;
  /** Vertex AI 区域（默认 `global`）。 */
  location?: string;
  /** Vertex AI Service Account JSON 内容或本地文件路径（secret）。 */
  service_account_json?: string;
}

export interface OpenAIConfigDetail {
  name: string;
  config: OpenAIConfigData;
}

export interface OpenAIConfigListResponse {
  configs: string[];
  current: string;
}

export const openaiConfigApi = {
  // 获取 OpenAI 配置文件列表
  getConfigList: () => api.get<OpenAIConfigListResponse>('/api/openai_config/list'),

  // 获取 OpenAI 配置详情
  getConfig: (configName: string) =>
    api.get<OpenAIConfigDetail>(`/api/openai_config/${configName}`),

  // 创建或更�?OpenAI 配置文件
  saveConfig: (configName: string, config: OpenAIConfigData) =>
    api.post<{ status: number; msg: string; data: { name: string } }>(
      `/api/openai_config/${configName}`,
      { config },
    ),

  // 创建默认配置�?OpenAI 配置文件
  createDefault: (configName: string) =>
    api.post<{ status: number; msg: string }>(`/api/openai_config/${configName}/create_default`),

  // 删除 OpenAI 配置文件
  deleteConfig: (configName: string) =>
    api.delete<{ status: number; msg: string }>(`/api/openai_config/${configName}`),

  // 重命�?OpenAI 配置文件
  renameConfig: (oldName: string, newName: string) =>
    api.post<{ status: number; msg: string; data: { old_name: string; new_name: string } }>(
      `/api/openai_config/${oldName}/rename?new_name=${encodeURIComponent(newName)}`,
    ),

  // 获取当前激活的 OpenAI 配置
  getCurrentConfig: () => api.get<OpenAIConfigDetail>('/api/openai_config/current'),

  // 切换 OpenAI 配置文件（热切换�?
  switchConfig: (configName: string) =>
    api.post<{ status: number; msg: string; data: { name: string } }>(
      `/api/openai_config/${configName}/switch`,
    ),

  // 获取 OpenAI 配置可选项
  getOptions: () => api.get<OpenAIConfigOptions>('/api/openai_config/options'),
};

// ===================
// Provider Config APIs
// ===================

export interface ProviderInfo {
  id: string;
  name: string;
  description: string;
  config_count: number;
  configs: string[]; // provider++name 格式
}

export interface ProviderListData {
  providers: ProviderInfo[];
  current: string;
}

export interface ProviderConfigField {
  title: string;
  desc: string;
  data: unknown;
  options?: string[];
}

export interface ProviderConfigDetail {
  name: string; // provider++name 格式
  provider: string;
  config_name: string; // 纯配置名
  config: Record<string, ProviderConfigField>;
}

export interface TaskConfigResponse {
  task_level: string;
  current_config: string;
  current_provider: string;
  config_detail: ProviderConfigDetail;
  available_configs: Record<string, string[]>;
}

export interface AllConfigItem {
  name: string; // provider++name 格式
  provider: string;
  config_name: string; // 纯配置名
  model_name: string;
  base_url: string;
}

export interface AllConfigsSummary {
  configs: AllConfigItem[];
  current_provider: string;
  high_level_config: string; // provider++name 格式
  low_level_config: string; // provider++name 格式
}

export interface ProviderPreset {
  id: string;
  name: string;
  vendor: string;
  category:
    | 'coding_plan'
    | 'china_cloud'
    | 'china_vendor'
    | 'aggregator'
    | 'global_official'
    | string;
  provider: string;
  base_url: string;
  default_config_name: string;
  default_model: string;
  recommended_models: string[];
  model_support: string[];
  model_effort: string;
  max_concurrency: number;
  usage_stats_mode: string;
  request_method: string;
  remote_web_search: string;
  send_back_thinking: string;
  video_input_format: string;
  max_tokens: string;
  auth_mode: string;
  location: string;
  session_id_header?: string;
  key_prefix_hint: string;
  note: string;
  icon_model_hint: string;
}

export interface ProviderModelsProbePayload {
  provider: string;
  base_url?: string;
  api_key?: string[];
  auth_mode?: string;
  project?: string;
  location?: string;
  service_account_json?: string;
  config_name?: string;
}

export interface ProviderConfigOptions {
  provider: string;
  options: {
    base_url: string[];
    /** 可选 API key 前缀（如 `sk-`）；用于在 UI 上提示用户格式。 */
    api_key: string[];
    model_name: string[];
    model_support: string[];
    model_effort: string[];
    /** 最大输出 Token 的离散候选值。Anthropic 等 provider 会返回。 */
    max_tokens: string[];
    /**
     * 最大并发数候选值。后端返回一系列离散整数（如 `1 / 2 / 3 / ... / 10`），
     * UI 用数字下拉框渲染。
     */
    max_concurrency: number[];
    /** 使用量统计模式候选值。仅 OpenAI 系列会返回。 */
    usage_stats_mode: string[];
    /** 请求方式候选值（chat_completions / responses）。仅 OpenAI 系列会返回。 */
    request_method: string[];
    /** 远端 Web Search（off / on）。OpenAI / Anthropic 会返回。 */
    remote_web_search?: string[];
    /** 思考回传候选值（auto / off）。仅 OpenAI 系列会返回。 */
    send_back_thinking?: string[];
    /** 终端用户标识透传候选值（off / hashed / raw）。OpenAI / Anthropic / Gemini 均会返回。 */
    forward_end_user_id?: string[];
    /** 会话 ID 请求头候选值（如 x-opencode-session / CommandCode-Session-Id）。 */
    session_id_header?: string[];
    /** 视频输入格式候选值（file / video_url）。仅 OpenAI 系列会返回。 */
    video_input_format?: string[];
    /** 视频采样帧率候选值（如 [0, 0.5, 1, 2, 4]）。 */
    video_fps?: number[];
    /** 视频块额外参数候选值。 */
    video_part_extra?: string[];
    /** 视频内联大小上限 (MB) 候选值（如 [6, 12, 20, 50, 100]）。 */
    video_inline_max_mb?: number[];
    /** 视频公网 URL 直通候选值（off / on）。仅 OpenAI 系列会返回。 */
    video_url_passthrough?: string[];
    /** Vertex AI 认证方式候选值（api_key / service_account）。 */
    auth_mode?: string[];
    /** Vertex AI 区域候选值。 */
    location?: string[];
  };
}

export const providerConfigApi = {
  // 获取 Provider 列表
  getProviders: () => api.get<ProviderListData>('/api/provider_config/providers'),

  // 获取厂商与套餐声明式预设
  getPresets: () => api.get<{ presets: ProviderPreset[] }>('/api/provider_config/presets'),

  // 统一经后端代理探测可用模型（openai / anthropic / gemini / vertex），避开 CORS 与密钥直露
  probeModels: async (payload: ProviderModelsProbePayload): Promise<string[]> => {
    const res = await api.post<{ models: string[] }>('/api/provider_config/models', payload);
    return res.models || [];
  },

  // 设置 Provider
  setProvider: (provider: string) =>
    api.post<{ status: number; msg: string; data: { provider: string } }>(
      `/api/provider_config/provider/${provider}`,
    ),

  // 获取任务级别配置
  getTaskConfig: (taskLevel: 'high' | 'low') =>
    api.get<TaskConfigResponse>(`/api/provider_config/task_config/${taskLevel}`),

  // 设置任务级别配置
  setTaskConfig: (taskLevel: 'high' | 'low', configName: string, provider?: string) =>
    api.post<{
      status: number;
      msg: string;
      data: { task_level: string; config_name: string; provider: string };
    }>(`/api/provider_config/task_config/${taskLevel}`, { config_name: configName, provider }),

  // 清除任务级别配置
  clearTaskConfig: (taskLevel: 'high' | 'low') =>
    api.delete<{ status: number; msg: string }>(`/api/provider_config/task_config/${taskLevel}`),

  // 获取所有配置摘�?
  getAllConfigs: () => api.get<AllConfigsSummary>('/api/provider_config/all_configs'),

  // 获取配置详情
  getConfigDetail: (provider: string, configName: string) =>
    api.get<{
      name: string;
      provider: string;
      config_name: string;
      config: Record<string, ProviderConfigField>;
    }>(`/api/provider_config/config/${provider}/${configName}`),

  // 创建或更新配�?
  saveConfig: (provider: string, configName: string, config: Record<string, { data: unknown }>) =>
    api.post<{
      status: number;
      msg: string;
      data: { name: string; provider: string; config_name: string };
    }>(`/api/provider_config/config/${provider}/${configName}`, { config }),

  // 服务端原样复制 JSON（密钥不经过打码后的读取接口）
  copyConfig: (provider: string, configName: string, newName: string) =>
    api.post<{
      name: string;
      provider: string;
      config_name: string;
    }>(`/api/provider_config/config/${provider}/${configName}/copy`, { new_name: newName }),

  // 创建默认配置
  createDefaultConfig: (provider: string, configName: string) =>
    api.post<{
      status: number;
      msg: string;
      data: { name: string; provider: string; config_name: string };
    }>(`/api/provider_config/config/${provider}/${configName}/create_default`),

  // 删除配置
  deleteConfig: (provider: string, configName: string) =>
    api.delete<{ status: number; msg: string }>(
      `/api/provider_config/config/${provider}/${configName}`,
    ),

  // 重命名配置（通过创建新配�?删除旧配置实现）
  renameConfig: async (
    provider: string,
    oldName: string,
    newName: string,
    apiClient: typeof api,
  ): Promise<{ status: number; msg: string }> => {
    // 1. 获取旧配置详�?
    const detail = await apiClient.get<{
      name: string;
      provider: string;
      config_name: string;
      config: Record<string, ProviderConfigField>;
    }>(`/api/provider_config/config/${provider}/${oldName}`);
    // 2. 用新名字保存配置
    const configData: Record<string, { data: unknown }> = {};
    for (const [key, field] of Object.entries(detail.config)) {
      configData[key] = { data: field.data };
    }
    await apiClient.post<{ status: number; msg: string }>(
      `/api/provider_config/config/${provider}/${newName}`,
      { config: configData },
    );
    // 3. 删除旧配�?
    return apiClient.delete<{ status: number; msg: string }>(
      `/api/provider_config/config/${provider}/${oldName}`,
    );
  },

  // 获取配置可选项
  getConfigOptions: (provider: string) =>
    api.get<ProviderConfigOptions>(`/api/provider_config/config/${provider}/options`),

  // --- 兼容旧接�?---
  // 获取高级任务配置 (兼容旧版)
  getHighLevelConfig: () => api.get<TaskConfigResponse>('/api/provider_config/task_config/high'),

  // 获取低级任务配置 (兼容旧版)
  getLowLevelConfig: () => api.get<TaskConfigResponse>('/api/provider_config/task_config/low'),

  // 设置高级任务配置 (兼容旧版)
  setHighLevelConfig: (configName: string, provider?: string) =>
    api.post<{
      status: number;
      msg: string;
      data: { task_level: string; config_name: string; provider: string };
    }>(`/api/provider_config/task_config/high`, { config_name: configName, provider }),

  // 设置低级任务配置 (兼容旧版)
  setLowLevelConfig: (configName: string, provider?: string) =>
    api.post<{
      status: number;
      msg: string;
      data: { task_level: string; config_name: string; provider: string };
    }>(`/api/provider_config/task_config/low`, { config_name: configName, provider }),
};

// ===================
// Embedding Config APIs
// ===================

export interface EmbeddingConfigField {
  title: string;
  desc: string;
  data: unknown;
  /** 与框架配置相同：`gsint` / `gsfloat` / `gsstr` … */
  type?: string;
  options?: string[];
}

export interface EmbeddingProviderData {
  provider: string;
  available_providers: string[];
}

export interface EmbeddingExtraProviderConfig {
  /** 插件注册的第三方嵌入模型提供方信息。 */
  display_name: string;
  /** 来源插件名 */
  plugin: string;
  /** `"local"` 本地推理 / `"remote"` 远程 API */
  kind: 'local' | 'remote' | string;
  /**
   * 该 provider 的配置项，结构与 `local_config` / `openai_config` 同构。
   * 前端仅做只读展示，修改走插件管理页（`/api/plugins`）。
   */
  config: Record<string, EmbeddingConfigField>;
}

export interface EmbeddingConfigSummary {
  provider: string;
  available_providers: string[];
  local_config: Record<string, EmbeddingConfigField>;
  openai_config: Record<string, EmbeddingConfigField>;
  /**
   * 插件注册的第三方 provider 配置。
   * 前端未跟进时可静默忽略；前端跟进后应使用此字段渲染第三方 provider
   * 的下拉选项与只读配置面板。
   */
  extra_providers?: Record<string, EmbeddingExtraProviderConfig>;
}

export type EmbeddingStorageEntryCategory =
  | 'embedding_cache'
  | 'rerank_cache'
  | 'orphan_lock'
  | 'local_qdrant_db'
  | 'migration_backup'
  | 'deprecated_collection'
  | 'unknown_collection';

export interface EmbeddingStorageEntry {
  id: string;
  name: string;
  path: string;
  category: EmbeddingStorageEntryCategory | string;
  model_name: string;
  modified_at: string;
  size_bytes: number;
  active: boolean;
  deletable: boolean;
  reason: string;
}

export type EmbeddingCollectionCategory =
  | 'active_collection'
  | 'deprecated_collection'
  | 'unknown_collection';

export interface EmbeddingCollectionInfo {
  name: string;
  category: EmbeddingCollectionCategory | string;
  size_bytes?: number;
  points_count: number;
  sql_row_count: number | null;
  vectors: Record<string, number>;
  sparse_enabled: boolean;
  recorded_fingerprint: string;
  recorded_model: string;
  recorded_dimension: number;
  expected_dimension: number;
  dimension_mismatch: boolean;
  model_mismatch: boolean;
  pending_backfill: boolean;
  underpopulated: boolean;
  deletable: boolean;
  clearable: boolean;
  can_backfill: boolean;
  reason: string;
}

export interface EmbeddingStorageReport {
  active_provider: string;
  active_model: string;
  active_dimension: number;
  active_fingerprint: string;
  qdrant_provider: string;
  pending_backfill: string[];
  total_reclaimable_bytes: number;
  entries: EmbeddingStorageEntry[];
  collections: EmbeddingCollectionInfo[];
}

export interface EmbeddingStorageCleanupPayload {
  clean_stale_models?: boolean;
  clean_deprecated_collections?: boolean;
  clean_disabled_rerank?: boolean;
  clean_unused_local_qdrant?: boolean;
  clean_orphan_locks?: boolean;
  clean_unknown_collections?: boolean;
}

export interface EmbeddingStorageCleanupResult {
  removed_paths: string[];
  removed_collections: string[];
  freed_bytes: number;
  errors: string[];
}

export interface EmbeddingCollectionClearResult {
  collection_name: string;
  points_before: number;
  points_after: number;
  cleared: boolean;
  pending_backfill: boolean;
  error: string;
}

export interface EmbeddingBackfillTriggerResult {
  queued: string[];
  skipped: string[];
}

// ============================================================================
// 按任务覆盖模型（AI 配置 → 任务配置 → 高级面板）
// ============================================================================

export type AITaskLevel = 'high' | 'low';
export type AITaskGroup =
  | 'conversation'
  | 'agent'
  | 'proactive'
  | 'memory'
  | 'multimodal'
  | 'plugin';
/** 覆盖主配置里「改用某档位」的记号；其余非空值是 provider++name 配置全名 */
export const AI_TASK_LEVEL_REFS = { high: '@high', low: '@low' } as const;

export interface AITaskModelOverride {
  primary: string;
  secondary: string;
  /** false：覆盖指向的配置文件已被删除，后端已回退默认档位 */
  valid: boolean;
}

export type AITaskNodeSource = 'builtin' | 'plugin' | 'user' | 'mcp';

export interface AITaskModelEffective {
  primary: string;
  secondary: string;
  /** default=未覆盖；level=改用某档位；config=指定配置文件 */
  source: 'default' | 'level' | 'config';
  level: AITaskLevel | null;
  /** 非空表示实际生效配置继承自该父任务覆盖（如 "capability_agent"） */
  inherited_from?: string | null;
}

export interface AITaskKindInfo {
  id: string;
  title: string;
  desc: string;
  group: AITaskGroup;
  default_level: AITaskLevel;
  /** 档位跟随调用方（如图片理解跟随主对话），default_level 仅作展示 */
  follows_caller: boolean;
  /** 走无思考快模型通道 */
  fast: boolean;
  /** 该任务在 token 统计（by_type）里的记账键（lower(create_by)），可能多个 */
  stats_keys: string[];
  override: AITaskModelOverride | null;
  effective: AITaskModelEffective;
  /** 父任务 ID（能力代理子项指向 "capability_agent"）；顶层任务为 null */
  parent_id?: string | null;
  /** 能力代理节点来源；非能力代理子项为 null */
  node_source?: AITaskNodeSource | null;
  /** 能力代理所属插件名；非能力代理子项或无宿主插件为 null */
  plugin?: string | null;
}

export type AITaskGraphNodeRole = 'high' | 'low' | 'custom';

export interface AITaskGraphPos {
  x: number;
  y: number;
}

export interface AITaskGraphHubNode {
  id: string;
  primary: string;
  secondary: string;
  role: AITaskGraphNodeRole;
  valid?: boolean;
  pos: AITaskGraphPos | null;
}

export interface AITaskGraphData {
  nodes: AITaskGraphHubNode[];
  edges: Record<string, string>;
  split_subagents: string[];
  task_positions: Record<string, AITaskGraphPos>;
}

export interface AITaskGraphSavePayload {
  nodes: Array<{
    id: string;
    primary: string;
    secondary: string;
    role: AITaskGraphNodeRole;
    pos: AITaskGraphPos | null;
  }>;
  edges: Record<string, string>;
  split_subagents: string[];
  task_positions: Record<string, AITaskGraphPos>;
}

export interface AITaskModelsData {
  groups: AITaskGroup[];
  levels: Record<AITaskLevel, { primary: string; secondary: string }>;
  kinds: AITaskKindInfo[];
  /** 已保存但当前未登记的任务 ID（如插件已卸载） */
  orphans: string[];
  /** 星型节点模型路由图谱拓扑（旧后端可能缺省，前端可自动合成） */
  graph?: AITaskGraphData;
}

export const aiTaskModelsApi = {
  list: () => api.get<AITaskModelsData>('/api/ai_task_models'),
  saveGraph: (payload: AITaskGraphSavePayload) =>
    api.put<AITaskModelsData>('/api/ai_task_models/graph', payload),
};

export const embeddingConfigApi = {
  // 获取当前嵌入模型提供�?
  getProvider: () => api.get<EmbeddingProviderData>('/api/embedding_config/provider'),

  // 设置嵌入模型提供�?
  setProvider: (provider: string) =>
    api.post<{ status: number; msg: string; data: { provider: string } }>(
      '/api/embedding_config/provider',
      { provider },
    ),

  // 获取本地嵌入模型配置
  getLocalConfig: () =>
    api.get<Record<string, EmbeddingConfigField>>('/api/embedding_config/local'),

  // 保存本地嵌入模型配置
  saveLocalConfig: (config: Record<string, unknown>) =>
    api.post<{ status: number; msg: string }>('/api/embedding_config/local', config),

  // 获取 OpenAI 嵌入模型配置
  getOpenaiConfig: () =>
    api.get<Record<string, EmbeddingConfigField>>('/api/embedding_config/openai'),

  // 保存 OpenAI 嵌入模型配置
  saveOpenaiConfig: (config: Record<string, unknown>) =>
    api.post<{ status: number; msg: string }>('/api/embedding_config/openai', config),

  // 获取嵌入模型配置摘要（一次性获取所有配置）
  getSummary: () => api.get<EmbeddingConfigSummary>('/api/embedding_config/summary'),

  getStorage: () => api.get<EmbeddingStorageReport>('/api/embedding_config/storage'),

  cleanupStorage: (payload: EmbeddingStorageCleanupPayload) =>
    api.post<EmbeddingStorageCleanupResult>('/api/embedding_config/storage/cleanup', payload),

  deleteStorageEntry: (entry_id: string, force = false) =>
    api.post<EmbeddingStorageCleanupResult>('/api/embedding_config/storage/entry/delete', {
      entry_id,
      force,
    }),

  deleteCollection: (collection_name: string, force = false) =>
    api.post<EmbeddingStorageCleanupResult>('/api/embedding_config/storage/collection/delete', {
      collection_name,
      force,
    }),

  clearCollection: (collection_name: string, mark_pending_backfill = false) =>
    api.post<EmbeddingCollectionClearResult>('/api/embedding_config/storage/collection/clear', {
      collection_name,
      mark_pending_backfill,
    }),

  triggerBackfill: (collections: string[] = []) =>
    api.post<EmbeddingBackfillTriggerResult>('/api/embedding_config/storage/backfill', {
      collections,
    }),
};

// ===================
// Plugin Store APIs
// ===================

export type PluginStoreSort = 'default' | 'stars_desc' | 'stars_asc' | 'listed_desc' | 'listed_asc';

export const pluginStoreApi = {
  /** 插件商店列表（服务端按页签/搜索过滤并分页；不传 limit 时后端返回全量） */
  getPluginList: (params?: {
    tab?: string;
    search?: string;
    sort?: PluginStoreSort;
    limit?: number;
    offset?: number;
    order_seed?: string;
  }) => {
    const query = new URLSearchParams();
    if (params?.tab) query.set('tab', params.tab);
    if (params?.search) query.set('search', params.search);
    if (params?.sort && params.sort !== 'default') query.set('sort', params.sort);
    if (params?.limit !== undefined) query.set('limit', String(params.limit));
    if (params?.offset !== undefined) query.set('offset', String(params.offset));
    if (params?.order_seed) query.set('order_seed', params.order_seed);
    const queryStr = query.toString();
    return api.get<PluginStoreListResponse>(
      `/api/plugin-store/list${queryStr ? `?${queryStr}` : ''}`,
    );
  },

  getInstallPlan: (params: { plugin_id?: string; url?: string; branch?: string }) =>
    api.post<PluginInstallPlan>('/api/plugin-store/install-plan', {
      plugin_id: params.plugin_id || '',
      url: params.url || '',
      branch: params.branch || '',
    }),

  installBundle: (payload: InstallBundleRequest) =>
    api.postRaw<BundleInstallResult>('/api/plugin-store/install-bundle', {
      plugin_id: payload.plugin_id || '',
      url: payload.url || '',
      branch: payload.branch || '',
      mode: payload.mode || 'full',
      selected_recommendations: payload.selected_recommendations || [],
      approved_third_party_repos: payload.approved_third_party_repos || [],
    }),

  getDependents: (pluginId: string) =>
    api.get<PluginDependentsInfo>(
      `/api/plugin-store/dependents/${encodeURIComponent(pluginId)}?_t=${Date.now()}`,
    ),

  installPlugin: (pluginId: string, repoUrl?: string) =>
    api.post<{ status: number; msg: string }>(`/api/plugin-store/install/${pluginId}`, {
      repo_url: repoUrl || '',
    }),

  /**
   * 通过 git 仓库 URL 安装任意插件（不必在插件商店白名单内）。
   * 对应后端 `POST /api/plugin-store/install-url`，body: `{ url, branch? }`。
   * 后端会从 URL 末段推导插件目录名、git clone 后自动 reload。
   *
   * 注意：使用 `api.postRaw` 而非 `api.post`，因为该接口响应**没有** `data`
   * 顶层字段（响应就是 `{status, msg}`）。`api.post<T>` 会解包并只返回
   * `data.data`，会把后端的成功 `msg` 丢掉，导致前端无法展示。
   */
  installByUrl: (url: string, branch?: string) =>
    api.postRaw<unknown>('/api/plugin-store/install-url', {
      url,
      branch: branch || '',
    }),

  installByFile: (formData: FormData) =>
    api.postFormData<{
      plugin_name?: string;
      msg: string;
      installed_on_disk?: boolean;
      installed_dependencies?: string[];
      post_discovered_recommendations?: InstallPlanDepItem[];
      restart_recommended?: boolean;
    }>('/api/plugin-store/install-upload', formData),

  updatePlugin: (pluginId: string) =>
    api.post<{ status: number; msg: string }>(`/api/plugin-store/update/${pluginId}`),

  uninstallPlugin: (pluginId: string, force = false) =>
    api.deleteRaw<unknown>(
      `/api/plugin-store/uninstall/${encodeURIComponent(pluginId)}${force ? '?force=true' : ''}`,
    ),
};

// ===================
// GitHub APIs
// ===================

/** GitHub 连接状态（一个 core 绑定一个账号，can_star=false 表示授权缺 public_repo scope）。 */
export interface GitHubStatus {
  connected: boolean;
  login: string;
  avatar_url: string;
  can_star: boolean;
}

/** Device Flow 发起结果：device_code 只留后端，前端只拿用户验证码与跳转地址。 */
export interface GitHubDeviceStart {
  user_code: string;
  verification_uri: string;
  expires_in: number;
  interval: number;
}

/** 轮询状态机：pending/slow_down 继续轮询（slow_down 用新 interval），其余终止。 */
export interface GitHubDevicePoll {
  state: 'pending' | 'slow_down' | 'expired' | 'denied' | 'connected';
  interval?: number;
  login?: string;
  avatar_url?: string;
  can_star?: boolean;
}

export interface GitHubStarInfo {
  count: number | null;
  starred: boolean | null;
}

export interface GitHubStarsResponse {
  connected: boolean;
  /** key 为后端规范化后的 "owner/repo"（大小写保留原始输入） */
  stars: Record<string, GitHubStarInfo>;
}

export const githubApi = {
  getStatus: () => api.get<GitHubStatus>('/api/github/status'),

  startDevice: () => api.post<GitHubDeviceStart>('/api/github/device/start'),

  pollDevice: () => api.post<GitHubDevicePoll>('/api/github/device/poll'),

  /** 断开用 postRaw：响应没有 data 字段，msg 里带「请到 GitHub 设置撤销」提示。 */
  disconnect: () => api.postRaw<undefined>('/api/github/disconnect'),

  getStars: (repos: string[]) => api.post<GitHubStarsResponse>('/api/github/stars', { repos }),

  star: (repo: string) => {
    const [owner, name] = repo.split('/');
    return api.put<{ starred: boolean }>(
      `/api/github/star/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`,
    );
  },

  unstar: (repo: string) => {
    const [owner, name] = repo.split('/');
    return api.delete<{ starred: boolean }>(
      `/api/github/star/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`,
    );
  },
};

// ===================
// Persona Store APIs
// ===================

/** 人格市场条目。tags/alias 只是展示元数据；能否导入由仓库整包结构决定。 */
export interface StorePersona {
  id: string;
  name: string;
  description: string;
  link: string;
  branch: string;
  avatar: string;
  cover: string;
  type: string;
  content: string;
  info: string;
  installMsg: string;
  tags: string[];
  alias: string[];
  installed: boolean;
  /** 已导入的本地人格名（installed 时存在） */
  persona_name?: string | null;
  hasUpdate: boolean;
  status: 'installed' | 'not_installed';
}

export interface PersonaStoreCounts {
  all: number;
  installed: number;
  updates: number;
}

export interface PersonaStoreListResponse {
  personas: StorePersona[];
  count: number;
  total_count: number;
  counts: PersonaStoreCounts;
  limit: number | null;
  offset: number;
  has_more: boolean;
}

export interface PersonaStoreInstallResult {
  persona_name: string;
  created: boolean;
  pack_ids: string[];
  imported: number;
  linked: number;
}

export const personaStoreApi = {
  /** 人格市场列表（服务端按页签/搜索过滤并分页） */
  getPersonaList: (params?: {
    tab?: string;
    search?: string;
    limit?: number;
    offset?: number;
    check_updates?: boolean;
  }) => {
    const query = new URLSearchParams();
    if (params?.tab) query.set('tab', params.tab);
    if (params?.search) query.set('search', params.search);
    if (params?.limit !== undefined) query.set('limit', String(params.limit));
    if (params?.offset !== undefined) query.set('offset', String(params.offset));
    if (params?.check_updates) query.set('check_updates', '1');
    const queryStr = query.toString();
    return api.get<PersonaStoreListResponse>(
      `/api/persona-store/list${queryStr ? `?${queryStr}` : ''}`,
    );
  },

  /** 从市场白名单安装（后端按 id 解析 link + branch） */
  install: (personaId: string) =>
    api.post<PersonaStoreInstallResult>(
      `/api/persona-store/install/${encodeURIComponent(personaId)}`,
    ),

  /** 通过任意 git URL 导入人格整包仓库 */
  installByUrl: (url: string, branch?: string) =>
    api.post<PersonaStoreInstallResult>('/api/persona-store/install-url', {
      url,
      branch: branch || undefined,
    }),

  /** 同步远端更新：pull 后按整包结构重新导入 */
  update: (personaName: string) =>
    api.post<null>(`/api/persona-store/update/${encodeURIComponent(personaName)}`),

  /** 卸载：删除人格并清掉克隆仓库 */
  uninstall: (personaName: string) =>
    api.delete<null>(`/api/persona-store/uninstall/${encodeURIComponent(personaName)}`),
};

// ===================
// Meme Store APIs (CNB)
// ===================

export interface StoreMemePack {
  id: string;
  name: string;
  series: string;
  tags: string[];
  alias: string[];
  count: number;
  size_kb: number;
  repo: string;
  branch: string;
  commit: string;
  has_tags: boolean;
  cover_url: string;
  sheet_url: string;
  installed: boolean;
  local_pack_id: string | null;
  local_pack_name: string | null;
  bound_personas: string[];
  hasUpdate: boolean;
  status: 'installed' | 'not_installed';
}

export interface MemeStoreCounts {
  all: number;
  installed: number;
  updates: number;
}

export interface MemeStoreSeriesCount {
  name: string;
  count: number;
  cover_store_id?: string;
  cover_commit?: string;
}

export interface MemeStoreListResponse {
  packs: StoreMemePack[];
  series_list: MemeStoreSeriesCount[];
  count: number;
  total_count: number;
  counts: MemeStoreCounts;
  limit: number | null;
  offset: number;
  has_more: boolean;
  repo: string;
}

export interface MemeStoreTagItem {
  file: string;
  title: string;
  description: string;
  ocr_text: string;
  emotion_tags: string[];
  custom_tags: string[];
  usage_hint: string;
  image_url: string;
}

export interface MemeStorePackDetail {
  id: string;
  name: string;
  series: string;
  count: number;
  size_kb: number;
  repo: string;
  branch: string;
  commit: string;
  attribution: string;
  sheet_url: string;
  cover_url: string;
  items: MemeStoreTagItem[];
}

export interface MemeStoreInstallResult {
  store_id: string;
  pack_id: string;
  pack_name: string;
  imported: number;
  linked: number;
  reused: number;
  untagged: number;
  rejected: number;
  bound_personas: string[];
}

export interface MemeStoreUpdateResult {
  store_id: string;
  pack_id: string;
  pack_name: string;
  commit: string;
  added: number;
  removed: number;
  total: number;
}

export interface MemeStoreUninstallResult {
  store_id: string;
  pack_id: string;
  pack_name: string;
  deleted_memes: number;
  lost_personas: string[];
}

export interface MemePackPersonasResult {
  pack_id: string;
  pack_name: string;
  bound_personas: string[];
}

export const memeStoreApi = {
  /** 获取 CNB 表情包市场列表（支持页签 / 系列 / 搜索 / 分页 / 强刷） */
  getList: (params?: {
    tab?: string;
    series?: string;
    search?: string;
    limit?: number;
    offset?: number;
    refresh?: boolean;
    check_updates?: boolean;
  }) => {
    const query = new URLSearchParams();
    if (params?.tab) query.set('tab', params.tab);
    if (params?.series) query.set('series', params.series);
    if (params?.search) query.set('search', params.search);
    if (params?.limit !== undefined) query.set('limit', String(params.limit));
    if (params?.offset !== undefined) query.set('offset', String(params.offset));
    if (params?.refresh) query.set('refresh', '1');
    if (params?.check_updates) query.set('check_updates', '1');
    const queryStr = query.toString();
    return api.get<MemeStoreListResponse>(`/api/meme-store/list${queryStr ? `?${queryStr}` : ''}`);
  },

  /** 免克隆获取单个市场包的全部表情与预打标语义清单 */
  getDetail: (storeId: string) =>
    api.get<MemeStorePackDetail>(`/api/meme-store/detail/${encodeURIComponent(storeId)}`),

  /** 单分支安装市场表情包到本地（可同时指定初始挂载的人格列表） */
  install: (storeId: string, personaNames?: string[]) =>
    api.post<MemeStoreInstallResult>(
      `/api/meme-store/install/${encodeURIComponent(storeId)}`,
      personaNames && personaNames.length > 0 ? { persona_names: personaNames } : {},
    ),

  /** 通过自定义 Git URL 导入表情包 */
  installByUrl: (params: {
    url: string;
    branch?: string;
    pack_name?: string;
    persona_names?: string[];
  }) =>
    api.post<MemeStoreInstallResult>('/api/meme-store/install-url', {
      url: params.url,
      branch: params.branch || undefined,
      pack_name: params.pack_name || undefined,
      persona_names: params.persona_names ?? [],
    }),

  /** 增量同步市场表情包（保留人格挂载） */
  update: (storeId: string) =>
    api.post<MemeStoreUpdateResult>(`/api/meme-store/update/${encodeURIComponent(storeId)}`),

  /** 卸载市场表情包并清理仅属于该包的孤儿图 */
  uninstall: (storeId: string) =>
    api.delete<MemeStoreUninstallResult>(
      `/api/meme-store/uninstall/${encodeURIComponent(storeId)}`,
    ),

  /** 批量设置某个本地表情包要挂载的人格列表 */
  setPackPersonas: (packId: string, personaNames: string[]) =>
    api.put<MemePackPersonasResult>(
      `/api/meme-store/packs/${encodeURIComponent(packId)}/personas`,
      { persona_names: personaNames },
    ),

  // version 用包 commit 作缓存穿透参数：上游更新后 URL 变化，避免浏览器/blob 缓存吃到旧图
  getCoverUrl: (storeId: string, version?: string) =>
    `${getCustomApiHost()}/api/meme-store/asset/cover/${encodeURIComponent(storeId)}${version ? `?v=${encodeURIComponent(version)}` : ''}`,

  getSheetUrl: (storeId: string, version?: string) =>
    `${getCustomApiHost()}/api/meme-store/asset/sheet/${encodeURIComponent(storeId)}${version ? `?v=${encodeURIComponent(version)}` : ''}`,

  getItemUrl: (storeId: string, filename: string, version?: string) =>
    `${getCustomApiHost()}/api/meme-store/asset/item/${encodeURIComponent(storeId)}/${encodeURIComponent(filename)}${version ? `?v=${encodeURIComponent(version)}` : ''}`,
};

// ===================
// Logs APIs
// ===================

export const logsApi = {
  getLogs: (
    params: {
      date?: string;
      start_date?: string;
      end_date?: string;
      level?: string;
      source?: string;
      search?: string;
      page?: number;
      per_page?: number;
    } = {},
  ) => {
    const query = new URLSearchParams();
    if (params.date) query.set('date', params.date);
    if (params.start_date) query.set('start_date', params.start_date);
    if (params.end_date) query.set('end_date', params.end_date);
    if (params.level) query.set('level', params.level);
    if (params.source) query.set('source', params.source);
    if (params.search) query.set('search', params.search);
    if (params.page) query.set('page', String(params.page));
    if (params.per_page) query.set('per_page', String(params.per_page));

    return api.get<LogResponse>(`/api/logs?${query.toString()}`);
  },

  getSources: () => api.get<string[]>('/api/logs/sources'),

  getStats: (
    params: {
      date?: string;
      start_date?: string;
      end_date?: string;
      level?: string;
      source?: string;
      search?: string;
      per_page?: number;
    } = {},
  ) => {
    const query = new URLSearchParams();
    if (params.date) query.set('date', params.date);
    if (params.start_date) query.set('start_date', params.start_date);
    if (params.end_date) query.set('end_date', params.end_date);
    if (params.level) query.set('level', params.level);
    if (params.source) query.set('source', params.source);
    if (params.search) query.set('search', params.search);
    if (params.per_page) query.set('per_page', String(params.per_page));

    return api.get<{
      total: number;
      total_pages: number;
      per_page: number;
      info_count?: number;
      warn_count?: number;
      error_count?: number;
      debug_count?: number;
    }>(`/api/logs/stats?${query.toString()}`);
  },

  getAvailableDates: () => api.get<string[]>('/api/logs/available-dates'),

  getContext: (params: { log_id: number; date: string; before?: number; after?: number }) => {
    const query = new URLSearchParams();
    query.set('log_id', String(params.log_id));
    query.set('date', params.date);
    if (params.before !== undefined) query.set('before', String(params.before));
    if (params.after !== undefined) query.set('after', String(params.after));

    return api.get<LogContextResponse>(`/api/logs/context?${query.toString()}`);
  },

  getLevels: () => api.get<Array<{ label: string; value: string }>>('/api/logs/levels'),

  getErrorReports: (
    params: {
      page?: number;
      per_page?: number;
      search?: string;
      level?: string;
      date?: string;
      start_date?: string;
      end_date?: string;
    } = {},
  ) => {
    const query = new URLSearchParams();
    if (params.page) query.set('page', String(params.page));
    if (params.per_page) query.set('per_page', String(params.per_page));
    if (params.search) query.set('search', params.search);
    if (params.level) query.set('level', params.level);
    if (params.date) query.set('date', params.date);
    if (params.start_date) query.set('start_date', params.start_date);
    if (params.end_date) query.set('end_date', params.end_date);
    const qs = query.toString();
    return api.get<ErrorReportListPage>(
      qs ? `/api/logs/error-reports?${qs}` : '/api/logs/error-reports',
    );
  },

  getErrorReportDates: () => api.get<string[]>('/api/logs/error-reports/available-dates'),

  getErrorReport: (
    reportId: string,
    params: { date?: string; start_date?: string; end_date?: string } = {},
  ) => {
    const query = new URLSearchParams();
    if (params.date) query.set('date', params.date);
    if (params.start_date) query.set('start_date', params.start_date);
    if (params.end_date) query.set('end_date', params.end_date);
    const qs = query.toString();
    const path = `/api/logs/error-reports/${encodeURIComponent(reportId)}`;
    return api.get<ErrorReportDetail>(qs ? `${path}?${qs}` : path);
  },

  getStreamUrl: (token: string, level = 'all', resumeFrom?: string | null) => {
    const host = getCustomApiHost();
    const query = new URLSearchParams();
    query.set('token', token);
    query.set('level', level);
    if (resumeFrom) {
      query.set('last_event_id', resumeFrom);
    }
    const path = `/api/logs/stream?${query.toString()}`;
    return host ? `${host}${path}` : path;
  },
};

// ===================
// Trace Logs APIs
// ===================

export interface TraceLog {
  timestamp: string;
  level: string;
  event: string;
}

export interface TraceItem {
  trace_id: string;
  command: string;
  plugin?: string;
  user_id: string;
  group_id: string | null;
  start_time: number;
  duration_ms: number | null;
  log_count: number;
  error_count?: number;
  status: 'running' | 'completed';
}

export interface TraceDetail {
  trace_id: string;
  command: string;
  plugin?: string;
  user_id: string;
  group_id: string;
  bot_id: string;
  session_id: string;
  start_time: number;
  duration_ms: number | null;
  log_count: number;
  status: 'running' | 'completed';
  logs: TraceLog[];
}

export interface TraceListPage {
  rows: TraceItem[];
  count: number;
  page: number;
  per_page: number;
}

export const traceApi = {
  getTraces: (params: { date?: string; page?: number; per_page?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.date) query.set('date', params.date);
    if (params.page !== undefined) query.set('page', String(params.page));
    if (params.per_page !== undefined) query.set('per_page', String(params.per_page));
    return api.get<TraceListPage>(`/api/traces?${query.toString()}`);
  },

  getTraceDetail: (traceId: string, params: { date?: string } = {}) => {
    const query = new URLSearchParams();
    if (params.date) query.set('date', params.date);
    return api.get<TraceDetail>(`/api/traces/${encodeURIComponent(traceId)}?${query.toString()}`);
  },

  getDailyCounts: (days: number = 60) =>
    api.get<Array<{ date: string; count: number }>>(`/api/traces/daily_counts?days=${days}`),
};

export interface HttpTraceLog {
  timestamp: string;
  level: string;
  event: string;
  plugin: string;
}

export interface HttpTraceItem {
  trace_id: string;
  method: string;
  path: string;
  query_redacted: string;
  client_ip: string;
  user_id: string | null;
  user_name: string | null;
  start_time: number;
  duration_ms: number | null;
  log_count: number;
  error_count: number;
  status_code: number | null;
  status: 'running' | 'completed';
}

export interface HttpTraceDetail extends HttpTraceItem {
  client_request_id: string | null;
  content_length: number | null;
  response_content_type: string | null;
  response_preview: string | null;
  logs: HttpTraceLog[];
}

export interface HttpTraceListPage {
  rows: HttpTraceItem[];
  count: number;
  page: number;
  per_page: number;
}

export const httpTraceApi = {
  getTraces: (
    params: {
      date?: string;
      page?: number;
      per_page?: number;
      method?: string;
      path_prefix?: string;
      status_class?: string;
      user_id?: string;
      errors_only?: boolean;
    } = {},
  ) => {
    const query = new URLSearchParams();
    if (params.date) query.set('date', params.date);
    if (params.page !== undefined) query.set('page', String(params.page));
    if (params.per_page !== undefined) query.set('per_page', String(params.per_page));
    if (params.method) query.set('method', params.method);
    if (params.path_prefix) query.set('path_prefix', params.path_prefix);
    if (params.status_class) query.set('status_class', params.status_class);
    if (params.user_id) query.set('user_id', params.user_id);
    if (params.errors_only) query.set('errors_only', 'true');
    return api.get<HttpTraceListPage>(`/api/http-traces?${query.toString()}`);
  },
  getTraceDetail: (traceId: string, params: { date?: string } = {}) => {
    const query = new URLSearchParams();
    if (params.date) query.set('date', params.date);
    return api.get<HttpTraceDetail>(
      `/api/http-traces/${encodeURIComponent(traceId)}?${query.toString()}`,
    );
  },
  getDailyCounts: (days = 60) =>
    api.get<Array<{ date: string; count: number }>>(`/api/http-traces/daily_counts?days=${days}`),
};

// ===================
// Scheduler APIs
// ===================

export interface SchedulerJobsMeta {
  /** 命中搜索的任务总数 */
  total: number;
  /** 本页条数 */
  count: number;
  limit?: number | null;
  offset: number;
  has_more: boolean;
  /** 各状态任务数（对全量统计，不随搜索/翻页变化） */
  counts: { total: number; running: number; paused: number; error: number };
}

/** 任务列表响应：`data` 仍是数组，分页信息在信封的 meta 上 */
export interface SchedulerJobsPage extends ApiResponse<SchedulerJob[]> {
  meta?: SchedulerJobsMeta;
}

export const schedulerApi = {
  /** 任务列表（服务端搜索 + 分页；不传 limit 时后端返回全量） */
  getJobs: (params?: {
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<SchedulerJobsPage> => {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.limit !== undefined) query.set('limit', String(params.limit));
    if (params?.offset !== undefined) query.set('offset', String(params.offset));
    const queryStr = query.toString();
    // 用 getRaw 才能同时拿到 data 和 meta
    return api.getRaw<SchedulerJob[]>(`/api/scheduler/jobs${queryStr ? `?${queryStr}` : ''}`);
  },

  runJob: (jobId: string) =>
    api.post<{ status: number; msg: string }>(`/api/scheduler/jobs/${jobId}/run`),

  deleteJob: (jobId: string) =>
    api.delete<{ status: number; msg: string }>(`/api/scheduler/jobs/${jobId}`),

  pauseJob: (jobId: string) =>
    api.post<{ status: number; msg: string }>(`/api/scheduler/jobs/${jobId}/pause`),

  resumeJob: (jobId: string) =>
    api.post<{ status: number; msg: string }>(`/api/scheduler/jobs/${jobId}/resume`),
};

// ===================
// Backup APIs
// ===================

export type BackupFileTreeSort = 'hint' | 'size' | 'count';

export type BackupHintKind = 'user_data' | 'config' | 'regenerable';

export interface BackupHintInfo {
  kind: BackupHintKind;
  plugin: string;
  desc: string;
  default_selected: boolean;
}

export interface BackupHintEntry extends BackupHintInfo {
  path: string;
  exists: boolean;
  selected: boolean;
  size_bytes: number;
  file_count: number;
}

export interface FileTreeNode {
  id: string;
  name: string;
  type: 'file' | 'directory';
  path: string;
  size_bytes: number;
  file_count: number;
  has_children: boolean;
  hint?: BackupHintInfo | null;
  hint_count?: number;
}

export interface FileTreeListing {
  path: string;
  name: string;
  type: 'directory';
  size_bytes: number;
  file_count: number;
  child_total: number;
  offset: number;
  limit: number;
  truncated: boolean;
  omitted_count: number;
  sort: BackupFileTreeSort;
  children: FileTreeNode[];
}

export interface BackupManifestHint {
  path: string;
  plugin: string;
  kind: BackupHintKind;
}

export interface BackupManifest {
  format: string;
  format_version: number;
  created_at: string;
  core_version: string;
  platform: string;
  file_id: string;
  roots: string[];
  hints: BackupManifestHint[];
  file_count: number;
  total_bytes: number;
}

export interface RestoreEntryInput {
  path: string;
  size: number;
  is_dir: boolean;
  is_symlink: boolean;
  encrypted: boolean;
}

export interface RestoreConflictItem {
  path: string;
  backup_size: number;
  local_size: number;
}

export interface RestoreConflictRoot {
  root: string;
  count: number;
}

export interface RestoreRejectedItem {
  path: string;
  reason: string;
}

export interface RestorePreview {
  manifest: BackupManifest | null;
  warnings: string[];
  total_files: number;
  total_bytes: number;
  new_files: number;
  conflict_count: number;
  conflict_same_size: number;
  conflicts: RestoreConflictItem[];
  conflict_roots: RestoreConflictRoot[];
  rejected: RestoreRejectedItem[];
  rejected_count: number;
  type_conflicts: string[];
  type_conflict_count: number;
  pending_db: boolean;
  free_bytes: number;
  enough_space: boolean;
  digest: string;
  can_restore: boolean;
}

export type RestoreMode = 'overwrite' | 'skip';

export interface RestoreResult {
  written: number;
  overwritten: number;
  skipped: number;
  pending_db: boolean;
  pre_restore_file: string | null;
}

export interface BackupUploadInit {
  upload_id: string;
  chunk_size: number;
}

export interface BackupUploadChunkResult {
  received: number;
}

export interface BackupUploadComplete {
  file_id: string;
}

export const backupApi = {
  getFiles: () => api.get<BackupFile[]>('/api/backup/files'),

  createBackup: () => api.post<{ status: number; msg: string }>('/api/backup/create'),

  deleteFile: (fileId: string) =>
    api.delete<{ status: number; msg: string }>(`/api/backup/${fileId}`),

  getConfig: () =>
    api.get<
      Record<
        string,
        {
          type: string;
          title?: string;
          desc?: string;
          data: unknown;
          options?: string[];
        }
      >
    >('/api/backup/config'),

  setConfig: (config: {
    backup_time?: string;
    backup_dir?: string[];
    backup_dir_added?: string[];
    backup_dir_removed?: string[];
    backup_method?: string[];
    webdav_url?: string;
    webdav_username?: string;
    webdav_password?: string;
  }) => api.post<{ backup_dir?: string[] } | undefined>('/api/backup/config', config),

  getFileTree: (
    opts: { path?: string; sort?: BackupFileTreeSort; offset?: number; limit?: number } = {},
  ) => {
    const params = new URLSearchParams();
    if (opts.path) params.set('path', opts.path);
    if (opts.sort) params.set('sort', opts.sort);
    if (opts.offset != null && opts.offset > 0) params.set('offset', String(opts.offset));
    if (opts.limit != null) params.set('limit', String(opts.limit));
    const qs = params.toString();
    return api.get<FileTreeListing>(qs ? `/api/backup/file-tree?${qs}` : '/api/backup/file-tree');
  },

  getHints: () => api.get<BackupHintEntry[]>('/api/backup/hints'),

  downloadFile: (fileId: string): Promise<Blob> =>
    api.downloadBlob(`/api/backup/download?file_id=${encodeURIComponent(fileId)}`),

  previewRestore: (fileId: string) =>
    api.post<RestorePreview>('/api/backup/restore/preview', { file_id: fileId }),

  previewRestoreEntries: (entries: RestoreEntryInput[], manifest: unknown | null) =>
    api.post<RestorePreview>('/api/backup/restore/preview-entries', { entries, manifest }),

  initUpload: (fileName: string, size: number) =>
    api.post<BackupUploadInit>('/api/backup/upload/init', { file_name: fileName, size }),

  uploadChunk: (uploadId: string, offset: number, data: Blob, signal?: AbortSignal) =>
    api.putRawBytes<BackupUploadChunkResult>(
      `/api/backup/upload/${encodeURIComponent(uploadId)}?offset=${offset}`,
      data,
      signal,
    ),

  completeUpload: (uploadId: string) =>
    api.post<BackupUploadComplete>(`/api/backup/upload/${encodeURIComponent(uploadId)}/complete`),

  applyRestore: (fileId: string, mode: RestoreMode, digest: string) =>
    api.post<RestoreResult>('/api/backup/restore/apply', { file_id: fileId, mode, digest }),
};

// ===================
// Database APIs
// ===================

export interface CsvImportResult {
  mode: 'merge' | 'replace';
  inserted: number;
  updated: number;
  deleted: number;
  rows: number;
}

export const databaseApi = {
  getTables: () => api.get<DatabaseTable[]>('/api/database/tables'),

  getPlugins: () => api.get<PluginDatabaseInfo[]>('/api/database/plugins'),

  getPluginTables: (pluginId: string) =>
    api.get<PluginDatabaseInfo>(`/api/database/${pluginId}/tables`),

  getTableMetadata: (tableName: string) =>
    api.get<DatabaseTableInfo>(`/api/database/table/${tableName}`),

  getTableData: (
    tableName: string,
    page: number = 1,
    perPage: number = 20,
    search?: string,
    searchColumns?: string[],
    filterColumns?: string[],
    filterValues?: string[],
  ) => {
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('per_page', String(perPage));

    if (search) {
      params.set('search', search);
    }
    if (searchColumns && searchColumns.length > 0) {
      params.set('search_columns', searchColumns.join(','));
    }
    if (filterColumns && filterColumns.length > 0) {
      params.set('filter_columns', filterColumns.join(','));
    }
    if (filterValues && filterValues.length > 0) {
      params.set('filter_values', filterValues.join(','));
    }

    return api.get<PaginatedData>(`/api/database/table/${tableName}/data?${params.toString()}`);
  },

  exportCsv: (
    tableName: string,
    search?: string,
    filterColumns?: string[],
    filterValues?: string[],
  ) => {
    const params = new URLSearchParams();
    if (search) {
      params.set('search', search);
    }
    if (filterColumns && filterColumns.length > 0) {
      params.set('filter_columns', filterColumns.join(','));
    }
    if (filterValues && filterValues.length > 0) {
      params.set('filter_values', filterValues.join(','));
    }
    const qs = params.toString();
    const path = `/api/database/table/${tableName}/export.csv`;
    return api.downloadBlob(qs ? `${path}?${qs}` : path);
  },

  importCsv: (tableName: string, file: File, mode: 'merge' | 'replace') => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('mode', mode);
    formData.append('confirm_table', tableName);
    return api.postFormData<CsvImportResult>(
      `/api/database/table/${encodeURIComponent(tableName)}/import.csv`,
      formData,
    );
  },

  createRecord: (tableName: string, data: Record<string, unknown>) =>
    api.post<Record<string, unknown>>(`/api/database/table/${tableName}/data`, data),

  updateRecord: (tableName: string, recordId: string | number, data: Record<string, unknown>) =>
    api.put<Record<string, unknown>>(`/api/database/table/${tableName}/data/${recordId}`, data),

  deleteRecord: (tableName: string, recordId: string | number) =>
    api.delete<void>(`/api/database/table/${tableName}/data/${recordId}`),
};

// ===================
// Auth APIs
// ===================

/**
 * 发送认证请求的统一入口。
 *
 * 行为（对齐后端 §1「加密是强制的、无开关、无明文兼容」）：
 *  1. 取服务端公钥（5 分钟内复用缓存）。
 *  2. 用 X25519 ECDH + HKDF-SHA256 派生 AES 密钥，加密 payload。
 *  3. POST 加密信封到 `endpoint`。
 *  4. **任何**失败（业务拒绝 / 公钥轮换撞空窗 / 时钟漂移 / 网络）：
 *     清缓存 + 强制重拉公钥 + 重新加密 + 重试**一次**。
 *  5. 重试仍失败时**抛出错误**，把后端返回的真实 `msg`（如「注册码错误」、
 *     「请校准系统时间」等）原样透传到 UI。
 *
 *  ⚠️ **绝不**回退到明文：后端已强制不接受任何明文认证报文；前端
 *     若再发一次明文既浪费一次限流配额、又会让 DevTools 里出现
 *     「明文 = 没加密」的误导观感。
 *
 *  `authEncryptionSupported` 仅作为「上一次加密是否成功」的诊断标记保留
 *  （成功置 `true`，失败置 `false`），不再用作是否走明文的判据。
 */
async function postAuthRequest<T>(endpoint: string, payload: Record<string, unknown>): Promise<T> {
  // 第一次尝试：使用（可能缓存的）公钥
  let firstReason: string;
  try {
    const { key } = await fetchAuthPubkey(getCustomApiHost());
    const encPayload: EncryptedPayload = encryptAuthPayload(payload, key);
    const result = await api.post<T>(endpoint, encPayload as unknown as Record<string, unknown>);
    authEncryptionSupported = true;
    return result;
  } catch (err) {
    firstReason = err instanceof Error ? err.message : String(err);
  }

  // 重试一次：清缓存 + 强制重拉公钥 + 重新加密
  // 用以应对后端密钥轮换撞空窗、公钥陈旧等情况。
  try {
    const { key } = await fetchAuthPubkey(getCustomApiHost(), true);
    const encPayload: EncryptedPayload = encryptAuthPayload(payload, key);
    const result = await api.post<T>(endpoint, encPayload as unknown as Record<string, unknown>);
    authEncryptionSupported = true;
    return result;
  } catch (retryErr) {
    const retryReason = retryErr instanceof Error ? retryErr.message : String(retryErr);
    authEncryptionSupported = false;
    // eslint-disable-next-line no-console
    console.warn(
      `[authCrypto] Encrypted auth request to ${endpoint} failed ` +
        `(first: ${firstReason}; retry: ${retryReason}); ` +
        `not falling back to plaintext because backend mandates encryption.`,
    );
    // 抛出最后一次的错误，保持错误信息透明（业务拒绝的 msg / 时钟漂移提示等）
    throw retryErr instanceof Error ? retryErr : new Error(retryReason);
  }
}

export const authApi = {
  login: (email: string, password: string) =>
    postAuthRequest<{ user: User; token: string }>('/api/auth/login', {
      email,
      password,
    }),

  register: (
    name: string,
    email: string,
    password: string,
    registerCode: string = '',
    isAdmin: boolean = false,
  ) =>
    postAuthRequest<{
      user: User;
      token: string;
      status: number;
      msg: string;
    }>('/api/auth/register', {
      name,
      email,
      password,
      register_code: registerCode,
      is_admin: isAdmin,
    }),

  logout: () => api.post<void>('/api/auth/logout'),

  getCurrentUser: () => api.get<User>('/api/auth/me'),

  // 检查是否已存在管理员账�?
  checkAdminExists: () => api.get<{ is_admin_exist: boolean }>('/api/auth/admin/exists'),

  uploadAvatar: async (file: File) => {
    const formData = new FormData();
    formData.append('avatar', file);

    const token = getAuthToken();
    const response = await fetch(`${getCustomApiHost()}/api/auth/avatar`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
      credentials: 'include',
    });

    // Handle 401 Unauthorized - redirect to login（demo 不整页跳，见 handleUnauthorized）
    if (response.status === 401) {
      handleUnauthorized();
    }

    const data: ApiResponse<{ avatar: string }> = await response.json();
    if (data.status !== 0) {
      throw new Error(data.msg || 'Upload failed');
    }
    return data.data;
  },

  updateName: (name: string) => api.post<{ name: string }>('/api/auth/name', { name }),

  updatePassword: (oldPassword: string, newPassword: string) =>
    postAuthRequest<void>('/api/auth/password', {
      old_password: oldPassword,
      new_password: newPassword,
    }),
};

/**
 * 暴露给 UI 层的诊断能力。
 * 返回当前后端是否支持加密认证（探测一次并缓存结果）。
 */
export async function probeBackendAuthEncryption(): Promise<boolean> {
  if (authEncryptionSupported !== null) return authEncryptionSupported;
  authEncryptionSupported = await probeAuthEncryption(getCustomApiHost());
  return authEncryptionSupported;
}

// ===================
// Assets APIs
// ===================

export const assetsApi = {
  upload: async (file: File, uploadTo?: string, targetFilename?: string) => {
    // Convert file to base64 to avoid python-multipart dependency on backend
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

    return api.post<{ path: string; url: string }>('/api/assets/upload', {
      image: base64,
      filename: file.name,
      upload_to: uploadTo,
      target_filename: targetFilename,
    });
  },

  delete: async (path: string) => {
    return api.delete<{ status: number; msg: string }>(
      `/api/assets/delete?path=${encodeURIComponent(path)}`,
    );
  },

  getPreviewUrl: (path: string) => {
    if (!path) return '';
    if (path.startsWith('http') || path.startsWith('data:')) return path;

    try {
      // 使用更健壮的 Base64 编码方式处理中文路径
      const bytes = new TextEncoder().encode(path);
      const binString = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
      const encodedPath = btoa(binString);

      const token = getAuthToken();
      // 添加时间戳参数防止浏览器缓存，确保新上传图片能立即显�?
      const timestamp = Date.now();
      const baseUrl = `${getCustomApiHost()}/api/assets/preview?path=${encodedPath}&t=${timestamp}`;
      return token ? `${baseUrl}&token=${token}` : baseUrl;
    } catch (e) {
      console.error('Failed to encode path:', e);
      return '';
    }
  },
};

// ===================
// System APIs
// ===================

export const systemApi = {
  getInfo: () => api.get<SystemInfo>('/api/system/info'),

  restartCore: () => api.post<{ status: number; msg: string }>('/api/system/restart'),

  stopCore: () => api.post<{ status: number; msg: string }>('/api/system/stop'),

  resumeCore: () => api.post<{ status: number; msg: string }>('/api/system/resume'),
};

// ===================
// Remote Command APIs
// ===================

export interface RemoteCommandResponse {
  output: string;
  error?: string;
}

export const remoteCommandApi = {
  execute: (command: string) => api.post<RemoteCommandResponse>('/api/remoteCommand', { command }),
};

// ===================
// Theme APIs
// ===================

export interface ThemeConfig {
  mode: 'light' | 'dark';
  style: 'solid' | 'glassmorphism' | 'luminous' | 'liquid';
  color: string;
  icon_color: 'white' | 'black' | 'colored';
  background_image: string | null;
  blur_intensity: number;
  /** Wallpaper blur in px (0–40). 0 keeps the background sharp. Independent of blur_intensity. */
  background_blur?: number;
  theme_preset: 'default' | 'shadcn' | 'custom';
  language: 'zh-CN' | 'en-US' | 'ja-JP';
  /** Card opacity percentage (0-100). Applies to both solid and glassmorphism styles. */
  card_opacity?: number;
  /**
   * Sidebar layout:
   * - `floating`: card-like floating sidebar with outer padding/gap
   * - `docked`: classic edge-flush split pane (glass panel)
   * - `line`: no card chrome; only a vertical divider from main content
   */
  sidebar_layout?: 'floating' | 'docked' | 'line';
  /** Global corner radius in px (CSS `--radius`). 0 = square, 24 ≈ default. */
  border_radius?: number;
  /** UI font scale percentage (html font-size). 100 = browser default. */
  ui_scale?: number;
  /** Shadow intensity percentage (0-200 → CSS --shadow-strength 0-2). 100 = default. */
  shadow_intensity?: number;
  /** Whether the sidebar should start collapsed (icon mode). */
  sidebar_default_collapsed?: boolean;
}

export interface ThemeConfigResponse {
  status: number;
  msg: string;
  data: ThemeConfig;
}

// ---- Theme presets (saved named theme configs) ----

export interface ThemePresetItem {
  name: string;
  filename: string;
  size_bytes: number;
  /** Last modified time as a unix timestamp (seconds). */
  mtime: number;
  /** Whether this preset matches the currently active theme config. */
  is_active: boolean;
  /** Whether the preset JSON could be parsed; invalid presets are still listed. */
  valid: boolean;
  /**
   * The preset's stored theme config. Optional: the list endpoint may omit it.
   * When present, the frontend renders a real background/theme preview; when
   * absent it falls back to a neutral placeholder.
   */
  config?: ThemeConfig;
}

export interface ThemePresetsData {
  /** Absolute path of the presets directory (for debugging panels). */
  path: string;
  /** 当前页预设 */
  presets: ThemePresetItem[];
  /** 全部预设名：分页时也要拿全，用于「同名已存在」判定 */
  names?: string[];
  /** 预设总数（不是本页条数） */
  count?: number;
  total?: number;
  /** 后端分页上限；null = 不分页（返回全量） */
  limit?: number | null;
  offset?: number;
  has_more?: boolean;
}

export interface SavePresetPayload {
  name: string;
  /** Overwrite an existing preset with the same name. Defaults to false. */
  overwrite?: boolean;
  /** Config to persist; omit to snapshot the current active theme config. */
  config?: ThemeConfig;
}

export interface SavePresetResult {
  name: string;
  filename: string;
}

export interface ApplyPresetResult {
  name: string;
  config: ThemeConfig;
}

export const themeApi = {
  getConfig: () => api.getRaw<ThemeConfig>('/api/theme/config'),

  saveConfig: (config: ThemeConfig) =>
    api.post<{ status: number; msg: string }>('/api/theme/config', config),

  // 主题预设：列表（公开）/ 保存 / 应用 / 删除
  getPresets: (params?: { limit?: number; offset?: number }) => {
    const query = new URLSearchParams();
    if (params?.limit !== undefined) query.set('limit', String(params.limit));
    if (params?.offset !== undefined) query.set('offset', String(params.offset));
    const queryStr = query.toString();
    return api.getRaw<ThemePresetsData>(`/api/theme/presets${queryStr ? `?${queryStr}` : ''}`);
  },

  // 用 postRaw 取回原始 {status,msg,data}，以便区分「同名需覆盖」(status=1) 等非异常分支
  savePreset: (payload: SavePresetPayload) =>
    api.postRaw<SavePresetResult>('/api/theme/presets/save', payload),

  applyPreset: (name: string) => api.post<ApplyPresetResult>('/api/theme/presets/apply', { name }),

  deletePreset: (name: string) =>
    api.delete<{ name: string }>(`/api/theme/presets/${encodeURIComponent(name)}`),
};

// ===================
// Persona APIs
// ===================

/** git 导入人格的来源信息（人格目录里的 persona_store.json 标记） */
export interface PersonaSourceInfo {
  repo_url: string;
  repo_name: string;
  branch: string;
  commit: string;
}

export interface PersonaListItem {
  name: string;
  has_avatar: boolean;
  has_image: boolean;
  has_audio: boolean;
  /** 默认人格「早柚」。人格卡正文每次启动从程序写回。 */
  builtin?: boolean;
  /** 从人格市场 git 仓库导入：内容只读，仅启用范围可改，可复制副本后编辑。 */
  managed?: boolean;
  source?: PersonaSourceInfo;
}

export interface PersonaInfo {
  name: string;
  content: string;
  metadata?: {
    name: string;
    has_avatar: boolean;
    has_image: boolean;
    has_audio: boolean;
  };
}

export interface PersonaCreateRequest {
  name: string;
  query: string;
}

export interface PersonaCreateResponse {
  name: string;
  content: string;
}

export interface PersonaAddRequest {
  name: string;
  content: string;
}

export interface PersonaAddResponse {
  name: string;
  content: string;
}

export interface PersonaAvatarResponse {
  path: string;
}

export interface PersonaImageResponse {
  path: string;
}

export interface PersonaAudioResponse {
  path: string;
}

export interface PersonaFrameworkConfig {
  id: string;
  name: string;
  full_name: string;
  config: {
    enable_persona: {
      value: string[];
      default: string[];
      type: string;
      title: string;
      desc: string;
      options: string[];
    };
    persona_for_session: {
      value: Record<string, string[]>;
      default: Record<string, string[]>;
      type: string;
      title: string;
      desc: string;
    };
  };
}

// 角色配置相关类型
export type ChannelScope = 'off' | 'specific' | 'all';
export type PersonaScope = 'disabled' | 'global' | 'specific' | 'global_group' | 'global_private';
export type AIMode = '提及应答' | '定时巡检' | '命令补充' | '自主行动';
export type AutonomyCareZone = 'familiar' | 'close';
/** 自主行动闲时关注点：先看人 / 先查群话题 / 均衡 / 随性。 */
export type CuriosityFocus = 'balanced' | 'people' | 'analytical' | 'whimsical';

export interface SpeechTierSpec {
  floor: number;
  bubbles: number;
  soft: number;
  segment_hint: string;
}

export interface SpeechShapeSpec {
  chat_style_min: number;
  chat_style_max: number;
  soft_default: number;
  len_min: number;
  len_max: number;
  tiers: SpeechTierSpec[];
}

export interface PersonaConfig {
  ai_mode: AIMode[];
  scope: PersonaScope;
  group_scope?: ChannelScope;
  private_scope?: ChannelScope;
  target_groups: string[];
  target_users?: string[];
  inspect_interval?: number; // 定时巡检间隔（分钟）�?, 10, 15, 30, 60
  keywords?: string[]; // 触发关键词列表（用于提及应答模式�?
  aside_image_probability?: number;
  aside_text_probability?: number;
  aside_mixed_probability?: number;
  aside_allow_tools?: boolean;
  active_hours?: string[];
  timezone?: string;
  autonomy_interval_minutes?: number;
  autonomy_care_min_zone?: AutonomyCareZone;
  /** 启用工具（按插件）：`*` 全开；`!插件名` 排除；只列具体名则仅这些进检索池 */
  enabled_tools?: string[];
  tool_names?: string[]; // 显式工具白名单（常驻直装，不经向量检索）
  /** `*` 全开；`!node_id` 排除。缺省按全开。 */
  capability_agents?: string[];
  /** 该人格使用的系统提示词组。缺省为「默认」。 */
  prompt_group?: string;
  /** 打开后系统提示写入表情协议。缺省为开。 */
  allow_meme_reply?: boolean;
  /** 表情发送频率（0-100）。0为禁用，默认50。 */
  meme_frequency?: number;
  /** 表情发送冷却（秒）。0为跟随频率档位自适应。 */
  meme_send_cooldown_sec?: number;
  /** 0 到 100。决定气泡条数，以及仍等于模板默认的字数。 */
  chat_style?: number;
  /** 等于模板默认时跟随说话强度。 */
  speech_len_soft?: number;
  speech_shape?: SpeechShapeSpec;
  /** 0-100，越高越想主动找人搭话。 */
  social_initiative?: number;
  /** 0-100，越高连续互动越不容易倦。 */
  energy_endurance?: number;
  /** 自主行动先看人还是先查群聊话题。 */
  curiosity_focus?: CuriosityFocus;
  /** 1-3，自主行动同一话题最多跟进几轮。 */
  arc_persistence?: number;
}

export interface PersonaConfigResponse {
  status: number;
  msg: string;
  data: PersonaConfig | null;
}

export interface PersonaConfigUpdateRequest {
  ai_mode?: AIMode[];
  scope?: PersonaScope;
  group_scope?: ChannelScope;
  private_scope?: ChannelScope;
  target_groups?: string[];
  target_users?: string[];
  takeover_conflicts?: boolean;
  inspect_interval?: number;
  keywords?: string[];
  aside_image_probability?: number;
  aside_text_probability?: number;
  aside_mixed_probability?: number;
  aside_allow_tools?: boolean;
  active_hours?: string[];
  timezone?: string;
  autonomy_interval_minutes?: number;
  autonomy_care_min_zone?: AutonomyCareZone;
  enabled_tools?: string[];
  tool_names?: string[];
  capability_agents?: string[];
  prompt_group?: string;
  allow_meme_reply?: boolean;
  meme_frequency?: number;
  meme_send_cooldown_sec?: number;
  chat_style?: number;
  speech_len_soft?: number;
  social_initiative?: number;
  energy_endurance?: number;
  curiosity_focus?: CuriosityFocus;
  arc_persistence?: number;
}

export interface PersonaConfigUpdateResponse {
  status: number;
  msg: string;
  data: PersonaConfig;
}

// ===================
// 人格工具装配目录
// ===================

/** 目录里的单个工具。`always_mounted` = 常驻直装，不经向量检索。 */
export interface PersonaToolCatalogItem {
  name: string;
  description: string;
  category: string;
  capability_domain: string;
  always_mounted: boolean;
}

export interface PersonaToolCatalogPlugin {
  name: string;
  tool_count: number;
  always_mounted: string[];
}

export interface PersonaToolCatalog {
  plugins: PersonaToolCatalogPlugin[];
  tools: Record<string, PersonaToolCatalogItem[]>;
  known_plugins: string[];
  capability_domains: string[];
}

export interface AllPersonaConfigsResponse {
  status: number;
  msg: string;
  data: Record<string, PersonaConfig>;
}

export interface GlobalPersonaResponse {
  status: number;
  msg: string;
  data: string | null;
}

export interface PromptGroupSummary {
  name: string;
  builtin: boolean;
  field_count: number;
}

export interface PromptField {
  key: string;
  section: string;
  title: string;
  description: string;
  placeholders: string[];
  text: string;
  /** 从「以严格 JSON 格式输出」起的固定尾句。正文下面只读展示。 */
  frozen_suffix?: string;
}

export interface PromptGroupDetail {
  name: string;
  builtin: boolean;
  fields: PromptField[];
}

export interface PersonaPlaceholderPreview {
  name: string;
  prompt_group: string;
  values: Record<string, string>;
  soft_follows: boolean;
}

export interface PlaceholderPreviewData {
  personas: PersonaPlaceholderPreview[];
  shared: Record<string, string>;
}

export const promptGroupApi = {
  list: () => api.get<PromptGroupSummary[]>('/api/prompt-groups'),
  get: (name: string) =>
    api.get<PromptGroupDetail>(`/api/prompt-groups/${encodeURIComponent(name)}`),
  save: (name: string, prompts: Record<string, string>) =>
    api.put<PromptGroupDetail>(`/api/prompt-groups/${encodeURIComponent(name)}`, { prompts }),
  create: (name: string, copyFrom?: string) =>
    api.post<PromptGroupDetail>('/api/prompt-groups', {
      name,
      ...(copyFrom ? { copy_from: copyFrom } : {}),
    }),
  copy: (name: string, newName: string) =>
    api.post<PromptGroupDetail>(`/api/prompt-groups/${encodeURIComponent(name)}/copy`, {
      name: newName,
    }),
  remove: (name: string) =>
    api.delete<{ name?: string }>(`/api/prompt-groups/${encodeURIComponent(name)}`),
};

// 人格重置 / 备份 / 还原 API
export type PersonaResetItemKey =
  | 'journal'
  | 'self_memory'
  | 'relationship'
  | 'persona_state'
  | 'session_history'
  | 'scheduled_tasks'
  | 'global_group'
  | 'global_user'
  | 'user_preferences';

export type PersonaResetItemGroup = 'persona' | 'global';
export type PersonaResetUnit = 'rows' | 'files' | 'sessions' | 'tasks' | 'keys';

export interface PersonaResetItemPreview {
  key: PersonaResetItemKey;
  group: PersonaResetItemGroup;
  default_checked: boolean;
  count: number;
  unit: PersonaResetUnit;
  backup_supported: boolean;
  backup_seconds: number;
  backup_bytes: number;
}

export interface PersonaResetPreview {
  persona: string;
  items: PersonaResetItemPreview[];
  other_personas: string[];
  legacy_self_key: boolean;
  active_job: PersonaJobView | null;
}

export type PersonaJobKind = 'reset' | 'restore';
export type PersonaJobStatus = 'running' | 'done' | 'failed' | 'resumable';
export type PersonaJobStepStatus = 'pending' | 'running' | 'done' | 'skipped' | 'failed';
export type PersonaJobStepKey =
  | 'prepare'
  | 'backup'
  | 'memory'
  | 'user_preferences'
  | 'journal'
  | 'relationship'
  | 'persona_state'
  | 'scheduled_tasks'
  | 'clear'
  | 'import'
  | 'files'
  | 'vectors'
  | 'finish';

export interface PersonaJobStep {
  key: PersonaJobStepKey;
  status: PersonaJobStepStatus;
  done: number;
  total: number;
}

export interface PersonaJobView {
  job_id: string;
  kind: PersonaJobKind;
  persona: string;
  status: PersonaJobStatus;
  steps: PersonaJobStep[];
  eta_seconds: number;
  error: string;
  backup_file: string;
  counts: Record<string, number>;
  started_at: number;
  finished_at: number;
}

export interface PersonaBackupInfo {
  file: string;
  created_at: number;
  items: PersonaResetItemKey[];
  counts: Record<string, number>;
  size_bytes: number;
  embedding_model: string;
}

export interface PersonaRestorePreview {
  file: string;
  items: PersonaResetItemKey[];
  overwrite_counts: Record<string, number>;
  import_counts: Record<string, number>;
  vector_texts: number;
  vector_eta_seconds: number;
  throughput_per_sec: number;
  embedding_model: string;
  active_job: PersonaJobView | null;
}

const personaResetBase = (name: string) => `/api/persona/${encodeURIComponent(name)}`;
const personaBackupPath = (name: string, file: string) =>
  `${personaResetBase(name)}/backups/${encodeURIComponent(file)}`;

export const personaResetApi = {
  getResetPreview: (name: string) =>
    api.get<PersonaResetPreview>(`${personaResetBase(name)}/reset/preview`),

  startReset: (
    name: string,
    body: {
      items: PersonaResetItemKey[];
      confirm_name: string;
      backup: boolean;
      confirm_global: boolean;
    },
  ) => api.post<{ job_id: string }>(`${personaResetBase(name)}/reset`, body),

  getActiveJob: (name: string) =>
    api.get<PersonaJobView | null>(`${personaResetBase(name)}/reset/active`),

  getJob: (jobId: string) =>
    api.get<PersonaJobView>(`/api/persona-reset/jobs/${encodeURIComponent(jobId)}`),

  resumeJob: (jobId: string) =>
    api.post<{ job_id: string }>(`/api/persona-reset/jobs/${encodeURIComponent(jobId)}/resume`),

  listBackups: (name: string) => api.get<PersonaBackupInfo[]>(`${personaResetBase(name)}/backups`),

  downloadBackup: (name: string, file: string): Promise<Blob> =>
    api.downloadBlob(`${personaBackupPath(name, file)}/download`),

  deleteBackup: (name: string, file: string) => api.delete<null>(personaBackupPath(name, file)),

  getRestorePreview: (name: string, file: string) =>
    api.get<PersonaRestorePreview>(`${personaBackupPath(name, file)}/restore/preview`),

  startRestore: (
    name: string,
    file: string,
    body: { items: PersonaResetItemKey[]; confirm_name: string },
  ) => api.post<{ job_id: string }>(`${personaBackupPath(name, file)}/restore`, body),
};

export const personaApi = {
  /** Heartbeat 巡检运行态（每 persona job 是否注册） */
  getHeartbeatStatus: () =>
    api.get<{
      inspector_running: boolean;
      items: Array<{
        persona_name: string;
        enabled: boolean;
        inspect_interval: number | null;
        job_registered: boolean;
        job_id: string | null;
      }>;
      count: number;
    }>('/api/persona/heartbeat/status'),

  // 获取角色列表
  getPersonaList: () => api.get<PersonaListItem[]>('/api/persona/list'),

  // 获取角色详情
  getPersona: (personaName: string) =>
    api.get<PersonaInfo>(`/api/persona/${encodeURIComponent(personaName)}`),

  // 创建新角�?
  createPersona: (data: PersonaCreateRequest) =>
    api.post<PersonaCreateResponse>('/api/persona/create', data),

  // 直接添加角色
  addPersona: (data: PersonaAddRequest) => api.post<PersonaAddResponse>('/api/persona/add', data),

  copyPersona: (personaName: string) =>
    api.post<{ name: string; source: string }>(
      `/api/persona/${encodeURIComponent(personaName)}/copy`,
    ),

  // 删除角色
  deletePersona: (personaName: string) =>
    api.delete<{ status: number; msg: string }>(`/api/persona/${encodeURIComponent(personaName)}`),

  // 上传角色头像
  uploadAvatar: (personaName: string, imageData: string) =>
    api.post<PersonaAvatarResponse>(`/api/persona/${encodeURIComponent(personaName)}/avatar`, {
      image: imageData,
    }),

  // 上传角色立绘
  uploadImage: (personaName: string, imageData: string) =>
    api.post<PersonaImageResponse>(`/api/persona/${encodeURIComponent(personaName)}/image`, {
      image: imageData,
    }),

  // 上传角色音频
  uploadAudio: (personaName: string, audioData: string, format: string = 'mp3') =>
    api.post<PersonaAudioResponse>(`/api/persona/${encodeURIComponent(personaName)}/audio`, {
      audio: audioData,
      format,
    }),

  // 获取角色头像URL
  getAvatarUrl: (personaName: string, timestamp?: number) => {
    const token = getAuthToken();
    const baseUrl = `${getCustomApiHost()}/api/persona/${encodeURIComponent(personaName)}/avatar`;
    const params = new URLSearchParams();
    if (token) params.set('token', token);
    if (timestamp) params.set('t', String(timestamp));
    return params.toString() ? `${baseUrl}?${params.toString()}` : baseUrl;
  },

  // 获取角色立绘URL
  getImageUrl: (personaName: string, timestamp?: number) => {
    const token = getAuthToken();
    const baseUrl = `${getCustomApiHost()}/api/persona/${encodeURIComponent(personaName)}/image`;
    const params = new URLSearchParams();
    if (token) params.set('token', token);
    if (timestamp) params.set('t', String(timestamp));
    return params.toString() ? `${baseUrl}?${params.toString()}` : baseUrl;
  },

  // 获取角色音频URL
  getAudioUrl: (personaName: string, timestamp?: number) => {
    const token = getAuthToken();
    const baseUrl = `${getCustomApiHost()}/api/persona/${encodeURIComponent(personaName)}/audio`;
    const params = new URLSearchParams();
    if (token) params.set('token', token);
    if (timestamp) params.set('t', String(timestamp));
    return params.toString() ? `${baseUrl}?${params.toString()}` : baseUrl;
  },

  // 支持的音频格�?
  supportedAudioFormats: ['mp3', 'ogg', 'wav', 'm4a', 'flac'],

  // 获取音频格式优先�?
  getAudioFormatPriority: () => ['mp3', 'ogg', 'wav', 'm4a', 'flac'],

  // 获取人格框架配置
  getFrameworkConfig: () =>
    api.get<PersonaFrameworkConfig>(
      '/api/framework-config/GsCore%20AI%20%E4%BA%BA%E8%AE%BE%E9%85%8D%E7%BD%AE',
    ),

  // 获取角色配置
  getPersonaConfig: (personaName: string) =>
    api.get<PersonaConfig>(`/api/persona/${encodeURIComponent(personaName)}/config`),

  // 更新角色配置
  updatePersonaConfig: (personaName: string, config: PersonaConfigUpdateRequest) =>
    api.put<PersonaConfig>(`/api/persona/${encodeURIComponent(personaName)}/config`, config),

  // 更新角色 Markdown 内容
  updatePersonaContent: (personaName: string, content: string) =>
    api.put<{ name: string; content: string }>(
      `/api/persona/${encodeURIComponent(personaName)}/content`,
      { content },
    ),

  // 获取全局启用的角�?
  getGlobalPersona: () => api.get<string | null>('/api/persona/config/global'),

  // 获取所有角色配置
  getAllPersonaConfigs: () => api.get<Record<string, PersonaConfig>>('/api/persona/config/all'),

  getPlaceholderPreview: () =>
    api.get<PlaceholderPreviewData>('/api/persona/config/placeholder-preview'),

  // 工具装配目录：启用工具（按插件）/ 显式工具白名单 两个选择器的数据源
  getToolCatalog: () => api.get<PersonaToolCatalog>('/api/persona/tools/catalog'),

  getPersonaSettings: (personaName: string) =>
    api.get<Record<string, PluginConfigItem>>(
      `/api/persona/${encodeURIComponent(personaName)}/settings`,
    ),

  updatePersonaSettings: (personaName: string, values: Record<string, unknown>) =>
    api.put<Record<string, PluginConfigItem>>(
      `/api/persona/${encodeURIComponent(personaName)}/settings`,
      values,
    ),

  // 获取角色生活手账
  getPersonaJournal: (personaName: string) =>
    api.get<{
      persona_name: string;
      content: string;
      self_content?: string;
      self_persistent?: string[];
      self_monthly?: string[];
      self_yesterday?: string[];
      self_yesterday_label?: string;
      self_timeline?: string[];
      standing_summary: string;
      persistent_summary?: string;
      monthly_summary?: string;
      yesterday_summary?: string;
      group_shards?: Array<{
        group_id: string;
        content: string;
        persistent: string[];
        monthly: string[];
        yesterday: string[];
        month_label: string;
        yesterday_label: string;
        timeline: string[];
        timeline_count: number;
      }>;
      user_shards?: Array<{
        user_id: string;
        shard_id: string;
        content: string;
        persistent: string[];
        monthly: string[];
        yesterday: string[];
        month_label: string;
        yesterday_label: string;
        timeline: string[];
        timeline_count: number;
      }>;
      archive_months?: string[];
      timeline: string[];
      timeline_count: number;
    }>(`/api/persona/${encodeURIComponent(personaName)}/journal`),

  // 按月/分片/日期读取历史归档手账流水（含昨日流水与历史冷归档）
  getPersonaJournalArchives: (
    personaName: string,
    params?: { month?: string; shardId?: string; date?: string },
  ) => {
    const query = new URLSearchParams();
    if (params?.month) query.set('month', params.month);
    if (params?.shardId) query.set('shard_id', params.shardId);
    if (params?.date) query.set('date', params.date);
    const qs = query.toString();
    return api.get<{
      persona_name: string;
      selected_month: string;
      available_months: string[];
      records: Array<{
        date: string;
        shard: string;
        kind: string;
        entries: string[];
        ts: number;
      }>;
    }>(`/api/persona/${encodeURIComponent(personaName)}/journal/archives${qs ? `?${qs}` : ''}`);
  },

  // 更新角色生活手账（支持可选 shard_id 单分片写回）
  updatePersonaJournal: (personaName: string, content: string, shardId?: string) =>
    api.put<{ persona_name: string }>(`/api/persona/${encodeURIComponent(personaName)}/journal`, {
      content,
      ...(shardId ? { shard_id: shardId } : {}),
    }),

  // 整理角色生活手账（支持可选 shard_id 单分片快速整理）
  compactPersonaJournal: (personaName: string, shardId?: string) =>
    api.post<{ persona_name: string; compacted: boolean }>(
      `/api/persona/${encodeURIComponent(personaName)}/journal/compact`,
      shardId ? { shard_id: shardId } : {},
    ),
};

// ===================
// AI Tools API
// ===================

export interface AITool {
  name: string;
  description: string;
  plugin: string;
  category: string;
}

// ===================
// AI Skills Types
// ===================

export type AISkillSource = 'data' | 'plugin' | 'builtin';

export interface AISkill {
  name: string;
  description: string;
  content: string;
  license: string | null;
  compatibility: string | null;
  uri: string;
  metadata: {
    homepage?: string;
  };
  source?: AISkillSource;
  plugin?: string | null;
  editable?: boolean;
  enabled?: boolean;
}

export interface AISkillDetail extends AISkill {
  resources: Array<{
    name: string;
    description: string | null;
    uri: string;
  }>;
  scripts: Array<{
    name: string;
    description: string | null;
    uri: string | null;
  }>;
}

export interface AISkillsListResponse {
  /** 当前页技能（服务端已切片） */
  skills: AISkill[];
  /** 技能总数（不是本页条数） */
  count: number;
  /** 同 count，显式别名；旧后端不返回 */
  total?: number;
  /** 全量已启用技能数 */
  enabled_count?: number;
  /** 全量已停用技能数 */
  disabled_count?: number;
  /** 后端分页上限；null = 不分页（返回全量） */
  limit?: number | null;
  offset?: number;
  has_more?: boolean;
}

// ===================
// AI Skills API
// ===================

export interface AISkillMarkdownResponse {
  skill_name: string;
  content: string;
  path: string;
}

export interface AISkillCloneResponse {
  skill_name: string;
}

export interface AISkillToggleResponse {
  skill_name: string;
  enabled: boolean;
  source?: AISkillSource;
  plugin?: string | null;
}

export const aiSkillsApi = {
  // 获取 AI 技能列�?
  getSkillsList: (params?: {
    limit?: number;
    offset?: number;
    source?: AISkillSource;
    enabled?: boolean;
  }) => {
    const query = new URLSearchParams();
    if (params?.limit !== undefined) query.set('limit', String(params.limit));
    if (params?.offset !== undefined) query.set('offset', String(params.offset));
    if (params?.source !== undefined) query.set('source', params.source);
    if (params?.enabled !== undefined) query.set('enabled', String(params.enabled));
    const queryStr = query.toString();
    return api.get<AISkillsListResponse>(`/api/ai/skills/list${queryStr ? `?${queryStr}` : ''}`);
  },

  // 获取指定技能详�?
  getSkillDetail: (skillName: string) =>
    api.get<AISkillDetail>(`/api/ai/skills/${encodeURIComponent(skillName)}`),

  toggleSkill: (skillName: string, enabled?: boolean) =>
    api.post<AISkillToggleResponse>(
      `/api/ai/skills/${encodeURIComponent(skillName)}/toggle`,
      enabled === undefined ? {} : { enabled },
    ),

  // 删除 AI 技�?
  deleteSkill: (skillName: string) =>
    api.delete<{ msg: string }>(`/api/ai/skills/${encodeURIComponent(skillName)}`),

  // 从 Git / 直链安装技能；update=true 时覆盖同名技能
  cloneSkill: (gitUrl: string, skillName?: string, update = false) =>
    api.post<AISkillCloneResponse>('/api/ai/skills/clone', {
      git_url: gitUrl,
      skill_name: skillName,
      update,
    }),

  // 获取 AI 技�?Markdown 内容
  getSkillMarkdown: (skillName: string) =>
    api.get<AISkillMarkdownResponse>(`/api/ai/skills/${encodeURIComponent(skillName)}/markdown`),

  // 更新 AI 技�?Markdown 内容
  updateSkillMarkdown: (skillName: string, content: string) =>
    api.put<{ msg: string }>(`/api/ai/skills/${encodeURIComponent(skillName)}/markdown`, {
      content,
    }),
};

/** 工具诊断概览（全量工具的健康度，不受筛选影响） */
export interface ToolDiagnosticCounts {
  total: number;
  empty_description: number;
  meta: number;
  ok: number;
}

export interface AIToolsListResponse {
  /** 当前页工具（服务端已按筛选条件过滤并切片） */
  tools: AITool[];
  by_category: Record<string, AITool[]>;
  by_plugin: Record<string, AITool[]>;
  categories: string[];
  plugins: string[];
  /** 命中筛选的工具总数（不是本页条数） */
  count: number;
  total_count: number;
  /** 按分类分组的总数；下拉里的数字，不随分页变化 */
  category_counts?: Record<string, number>;
  /** 按插件分组的总数；下拉里的数字，不随分页变化 */
  plugin_counts?: Record<string, number>;
  diagnostic_counts?: ToolDiagnosticCounts;
  limit?: number | null;
  offset?: number;
  has_more?: boolean;
}

export interface AIToolCategoriesResponse {
  status: number;
  msg: string;
  data: Array<{ name: string; count: number }>;
}

export interface AIToolAssemblePreviewItem {
  name: string;
  plugin: string;
  /** 新版后端返回；旧后端缺省时前端回退工具列表数据 */
  description?: string;
  category?: string;
}

export interface AIToolAssemblePreviewResponse {
  query: string;
  seeds: AIToolAssemblePreviewItem[];
  pool: AIToolAssemblePreviewItem[];
  /** 保底池工具（后端恒返回，前端暂不展示） */
  core?: AIToolAssemblePreviewItem[];
  core_pool_size: number;
  recall: number;
  max_extra: number;
}

export interface AIEntityIndexEntry {
  surface: string;
  plugins: string[];
  /** 归属歧义：同一 surface 被多个插件注册，框架不会据此路由 */
  ambiguous: boolean;
}

export interface AIEntityIndexResponse {
  /** 过滤后的总条数 */
  count: number;
  /** 同 count，显式别名；旧后端不返回 */
  total?: number;
  /** 未过滤的索引总量；旧后端不返回 */
  total_all?: number;
  /** 当前页条目；旧后端不返回（只给 entries 全量） */
  items?: AIEntityIndexEntry[];
  /** 兼容旧后端：与 items 同内容 */
  entries?: AIEntityIndexEntry[];
  /** 后端分页上限；null = 不分页（返回全量） */
  limit?: number | null;
  offset?: number;
  has_more?: boolean;
}

export const aiToolsApi = {
  // 获取 AI 工具列表（服务端筛选 + 分页；不传 limit 时后端返回全量）
  getToolsList: (params?: {
    category?: string;
    plugin?: string;
    search?: string;
    diagnostic?: 'all' | 'issues' | 'empty_description';
    limit?: number;
    offset?: number;
  }) => {
    const query = new URLSearchParams();
    if (params?.category) query.set('category', params.category);
    if (params?.plugin) query.set('plugin', params.plugin);
    if (params?.search) query.set('search', params.search);
    if (params?.diagnostic) query.set('diagnostic', params.diagnostic);
    if (params?.limit !== undefined) query.set('limit', String(params.limit));
    if (params?.offset !== undefined) query.set('offset', String(params.offset));
    const queryStr = query.toString();
    return api.get<AIToolsListResponse>(`/api/ai/tools/list${queryStr ? `?${queryStr}` : ''}`);
  },

  // 获取工具分类列表
  getToolCategories: () => api.get<AIToolCategoriesResponse>('/api/ai/tools/categories'),

  // 获取指定工具详情
  getToolDetail: (toolName: string) =>
    api.get<AITool | null>(`/api/ai/tools/${encodeURIComponent(toolName)}`),

  /** 预览 query 会装配出哪些工具（需鉴权） */
  assemblePreview: (query: string) =>
    api.post<AIToolAssemblePreviewResponse>('/api/ai/tools/assemble_preview', { query }),

  /** 导出实体身份索引（L0 路由）。不传 limit 时后端返回全量。 */
  getEntityIndex: (params?: {
    search?: string;
    /** 只看归属歧义（多插件冲突）的条目 */
    ambiguousOnly?: boolean;
    limit?: number;
    offset?: number;
  }) => {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.ambiguousOnly) query.set('ambiguous_only', 'true');
    if (params?.limit !== undefined) query.set('limit', String(params.limit));
    if (params?.offset !== undefined) query.set('offset', String(params.offset));
    const queryStr = query.toString();
    return api.get<AIEntityIndexResponse>(`/api/ai/entity_index${queryStr ? `?${queryStr}` : ''}`);
  },
};

// ===================
// Capability Agents API（AgentNode v2：profile_id→node_id、system_prompt→prompt，
// 预算字段移除，新增 tool_packs / prompt_style / boundary_override，来源新增 persona）
// ===================

export type AgentNodeSource = 'builtin' | 'plugin' | 'user' | 'persona' | 'mcp';

export interface AgentNodeItem {
  node_id: string;
  display_name: string;
  when_to_use: string;
  prompt: string;
  prompt_style: 'roleplay' | 'plain';
  match_keywords: string[];
  tool_packs: string[];
  tool_names: string[];
  tool_query: string;
  boundary_override: string;
  source: AgentNodeSource;
  /** 插件来源节点所属插件名；builtin/user/persona 通常为空 */
  plugin?: string | null;
  /** 是否进主人格花名册；mcp 节点固定 false 且不可配 */
  in_roster?: boolean;
  /** when_to_use 文案来源：user / market / generated / auto（mcp 节点才有） */
  desc_origin?: string;
  version: number;
}

export interface AgentNodeListResponse {
  count: number;
  items: AgentNodeItem[];
}

export interface CapabilityAgentTool {
  name: string;
  description: string;
  category: string;
  plugin: string;
}

export interface CapabilityAgentToolsResponse {
  count: number;
  items: CapabilityAgentTool[];
}

export interface AgentNodeCreateRequest {
  node_id: string;
  display_name: string;
  when_to_use?: string;
  prompt: string;
  match_keywords?: string[];
  tool_packs?: string[];
  tool_names?: string[];
  tool_query?: string;
  boundary_override?: string;
  base?: string;
}

export interface AgentNodeUpdateRequest {
  display_name?: string;
  when_to_use?: string;
  prompt?: string;
  match_keywords?: string[];
  tool_packs?: string[];
  tool_names?: string[];
  tool_query?: string;
  boundary_override?: string;
}

export const capabilityAgentsApi = {
  getList: (source?: AgentNodeSource, opts?: { delegable?: boolean }) => {
    const params = new URLSearchParams();
    if (source) params.set('source', source);
    if (opts?.delegable) params.set('delegable', '1');
    const query = params.toString();
    return api.get<AgentNodeListResponse>(
      `/api/ai/capability-agents/list${query ? `?${query}` : ''}`,
    );
  },

  getDetail: (nodeId: string) =>
    api.get<AgentNodeItem>(`/api/ai/capability-agents/${encodeURIComponent(nodeId)}`),

  create: (data: AgentNodeCreateRequest) =>
    api.post<AgentNodeItem>('/api/ai/capability-agents', data),

  update: (nodeId: string, data: AgentNodeUpdateRequest) =>
    api.patch<AgentNodeItem>(`/api/ai/capability-agents/${encodeURIComponent(nodeId)}`, data),

  delete: (nodeId: string) =>
    api.delete<{ node_id: string }>(`/api/ai/capability-agents/${encodeURIComponent(nodeId)}`),

  getAvailableTools: () =>
    api.get<CapabilityAgentToolsResponse>('/api/ai/capability-agents/_tools/available'),
};

// ===================
// AI Approvals API（统一审批中心）
// ===================

export type AIApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired' | 'auto_approved';

export interface AIApprovalItem {
  request_id: string;
  short_id: string;
  interaction: 'approval' | 'question';
  audience: 'user' | 'master';
  category: string;
  ref_key: string;
  origin_session_id: string;
  operator_user_id: string;
  title: string;
  status: AIApprovalStatus;
  resolved_by: string;
  resolved_note: string;
  resolved_via: string;
  created_at: number;
  resolved_at: number;
}

export interface AIApprovalListResponse {
  count: number;
  items: AIApprovalItem[];
}

export const aiApprovalsApi = {
  getList: (status: 'pending' | 'all' = 'pending') =>
    api.get<AIApprovalListResponse>(`/api/ai/approvals/list?status=${status}`),

  // postRaw：resolve 的人类可读结果在顶层 msg 里（如"✅ 已批准 #ab12…"），post 会丢掉它
  resolve: (requestId: string, approved: boolean, note = '') =>
    api.postRaw<AIApprovalItem>(`/api/ai/approvals/${encodeURIComponent(requestId)}/resolve`, {
      approved,
      note,
    }),
};

// ===================
// AI Knowledge Base API
// ===================

export interface AIKnowledgeItem {
  id: string;
  plugin: string;
  title: string;
  content: string;
  tags: string[];
  source: string;
}

export interface AIKnowledgeListResponse {
  list: AIKnowledgeItem[];
  total: number;
  offset: number;
  limit: number;
  next_offset: number | null;
  page: number;
  page_size: number;
}

export interface AIKnowledgeSearchResponse {
  results: AIKnowledgeItem[];
  count: number;
  query: string;
}

export interface AIKnowledgeCreateRequest {
  plugin?: string;
  title: string;
  content: string;
  tags: string[];
}

export interface AIKnowledgeUpdateRequest {
  title?: string;
  content?: string;
  tags?: string[];
}

// ===================
// Bulk Import / Doc-level APIs
// ===================

export interface AIKnowledgeBulkItem {
  content: string;
}

export interface AIKnowledgeBulkRequest {
  title: string;
  doc_id?: string;
  full_text?: string;
  items?: AIKnowledgeBulkItem[];
  tags?: string[];
  plugin?: string;
  chunk_size?: number;
  chunk_overlap?: number;
  replace?: boolean;
}

export interface AIKnowledgeBulkResponse {
  doc_id: string;
  total_chunks: number;
  written: number;
  skipped: number;
}

export interface AIKnowledgeDocDeleteResponse {
  doc_id: string;
  deleted_chunks: number;
}

export interface AIKnowledgeBackupRecord {
  id?: string;
  doc_id?: string;
  chunk_index?: number;
  plugin?: string;
  title?: string;
  content: string;
  tags?: string[];
  source?: string;
}

export interface AIKnowledgeBackupResponse {
  total: number;
  written: number;
  skipped: number;
}

export const aiKnowledgeApi = {
  getPlugins: () => api.get<string[]>('/api/ai/knowledge/plugins'),

  // 获取知识库列表（分页）
  getKnowledgeList: (
    params: {
      offset?: number;
      limit?: number;
      source?: string;
      page?: number;
      doc_id?: string;
      plugin?: string;
    } = {},
  ) => {
    const query = new URLSearchParams();
    if (params.page !== undefined) query.set('page', String(params.page));
    if (params.offset !== undefined) query.set('offset', String(params.offset));
    if (params.limit !== undefined) query.set('limit', String(params.limit));
    if (params.source) query.set('source', params.source);
    if (params.doc_id) query.set('doc_id', params.doc_id);
    if (params.plugin) query.set('plugin', params.plugin);
    return api.get<AIKnowledgeListResponse>(`/api/ai/knowledge/list?${query.toString()}`);
  },

  // 获取知识详情
  getKnowledgeDetail: (entityId: string) =>
    api.get<AIKnowledgeItem>(`/api/ai/knowledge/${encodeURIComponent(entityId)}`),

  // 新增知识
  createKnowledge: (data: AIKnowledgeCreateRequest) =>
    api.post<{ id: string; title: string }>('/api/ai/knowledge', data),

  // 更新知识
  updateKnowledge: (entityId: string, data: AIKnowledgeUpdateRequest) =>
    api.put<{ id: string }>(`/api/ai/knowledge/${encodeURIComponent(entityId)}`, data),

  // 删除知识
  deleteKnowledge: (entityId: string) =>
    api.delete<{ id: string }>(`/api/ai/knowledge/${encodeURIComponent(entityId)}`),

  // 搜索知识
  searchKnowledge: (query: string, limit: number = 10, source: string = 'all', plugin?: string) => {
    const params = new URLSearchParams();
    params.set('query', query);
    params.set('limit', String(limit));
    params.set('source', source);
    if (plugin) params.set('plugin', plugin);
    return api.get<AIKnowledgeSearchResponse>(`/api/ai/knowledge/search?${params.toString()}`);
  },

  // 批量导入（服务端自动分片）
  bulkImport: (data: AIKnowledgeBulkRequest) =>
    api.post<AIKnowledgeBulkResponse>('/api/ai/knowledge/bulk', data),

  // 删除整篇文档（按 doc_id）
  deleteDoc: (docId: string) =>
    api.delete<AIKnowledgeDocDeleteResponse>(`/api/ai/knowledge/doc/${encodeURIComponent(docId)}`),

  // 导出全部手动知识（JSONL 文件下载）
  exportBackup: async (): Promise<Blob> => {
    const url = `${getCustomApiHost()}/api/ai/knowledge/backup/export`;
    const token = getAuthToken();
    const response = await fetch(url, {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!response.ok) {
      let msg = `HTTP Error: ${response.status}`;
      try {
        const txt = await response.text();
        try {
          const j = JSON.parse(txt);
          if (j?.msg) msg = j.msg;
        } catch {
          if (txt) msg = txt;
        }
      } catch {
        /* ignore */
      }
      throw new Error(msg);
    }
    return response.blob();
  },

  // 导入恢复（从备份 records 或 jsonl）
  importBackup: (data: { records?: AIKnowledgeBackupRecord[]; jsonl?: string }) =>
    api.post<AIKnowledgeBackupResponse>('/api/ai/knowledge/backup/import', data),

  // 深度对账（运维用，把 SQL 真值源与向量存储对账）
  reconcile: () =>
    api.post<{
      total: number;
      matched: number;
      missing_in_vector: number;
      missing_in_sql: number;
      re_embedded: number;
      details?: unknown[];
    }>('/api/ai/knowledge/reconcile', {}),
};

// ===================
// AI Image RAG API - /api/ai/images
// ===================

export interface AIImageItem {
  id: string;
  plugin: string;
  path: string;
  tags: string[];
  content: string;
  source: string;
}

export interface AIImageUploadResponse {
  filename: string;
  path: string;
  relative_path: string;
}

export interface AIImageListResponse {
  list: AIImageItem[];
  total: number;
  offset: number;
  limit: number;
  next_offset: number | null;
  page: number;
  page_size: number;
}

export interface AIImageSearchResponse {
  results: AIImageItem[];
  count: number;
  query: string;
}

export interface AIImageCreateRequest {
  id?: string;
  plugin?: string;
  path: string;
  tags: string;
  content?: string;
}

export interface AIImageUpdateRequest {
  tags?: string;
  content?: string;
}

export const aiImageApi = {
  getPlugins: () => api.get<string[]>('/api/ai/images/plugins'),

  // 上传图片
  uploadImage: async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);

    const token = getAuthToken();
    const response = await fetch(`${getCustomApiHost()}/api/ai/images/upload`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
      credentials: 'include',
    });

    if (response.status === 401) {
      handleUnauthorized();
    }

    const data: ApiResponse<AIImageUploadResponse> = await response.json();
    if (data.status !== 0) {
      throw new Error(data.msg || 'Upload failed');
    }
    return data.data;
  },

  // 获取图片列表（分页）
  getImageList: (
    params: {
      offset?: number;
      limit?: number;
      plugin?: string;
      page?: number;
      source?: string;
    } = {},
  ) => {
    const query = new URLSearchParams();
    if (params.page !== undefined) query.set('page', String(params.page));
    if (params.offset !== undefined) query.set('offset', String(params.offset));
    if (params.limit !== undefined) query.set('limit', String(params.limit));
    if (params.plugin) query.set('plugin', params.plugin);
    if (params.source) query.set('source', params.source);
    return api.get<AIImageListResponse>(`/api/ai/images/list?${query.toString()}`);
  },

  // 创建图片实体（入库）
  createImage: async (data: AIImageCreateRequest) => {
    const formData = new URLSearchParams();
    if (data.id) formData.set('id', data.id);
    if (data.plugin) formData.set('plugin', data.plugin);
    formData.set('path', data.path);
    formData.set('tags', data.tags);
    if (data.content) formData.set('content', data.content);

    const token = getAuthToken();
    const response = await fetch(`${getCustomApiHost()}/api/ai/images`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: formData.toString(),
      credentials: 'include',
    });

    if (response.status === 401) {
      handleUnauthorized();
    }

    const result: ApiResponse<{ id: string; path: string; tags: string[] }> = await response.json();
    if (result.status !== 0) {
      throw new Error(result.msg || 'Failed to create image knowledge');
    }
    return result.data;
  },

  // 删除图片
  deleteImage: (entityId: string) =>
    api.delete<{ id: string }>(`/api/ai/images/${encodeURIComponent(entityId)}`),

  // 搜索图片
  searchImages: (query: string, limit: number = 10, plugin?: string, source?: string) => {
    const params = new URLSearchParams();
    params.set('query', query);
    params.set('limit', String(limit));
    if (plugin) params.set('plugin', plugin);
    if (source) params.set('source', source);
    return api.get<AIImageSearchResponse>(`/api/ai/images/search?${params.toString()}`);
  },

  // 获取最佳匹配图片路�?
  getBestImagePath: (query: string, plugin?: string) => {
    const params = new URLSearchParams();
    params.set('query', query);
    if (plugin) params.set('plugin', plugin);
    return api.get<{ path: string }>(`/api/ai/images/path?${params.toString()}`);
  },
};

// ===================
// History Manager API - /api/history
// ===================

export interface SessionLastUser {
  user_id: string;
  user_name: string | null;
  user_avatar: string | null;
  message: string;
}

export interface SessionInfo {
  session_id: string;
  session_key: string;
  type: 'private' | 'group';
  group_id: string | null;
  user_id: string | null;
  message_count: number;
  last_access: number | null;
  created_at: number | null;
  last_user: SessionLastUser | null;
}

export interface SessionHistoryTextResponse {
  session_id: string;
  content: string;
  count: number;
}

export interface SessionHistoryMessage {
  role: string;
  content: string;
  user_id?: string;
  user_name?: string | null;
  user_avatar?: string | null;
  timestamp?: number;
  images?: string[];
  metadata?: {
    msg_id?: string;
    bot_id?: string;
    user_type?: string;
    image_id_list?: string[];
    image_id?: string;
    images?: string[];
    image_urls?: string[];
    [key: string]: unknown;
  };
}

export interface SessionHistoryJSONResponse {
  session_id: string;
  messages: SessionHistoryMessage[];
  count: number;
}

export interface SessionHistoryOpenAIResponse {
  session_id: string;
  messages: Array<{ role: string; content: string }>;
  count: number;
}

export interface ClearHistoryResponse {
  session_id: string;
  cleared?: boolean;
  deleted?: boolean;
}

export interface SessionPersonaResponse {
  session_id: string;
  persona_content: string | null;
}

export interface SendSessionMessageRequest {
  message?: string;
  images?: File[];
  image_urls?: string[];
  at_sender?: boolean;
}

export interface SendSessionMessageResponse {
  session_id: string;
  target_type: 'private' | 'group';
  target_id: string;
  text_sent: boolean;
  image_count: number;
}

export interface HistoryStats {
  history_manager: {
    total_sessions: number;
    total_messages: number;
    group_sessions: number;
    max_messages_per_session: number;
  };
  ai_router_sessions: {
    count: number;
    sessions: Record<
      string,
      {
        session_id: string;
        last_access: number;
        created_at: number;
        history_length: number;
      }
    >;
  };
}

export const historyApi = {
  // 获取所�?Session 列表
  getSessions: () => api.get<SessionInfo[]>('/api/history/sessions'),

  // 获取指定 Session 的历史记�?
  getSessionHistory: (sessionId: string, formatType: 'text' | 'json' | 'messages' = 'text') =>
    api.get<SessionHistoryTextResponse | SessionHistoryJSONResponse | SessionHistoryOpenAIResponse>(
      `/api/history/${encodeURIComponent(sessionId)}?format_type=${formatType}`,
    ),

  // 清空指定 Session 的历史记�?
  clearSessionHistory: (sessionId: string, deleteSession: boolean = false) =>
    api.delete<ClearHistoryResponse>(
      `/api/history/${encodeURIComponent(sessionId)}?delete_session=${deleteSession}`,
    ),

  // 获取指定 Session �?Persona 内容
  getSessionPersona: (sessionId: string) =>
    api.get<SessionPersonaResponse>(`/api/history/${encodeURIComponent(sessionId)}/persona`),

  // 向指�?Session 发送消息（multipart/form-data，支持文本与多图�?
  sendSessionMessage: (sessionId: string, data: SendSessionMessageRequest) => {
    const formData = new FormData();
    formData.append('message', data.message || '');
    formData.append('at_sender', String(data.at_sender ?? false));
    data.images?.forEach((image) => {
      formData.append('images', image);
    });
    data.image_urls?.forEach((url) => {
      formData.append('image_urls', url);
    });

    return api.postFormData<SendSessionMessageResponse>(
      `/api/history/${encodeURIComponent(sessionId)}/send`,
      formData,
    );
  },

  // 获取历史管理器统计信�?
  getStats: () => api.get<HistoryStats>('/api/history/stats'),

  // 获取历史消息图片资源 URL
  getResourceImageUrl: (resourceId: string) =>
    `/api/history/resource/${encodeURIComponent(resourceId)}`,
};

// ===================
// 会话管理（消息记录）- /api/history/chat/*
//
// 附带置顶 / 备注 / 拉黑等面板状态。类型定义在 @/lib/sessionChat。
// ===================

export interface SessionBotOption {
  value: string;
  label: string;
}

export interface SessionChatListData {
  sessions: SessionItem[];
  count: number;
  /** 会话总数（分页前） */
  total?: number;
  /** 后面还有没有下一页 */
  has_more?: boolean;
  /** 下一页游标，空串表示到底了 */
  next_cursor?: string;
  /** 全量 Bot 选项，首屏用于下拉 */
  bots?: SessionBotOption[];
}

export interface SessionChatMessagesData {
  session_id: string;
  messages: ChatMsg[];
  count: number;
  /** 这一页之前还有没有更早的消息 */
  has_more?: boolean;
}

export interface SessionChatSendData {
  session_id: string;
  segments: number;
}

export interface SessionChatThreadViewData {
  session_id: string;
  thread_view: string;
}

export interface SessionChatEvidenceData {
  session_id: string;
  observations: EvidenceObservation[];
}

export interface SessionChatCacheConfig {
  /** 保留时长，单位小时；0 表示不缓存 */
  hours: number;
  enabled: boolean;
  /** 库里已缓存的消息条数 */
  count: number;
  /** 刚清理掉的超期条数 */
  removed?: number;
}

export const sessionChatApi = {
  /**
   * 会话列表分页：cursor 传上一页的 next_cursor，响应里的 has_more 决定要不要再拉。
   * bot 传 `{WS_BOT_ID}:{bot_self_id}`（兼容仅传 Bot 号），type 传 group/private。
   * 过滤在排序分页之前生效，bots 仅在首页返回。
   */
  getSessions: (
    limit = 30,
    cursor = '',
    filters?: { bot?: string; type?: 'group' | 'private' },
  ) => {
    const params = [`limit=${limit}`];
    if (cursor) params.push(`cursor=${encodeURIComponent(cursor)}`);
    if (filters?.bot) params.push(`bot=${encodeURIComponent(filters.bot)}`);
    if (filters?.type) params.push(`type=${encodeURIComponent(filters.type)}`);
    return api.get<SessionChatListData>(`/api/history/chat/sessions?${params.join('&')}`);
  },

  /** 只取指定的几个会话（不分页）：新会话第一次说话时插进列表用，不重拉已翻的页 */
  getSessionsByIds: (ids: string[]) =>
    api.get<SessionChatListData>(
      `/api/history/chat/sessions?ids=${ids.map((id) => encodeURIComponent(id)).join(',')}`,
    ),

  /** 消息缓存配置：保留时长（小时）、是否开启、已缓存条数 */
  getCacheConfig: () => api.get<SessionChatCacheConfig>('/api/history/chat/cache'),

  setCacheConfig: (hours: number) =>
    api.post<SessionChatCacheConfig>('/api/history/chat/cache', { hours }),

  clearCache: () => api.post<{ removed: number }>('/api/history/chat/cache/clear', {}),

  /** 线程视图文本：A 轨历史的 render_window 输出，给「查看线程」用 */
  getThreadView: (sessionId: string, limit = 40) =>
    api.get<SessionChatThreadViewData>(
      `/api/history/chat/${encodeURIComponent(sessionId)}/thread_view?limit=${limit}`,
    ),

  /** 出站消息的证据观测明细：obsIds 来自 msg.link.evidence，已逐出的会被跳过 */
  getEvidence: (sessionId: string, obsIds: string[]) =>
    api.get<SessionChatEvidenceData>(
      `/api/history/chat/${encodeURIComponent(sessionId)}/evidence?obs_ids=${obsIds
        .map(encodeURIComponent)
        .join(',')}`,
    ),

  /** 消息分页：默认最新 20 条，往上翻时把当前最早一条的 timestamp 传成 before */
  getMessages: (sessionId: string, limit = 20, before = 0) =>
    api.get<SessionChatMessagesData>(
      `/api/history/chat/${encodeURIComponent(sessionId)}/messages?limit=${limit}${
        before > 0 ? `&before=${before}` : ''
      }`,
    ),

  /** 发送消息。图片 / 语音 / 视频 / 文件都走 multipart，避免 base64 撑大 JSON */
  send: (sessionId: string, payload: SendPayload) => {
    const form = new FormData();
    form.append('mode', payload.mode);
    form.append('text', payload.text ?? '');
    form.append('markdown', payload.markdown ?? '');
    form.append('card', payload.card ?? '');
    form.append('at', payload.at ?? '');
    form.append('reply', payload.reply ?? '');
    payload.images?.forEach((file) => {
      form.append('images', file);
    });
    payload.records?.forEach((file) => {
      form.append('records', file);
    });
    payload.videos?.forEach((file) => {
      form.append('videos', file);
    });
    payload.files?.forEach((file) => {
      form.append('files', file);
    });
    return api.postFormData<SessionChatSendData>(
      `/api/history/chat/${encodeURIComponent(sessionId)}/send`,
      form,
    );
  },

  /** 按原消息定位符由服务端重发文字、Markdown 与图片 */
  repeat: (
    sessionId: string,
    payload: {
      key?: string;
      msg_id?: string;
      timestamp?: number;
      role?: string;
      content?: string;
    },
  ) =>
    api.post<SessionChatSendData>(
      `/api/history/chat/${encodeURIComponent(sessionId)}/repeat`,
      payload,
    ),

  /** 群成员禁言；duration 单位秒，0 表示解除禁言；confirmed=false 表示未收到平台回执 */
  ban: (sessionId: string, userId: string, duration: number) =>
    api.post<{ user_id: string; duration: number; confirmed: boolean }>(
      `/api/history/chat/${encodeURIComponent(sessionId)}/ban`,
      { user_id: userId, duration },
    ),

  /** 踢出群成员 */
  kick: (sessionId: string, userId: string) =>
    api.post<{ user_id: string; confirmed: boolean }>(
      `/api/history/chat/${encodeURIComponent(sessionId)}/kick`,
      { user_id: userId },
    ),

  /** 撤回消息（平台消息 ID） */
  recall: (sessionId: string, msgId: string) =>
    api.post<{ msg_id: string; confirmed: boolean }>(
      `/api/history/chat/${encodeURIComponent(sessionId)}/recall`,
      { msg_id: msgId },
    ),

  updatePrefs: (
    sessionId: string,
    prefs: { pinned?: boolean; note?: string; blacklisted?: boolean },
  ) => api.post<SessionPrefs>(`/api/history/chat/${encodeURIComponent(sessionId)}/prefs`, prefs),

  /** 群 / 用户信息卡；refresh=true 时先向适配器现取一次 */
  getInfo: (sessionId: string, params?: { userId?: string }) => {
    const query = new URLSearchParams();
    if (params?.userId) query.set('user_id', params.userId);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return api.get<TargetInfo>(`/api/history/chat/${encodeURIComponent(sessionId)}/info${suffix}`);
  },
};

// ===================
// AI Scheduled Tasks API - /api/ai/scheduled_tasks
// ===================

export interface AIScheduledTask {
  task_id: string;
  task_type: 'once' | 'interval';
  user_id: string;
  group_id: string | null;
  bot_id: string;
  bot_self_id: string;
  user_type: 'direct' | 'group';
  persona_name: string;
  session_id: string;
  task_prompt: string;
  status: 'pending' | 'paused' | 'executed' | 'failed' | 'cancelled';
  created_at: string;
  executed_at: string | null;
  result: string | null;
  error_message: string | null;
  interval_seconds: number;
  max_executions: number;
  current_executions: number;
  start_time: string;
  next_run_time: string | null;
}

export interface AIScheduledTaskStats {
  total: number;
  pending: number;
  paused: number;
  executed: number;
  failed: number;
  cancelled: number;
  interval_count: number;
  once_count: number;
}

export interface CreateScheduledTaskRequest {
  task_type: 'once' | 'interval';
  interval_type?: 'minutes' | 'hours' | 'days';
  interval_value?: number;
  task_prompt: string;
  max_executions?: number;
  run_time?: string;
}

export interface UpdateScheduledTaskRequest {
  task_prompt?: string;
  max_executions?: number;
}

export const aiScheduledTasksApi = {
  // 获取任务列表
  getTasks: (params?: { user_id?: string; status?: string; task_type?: string }) => {
    const query = new URLSearchParams();
    if (params?.user_id) query.set('user_id', params.user_id);
    if (params?.status) query.set('status', params.status);
    if (params?.task_type) query.set('task_type', params.task_type);
    const queryString = query.toString();
    return api.get<AIScheduledTask[]>(
      `/api/ai/scheduled_tasks${queryString ? `?${queryString}` : ''}`,
    );
  },

  // 获取任务详情
  getTaskDetail: (taskId: string) =>
    api.get<AIScheduledTask>(`/api/ai/scheduled_tasks/${encodeURIComponent(taskId)}`),

  // 创建任务
  createTask: (data: CreateScheduledTaskRequest) =>
    api.post<{ task_id: string }>('/api/ai/scheduled_tasks', data),

  // 修改任务
  updateTask: (taskId: string, data: UpdateScheduledTaskRequest) =>
    api.put<{ status: number; msg: string }>(
      `/api/ai/scheduled_tasks/${encodeURIComponent(taskId)}`,
      data,
    ),

  // 删除任务（软删除/取消�?
  deleteTask: (taskId: string) =>
    api.delete<{ status: number; msg: string }>(
      `/api/ai/scheduled_tasks/${encodeURIComponent(taskId)}`,
    ),

  // 硬删除任务（彻底移除�?
  hardDeleteTask: (taskId: string) =>
    api.delete<{ task_id: string }>(`/api/ai/scheduled_tasks/${encodeURIComponent(taskId)}/hard`),

  // 批量清空任务（硬删除�?
  clearTasks: (params: {
    confirm: true;
    user_id?: string;
    status?: string;
    task_type?: string;
  }) => {
    const query = new URLSearchParams();
    query.set('confirm', String(params.confirm));
    if (params.user_id) query.set('user_id', params.user_id);
    if (params.status) query.set('status', params.status);
    if (params.task_type) query.set('task_type', params.task_type);
    return api.delete<{ deleted: number; matched: number }>(
      `/api/ai/scheduled_tasks?${query.toString()}`,
    );
  },

  // 暂停任务
  pauseTask: (taskId: string) =>
    api.post<{ status: number; msg: string }>(
      `/api/ai/scheduled_tasks/${encodeURIComponent(taskId)}/pause`,
    ),

  // 恢复任务
  resumeTask: (taskId: string) =>
    api.post<{ status: number; msg: string }>(
      `/api/ai/scheduled_tasks/${encodeURIComponent(taskId)}/resume`,
    ),

  // 获取任务统计
  getStats: () => api.get<AIScheduledTaskStats>('/api/ai/scheduled_tasks/stats/overview'),
};

// ===================
// Git Mirror API - /api/git-mirror
// ===================

export interface GitMirrorOption {
  label: string;
  value: string;
  type: 'default' | 'mirror' | 'proxy' | 'ssh';
  channel?: string;
}

export interface GitPluginInfo {
  name: string;
  path: string;
  remote_url: string;
  is_git_repo: boolean;
  mirror: MirrorDisplay;
  commit?: string;
  source_kind?: PluginSourceKind;
  upstream_url?: string;
  upstream_host?: string;
  upstream_provider?: UpstreamProvider;
  active_mirror_prefix?: string;
  store_upstream_url?: string | null;
  supported_mirrors?: string[];
  mirror_probes?: MirrorProbeResult[];
}

export interface GitMirrorInfo {
  current_mirror: string;
  current_mirror_mode?: MirrorType;
  available_mirrors: GitMirrorOption[];
  plugins: GitPluginInfo[];
}

export interface GitMirrorSetAllResult {
  name: string;
  success: boolean;
  status?: 'switched' | 'unchanged' | 'skipped' | 'failed';
  message: string;
}

export interface GitMirrorSetAllResponse {
  results: GitMirrorSetAllResult[];
  summary: {
    total: number;
    success_count: number;
    skipped_count?: number;
    fail_count: number;
    config_updated?: boolean;
  };
}

export interface GitMirrorSetPluginResponse {
  name: string;
  success: boolean;
  status?: 'switched' | 'unchanged' | 'skipped' | 'failed';
  message: string;
}

export interface GitMirrorProbeResponse {
  probes: Record<string, MirrorProbeResult[]>;
}

export interface GitMirrorSaveConfigResponse {
  current_mirror: string;
  current_mirror_mode: 'auto' | 'proxy' | 'mirror';
}

export const gitMirrorApi = {
  // 获取 Git 镜像信息
  getInfo: (options?: { fresh?: boolean; probe?: boolean }) => {
    const query = new URLSearchParams();
    if (options?.fresh) query.set('fresh', 'true');
    if (options?.probe) query.set('probe', 'true');
    const qs = query.toString();
    return api.get<GitMirrorInfo>(`/api/git-mirror/info${qs ? `?${qs}` : ''}`);
  },

  probe: (options?: { plugin_name?: string; force?: boolean }) =>
    api.post<GitMirrorProbeResponse>('/api/git-mirror/probe', {
      plugin_name: options?.plugin_name ?? null,
      force: options?.force ?? true,
    }),

  // 批量设置所有插件的镜像源（同时更新配置�?
  setAll: (mirrorPrefix: string, mirrorType: MirrorType = 'auto') =>
    api.post<GitMirrorSetAllResponse>('/api/git-mirror/set-all', {
      mirror_prefix: mirrorPrefix,
      mirror_type: mirrorType,
    }),

  // 设置单个插件的镜像源
  setPlugin: (pluginName: string, mirrorPrefix: string, mirrorType: MirrorType = 'auto') =>
    api.post<GitMirrorSetPluginResponse>(
      `/api/git-mirror/set-plugin/${encodeURIComponent(pluginName)}`,
      { mirror_prefix: mirrorPrefix, mirror_type: mirrorType },
    ),

  // 获取可用镜像源列�?
  getAvailable: () => api.get<GitMirrorOption[]>('/api/git-mirror/available'),

  // 仅保存全局镜像配置（优先走原子 /api/git-mirror/config，旧版核心 404 时降级框架配置项）
  saveConfig: async (
    mirrorPrefix: string,
    mirrorType: MirrorType = 'auto',
    legacyMirrorMode?: 'auto' | 'proxy' | 'mirror',
  ): Promise<GitMirrorSaveConfigResponse> => {
    try {
      return await api.post<GitMirrorSaveConfigResponse>('/api/git-mirror/config', {
        mirror_prefix: mirrorPrefix,
        mirror_type: mirrorType,
      });
    } catch (error) {
      if (!isEndpointNotFoundError(error)) throw error;
      console.warn(
        '[gitMirrorApi] /api/git-mirror/config unavailable on legacy Core, falling back',
      );
      await frameworkConfigApi.updateFrameworkConfigItem('GsCore', 'GitMirror', mirrorPrefix);
      if (legacyMirrorMode) {
        try {
          await frameworkConfigApi.updateFrameworkConfigItem(
            'GsCore',
            'GitMirrorMode',
            legacyMirrorMode,
          );
        } catch (modeErr) {
          if (!isMissingConfigItemError(modeErr, 'GitMirrorMode')) throw modeErr;
        }
      }
      return {
        current_mirror: mirrorPrefix,
        current_mirror_mode: legacyMirrorMode ?? 'auto',
      };
    }
  },
};

// ===================
// MCP Config API
// ===================

export interface MCPToolParameter {
  type: string;
  description?: string;
  required: boolean;
}

export type MCPToolExposure = 'private' | 'public';

export interface MCPToolDefinition {
  name: string;
  description: string;
  parameters?: Record<string, MCPToolParameter>;
  input_schema?: {
    type: string;
    properties: Record<string, { type: string; title?: string; description?: string }>;
    required?: string[];
    title?: string;
  };
  /** private=调用方凭据（需用户绑定）；public=共享凭据全群可用 */
  exposure?: MCPToolExposure;
  /** 写操作（下单/取消等）：命中后强制走发起人确认审批 */
  mutating?: boolean;
  /** 参数含 PII/地址类内容：群上下文摘要打码 */
  sensitive_args?: boolean;
  /** 调用参数中的凭据位（从 LLM 可见签名剔除，执行期注入） */
  credential_params?: string[];
}

export interface MCPToolFromServer {
  name: string;
  description: string;
  input_schema?: {
    type: string;
    properties: Record<string, { type: string; title?: string; description?: string }>;
    required?: string[];
    title?: string;
  };
  parameters?: Record<string, MCPToolParameter>;
}

export type MCPTransport = 'stdio' | 'sse' | 'streamable_http';

export interface MCPMarketMeta {
  source?: 'modelscope' | 'preset' | string;
  qualified_name?: string;
  chinese_name?: string;
  categories?: string[];
  logo_url?: string;
  variant_label?: string;
  /** 源码检出型变体的仓库地址（自动克隆用） */
  source_url?: string;
  /** true = 该变体引用仓库内脚本，安装时后端自动克隆到工作目录 */
  requires_checkout?: boolean;
}

export interface MCPGeneratedProfile {
  description: string;
  keywords: string[];
  source_hash: string;
  model: string;
  generated_at: number;
}

// stdio 服务的本机运行时检测结果（后端 shutil.which 检测）
export interface MCPRuntimeCheck {
  command: string;
  available: boolean;
  resolved: string | null;
  runtime: string;
}

export interface MCPConfig {
  config_id: string;
  name: string;
  transport?: MCPTransport | string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  enabled: boolean;
  register_as_ai_tools: boolean;
  tools?: MCPToolDefinition[];
  tool_permissions?: Record<string, number>;
  schema_version?: number;
  description?: string;
  market_meta?: MCPMarketMeta;
  generated_profile?: MCPGeneratedProfile | null;
  runtime_check?: MCPRuntimeCheck | null;
  /** 需要用户逐人绑定的 env 凭据键（fail-closed：默认全 env） */
  user_env_keys?: string[];
  /** 首次把工具拨为 public 时的风险确认留痕 */
  public_ack?: boolean;
  /** 允许无人任务（定时/看板）以绑定凭据跑私有工具 */
  allow_autonomous_private?: boolean;
  /** 绑定引导自定义说明（拼在 BIND_GUIDE 尾部） */
  bind_help?: string;
  bind_url?: string;
  /** 绑定命令可接受的服务别名（服务名之外） */
  bind_alias?: string[];
  /** stdio 子进程工作目录（源码检出型服务指向 clone 的仓库目录） */
  cwd?: string;
  /** 后端建议「配置值非凭据、可取消绑定」的 env key 提示徽章 */
  suggest_shared_env_keys?: string[];
}

export interface MCPConfigListResponse {
  configs: MCPConfig[];
  count: number;
}

export interface MCPConfigCreateData {
  name: string;
  transport?: MCPTransport;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  enabled?: boolean;
  register_as_ai_tools?: boolean;
  tools?: MCPToolDefinition[];
  tool_permissions?: Record<string, number>;
  description?: string;
  market_meta?: MCPMarketMeta;
  user_env_keys?: string[];
  bind_help?: string;
  bind_url?: string;
  bind_alias?: string[];
  allow_autonomous_private?: boolean;
}

export interface MCPConfigUpdateData {
  name?: string;
  transport?: MCPTransport;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  enabled?: boolean;
  register_as_ai_tools?: boolean;
  tools?: MCPToolDefinition[];
  tool_permissions?: Record<string, number>;
  description?: string;
  user_env_keys?: string[];
  public_ack?: boolean;
  allow_autonomous_private?: boolean;
  bind_help?: string;
  bind_url?: string;
  bind_alias?: string[];
}

export interface MCPReloadResponse {
  old_tool_count: number;
  new_tool_count: number;
  config_count: number;
}

export interface MCPDiscoverToolsResponse {
  config_id?: string;
  tools: MCPToolFromServer[];
  count: number;
}

export interface MCPImportRequest {
  json_config: string;
}

export interface MCPImportResponse {
  config_id: string;
  name: string;
  tools_count: number;
  tool_names: string[];
}

export interface MCPPreset {
  name: string;
  description?: string;
  transport?: MCPTransport | string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  env_template?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  default_tools?: Array<{ name: string; description: string }>;
}

export interface MCPPresetsResponse {
  presets: Record<string, MCPPreset>;
  count: number;
}

// MCP Tools Config (参数映射配置)
export interface MCPToolsConfigItem {
  key: string;
  title: string;
  desc: string;
  data: string;
  details: Record<string, string | number | boolean | null>;
}

export interface MCPToolsConfigListResponse {
  items: MCPToolsConfigItem[];
  count: number;
}

export interface MCPToolsConfigUpdateRequest {
  data?: string;
  details?: Record<string, string | number | boolean | null>;
}

export interface MCPToolsConfigUpdateResponse {
  key: string;
  updated_fields: string[];
  data: string;
  details: Record<string, string | number | boolean | null>;
}

export type McpServerAuthMode = 'open' | 'api_key' | 'plugin' | 'static_and_plugin';

export interface McpServerStatus {
  ai_enabled: boolean;
  configured_enabled: boolean;
  running: boolean;
  http_mounted: boolean;
  transport: string;
  configured_transport: string;
  port: number;
  path: string;
  configured_path: string;
  auth_mode: McpServerAuthMode;
  has_static_api_key: boolean;
  plugin_verifier_count: number;
  exported_tool_count: number;
  restart_required: boolean;
}

export const mcpConfigApi = {
  // 获取内置 MCP Server 运行态状态（主服务端口、挂载路径、鉴权模式与是否需重启）
  getServerStatus: () => api.get<McpServerStatus>('/api/ai/mcp-server/status'),

  // 获取 MCP 配置列表
  getList: () => api.get<MCPConfigListResponse>('/api/ai/mcp/list'),

  // 获取 MCP 配置详情
  getDetail: (configId: string) =>
    api.get<MCPConfig>(`/api/ai/mcp/${encodeURIComponent(configId)}`),

  // 创建 MCP 配置
  create: (data: MCPConfigCreateData) =>
    api.post<{ config_id: string; name: string }>('/api/ai/mcp', data),

  // 更新 MCP 配置
  update: (configId: string, data: MCPConfigUpdateData) =>
    api.put<{ config_id: string }>(`/api/ai/mcp/${encodeURIComponent(configId)}`, data),

  // 删除 MCP 配置
  delete: (configId: string) =>
    api.delete<{ config_id: string }>(`/api/ai/mcp/${encodeURIComponent(configId)}`),

  // 切换启用/禁用状�?
  toggle: (configId: string) =>
    api.post<{ config_id: string; enabled: boolean }>(
      `/api/ai/mcp/${encodeURIComponent(configId)}/toggle`,
    ),

  // 热重载所有配�?
  reload: () => api.post<MCPReloadResponse>('/api/ai/mcp/reload'),

  // 从已配置�?MCP 服务器发现工�?
  discoverTools: (configId: string) =>
    api.get<MCPDiscoverToolsResponse>(`/api/ai/mcp/${encodeURIComponent(configId)}/tools`),

  // 从临时配置发现工具（不保存）
  discoverToolsFromConfig: (data: {
    name: string;
    transport?: MCPTransport;
    command?: string;
    args?: string[];
    env?: Record<string, string>;
    url?: string;
    headers?: Record<string, string>;
    /** 源码检出型变体：仓库地址，后端自动克隆到默认工作目录 */
    source_url?: string;
    requires_checkout?: boolean;
  }) => api.post<MCPDiscoverToolsResponse>('/api/ai/mcp/tools/discover', data),

  // �?JSON 导入 MCP 配置
  importConfig: (data: MCPImportRequest) =>
    api.post<MCPImportResponse>('/api/ai/mcp/tools/import', data),

  // 获取 MCP 预设列表
  getPresets: () => api.get<MCPPresetsResponse>('/api/ai/mcp/presets'),

  // ===================
  // MCP 工具参数映射配置 (mcp-tools-config)
  // ===================

  // 获取 MCP 工具配置列表
  getToolsConfigList: () => api.get<MCPToolsConfigListResponse>('/api/ai/mcp-tools-config/list'),

  // 获取指定 MCP 工具配置详情
  getToolsConfigDetail: (itemKey: string) =>
    api.get<MCPToolsConfigItem>(`/api/ai/mcp-tools-config/${encodeURIComponent(itemKey)}`),

  // 更新 MCP 工具配置（含 details 参数映射�?
  updateToolsConfig: (itemKey: string, data: MCPToolsConfigUpdateRequest) =>
    api.put<MCPToolsConfigUpdateResponse>(
      `/api/ai/mcp-tools-config/${encodeURIComponent(itemKey)}`,
      data,
    ),

  // 触发该服务的中文介绍 LLM 补全
  generateProfile: (configId: string) =>
    api.post<{ profile_status: string; scheduled: boolean }>(
      `/api/ai/mcp/${encodeURIComponent(configId)}/generate-profile`,
    ),

  // 采纳生成的中文介绍到用户描述
  adoptProfile: (configId: string) =>
    api.post<MCPConfig>(`/api/ai/mcp/${encodeURIComponent(configId)}/adopt-profile`),

  // ===================
  // 用户凭据绑定
  // ===================

  // 该服务的全部用户绑定行（凭据只露掩码尾号）
  getBindings: (configId: string) =>
    api.get<MCPBindingsResponse>(`/api/ai/mcp/${encodeURIComponent(configId)}/bindings`),

  // 用共享凭据值为勾选的主人身份批量落 admin_install 绑定
  adminBind: (configId: string, pairs: MCPBindPair[]) =>
    api.post<{ bound_count: number }>(`/api/ai/mcp/${encodeURIComponent(configId)}/bind`, {
      pairs,
    }),

  // 吊销一条用户绑定
  revokeBinding: (configId: string, botId: string, userId: string) =>
    api.delete<{ revoked: boolean }>(
      `/api/ai/mcp/${encodeURIComponent(configId)}/bindings/${encodeURIComponent(botId)}/${encodeURIComponent(userId)}`,
    ),

  // 订阅表「主人用户」候选（真实 master × bot 平台对，不去重）
  getBindCandidates: () => api.get<MCPBindCandidatesResponse>('/api/ai/mcp/bind-candidates'),
};

export interface MCPBindPair {
  bot_id: string;
  user_id: string;
}

export interface MCPBindCandidate extends MCPBindPair {
  bot_self_id: string;
  user_name: string;
}

export interface MCPBindCandidatesResponse {
  candidates: MCPBindCandidate[];
  count: number;
}

export interface MCPBindingItem {
  bot_id: string;
  user_id: string;
  bound_via: 'chat' | 'admin_install' | string;
  status: string;
  bound_at: number;
  last_ok_at: number;
  masked_creds: Record<string, string>;
}

export interface MCPBindingsResponse {
  bindings: MCPBindingItem[];
  count: number;
}

// ===================
// MCP 市场（ModelScope 广场）
// ===================

export interface MCPMarketEntry {
  qualified_name: string;
  name: string;
  chinese_name?: string;
  description?: string;
  categories?: string[];
  author?: string;
  logo_url?: string;
  view_count?: number;
  tags?: string[];
  source?: string;
}

export interface MCPMarketVariant {
  label?: string;
  name?: string;
  transport?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  /** true = 该 stdio 配置引用了仓库内脚本/占位路径，安装时后端自动克隆源码到默认工作目录 */
  requires_checkout?: boolean;
}

export interface MCPMarketToolParam {
  name: string;
  type?: string;
  required?: boolean;
  description?: string;
}

export interface MCPMarketTool {
  name: string;
  description?: string;
  params?: MCPMarketToolParam[];
}

export interface MCPMarketDetail extends MCPMarketEntry {
  variants: MCPMarketVariant[];
  default_variant?: number;
  readme?: string;
  source_url?: string;
  is_hosted?: boolean;
  is_verified?: boolean;
  page_url?: string;
  /** mcpmarket 源：认证方式中文说明 */
  auth_help?: string;
  /** mcpmarket 源：token 获取页 URL */
  obtain_url?: string;
  /** mcpmarket 源：env 变量的中文说明 */
  env_hints?: Record<string, string>;
  /** mcpmarket 源：工具清单（名称 + 中文说明 + 参数） */
  tools?: MCPMarketTool[];
}

export interface MCPMarketListData {
  entries: MCPMarketEntry[];
  /** 可浏览总数（未配 token 时按上游匿名窗口截断） */
  total: number;
  /** 上游真实总数（不受窗口截断） */
  upstream_total?: number;
  page: number;
  page_size: number;
  degraded: boolean;
  categories?: string[];
  /** sort!=default 时本地排序只覆盖有限条数，true 表示上游还有更多未参与排序 */
  truncated?: boolean;
  /** true 表示未配 token，上游只允许浏览前 100 条 */
  window_limited?: boolean;
  /** true 表示可装性判定仍在后台进行，本页只是已完成部分，稍后自动刷新即完整 */
  partial?: boolean;
}

export interface MCPMarketInstallPreview {
  name: string;
  transport: string;
  command: string;
  args: string[];
  url: string;
  headers: Record<string, string>;
  env: Record<string, string>;
  description: string;
  market_meta: MCPMarketMeta;
  tools?: MCPToolDefinition[];
  env_required: string[];
  runs_local_command: boolean;
  requires_checkout?: boolean;
  source_url?: string;
  runtime_check?: MCPRuntimeCheck | null;
  name_conflict: boolean;
  /** 后端探活判死链的 http 变体 URL：前端隐藏这些安装方式/拦截安装 */
  dead_urls?: string[];
}

export const mcpMarketApi = {
  // 广场列表（搜索/筛选/排序/分页，上游不可达时 degraded + 预置回落）
  list: (params: {
    search?: string;
    category?: string;
    hosted?: boolean;
    sort?: string;
    source?: string;
    page?: number;
    page_size?: number;
  }) => {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.category) query.set('category', params.category);
    if (params.hosted) query.set('hosted', 'true');
    if (params.sort && params.sort !== 'default') query.set('sort', params.sort);
    if (params.source && params.source !== 'all') query.set('source', params.source);
    if (params.page) query.set('page', String(params.page));
    if (params.page_size) query.set('page_size', String(params.page_size));
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return api.get<MCPMarketListData>(`/api/ai/mcp/market/entries${suffix}`);
  },

  // 服务详情（含全部传输变体）
  detail: (qualifiedName: string) =>
    api.get<MCPMarketDetail>(`/api/ai/mcp/market/entries/${qualifiedName}`),

  // 批量查询服务可用的传输方式（卡片徽章；详情缓存支撑）
  transports: (qualifiedNames: string[]) =>
    api.post<{ transports: Record<string, string[]> }>('/api/ai/mcp/market/transports', {
      qualified_names: qualifiedNames,
    }),

  // 按选定变体生成安装草稿（不落盘）
  installPreview: (qualifiedName: string, variantIndex = -1) =>
    api.post<MCPMarketInstallPreview>('/api/ai/mcp/market/install-preview', {
      qualified_name: qualifiedName,
      variant_index: variantIndex,
    }),

  // 后端代理 logo URL（本地缓存；失败 404，前端 onError 兜底）。
  // <img> 不走 ApiClient，必须像 getPluginIconUrl 一样把登录 token 拼进 query。
  logoUrl: (upstream: string) => {
    const base = `/api/ai/mcp/market/logo?u=${encodeURIComponent(upstream)}`;
    const token = getAuthToken();
    return resolveApiAssetUrl(token ? `${base}&token=${encodeURIComponent(token)}` : base);
  },
};

// ===================
// Git Update API
// ===================

export interface GitCommitInfo {
  hash: string;
  short_hash: string;
  author: string;
  date: string;
  message: string;
}

export interface GitPluginStatus {
  name: string;
  path: string;
  branch: string;
  is_git_repo: boolean;
  current_commit: GitCommitInfo | null;
  remote_url?: string;
  mirror?: MirrorDisplay;
  source_kind?: PluginSourceKind;
  upstream_host?: string;
  upstream_url?: string;
}

export interface GitCommitListResponse {
  plugin_name: string;
  branch: string;
  current_hash: string;
  commits: GitCommitInfo[];
}

export interface GitLocalCommitListResponse {
  plugin_name: string;
  branch: string;
  commits: GitCommitInfo[];
}

export interface GitCheckoutResponse {
  success: boolean;
  message: string;
}

export interface GitForceUpdateResponse {
  success: boolean;
  message: string;
  current_commit: GitCommitInfo | null;
}

export const gitUpdateApi = {
  // 获取所有插件的 Git 状�?
  getStatus: (fresh = false) => {
    const query = new URLSearchParams();
    if (fresh) query.set('fresh', 'true');
    const qs = query.toString();
    return api.get<GitPluginStatus[]>(`/api/git-update/status${qs ? `?${qs}` : ''}`);
  },

  // 获取单个插件�?Git 状�?
  getPluginStatus: (pluginName: string) =>
    api.get<GitPluginStatus>(`/api/git-update/status/${encodeURIComponent(pluginName)}`),

  // 获取远程 Commit 列表
  getRemoteCommits: (pluginName: string, maxCount?: number) => {
    const query = maxCount ? `?max_count=${maxCount}` : '';
    return api.get<GitCommitListResponse>(
      `/api/git-update/commits/${encodeURIComponent(pluginName)}${query}`,
    );
  },

  // 获取本地 Commit 历史
  getLocalCommits: (pluginName: string, maxCount?: number) => {
    const query = maxCount ? `?max_count=${maxCount}` : '';
    return api.get<GitLocalCommitListResponse>(
      `/api/git-update/local-commits/${encodeURIComponent(pluginName)}${query}`,
    );
  },

  // 回退到指�?Commit
  checkout: (pluginName: string, commitHash: string) =>
    api.post<GitCheckoutResponse>(`/api/git-update/checkout/${encodeURIComponent(pluginName)}`, {
      commit_hash: commitHash,
    }),

  // 普通更新（git fetch + git pull）
  // 注意：api.post 已解包信封，返回的是内层 data（GitForceUpdateResponse），不是 {status,msg,data}
  update: (pluginName: string) =>
    api.post<GitForceUpdateResponse>(`/api/git-update/update/${encodeURIComponent(pluginName)}`),

  // 强制更新（git reset --hard + git pull）
  forceUpdate: (pluginName: string) =>
    api.post<GitForceUpdateResponse>(
      `/api/git-update/force-update/${encodeURIComponent(pluginName)}`,
    ),

  // 更新全部插件
  updateAll: () => api.post('/api/git-update/update-all'),
};

// ===================
// Meme Management API
// ===================

export interface MemeRecord {
  meme_id: string;
  file_path: string;
  file_size: number;
  file_mime: string;
  width: number;
  height: number;
  source_group: string;
  folder: string;
  persona_hint: string;
  title: string;
  ocr_text: string;
  usage_hint: string;
  emotion_tags: string[];
  scene_tags: string[];
  description: string;
  custom_tags: string[];
  status: 'pending' | 'tagged' | 'manual' | 'pending_manual' | 'rejected';
  enabled: boolean;
  pack_ids: string[];
  nsfw_score: number;
  use_count: number;
  last_used_at: string | null;
  last_used_group: string;
  created_at: string;
  tagged_at: string | null;
  updated_at: string;
}

export interface MemeListResponse {
  records: MemeRecord[];
  total: number;
  page: number;
  page_size: number;
}

export interface MemeStatsData {
  total: number;
  status_counts: Record<string, number>;
  folder_counts: Record<string, number>;
  total_usage: number;
  incomplete_count?: number;
  enabled_count?: number;
  top_memes: {
    meme_id: string;
    title?: string;
    description: string;
    use_count: number;
    file_path: string;
  }[];
}

export interface MemePersona {
  persona_hint: string;
  count: number;
  folder: string;
}

export interface MemePackSummary {
  pack_id: string;
  name: string;
  member_count: number;
  tagged_count: number;
  bound_personas: string[];
  is_repo_pack?: boolean;
}

export interface MemeListParams {
  folder?: string;
  status?: string;
  sort?: string;
  page?: number;
  page_size?: number;
  q?: string;
  persona_hint?: string;
}

export interface MemeUpdateData {
  title?: string;
  ocr_text?: string;
  usage_hint?: string;
  description?: string;
  emotion_tags?: string[];
  scene_tags?: string[];
  custom_tags?: string[];
  persona_hint?: string;
  enabled?: boolean;
  pack_ids?: string[];
  status?: MemeRecord['status'];
}

export interface MemeBatchRetagParams {
  mode?: 'incomplete' | 'pending_only' | 'selected';
  pack_id?: string;
  meme_ids?: string[];
}

export interface MemeBatchUpdateParams {
  meme_ids: string[];
  enabled?: boolean;
  add_pack_id?: string;
  remove_pack_id?: string;
}

export const memeApi = {
  // 列表查询
  getList: (params: MemeListParams = {}) => {
    const searchParams = new URLSearchParams();
    if (params.folder) searchParams.set('folder', params.folder);
    if (params.status) searchParams.set('status', params.status);
    if (params.sort) searchParams.set('sort', params.sort);
    if (params.page) searchParams.set('page', String(params.page));
    if (params.page_size) searchParams.set('page_size', String(params.page_size));
    if (params.q) searchParams.set('q', params.q);
    if (params.persona_hint) searchParams.set('persona_hint', params.persona_hint);
    const query = searchParams.toString();
    return api.get<MemeListResponse>(`/api/meme/list${query ? `?${query}` : ''}`);
  },

  // 获取所有出现过的 persona_hint 及数量（按数量降序）
  getPersonas: () => api.get<MemePersona[]>('/api/meme/personas'),

  getPacks: () => api.get<MemePackSummary[]>('/api/meme/packs'),

  createPack: (name: string) =>
    api.post<{ pack_id: string; name: string }>('/api/meme/packs', { name }),

  renamePack: (packId: string, name: string) =>
    api.patch<{ pack_id: string; name: string }>(`/api/meme/packs/${encodeURIComponent(packId)}`, {
      name,
    }),

  listPackMembers: (packId: string, params: MemeListParams = {}) => {
    const searchParams = new URLSearchParams();
    if (params.status) searchParams.set('status', params.status);
    if (params.sort) searchParams.set('sort', params.sort);
    if (params.page) searchParams.set('page', String(params.page));
    if (params.page_size) searchParams.set('page_size', String(params.page_size));
    if (params.q) searchParams.set('q', params.q);
    const query = searchParams.toString();
    return api.get<MemeListResponse>(
      `/api/meme/packs/${encodeURIComponent(packId)}/members${query ? `?${query}` : ''}`,
    );
  },

  getPersonaPacks: (personaName: string) =>
    api.get<{ pack_ids: string[] }>(`/api/persona/${encodeURIComponent(personaName)}/meme_packs`),

  setPersonaPacks: (personaName: string, packIds: string[]) =>
    api.put<{ pack_ids: string[] }>(`/api/persona/${encodeURIComponent(personaName)}/meme_packs`, {
      pack_ids: packIds,
    }),

  exportPersonaBundle: (personaName: string) =>
    api.postBlob(`/api/persona/${encodeURIComponent(personaName)}/bundle/export`, {}),

  importPersonaBundle: async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    const token = getAuthToken();
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const response = await fetch(`${getCustomApiHost()}/api/persona/bundle/import`, {
      method: 'POST',
      headers,
      body: formData,
      credentials: 'include',
    });
    if (response.status === 401) handleUnauthorized();
    const data: ApiResponse<{ persona_name: string }> = await response.json();
    if (!response.ok || data.status !== 0) throw new Error(data.msg || 'Import failed');
    return data.data;
  },

  // 获取单条记录详情
  getDetail: (memeId: string) => api.get<MemeRecord>(`/api/meme/${memeId}`),

  // 获取原始图片 URL
  getImageUrl: (memeId: string) => {
    if (import.meta.env.VITE_DEMO) return demoMemeImageUrl(memeId);
    const base = getCustomApiHost();
    return `${base}/api/meme/image/${memeId}`;
  },

  getThumbUrl: (memeId: string) => {
    if (import.meta.env.VITE_DEMO) return demoMemeImageUrl(memeId);
    const base = getCustomApiHost();
    return `${base}/api/meme/thumb/${encodeURIComponent(memeId)}`;
  },

  // 更新标签/描述/归属
  update: (memeId: string, data: MemeUpdateData) => api.put<null>(`/api/meme/${memeId}`, data),

  // 移动表情包到目标文件�?
  move: (memeId: string, targetFolder: string) => {
    const formData = new URLSearchParams();
    formData.set('target_folder', targetFolder);
    return api.post<null>(`/api/meme/${memeId}/move`, Object.fromEntries(formData));
  },

  // 删除表情�?
  delete: (memeId: string) => api.delete<null>(`/api/meme/${memeId}`),

  // 手动上传表情�?
  upload: async (
    file: File,
    folder: string = 'common',
    autoTag: boolean = true,
    packId?: string,
  ) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', folder);
    formData.append('auto_tag', String(autoTag));
    if (packId) formData.append('pack_id', packId);

    const token = getAuthToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const base = getCustomApiHost();
    const response = await fetch(`${base}/api/meme/upload`, {
      method: 'POST',
      headers,
      body: formData,
      credentials: 'include',
    });

    if (response.status === 401) {
      handleUnauthorized();
    }

    if (!response.ok) {
      let errorMessage = `HTTP Error: ${response.status}`;
      try {
        const data = await response.json();
        if (data.msg) errorMessage = data.msg;
      } catch {
        /* ignore */
      }
      throw new Error(errorMessage);
    }

    const data: ApiResponse<{ meme_id: string }> = await response.json();
    if (data.status !== 0) throw new Error(data.msg || 'Upload failed');
    return data.data;
  },

  // 重新触发 VLM 打标
  retag: (memeId: string) => api.post<null>(`/api/meme/${memeId}/retag`),

  // 统计概览
  getStats: () => api.get<MemeStatsData>('/api/meme/stats'),

  // 批量删除表情�?
  batchDelete: (memeIds: string[]) =>
    api.post<{ success_count: number; failed: Array<{ meme_id: string; reason: string }> }>(
      '/api/meme/batch_delete',
      { meme_ids: memeIds },
    ),

  exportMemes: async (memeIds?: string[], folder?: string, packId?: string): Promise<Blob> => {
    const body: Record<string, unknown> = {};
    if (memeIds && memeIds.length > 0) body.meme_ids = memeIds;
    else if (packId) body.pack_id = packId;
    else if (folder) body.folder = folder;
    return api.postBlob('/api/meme/export', body);
  },

  // 省略包字段时，文件进入后端缺省目录 common，并成为「通用表情包」的成员。
  importMemes: async (
    file: File,
    skipExisting: boolean = true,
    autoTag: boolean = false,
    personaHint?: string,
    packId?: string,
    createPack?: boolean,
  ) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('skip_existing', String(skipExisting));
    formData.append('auto_tag', String(autoTag));
    if (personaHint && personaHint.length > 0) {
      formData.append('persona_hint', personaHint);
    }
    if (packId) formData.append('pack_id', packId);
    if (createPack !== undefined) formData.append('create_pack', String(createPack));

    const token = getAuthToken();
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const base = getCustomApiHost();
    const response = await fetch(`${base}/api/meme/import`, {
      method: 'POST',
      headers,
      body: formData,
      credentials: 'include',
    });

    if (response.status === 401) {
      handleUnauthorized();
    }

    if (!response.ok) {
      let errorMessage = `HTTP Error: ${response.status}`;
      try {
        const data = await response.json();
        if (data.msg) errorMessage = data.msg;
      } catch {
        /* ignore */
      }
      throw new Error(errorMessage);
    }

    const data: ApiResponse<{
      imported_count: number;
      skipped_count: number;
      imported_ids: string[];
      skipped_ids: string[];
      failed: Array<{ meme_id: string; reason: string }>;
    }> = await response.json();
    if (data.status !== 0) throw new Error(data.msg || 'Import failed');
    return data.data;
  },

  // 按条件批量清空：全库须 purge_all=true；条件清空须 status/folder/persona_hint 之一
  purge: (params: {
    confirm: true;
    purge_all?: boolean;
    status?: string;
    folder?: string;
    persona_hint?: string;
  }) =>
    api.post<{ purged_count: number; failed: Array<{ meme_id: string; reason: string }> }>(
      '/api/meme/purge',
      params,
    ),

  // 清除所有已拒绝的表情包（兼容旧接口）
  purgeRejected: () =>
    api.post<{ purged_count: number; failed: Array<{ meme_id: string; reason: string }> }>(
      '/api/meme/purge_rejected',
      {},
    ),

  // 批量重新识别（待补全 / 待手动 / 选中）
  batchRetagIncomplete: (params: MemeBatchRetagParams = { mode: 'incomplete' }) =>
    api.post<{
      retag_count: number;
      skipped_full?: number;
      failed: Array<{ meme_id: string; reason: string }>;
    }>('/api/meme/batch_retag_pending', params),

  // 兼容旧调用
  batchRetagPending: (params: MemeBatchRetagParams = { mode: 'pending_only' }) =>
    api.post<{
      retag_count: number;
      skipped_full?: number;
      failed: Array<{ meme_id: string; reason: string }>;
    }>('/api/meme/batch_retag_pending', params),

  // 批量启停 / 加入或移出表情包
  batchUpdate: (params: MemeBatchUpdateParams) =>
    api.post<{ updated_count: number; meme_ids: string[] }>('/api/meme/batch_update', params),

  addPackMembers: (packId: string, memeIds: string[]) =>
    api.post<{ added: string[] }>(`/api/meme/packs/${encodeURIComponent(packId)}/members`, {
      meme_ids: memeIds,
    }),

  removePackMembers: (packId: string, memeIds: string[]) =>
    api.delete<{ removed: string[] }>(`/api/meme/packs/${encodeURIComponent(packId)}/members`, {
      meme_ids: memeIds,
    }),
};

// ===================
// AI Session Logs API - /api/ai/session_logs
// ===================

export type SessionLogEntryType =
  | 'session_created'
  | 'session_resumed'
  | 'session_ended'
  | 'system_prompt'
  | 'run_start'
  | 'run_end'
  | 'user_input'
  | 'thinking'
  | 'tool_call'
  | 'tool_return'
  | 'text_output'
  | 'output_block'
  | 'system_injection'
  | 'result'
  | 'token_usage'
  | 'error'
  | 'node_transition'
  | 'agent_linked'
  | 'tools_list'
  | 'tools_change'
  | 'step_usage'
  | 'proactive_emission'
  | 'history_reset'
  | 'mode_change'
  | (string & {}); // 允许后端新增类型，前端不崩溃

// history_reset entry 的 data.reason 子类型（前端按其画不同色块）
export type HistoryResetReason = 'user_clear' | 'persona_switch' | 'auto_compact' | (string & {});

// mode_change entry 的 data.mode 子类型（reactive=被动/用户发话，proactive=主动/AI 发言）
export type InteractionMode = 'reactive' | 'proactive' | (string & {});

export interface LinkedAgent {
  agent_type: string; // "sub_agent" | "peer_agent" | "parent_agent" | "proactive_generator"
  session_id: string;
  session_uuid: string;
  persona_name: string | null;
  create_by: string | null;
  log_file: string | null;
  linked_at: number;
  entry_count: number;
  type_counts: Record<string, number>;
  is_active: boolean | null;
  source: 'memory' | 'disk' | 'unavailable';
}

export interface SessionLogEntry {
  type: SessionLogEntryType;
  timestamp: number;
  data: Record<string, unknown>;
}

// 逻辑会话链中单个分段的轻量元数据（供前端按 segment_index 顺序懒加载各分段详情）
export interface SegmentMeta {
  segment_index: number;
  session_uuid: string | null;
  session_id: string;
  file_name: string | null;
  entry_count: number;
  created_at: number;
  updated_at: number;
  ended_at: number | null;
  is_active: boolean;
  source: 'memory' | 'disk';
}

// 按模型归并的计价单元（同模型合并即可线性计价，供费用估算）
export interface SessionUsageModelUnit {
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
}

// 会话链 token 用量聚合：覆盖链内全部分段（含未懒加载段），由 /usage 接口或列表卡片携带
export interface SessionChainUsage {
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  runs: number;
  models: SessionUsageModelUnit[];
}

export interface SessionLogSummary {
  session_id: string;
  session_uuid: string;
  persona_name: string;
  create_by: string;
  task_kind?: string | null;
  is_subagent: boolean;
  // 逻辑会话链身份：一条会话窗口内多物理分段共享 chain_id，列表按此归并成一张卡片
  chain_id: string;
  segment_index: number;
  created_at: number;
  created_at_str: string | null;
  updated_at: number;
  updated_at_str: string | null;
  ended_at: number | null;
  ended_at_str: string | null;
  duration_seconds: number | null;
  entry_count: number;
  type_counts: Record<string, number>;
  is_active: boolean;
  source: 'memory' | 'disk';
  file_name: string | null;
  linked_agents: LinkedAgent[];
  linked_agent_count: number;
  // 链卡片专有：分段数与各分段有序元数据（单分段会话 segment_count===1）
  segment_count?: number;
  segments?: SegmentMeta[];
  // 整链用量：仅当全部分段摘要齐备时由后端携带；缺省调 getChainUsage 补齐
  usage?: SessionChainUsage;
}

export interface SessionLogListResponse {
  items: SessionLogSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface SessionLogDetail {
  session_id: string;
  session_uuid: string;
  persona_name: string;
  create_by: string;
  task_kind?: string | null;
  is_subagent: boolean;
  chain_id?: string;
  segment_index?: number;
  prev_segment?: string | null;
  created_at: number;
  updated_at: number;
  ended_at: number | null;
  entry_count: number;
  entries: SessionLogEntry[];
  linked_agents: LinkedAgent[];
  linked_agent_count: number;
  source: 'memory' | 'disk';
  is_active: boolean;
}

export interface SessionLogStatsOverview {
  total: number;
  today_count: number;
  active_count: number;
  memory_count: number;
  disk_count: number;
  create_by_distribution: Record<string, number>;
  linked_agent_total: number;
  linked_agent_by_type: Record<string, number>;
  log_path: string;
}

export interface SessionLogCategory {
  create_by: string;
  label: string;
  description: string;
  group: string;
  count: number;
  active_count: number;
  subagent_count: number;
}

export interface SessionLogTaskKindCount {
  count: number;
  active_count: number;
  subagent_count: number;
}

export interface SessionLogPersonaCount {
  persona_name: string;
  count: number;
  active_count: number;
}

export interface SessionLogCategoriesResponse {
  categories: SessionLogCategory[];
  groups: Record<string, number>;
  total: number;
  task_kinds?: Record<string, SessionLogTaskKindCount>;
  unmapped?: SessionLogCategory[];
  personas?: SessionLogPersonaCount[];
}

export interface LinkedAgentsResponse {
  session_id: string;
  session_uuid: string | null;
  linked_agents: LinkedAgent[];
  total: number;
  by_type: Record<string, number>;
}

export const aiSessionLogsApi = {
  // 获取统一日志列表（合并内存活�?+ 磁盘持久化）
  getLogs: (
    params: {
      session_id?: string;
      search?: string;
      create_by?: string;
      task_kind?: string;
      unmapped_only?: boolean;
      persona_name?: string;
      is_active?: boolean;
      date_from?: string;
      date_to?: string;
      limit?: number;
      offset?: number;
    } = {},
  ) => {
    const query = new URLSearchParams();
    if (params.session_id) query.set('session_id', params.session_id);
    if (params.search) query.set('search', params.search);
    if (params.create_by) query.set('create_by', params.create_by);
    if (params.task_kind) query.set('task_kind', params.task_kind);
    if (params.unmapped_only) query.set('unmapped_only', 'true');
    if (params.persona_name) query.set('persona_name', params.persona_name);
    if (params.is_active !== undefined) query.set('is_active', String(params.is_active));
    if (params.date_from) query.set('date_from', params.date_from);
    if (params.date_to) query.set('date_to', params.date_to);
    if (params.limit !== undefined) query.set('limit', String(params.limit));
    if (params.offset !== undefined) query.set('offset', String(params.offset));
    const queryStr = query.toString();
    return api.get<SessionLogListResponse>(`/api/ai/session_logs${queryStr ? `?${queryStr}` : ''}`);
  },

  // 获取日志详情（推荐：查询参数版，避免路径参数中特殊字符导致的路由匹配问题�?
  getLogDetail: (sessionId: string, sessionUuid?: string) => {
    const query = new URLSearchParams();
    query.set('session_id', sessionId);
    if (sessionUuid) query.set('session_uuid', sessionUuid);
    return api.get<SessionLogDetail>(`/api/ai/session_logs/detail?${query.toString()}`);
  },

  // 按文件名读取磁盘日志（调试用�?
  getFileLog: (fileName: string) =>
    api.get<SessionLogDetail>(`/api/ai/session_logs/file/${encodeURIComponent(fileName)}`),

  // 获取会话关联 Agent 列表
  getLinkedAgents: (sessionId: string, agentType?: string) => {
    const query = new URLSearchParams();
    if (agentType) query.set('agent_type', agentType);
    const queryStr = query.toString();
    return api.get<LinkedAgentsResponse>(
      `/api/ai/session_logs/${encodeURIComponent(sessionId)}/linked_agents${queryStr ? `?${queryStr}` : ''}`,
    );
  },

  // 获取整条会话链的 token 用量（覆盖全部分段，含未懒加载段）
  getChainUsage: (chainId: string) => {
    const query = new URLSearchParams();
    query.set('chain_id', chainId);
    return api.get<SessionChainUsage>(`/api/ai/session_logs/usage?${query.toString()}`);
  },

  // 获取日志统计概览
  getStatsOverview: () => api.get<SessionLogStatsOverview>('/api/ai/session_logs/stats/overview'),

  // 获取日志分类（按会话来源聚合�?
  getCategories: () => api.get<SessionLogCategoriesResponse>('/api/ai/session_logs/categories'),
};

// ===================
// Agent Debug API - /api/agent_debug
// ===================

export interface AgentDebugMemoryEdge {
  id: string;
  fact: string;
  source_entity_id: string;
  target_entity_id: string;
  mention_count: number;
  decay_score: number;
  valid_at: string | null;
  invalid_at: string | null;
  last_accessed: string | null;
}

export interface AgentDebugMemoryConflict {
  id: string;
  fact_signature: string;
  summary: string;
  created_at: string | null;
}

export const agentDebugApi = {
  getMemoryEdges: (params: { scope_key: string; include_invalid?: boolean; limit?: number }) => {
    const query = new URLSearchParams();
    query.set('scope_key', params.scope_key);
    if (params.include_invalid !== undefined)
      query.set('include_invalid', String(params.include_invalid));
    if (params.limit !== undefined) query.set('limit', String(params.limit));
    return api.get<AgentDebugMemoryEdge[]>(`/api/agent_debug/memory/edges?${query.toString()}`);
  },

  invalidateMemoryEdge: (edgeId: string) =>
    api.post<{ edge_id: string }>(
      `/api/agent_debug/memory/edge/${encodeURIComponent(edgeId)}/invalidate`,
    ),

  getMemoryConflicts: (params: { scope_key: string; limit?: number }) => {
    const query = new URLSearchParams();
    query.set('scope_key', params.scope_key);
    if (params.limit !== undefined) query.set('limit', String(params.limit));
    return api.get<AgentDebugMemoryConflict[]>(
      `/api/agent_debug/memory/conflicts?${query.toString()}`,
    );
  },
};

// ===================
// AI Kanban API - /api/ai/kanban
// ===================

export type AIKanbanColumnKey = 'target' | 'progress' | 'Done' | 'Blocked' | 'failed';
export type AIKanbanTaskKind = 'root' | 'subtask';

export interface AIKanbanCard {
  kind: AIKanbanTaskKind;
  id: string;
  root_task_id: string;
  parent_task_id: string | null;
  ordinal: number;
  display: string;
  goal: string;
  status: string;
  kanban_column: AIKanbanColumnKey;
  agent_profile: string;
  persona_name: string;
  /** 触发来源审计（历史任务为空） */
  trigger_source?: string;
  trigger_actor?: string;
  trigger_ref?: string;
  recurring_trigger?: string | null;
  recurring_status?: string;
  dependency_task_ids: string[];
  not_before: string | null;
  respawn_count: number;
  failure_reason: string | null;
  input_artifact_ids: string[];
  output_artifact_id: string | null;
  workspace_path: string;
  subtask_count: number;
  subtask_done_count: number;
  created_at: string | null;
  updated_at: string | null;
}

export interface AIKanbanBoardSummary {
  task_count: number;
  subtask_count: number;
  updated_at: string | null;
}

export interface AIKanbanBoardResponse {
  columns: Record<AIKanbanColumnKey, AIKanbanCard[]>;
  summary: AIKanbanBoardSummary;
}

export interface AIKanbanTaskLog {
  event_type: string;
  content: string;
  timestamp: string | null;
  step_id?: string | null;
}

export interface AIKanbanArtifactBrief {
  id: string;
  kind?: string;
  artifact_kind?: string;
  summary: string;
  mime: string;
  size_bytes: number;
  from_profile: string;
  created_at: string | null;
}

export interface AIKanbanTaskDetail {
  task: AIKanbanCard;
  root: AIKanbanCard;
  subtasks: AIKanbanCard[];
  logs: AIKanbanTaskLog[];
  artifacts: AIKanbanArtifactBrief[];
}

export interface AIKanbanCreateSubtaskRequest {
  description: string;
  agent_profile: string;
  depends_on: number[];
}

export interface AIKanbanCreateTaskRequest {
  goal: string;
  persona_name: string;
  bot_id?: string;
  owner_user_id?: string;
  interval_hours?: number;
  subtasks: AIKanbanCreateSubtaskRequest[];
}

export interface AIKanbanCreateTaskResponse {
  task: AIKanbanCard;
  subtasks: AIKanbanCard[];
}

export interface AIKanbanPatchSubtaskRequest {
  display_name?: string;
  goal?: string;
  agent_profile?: string;
  dependency_task_ids?: string[];
  not_before?: string | null;
  params_override?: Record<string, unknown>;
}

export interface AIKanbanCapabilityCandidate {
  node_id: string;
  display_name: string;
  when_to_use: string;
  match_keywords: string[];
  tool_names: string[];
  source: string;
}

export interface AIKanbanCapabilityCandidatesResponse {
  count: number;
  items: AIKanbanCapabilityCandidate[];
}

export interface AIKanbanSuggestedSubtask {
  description: string;
  required_capability: string;
  agent_profile: string;
  depends_on: number[];
  not_before: string | null;
  params_hint: Record<string, unknown>;
}

export interface AIKanbanEvaluateMeshResponse {
  covered: boolean;
  missing_capabilities: string[];
  available_profiles: string[];
  suggested_subtasks: AIKanbanSuggestedSubtask[];
  risk_notes: string[];
  summary: string;
  owner_user_id: string;
  user_goal: string;
  created_at: number;
}

export interface AIArtifactItem {
  id: string;
  root_task_id: string;
  task_id: string;
  parent_task_id: string | null;
  from_profile: string;
  artifact_kind: string;
  mime: string;
  summary: string;
  size_bytes: number;
  has_inline: boolean;
  has_payload_path: boolean;
  payload_path: string;
  created_at: string | null;
  expires_at: string | null;
}

export interface AIOutputsIndexStatus {
  ready: boolean;
  indexing: boolean;
  failed?: boolean;
  indexed_artifacts: number;
  indexed_tool_outputs: number;
  total_artifacts: number;
  total_tool_outputs: number;
}

export const aiOutputsApi = {
  indexStatus: () => api.get<AIOutputsIndexStatus>('/api/ai/outputs/index-status'),
  reconcileIndex: () => api.post<AIOutputsIndexStatus>('/api/ai/outputs/index-reconcile'),
};

export interface AIArtifactListResponse {
  count: number;
  items: AIArtifactItem[];
  /** 过滤后的总条数。旧后端没有这个字段时，前端把本页当成全部。 */
  total?: number;
  limit?: number;
  offset?: number;
  has_more?: boolean;
  search_engine?: 'fts' | 'sql' | string;
  index_status?: AIOutputsIndexStatus;
}

export interface AIArtifactDetail extends AIArtifactItem {
  payload_preview: string | null;
  /** text | image | binary — 图片与二进制文件勿当文本预览 */
  payload_kind?: 'text' | 'image' | 'binary' | string;
  raw_url?: string | null;
  /** 关键词检索时的正文命中上下文片段 */
  match_snippets?: string[];
  /** 触发来源审计（历史任务为空） */
  trigger_source?: string;
  trigger_actor?: string;
  trigger_ref?: string;
  recurring_trigger?: string | null;
}

export interface AIArtifactFromProfile {
  from_profile: string;
  count: number;
}

export interface AIArtifactFromProfilesResponse {
  items: AIArtifactFromProfile[];
  count: number;
  artifact_kinds?: string[];
}

export interface AIWorkspaceFile {
  path: string;
  size_bytes: number;
  modified_at: string | null;
}

export interface AIWorkspaceFilesResponse {
  workspace: string;
  files: AIWorkspaceFile[];
}

export interface AIKanbanBulkDeleteParams {
  scope_key?: string;
  bot_id?: string;
  group_id?: string;
  owner_user_id?: string;
  status?: string;
  trigger_source?: string;
  delete_files?: boolean;
  include_instances?: boolean;
}

export interface AIKanbanBulkDeleteResponse {
  deleted_count: number;
  failed_count: number;
  matched_count: number;
  tasks_deleted: number;
  logs_deleted: number;
  artifacts_deleted: number;
  files_deleted: number;
  dirs_deleted: number;
  unscheduled_jobs: number;
  root_ids: string[];
  failed_root_ids: string[];
}

export const aiKanbanApi = {
  getBoard: (
    params: {
      scope_key?: string;
      bot_id?: string;
      group_id?: string;
      owner_user_id?: string;
      include_children?: boolean;
      status?: string;
      trigger_source?: string;
    } = {},
  ) => {
    const query = new URLSearchParams();
    if (params.scope_key) query.set('scope_key', params.scope_key);
    if (params.bot_id) query.set('bot_id', params.bot_id);
    if (params.group_id) query.set('group_id', params.group_id);
    if (params.owner_user_id) query.set('owner_user_id', params.owner_user_id);
    if (params.include_children !== undefined)
      query.set('include_children', String(params.include_children));
    if (params.status) query.set('status', params.status);
    if (params.trigger_source) query.set('trigger_source', params.trigger_source);
    const queryStr = query.toString();
    return api.get<AIKanbanBoardResponse>(`/api/ai/kanban/board${queryStr ? `?${queryStr}` : ''}`);
  },

  getTaskDetail: (taskId: string, logLimit = 200) =>
    api.get<AIKanbanTaskDetail>(
      `/api/ai/kanban/tasks/${encodeURIComponent(taskId)}?log_limit=${logLimit}`,
    ),

  createTaskTree: (data: AIKanbanCreateTaskRequest) =>
    api.post<AIKanbanCreateTaskResponse>('/api/ai/kanban/tasks', data),

  pauseTask: (taskId: string) =>
    api.post<{ task_id: string }>(`/api/ai/kanban/tasks/${encodeURIComponent(taskId)}/pause`),

  resumeTask: (taskId: string) =>
    api.post<{ task_id: string }>(`/api/ai/kanban/tasks/${encodeURIComponent(taskId)}/resume`),

  failTask: (taskId: string, data: { reason: string; cascade?: boolean }) =>
    api.post<{ task_id: string }>(`/api/ai/kanban/tasks/${encodeURIComponent(taskId)}/fail`, data),

  hardDeleteTask: (
    taskId: string,
    options?: { delete_files?: boolean; include_instances?: boolean },
  ) => {
    const query = new URLSearchParams();
    if (options?.delete_files !== undefined)
      query.set('delete_files', String(options.delete_files));
    if (options?.include_instances !== undefined)
      query.set('include_instances', String(options.include_instances));
    const queryStr = query.toString();
    return api.delete<{
      tasks_deleted: number;
      logs_deleted: number;
      artifacts_deleted: number;
      files_deleted: number;
      dirs_deleted: number;
      unscheduled_jobs: number;
    }>(`/api/ai/kanban/tasks/${encodeURIComponent(taskId)}/hard${queryStr ? `?${queryStr}` : ''}`);
  },

  bulkHardDeleteTasks: (params: AIKanbanBulkDeleteParams) => {
    const query = new URLSearchParams();
    if (params.scope_key) query.set('scope_key', params.scope_key);
    if (params.bot_id) query.set('bot_id', params.bot_id);
    if (params.group_id) query.set('group_id', params.group_id);
    if (params.owner_user_id) query.set('owner_user_id', params.owner_user_id);
    if (params.status) query.set('status', params.status);
    if (params.trigger_source) query.set('trigger_source', params.trigger_source);
    if (params.delete_files !== undefined) query.set('delete_files', String(params.delete_files));
    if (params.include_instances !== undefined)
      query.set('include_instances', String(params.include_instances));
    return api.delete<AIKanbanBulkDeleteResponse>(`/api/ai/kanban/tasks?${query.toString()}`);
  },

  respawnSubtask: (
    taskId: string,
    data: {
      new_description?: string;
      new_params?: Record<string, unknown>;
      new_agent_profile?: string;
    },
  ) =>
    api.post<{ task_id: string }>(
      `/api/ai/kanban/subtasks/${encodeURIComponent(taskId)}/respawn`,
      data,
    ),

  approveSubtask: (taskId: string, data: { approved: boolean; note?: string }) =>
    api.post<{ task_id: string }>(
      `/api/ai/kanban/subtasks/${encodeURIComponent(taskId)}/approve`,
      data,
    ),

  patchSubtask: (taskId: string, data: AIKanbanPatchSubtaskRequest) =>
    api.patch<AIKanbanCard>(`/api/ai/kanban/subtasks/${encodeURIComponent(taskId)}`, data),

  getCandidates: () =>
    api.get<AIKanbanCapabilityCandidatesResponse>('/api/ai/capability-agents/kanban-candidates'),

  evaluateMesh: (data: { user_goal: string; owner_user_id?: string; persona_name?: string }) =>
    api.post<AIKanbanEvaluateMeshResponse>('/api/ai/capability-agents/evaluate-mesh', data),

  getArtifacts: (params: { root_task_id?: string; task_id?: string }) => {
    const query = new URLSearchParams();
    if (params.root_task_id) query.set('root_task_id', params.root_task_id);
    if (params.task_id) query.set('task_id', params.task_id);
    return api.get<AIArtifactListResponse>(`/api/ai/artifacts?${query.toString()}`);
  },

  getArtifactDetail: (resId: string) =>
    api.get<AIArtifactDetail>(`/api/ai/artifacts/${encodeURIComponent(resId)}`),

  deleteArtifact: (resId: string) =>
    api.delete<{ id: string }>(`/api/ai/artifacts/${encodeURIComponent(resId)}`),

  extendArtifactTtl: (resId: string, days = 30) =>
    api.post<{ id: string }>(
      `/api/ai/artifacts/${encodeURIComponent(resId)}/extend-ttl?days=${days}`,
    ),

  downloadArtifactRaw: (resId: string) =>
    api.downloadBlob(`/api/ai/artifacts/${encodeURIComponent(resId)}/raw`),

  getWorkspaceFiles: (taskId: string) =>
    api.get<AIWorkspaceFilesResponse>(
      `/api/ai/kanban/tasks/${encodeURIComponent(taskId)}/workspace/files`,
    ),

  downloadWorkspaceFile: (taskId: string, path: string) =>
    api.downloadBlob(
      `/api/ai/kanban/tasks/${encodeURIComponent(taskId)}/workspace/files/raw?path=${encodeURIComponent(path)}`,
    ),

  importWorkspaceFile: (taskId: string, file: File, subPath?: string) => {
    const formData = new FormData();
    formData.append('upload', file);
    const query = subPath ? `?sub_path=${encodeURIComponent(subPath)}` : '';
    return api.postFormData<{
      task_id: string;
      path: string;
      size_bytes: number;
      artifact_ids: string[];
    }>(`/api/ai/kanban/tasks/${encodeURIComponent(taskId)}/workspace/import${query}`, formData);
  },

  submitPatch: (taskId: string, data: { patch_text: string; summary: string; mime?: string }) =>
    api.post<{ artifact_id: string; warning: string }>(
      `/api/ai/kanban/tasks/${encodeURIComponent(taskId)}/workspace/apply-patch`,
      data,
    ),
};

/** FileOS 工具落盘（/ai-tool-outputs）：SQL 真身 + 可选磁盘 + Qdrant 索引。 */
export interface AIToolOutputItem {
  id: string;
  tool_name: string;
  profile: string;
  summary: string;
  owner_user_id: string;
  scope_key: string;
  session_id: string;
  task_id: string;
  root_task_id: string;
  date_str: string;
  res_handle: string;
  size_bytes: number;
  has_inline: boolean;
  has_payload_path: boolean;
  payload_path: string;
  content_hash: string;
  created_at: string | null;
  expires_at: string | null;
}

export interface AIToolOutputListResponse {
  items: AIToolOutputItem[];
  count: number;
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
  search_engine?: 'fts' | 'sql' | string;
  index_status?: AIOutputsIndexStatus;
}

export interface AIToolOutputDetail extends AIToolOutputItem {
  payload_preview: string | null;
  payload_truncated: boolean;
  payload_full_chars: number;
  match_snippets?: string[];
}

export const aiToolOutputsApi = {
  list: (opts?: {
    tool_name?: string;
    owner_user_id?: string;
    scope_key?: string;
    session_id?: string;
    root_task_id?: string;
    keyword?: string;
    search_body?: boolean;
    created_from?: string;
    created_to?: string;
    include_expired?: boolean;
    limit?: number;
    offset?: number;
  }) => {
    const query = new URLSearchParams();
    if (opts?.tool_name) query.set('tool_name', opts.tool_name);
    if (opts?.owner_user_id) query.set('owner_user_id', opts.owner_user_id);
    if (opts?.scope_key) query.set('scope_key', opts.scope_key);
    if (opts?.session_id) query.set('session_id', opts.session_id);
    if (opts?.root_task_id) query.set('root_task_id', opts.root_task_id);
    if (opts?.keyword) query.set('keyword', opts.keyword);
    if (opts?.search_body) query.set('search_body', 'true');
    if (opts?.created_from) query.set('created_from', opts.created_from);
    if (opts?.created_to) query.set('created_to', opts.created_to);
    if (opts?.include_expired) query.set('include_expired', 'true');
    if (opts?.limit !== undefined) query.set('limit', String(opts.limit));
    if (opts?.offset !== undefined) query.set('offset', String(opts.offset));
    const qs = query.toString();
    return api.get<AIToolOutputListResponse>(`/api/ai/tool-outputs${qs ? `?${qs}` : ''}`);
  },
  toolNames: () => api.get<{ tool_names: string[] }>('/api/ai/tool-outputs/meta/tool-names'),
  getDetail: (id: string, previewChars = 12000, keyword?: string) => {
    const query = new URLSearchParams();
    query.set('preview_chars', String(previewChars));
    if (keyword?.trim()) query.set('keyword', keyword.trim());
    return api.get<AIToolOutputDetail>(
      `/api/ai/tool-outputs/${encodeURIComponent(id)}?${query.toString()}`,
    );
  },
  delete: (id: string) =>
    api.delete<{ id: string; deleted: number }>(`/api/ai/tool-outputs/${encodeURIComponent(id)}`),
  batchDelete: (ids: string[]) =>
    api.post<{ deleted: number; ids: string[] }>('/api/ai/tool-outputs/batch-delete', { ids }),
  downloadRaw: (id: string) =>
    api.downloadBlob(`/api/ai/tool-outputs/${encodeURIComponent(id)}/raw`),
};

export interface AutonomyStepView {
  step_index: number;
  tool_name: string;
  args_summary: string;
  output_text: string;
  is_error: boolean;
  resource_ids: string[];
  duration_ms: number;
}

export interface AutonomyFactView {
  verified_tools: string[];
  factual_observations: string[];
  generated_resources: string[];
  has_substantive_outcome: boolean;
}

export interface AutonomyActivity {
  id: number;
  persona_name: string;
  bot_id: string;
  bot_self_id: string;
  drive_kind: string;
  target_user_id: string;
  target_session_key: string;
  plugins_used: string[];
  steps: AutonomyStepView[];
  fact_pack: AutonomyFactView;
  summary: string;
  open_trails: string[];
  delivery_mode: string;
  step_count: number;
  duration_ms: number;
  session_id: string;
  created_at: number;
}

export interface AutonomyFeed {
  items: AutonomyActivity[];
  total: number;
  latest: AutonomyActivity[];
  personas: string[];
}

/** 产出物页「自主行动」页签。`persona_name` 为空时跨人格。 */
export const autonomyApi = {
  feed: (opts?: { personaName?: string; limit?: number; offset?: number }) => {
    const query = new URLSearchParams();
    if (opts?.personaName) query.set('persona_name', opts.personaName);
    if (opts?.limit !== undefined) query.set('limit', String(opts.limit));
    if (opts?.offset !== undefined) query.set('offset', String(opts.offset));
    const qs = query.toString();
    return api.get<AutonomyFeed>(`/api/autonomy/feed${qs ? `?${qs}` : ''}`);
  },
};

/**
 * AI Artifacts 全局浏览（/ai-artifacts 页面专用）。
 * 后端 `artifacts_api.list_artifacts`：
 * - 不传 `root_task_id` / `task_id` 时必须带 `scope=all`，否则后端返回 require_filter
 * - `limit` / `offset` 分页；`total` 是过滤后的总条数，`count` 是本页条数
 *
 * `scope='all'` 用于显式告诉后端走「全局浏览」分支。传空 rootTaskId + scope='all'
 * 即按 created_at 倒序分页。
 */
export const aiArtifactsApi = {
  listByRoot: (
    rootTaskId: string,
    opts?: {
      includeExpired?: boolean;
      limit?: number;
      offset?: number;
      scope?: string;
      fromProfile?: string;
      artifactKind?: string;
      keyword?: string;
      searchBody?: boolean;
      createdFrom?: string;
      createdTo?: string;
    },
  ) => {
    const query = new URLSearchParams();
    if (rootTaskId) query.set('root_task_id', rootTaskId);
    if (opts?.scope) query.set('scope', opts.scope);
    if (opts?.fromProfile) query.set('from_profile', opts.fromProfile);
    if (opts?.artifactKind) query.set('artifact_kind', opts.artifactKind);
    if (opts?.keyword) query.set('keyword', opts.keyword);
    if (opts?.searchBody) query.set('search_body', 'true');
    if (opts?.createdFrom) query.set('created_from', opts.createdFrom);
    if (opts?.createdTo) query.set('created_to', opts.createdTo);
    if (opts?.includeExpired) query.set('include_expired', 'true');
    if (opts?.limit !== undefined) query.set('limit', String(opts.limit));
    if (opts?.offset !== undefined) query.set('offset', String(opts.offset));
    const qs = query.toString();
    return api.get<AIArtifactListResponse>(`/api/ai/artifacts${qs ? `?${qs}` : ''}`);
  },
  listByTask: (
    taskId: string,
    opts?: { includeExpired?: boolean; limit?: number; offset?: number },
  ) => {
    const query = new URLSearchParams();
    query.set('task_id', taskId);
    if (opts?.includeExpired) query.set('include_expired', 'true');
    if (opts?.limit !== undefined) query.set('limit', String(opts.limit));
    if (opts?.offset !== undefined) query.set('offset', String(opts.offset));
    return api.get<AIArtifactListResponse>(`/api/ai/artifacts?${query.toString()}`);
  },
  fromProfiles: (opts?: { includeExpired?: boolean }) => {
    const query = new URLSearchParams();
    if (opts?.includeExpired) query.set('include_expired', 'true');
    const qs = query.toString();
    return api.get<AIArtifactFromProfilesResponse>(
      `/api/ai/artifacts/from-profiles${qs ? `?${qs}` : ''}`,
    );
  },
  getDetail: (resId: string, keyword?: string) => {
    const query = new URLSearchParams();
    if (keyword?.trim()) query.set('keyword', keyword.trim());
    const qs = query.toString();
    return api.get<AIArtifactDetail>(
      `/api/ai/artifacts/${encodeURIComponent(resId)}${qs ? `?${qs}` : ''}`,
    );
  },
  delete: (resId: string) =>
    api.delete<{ res_id: string }>(`/api/ai/artifacts/${encodeURIComponent(resId)}`),
  extendTtl: (resId: string, days = 30) =>
    api.post<{ res_id: string; expires_at: string }>(
      `/api/ai/artifacts/${encodeURIComponent(resId)}/extend-ttl?days=${days}`,
    ),
  downloadRaw: (resId: string) =>
    api.downloadBlob(`/api/ai/artifacts/${encodeURIComponent(resId)}/raw`),
};

/**
 * Batch Push（/batch-push 页面专用）。
 * 后端 `/api/BatchPush` 走 `push_text` / `push_tag` / `push_bot` / `push_bot_self_id`；
 * 前端需要先拉一批可选的 bot / bot_self_id / group / user —— 见 `/api/BatchPush/targets`。
 *
 * 精准推送四维：
 * - `push_bot`：WS 连接（gss.active_bot key）；空 = 全部 active
 * - tag 中的平台 `bot_id`：如 onebot / telegram
 * - `push_bot_self_id`（或 tag 第三段）：机器人账号 ID
 * - tag 中的 g:/u:/ALL*：发送对象
 *
 * targets 端点从 v2026-07 起分页 + 筛选；v2026-08 起额外返回 `bot_self_ids`：
 * - 支持 `bot_id`（**平台** id，非 WS key）/ `bot_self_id` / `kind`（all|group|user） / `q`
 * - 宏（ALLGROUP/ALLUSER）只在第一页 + 未指定 bot_id 时返回一次
 * - 返回：`{ bots, bot_self_ids, items, total, limit, offset, has_more }`
 * - 注意：`bots[].bot_id` 是 WS 连接 key，与 query `bot_id`（平台）不是同一维度
 *
 * push_tag 格式：
 * - `ALLUSER` / `ALLGROUP`
 * - `g:<id>|<bot_id>` / `u:<id>|<bot_id>`
 * - `g:<id>|<bot_id>|<bot_self_id>` / `u:<id>|<bot_id>|<bot_self_id>`（单条覆盖 self_id）
 */
export interface BatchPushTargetItem {
  kind: 'group' | 'user' | 'macro';
  bot_id: string;
  /** 目标表本身通常无 self_id；字段预留，宏/列表项可能为空串 */
  bot_self_id?: string;
  label: string;
  value: string;
  /** 群名 / 用户昵称（旧后端可能缺省） */
  name?: string;
  /** 群头像 / 用户头像（旧后端可能缺省） */
  avatar_url?: string;
}

/** active WS 连接（用于 push_bot） */
export interface BatchPushBotOption {
  bot_id: string;
  name: string;
  ws_bot_id?: string;
  connected?: boolean;
}

/**
 * 已知机器人账号实例（平台 bot_id + bot_self_id）。
 * `id` 形如 `bot_self_id:bot_id`，与 Dashboard 选择器一致。
 */
export interface BatchPushBotSelfOption {
  id: string;
  bot_id: string;
  bot_self_id: string;
  label: string;
}

export interface BatchPushTargetsResponse {
  bots: BatchPushBotOption[];
  /** 后端 v2026-08+；旧后端可能缺省 */
  bot_self_ids?: BatchPushBotSelfOption[];
  items: BatchPushTargetItem[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
}

export const batchPushApi = {
  // 可选的推送目标（分页 + 筛选）。未传参数时等价于第一页全集。
  getTargets: (opts?: {
    /** 平台 bot_id（onebot/telegram/…），不是 WS 连接 key */
    bot_id?: string;
    bot_self_id?: string;
    kind?: 'all' | 'group' | 'user';
    q?: string;
    limit?: number;
    offset?: number;
  }) => {
    const query = new URLSearchParams();
    if (opts?.bot_id) query.set('bot_id', opts.bot_id);
    if (opts?.bot_self_id) query.set('bot_self_id', opts.bot_self_id);
    if (opts?.kind && opts.kind !== 'all') query.set('kind', opts.kind);
    if (opts?.q) query.set('q', opts.q);
    if (opts?.limit !== undefined) query.set('limit', String(opts.limit));
    if (opts?.offset !== undefined) query.set('offset', String(opts.offset));
    const qs = query.toString();
    return api.get<BatchPushTargetsResponse>(`/api/BatchPush/targets${qs ? `?${qs}` : ''}`);
  },

  // 实际推送
  push: (data: {
    push_text: string;
    push_tag: string;
    push_bot: string;
    /** 可选；精准指定机器人账号（bot_self_id），逗号分隔多值 */
    push_bot_self_id?: string;
  }) => api.postRaw<string>('/api/BatchPush', data),
};

/**
 * Brand 设置（/brand-settings 页面专用）。
 * 复用 brandApi 中的 updateBrand / uploadIcon / deleteIcon；
 * 当前额外暴露一个 reset to default 便捷方法（仅前端 setState 用）。
 */
export const brandSettingsApi = {
  get: () => brandApi.getBrand(),
  update: (data: { title?: string; subtitle?: string }) => brandApi.updateBrand(data),
  uploadIcon: (file: File) => brandApi.uploadIcon(file),
  deleteIcon: () => brandApi.deleteIcon(),
};

/**
 * 记忆子系统 API（2026-07-20 补全，导出后多个页面共用）。
 *
 * 历史：原本这是 AIMemoryPage 内私有 const，现在提到 api.ts 让
 * 记忆设置 Dialog 等都能复用。类型与 `webconsole/ai_memory_api.py` +
 * `ai_memory_curation.py` 的序列化契约对齐。
 */
export type MemorySearchIntent =
  | 'point_latest'
  | 'version_diff'
  | 'timeline_order'
  | 'broad_summary';

export type MemoryResolutionState =
  | 'active'
  | 'staging'
  | 'superseded'
  | 'contradicted'
  | 'retracted';

export type MemoryEdgeKind = 'attribute' | 'relation' | 'milestone';

export interface MemoryStats {
  scope_key: string | null;
  episode_count: number;
  entity_count: number;
  speaker_entity_count: number;
  edge_count: number;
  active_edge_count: number;
  category_count?: number;
  thread_count?: number;
  edge_state_counts?: Partial<Record<MemoryResolutionState, number>>;
  preference_count?: number;
  preference_correction_count?: number;
  observation_queue_size: number;
  scope_keys: string[];
}

export interface MemoryScopeSpeakerPreview {
  user_id: string;
  name: string;
  avatar_url: string;
}

export interface MemoryScope {
  scope_key: string;
  scope_type: string;
  scope_id: string;
  display_name?: string;
  avatar_url?: string;
  speaker_previews?: MemoryScopeSpeakerPreview[];
  episode_count: number;
  entity_count: number;
  edge_count: number;
  category_count?: number;
  thread_count?: number;
  preference_count?: number;
}

export interface MemoryEpisode {
  id: string;
  scope_key: string;
  content: string;
  speaker_ids: string[];
  speakers?: MemoryThreadParticipant[];
  valid_at: string;
  created_at: string;
}

export interface MemoryPendingAlias {
  alias: string;
  hits: number;
  windows: string[];
}

export interface MemoryEntity {
  id: string;
  scope_key: string;
  name: string;
  summary: string;
  tag: string[];
  entity_kind?: string;
  is_speaker: boolean;
  user_id: string | null;
  avatar_url?: string;
  aliases?: string[];
  pending_aliases?: MemoryPendingAlias[];
  self_edge_count?: number;
  relation_edge_count?: number;
  created_at: string;
  updated_at: string;
}

/** 实体抽屉内的边（`ai_memory_curation._serialize_edge_for_drawer` 契约）。 */
export interface MemoryEntityEdge {
  id: string;
  scope_key: string;
  fact: string;
  source_entity_id: string;
  target_entity_id: string;
  source_entity_name?: string;
  target_entity_name?: string;
  edge_kind?: string;
  slot_key?: string;
  resolution_state?: string;
  valid_at: string | null;
  invalid_at: string | null;
  event_at?: string | null;
  expired_at?: string | null;
  mention_count?: number;
  decay_score?: number;
  direction?: string;
}

/** Entity 四栏详情：基础字段 + 片段摘录与自环/关系/传闻/历史边分组。 */
export interface MemoryEntityDetail extends MemoryEntity {
  episodes?: Array<{ id: string; content: string; valid_at: string | null }>;
  edges?: MemoryEntityEdge[];
  self_attributes?: MemoryEntityEdge[];
  relations?: MemoryEntityEdge[];
  rumors_and_conflicts?: MemoryEntityEdge[];
  history_edges?: MemoryEntityEdge[];
}

export interface MemoryEntityPatchRequest {
  name?: string;
  summary?: string;
  entity_kind?: string;
  aliases?: string[];
  promote_pending_alias?: string;
  dismiss_pending_alias?: string;
}

export interface MemoryEntitySplitRequest {
  edge_ids: string[];
  new_name: string;
  entity_kind: string;
  summary: string;
}

export interface MemoryEntitySplitResponse {
  new_entity: MemoryEntityDetail | null;
  moved_edges: number;
}

export interface MemoryEdge {
  id: string;
  scope_key: string;
  fact: string;
  source_entity_id: string;
  target_entity_id: string;
  source_entity_name?: string;
  source_avatar_url?: string;
  target_entity_name?: string;
  target_avatar_url?: string;
  valid_at: string;
  invalid_at: string | null;
  expired_at?: string | null;
  created_at: string;
  edge_kind?: MemoryEdgeKind;
  slot_key?: string;
  resolution_state?: MemoryResolutionState;
  provenance_tier?: string;
  superseded_by_id?: string | null;
  contradicts_edge_id?: string | null;
  thread_id?: string | null;
  event_at?: string | null;
  mention_count?: number;
  decay_score?: number;
  last_accessed?: string | null;
}

export interface MemoryThreadParticipant {
  user_id: string;
  name: string;
  avatar_url: string;
}

export interface MemoryThread {
  id: string;
  scope_key: string;
  title: string;
  aliases: string[];
  summary: string;
  status: string;
  milestone_count: number;
  episode_count?: number;
  participant_uids?: string[];
  participants?: MemoryThreadParticipant[];
  first_at: string | null;
  last_at: string | null;
}

export interface MemoryThreadMilestone {
  id: string;
  fact: string;
  slot_key?: string;
  source_entity_id: string;
  target_entity_id: string;
  event_at: string | null;
  valid_at: string | null;
}

export interface MemoryThreadEpisode {
  id: string;
  content: string;
  valid_at: string | null;
  session_id?: string;
}

export interface MemoryThreadEntity {
  id: string;
  name: string;
  summary: string;
  entity_type?: string;
  is_speaker: boolean;
}

export interface MemoryThreadDetail extends MemoryThread {
  milestones: MemoryThreadMilestone[];
  episodes: MemoryThreadEpisode[];
  entities: MemoryThreadEntity[];
}

export interface MemoryConfig {
  observer_enabled: boolean;
  observer_blacklist: string[];
  ingestion_enabled: boolean;
  llm_semaphore_limit: number;
  enable_retrieval: boolean;
  enable_user_global_memory: boolean;
  enable_heartbeat_memory: boolean;
  retrieval_top_k: number;
  dedup_similarity_threshold: number;
  memory_inject_max_chars?: number;
  session_gap_seconds?: number;
  enable_preference_memory?: boolean;
  external_bot_ids?: string[];
  window_max_messages?: number;
  window_idle_seconds?: number;
  window_max_age_seconds?: number;
  batch_max_size?: number;
  batch_interval_seconds?: number;
  idle_flush_seconds?: number;
}

/** v2.1 无损迁移审计报告（`/api/ai/memory/migration_report`）。 */
export interface MemoryMigrationReport {
  version: string;
  status: string;
  migrated_at: string;
  backup_path: string;
  audit_log_path: string;
  duration_ms: number;
  malformed_self_scopes_fixed: number;
  speaker_tags_cleaned: number;
  speaker_avatars_backfilled: number;
  non_human_speakers_demoted: number;
  missing_speakers_created: number;
  threads_backfilled: number;
  threads_archived: number;
  threads_dormant: number;
  threads_active: number;
  dangling_cog_episodes_cleaned: number;
  dangling_cog_env_cleaned: number;
  dangling_cog_edges_cleaned: number;
  pending_vector_backfill_ids: string[];
  pending_payload_patch_entity_ids?: string[];
  vector_backfill_done: number;
  vector_backfill_total: number;
}

export interface MemoryHierGraphStatus {
  scope_key?: string | null;
  initialized: boolean;
  mode?: string;
  l1_count?: number;
  thread_count?: number;
  active_edges?: number;
  max_layer: number;
  last_rebuild_at: string | null;
  entity_count_at_last_rebuild: number;
  current_entity_count: number;
  group_summary_cache?: string | null;
  group_summary_updated_at?: string | null;
}

export interface MemoryPaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface MemoryPreference {
  id: string;
  scope_key: string;
  user_id: string;
  user_name?: string;
  user_avatar_url?: string;
  scope_display_name?: string;
  scope_avatar_url?: string;
  target_context: string;
  preference_rule: string;
  polarity: 'do' | 'dont';
  is_correction: boolean;
  is_active: boolean;
  mention_count: number;
  source_episode_id: string | null;
  created_at: string;
  updated_at: string;
  last_applied_at: string | null;
}

export interface MemorySearchRequest {
  query: string;
  group_id: string;
  user_id?: string | null;
  top_k?: number;
  enable_user_global?: boolean;
  memory_intent?: MemorySearchIntent;
}

export interface MemorySearchResultItem {
  id?: string;
  content?: string;
  name?: string;
  summary?: string;
  fact?: string;
  preference_rule?: string;
  target_context?: string;
  polarity?: string;
  score?: number;
  valid_at?: string;
  [key: string]: unknown;
}

export interface MemorySearchResponse {
  episodes: MemorySearchResultItem[];
  entities: MemorySearchResultItem[];
  edges: MemorySearchResultItem[];
  preferences?: MemorySearchResultItem[];
  retrieval_meta?: Record<string, unknown>;
  prompt_text?: string;
}

export interface MemoryRebuildResponse {
  scope_key: string;
  fts_rows: number;
  vectors_repaired: number;
  elapsed_ms: number;
}

export interface MemoryEpisodeRechunkStatus {
  needed: boolean;
  qdrant_ready: boolean;
  running: boolean;
  stale_episodes: number;
  stale_has_more: boolean;
  total_episodes: number;
  processed_episodes: number;
  repaired_episodes: number;
  schema_version: string;
  last_checked_at: string | null;
  last_finished_at: string | null;
  last_error: string | null;
}

export const memoryApi = {
  getStats: (params?: { group_id?: string; scope_key?: string }) => {
    const query = new URLSearchParams();
    if (params?.group_id) query.set('group_id', params.group_id);
    if (params?.scope_key) query.set('scope_key', params.scope_key);
    const qs = query.toString();
    return api.get<MemoryStats>(`/api/ai/memory/stats${qs ? `?${qs}` : ''}`);
  },
  getScopes: () => api.get<MemoryScope[]>('/api/ai/memory/scopes'),
  getEpisodes: (params: {
    group_id?: string;
    scope_key?: string;
    all_scopes?: boolean;
    page?: number;
    page_size?: number;
  }) => {
    const query = new URLSearchParams();
    if (params.group_id) query.set('group_id', params.group_id);
    if (params.scope_key) query.set('scope_key', params.scope_key);
    if (params.all_scopes) query.set('all_scopes', 'true');
    if (params.page) query.set('page', String(params.page));
    if (params.page_size) query.set('page_size', String(params.page_size));
    return api.get<MemoryPaginatedResponse<MemoryEpisode>>(
      `/api/ai/memory/episodes?${query.toString()}`,
    );
  },
  getEpisodeDetail: (episodeId: string) =>
    api.get<MemoryEpisode & { mentioned_entities: MemoryEntity[] }>(
      `/api/ai/memory/episodes/${episodeId}`,
    ),
  deleteEpisode: (episodeId: string) => api.delete<void>(`/api/ai/memory/episodes/${episodeId}`),
  getEntities: (params: {
    group_id?: string;
    scope_key?: string;
    all_scopes?: boolean;
    is_speaker?: boolean;
    search?: string;
    page?: number;
    page_size?: number;
  }) => {
    const query = new URLSearchParams();
    if (params.group_id) query.set('group_id', params.group_id);
    if (params.scope_key) query.set('scope_key', params.scope_key);
    if (params.all_scopes) query.set('all_scopes', 'true');
    if (params.is_speaker !== undefined) query.set('is_speaker', String(params.is_speaker));
    if (params.search) query.set('search', params.search);
    if (params.page) query.set('page', String(params.page));
    if (params.page_size) query.set('page_size', String(params.page_size));
    return api.get<MemoryPaginatedResponse<MemoryEntity>>(
      `/api/ai/memory/entities?${query.toString()}`,
    );
  },
  getEntityDetail: (entityId: string) =>
    api.get<MemoryEntityDetail>(`/api/ai/memory/entities/${entityId}`),
  patchEntity: (entityId: string, data: MemoryEntityPatchRequest) =>
    api.patch<MemoryEntityDetail>(`/api/ai/memory/entities/${entityId}`, data),
  mergeEntity: (sourceEntityId: string, targetEntityId: string) =>
    api.post<MemoryEntityDetail>(`/api/ai/memory/entities/${sourceEntityId}/merge`, {
      target_entity_id: targetEntityId,
    }),
  splitEntity: (entityId: string, data: MemoryEntitySplitRequest) =>
    api.post<MemoryEntitySplitResponse>(`/api/ai/memory/entities/${entityId}/split`, data),
  deleteEntity: (entityId: string) => api.delete<void>(`/api/ai/memory/entities/${entityId}`),
  getEdges: (params: {
    group_id?: string;
    scope_key?: string;
    all_scopes?: boolean;
    entity_id?: string;
    include_history?: boolean;
    page?: number;
    page_size?: number;
  }) => {
    const query = new URLSearchParams();
    if (params.group_id) query.set('group_id', params.group_id);
    if (params.scope_key) query.set('scope_key', params.scope_key);
    if (params.all_scopes) query.set('all_scopes', 'true');
    if (params.entity_id) query.set('entity_id', params.entity_id);
    if (params.include_history) query.set('include_history', 'true');
    if (params.page) query.set('page', String(params.page));
    if (params.page_size) query.set('page_size', String(params.page_size));
    return api.get<MemoryPaginatedResponse<MemoryEdge>>(`/api/ai/memory/edges?${query.toString()}`);
  },
  getEdgeDetail: (edgeId: string) =>
    api.get<
      MemoryEdge & { source_entity: MemoryEntity | null; target_entity: MemoryEntity | null }
    >(`/api/ai/memory/edges/${edgeId}`),
  deleteEdge: (edgeId: string) => api.delete<void>(`/api/ai/memory/edges/${edgeId}`),
  getThreads: (params: {
    group_id?: string;
    scope_key?: string;
    status?: string;
    include_archived?: boolean;
    participant_uid?: string;
    page?: number;
    page_size?: number;
  }) => {
    const query = new URLSearchParams();
    if (params.group_id) query.set('group_id', params.group_id);
    if (params.scope_key) query.set('scope_key', params.scope_key);
    if (params.status) query.set('status', params.status);
    if (params.include_archived) query.set('include_archived', 'true');
    if (params.participant_uid) query.set('participant_uid', params.participant_uid);
    if (params.page) query.set('page', String(params.page));
    if (params.page_size) query.set('page_size', String(params.page_size));
    return api.get<MemoryPaginatedResponse<MemoryThread>>(
      `/api/ai/memory/threads?${query.toString()}`,
    );
  },
  getThreadDetail: (threadId: string) =>
    api.get<MemoryThreadDetail>(`/api/ai/memory/threads/${threadId}`),
  getMigrationReport: () =>
    api.get<MemoryMigrationReport | null>('/api/ai/memory/migration_report'),
  getHierGraphStatus: (params?: { group_id?: string; scope_key?: string }) => {
    const query = new URLSearchParams();
    if (params?.group_id) query.set('group_id', params.group_id);
    if (params?.scope_key) query.set('scope_key', params.scope_key);
    const qs = query.toString();
    return api.get<MemoryHierGraphStatus>(`/api/ai/memory/hiergraph/status${qs ? `?${qs}` : ''}`);
  },
  getConfig: () => api.get<MemoryConfig>('/api/ai/memory/config'),
  updateConfig: (data: Record<string, unknown>) =>
    api.put<MemoryConfig>('/api/ai/memory/config', data),
  deleteScope: (scopeKey: string) =>
    api.delete<{
      scope_key: string;
      deleted_episodes: number;
      deleted_entities: number;
      deleted_edges: number;
      deleted_threads?: number;
      deleted_categories: number;
      deleted_preferences?: number;
    }>(`/api/ai/memory/scopes/${encodeURIComponent(scopeKey)}`),
  /** 零 LLM 索引对账重建。scope_key 是 query 参数（POST body 传不进去，后端只认 query）。 */
  rebuildHierGraph: (params?: {
    group_id?: string;
    scope_key?: string;
    vectors_only?: boolean;
  }) => {
    const query = new URLSearchParams();
    if (params?.group_id) query.set('group_id', params.group_id);
    if (params?.scope_key) query.set('scope_key', params.scope_key);
    if (params?.vectors_only) query.set('vectors_only', 'true');
    const qs = query.toString();
    return api.post<MemoryRebuildResponse>(
      `/api/ai/memory/hiergraph/rebuild${qs ? `?${qs}` : ''}`,
      {},
    );
  },
  /** 探测历史长混装 Episode 是否需要全库角色重切（零 LLM）。 */
  getEpisodeRechunkStatus: (force = false) =>
    api.get<MemoryEpisodeRechunkStatus>(
      `/api/ai/memory/episode_rechunk/status${force ? '?force=true' : ''}`,
    ),
  /** 后台触发全库历史 Episode 角色重切（零 LLM、单实例互斥）。 */
  startEpisodeRechunk: () =>
    api.post<MemoryEpisodeRechunkStatus>('/api/ai/memory/episode_rechunk/start', {}),
  clearMemory: (params: { scope_key?: string; scope_pattern?: string; dry_run?: boolean }) =>
    api.post<{
      affected_scope_keys: string[];
      deleted_episodes: number;
      deleted_entities: number;
      deleted_edges: number;
      deleted_threads?: number;
      deleted_categories: number;
      deleted_preferences?: number;
    }>('/api/ai/memory/clear', params),
  getPreferences: (params: {
    scope_key?: string;
    user_id?: string;
    target_context?: string;
    is_correction?: boolean;
    polarity?: 'do' | 'dont';
    is_active?: boolean;
    all_scopes?: boolean;
    page?: number;
    page_size?: number;
    keyword?: string;
  }) => {
    const query = new URLSearchParams();
    if (params.scope_key) query.set('scope_key', params.scope_key);
    if (params.user_id) query.set('user_id', params.user_id);
    if (params.target_context) query.set('target_context', params.target_context);
    if (params.is_correction !== undefined)
      query.set('is_correction', String(params.is_correction));
    if (params.polarity) query.set('polarity', params.polarity);
    if (params.is_active !== undefined) query.set('is_active', String(params.is_active));
    if (params.all_scopes) query.set('all_scopes', 'true');
    if (params.page) query.set('page', String(params.page));
    if (params.page_size) query.set('page_size', String(params.page_size));
    if (params.keyword) query.set('keyword', params.keyword);
    return api.get<MemoryPaginatedResponse<MemoryPreference>>(
      `/api/ai/memory/preferences?${query.toString()}`,
    );
  },
  getPreferenceDetail: (prefId: string) =>
    api.get<MemoryPreference>(`/api/ai/memory/preferences/${prefId}`),
  updatePreference: (
    prefId: string,
    data: Partial<
      Pick<MemoryPreference, 'preference_rule' | 'polarity' | 'target_context' | 'is_active'>
    >,
  ) => api.patch<MemoryPreference>(`/api/ai/memory/preferences/${prefId}`, data),
  deletePreference: (prefId: string) => api.delete<null>(`/api/ai/memory/preferences/${prefId}`),
  /** 双路检索试跑 */
  search: (body: MemorySearchRequest) =>
    api.post<MemorySearchResponse>('/api/ai/memory/search', body),
};

/**
 * 记忆子系统设置 facade（/ai-memory 页面「记忆设置」弹窗专用）。
 * hiergraph 相关方法复用 memoryApi，避免重复实现。
 */
export const memorySettingsApi = {
  getConfig: () => memoryApi.getConfig(),
  updateConfig: (data: Record<string, unknown>) => memoryApi.updateConfig(data),
  getHierGraphStatus: (scopeKey?: string) =>
    memoryApi.getHierGraphStatus(scopeKey ? { scope_key: scopeKey } : undefined),
  rebuildHierGraph: (scopeKey?: string) =>
    memoryApi.rebuildHierGraph(scopeKey ? { scope_key: scopeKey } : undefined),
};

/**
 * 日志控制台配置。
 *
 * 与 `webconsole/logs_api.py` GET/PUT `/api/logs/config` 对齐：后端只持久化
 * `visible_levels`（`GET /api/logs/levels` 的真实 value，不含 UI 标志 `all`）。
 * `/logs` 配置弹窗与 `/console` 级别筛选共用这份偏好。
 */
export const LOG_LEVEL_VALUES = [
  'trace',
  'debug',
  'info',
  'success',
  'warning',
  'error',
  'critical',
] as const;

export type LogLevelValue = (typeof LOG_LEVEL_VALUES)[number];

export interface LogsConfig {
  visible_levels: string[];
}

export const DEFAULT_LOGS_CONFIG: LogsConfig = {
  visible_levels: ['debug', 'info', 'warning', 'error'],
};

/** 与后端 `_sanitize_visible_levels` 一致：小写、去重、剔 `all` / 非法值，允许空数组。 */
export function sanitizeVisibleLevels(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const allowed = new Set<string>(LOG_LEVEL_VALUES);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    if (typeof raw !== 'string') continue;
    const v = raw.trim().toLowerCase();
    if (!v || v === 'all' || !allowed.has(v) || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

export const logsConfigApi = {
  get: () => api.get<LogsConfig>('/api/logs/config'),
  update: (data: { visible_levels: string[] }) =>
    api.put<LogsConfig>('/api/logs/config', {
      visible_levels: sanitizeVisibleLevels(data.visible_levels),
    }),
};

// ===================
// AI State Store API - /api/ai/state-store
// ===================

export interface AIStateStoreScope {
  scope: string;
  key_count: number;
}

export interface AIStateStoreScopesResponse {
  scopes: AIStateStoreScope[];
  count: number;
}

export interface AIStateStoreKeyItem {
  scope: string;
  state_key: string;
  version: number;
  size_bytes: number;
  created_at: string | null;
  updated_at: string | null;
  expire_at: string | null;
  value_type: string; // dict / list / scalar / null / string
  is_record_collection: boolean;
  record_collection_name: string | null;
}

export interface AIStateStoreKeysResponse {
  items: AIStateStoreKeyItem[];
  count: number;
  total?: number;
  limit?: number;
  offset?: number;
}

export interface AIStateStoreGetValueResponse {
  scope: string;
  state_key: string;
  version: number;
  size_bytes: number;
  value_type: string;
  is_record_collection: boolean;
  value: unknown;
}

export interface AIStateStoreRecordItem {
  _rid: string;
  [key: string]: unknown;
}

export interface AIStateStoreRecordsResponse {
  records: AIStateStoreRecordItem[];
  total: number;
  limit: number;
  offset: number;
  collection: string;
  scope: string;
  warning?: string;
}

export interface AIStateStoreDeleteResponse {
  scope: string;
  state_key: string;
}

export interface AIStateStoreBatchDeleteEntry {
  scope: string;
  state_key: string;
  deleted: boolean;
  reason: string | null;
}

export interface AIStateStoreBatchDeleteResponse {
  requested_count: number;
  deleted_count: number;
  not_found_count: number;
  results: AIStateStoreBatchDeleteEntry[];
}

export const aiStateStoreApi = {
  // 列出所�?scope
  getScopes: () => api.get<AIStateStoreScopesResponse>('/api/ai/state-store/scopes'),

  // 列出�?scope 下的 keys
  // 列出某 scope 下的 keys
  getKeys: (params: {
    scope: string;
    prefix?: string;
    include_expired?: boolean;
    limit?: number;
    offset?: number;
  }) => {
    const query = new URLSearchParams();
    query.set('scope', params.scope);
    if (params.prefix) query.set('prefix', params.prefix);
    if (params.include_expired !== undefined)
      query.set('include_expired', String(params.include_expired));
    if (params.limit !== undefined) query.set('limit', String(params.limit));
    if (params.offset !== undefined) query.set('offset', String(params.offset));
    return api.get<AIStateStoreKeysResponse>(`/api/ai/state-store/keys?${query.toString()}`);
  },

  // 取单�?(scope, state_key) 的完�?value
  getValue: (params: { scope: string; state_key: string }) => {
    const query = new URLSearchParams();
    query.set('scope', params.scope);
    query.set('state_key', params.state_key);
    return api.get<AIStateStoreGetValueResponse>(`/api/ai/state-store/get?${query.toString()}`);
  },

  // record_* 集合分页展开
  getRecords: (params: {
    scope: string;
    collection: string;
    limit?: number;
    offset?: number;
    where_field?: string;
    where_value?: string;
  }) => {
    const query = new URLSearchParams();
    query.set('scope', params.scope);
    query.set('collection', params.collection);
    if (params.limit !== undefined) query.set('limit', String(params.limit));
    if (params.offset !== undefined) query.set('offset', String(params.offset));
    if (params.where_field) query.set('where_field', params.where_field);
    if (params.where_value) query.set('where_value', params.where_value);
    return api.get<AIStateStoreRecordsResponse>(`/api/ai/state-store/records?${query.toString()}`);
  },

  // 删除单条 (scope, state_key)
  deleteEntry: (params: { scope: string; state_key: string }) => {
    const query = new URLSearchParams();
    query.set('scope', params.scope);
    query.set('state_key', params.state_key);
    return api.delete<AIStateStoreDeleteResponse>(`/api/ai/state-store/entry?${query.toString()}`);
  },

  // 批量删除（模�?A: entries 列表; 模式 B: scope + state_keys�?
  batchDeleteEntries: (params: {
    entries?: Array<{ scope: string; state_key: string }>;
    scope?: string;
    state_keys?: string[];
  }) =>
    api.post<AIStateStoreBatchDeleteResponse>('/api/ai/state-store/entries/batch-delete', params),
};

// ===================
// AI Wizard APIs
// ===================

export interface AIWizardChecklistItem {
  id: string;
  category: string;
  name: string;
  status: 'ok' | 'warning' | 'error';
  value: unknown;
  message: string;
}

export interface AIWizardChecklistSummary {
  total: number;
  ok: number;
  warning: number;
  error: number;
}

export interface AIWizardChecklistResponse {
  items: AIWizardChecklistItem[];
  overall_status: 'overall_ok' | 'overall_warning' | 'overall_error';
  usable: boolean;
  summary: AIWizardChecklistSummary;
}

// AI Wizard Status API Types
export interface AIWizardPersonaScope {
  name: string;
  ai_mode: string[];
  inspect_interval: number | null;
  has_inspect: boolean;
  scope: 'disabled' | 'global' | 'specific' | 'global_group' | 'global_private';
  group_scope?: ChannelScope;
  private_scope?: ChannelScope;
  target_groups: string[];
  target_users?: string[];
  is_enabled: boolean;
  scope_desc: string;
}

export interface AIWizardPersona {
  persona_count: number;
  enabled_count: number;
  inspect_enabled_count: number;
  configured: boolean;
  personas: AIWizardPersonaScope[];
  note: string;
}

export interface AIWizardStatusResponse {
  ai_enabled: boolean;
  ai_enable_range: {
    mode: 'all' | 'white_list' | 'black_list';
    mode_desc: string;
    white_list: string[];
    black_list: string[];
    note: string;
  };
  high_level_model: {
    configured: boolean;
    provider: string;
    config_name: string;
    model_name: string;
    full_name: string;
  };
  low_level_model: {
    configured: boolean;
    provider: string;
    config_name: string;
    model_name: string;
    full_name: string;
  };
  vision_support: {
    available: boolean;
    high_level_vision: { supported: boolean; model_name: string; note: string };
    low_level_vision: { supported: boolean; model_name: string; note: string };
    vlm_fallback: { configured: boolean; provider: string; tools: string[]; note: string };
  };
  persona: AIWizardPersona;
  memory: {
    enabled: boolean;
    memory_mode: string[];
    memory_session: string;
  };
  embedding: {
    provider: string;
    configured: boolean;
    issues: string[];
    model_name: string;
    note: string;
  };
  web_search: {
    provider: string;
    configured: boolean;
    issues: string[];
    note: string;
  };
  missing_configs: Array<{
    category: string;
    item: string;
    severity: 'critical' | 'warning' | 'info';
    message: string;
    recommendation: string;
  }>;
  summary: {
    total_issues: number;
    critical_count: number;
    warning_count: number;
    info_count: number;
    ai_usable: boolean;
    note: string;
  };
}

export const aiWizardApi = {
  // 获取 AI 配置检查清�?
  getChecklist: () =>
    api.get<AIWizardChecklistResponse>(`/api/ai/wizard/checklist?_t=${Date.now()}`),

  // 获取 AI 配置详细状态（包含人格范围信息�?
  getStatus: () => api.get<AIWizardStatusResponse>(`/api/ai/wizard/status?_t=${Date.now()}`),
};

// ===================
// AI Statistics API - /api/ai/statistics
// ===================

export interface TokenByModelItem {
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  cost?: number;
}

export interface TokenByTypeItem {
  type: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
}

export interface TokenUsageData {
  total_input_tokens: number;
  total_output_tokens: number;
  total_cache_read_tokens: number;
  total_cache_write_tokens: number;
  total_cost?: number;
  by_model: TokenByModelItem[];
  by_type: TokenByTypeItem[];
}

export interface LatencyData {
  avg: number;
  p95: number;
}

export interface IntentDistributionData {
  [key: string]: { count: number; percentage: number };
}

export interface TriggerDistributionData {
  [key: string]: { count: number; percentage: number };
}

export interface ErrorStatsData {
  timeout: number;
  rate_limit: number;
  network_error: number;
  usage_limit: number;
  agent_error: number;
  api_529_error: number;
  total: number;
}

export interface HeartbeatStatsData {
  should_speak_true: number;
  should_speak_false: number;
  conversion_rate: number;
}

export interface RagStatsData {
  hit_count: number;
  miss_count: number;
  hit_rate: number;
}

export interface RagDocumentItem {
  document_name: string;
  hit_count: number;
}

// 时间段 Token 消耗统计 (/api/ai/statistics/token-by-range)
// 四类 Token 互不重叠:input_tokens 非缓存输入,
// cache_read_tokens / cache_write_tokens 为提示词缓存读写,直接相加。
export interface TokenRangeBucket {
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  total_tokens: number;
  total_cost?: number;
  cost?: number;
}

export interface TokenRangeDailyItem extends TokenRangeBucket {
  date: string; // YYYY-MM-DD
  user_turn_count?: number;
  agent_run_count?: number;
  root_agent_run_count?: number;
  nested_agent_run_count?: number;
  user_turn_agent_run_count?: number;
  avg_tokens_per_user_turn?: number;
  avg_tokens_per_agent_run?: number;
  avg_agent_runs_per_user_turn?: number;
  avg_latency?: number;
  p95_latency?: number;
  latency_samples?: number;
  error_total?: number;
  intent_chat?: number;
  intent_tool?: number;
  intent_qa?: number;
  trigger_mention?: number;
  trigger_keyword?: number;
  trigger_heartbeat?: number;
  trigger_scheduled?: number;
  rag_hit_count?: number;
  rag_miss_count?: number;
  heartbeat_should_speak_true?: number;
  heartbeat_should_speak_false?: number;
  memory_observations?: number;
  memory_ingestions?: number;
  memory_ingestion_errors?: number;
  memory_extraction_errors?: number;
  memory_retrievals?: number;
  memory_entities_created?: number;
  memory_edges_created?: number;
  memory_episodes_created?: number;
}

export interface TokenRangeByModelItem extends TokenRangeBucket {
  model: string;
}

export interface TokenRangeByTypeItem extends TokenRangeBucket {
  type: string;
  request_count?: number;
}

/** User Turn / Agent Run 效率（省 Token 主指标） */
export interface EfficiencyStatsData {
  date?: string;
  user_turn_count: number;
  agent_run_count: number;
  root_agent_run_count: number;
  nested_agent_run_count: number;
  user_turn_agent_run_count: number;
  user_turn_input_tokens: number;
  user_turn_output_tokens: number;
  user_turn_cache_read_tokens: number;
  user_turn_cache_write_tokens: number;
  avg_tokens_per_user_turn: number;
  avg_input_tokens_per_user_turn: number;
  avg_output_tokens_per_user_turn: number;
  avg_tokens_per_agent_run: number;
  avg_input_tokens_per_agent_run: number;
  avg_output_tokens_per_agent_run: number;
  avg_agent_runs_per_user_turn: number;
}

export interface TokenRangeEfficiency {
  user_turn_count: number;
  agent_run_count: number;
  root_agent_run_count?: number;
  nested_agent_run_count?: number;
  user_turn_agent_run_count: number;
  user_turn_input_tokens?: number;
  user_turn_output_tokens?: number;
  user_turn_cache_read_tokens?: number;
  user_turn_cache_write_tokens?: number;
  avg_tokens_per_user_turn: number;
  avg_input_tokens_per_user_turn?: number;
  avg_output_tokens_per_user_turn?: number;
  avg_tokens_per_agent_run: number;
  avg_input_tokens_per_agent_run?: number;
  avg_output_tokens_per_agent_run?: number;
  avg_agent_runs_per_user_turn: number;
}

/** 区间延迟。avg 由后端按样本数加权；samples 为 0 表示区间全是迁移前的历史行，
 *  avg 是「各日均值的算术平均」的估算值。p95 是区间内各日 P95 的最大值。 */
export interface TokenRangeLatency {
  avg: number;
  p95: number;
  samples: number;
}

/** 一次失败请求。没有堆栈，只有类型和上游消息。 */
export interface AIErrorEvent {
  date: string;
  time: string;
  error_type: string;
  message: string;
}

/** 区间错误计数，字段与 /summary 的 errors 一致 */
export interface TokenRangeErrors {
  timeout: number;
  rate_limit: number;
  network_error: number;
  usage_limit: number;
  agent_error: number;
  api_529_error: number;
  total: number;
}

export interface TokenRangeData {
  start_date: string;
  end_date: string;
  days: number;
  total: TokenRangeBucket;
  daily: TokenRangeDailyItem[];
  by_model: TokenRangeByModelItem[];
  /** 按 chat_type 跨天聚合。与 by_model 同口径同区间，前端两张构成卡共用这一份。 */
  by_type: TokenRangeByTypeItem[];
  efficiency?: TokenRangeEfficiency;
  latency?: TokenRangeLatency;
  errors?: TokenRangeErrors;
  intent_distribution?: IntentDistributionData;
  trigger_distribution?: TriggerDistributionData;
  rag?: RagStatsData;
  heartbeat?: HeartbeatStatsData;
  memory?: MemoryStatsData;
}

export interface TokenTrendSeriesItem {
  name: string;
  total_tokens: number;
  total_cost: number;
  total_requests: number;
  daily_tokens: number[];
  daily_cost: number[];
  daily_requests: number[];
}

export interface TokenTrendBreakdownData {
  start_date: string;
  end_date: string;
  group_by: 'model' | 'type';
  dates: string[];
  series: TokenTrendSeriesItem[];
}

export interface HeartbeatGroupItem {
  group_id: string;
  should_speak_true: number;
  should_speak_false: number;
  total: number;
  conversion_rate: number;
}

export interface MemoryStatsData {
  observations: number;
  ingestions: number;
  ingestion_errors: number;
  retrievals: number;
  entities_created: number;
  edges_created: number;
  episodes_created: number;
}

export interface ActiveUserItem {
  group_id: string;
  user_id: string;
  ai_interaction: number;
  message_count: number;
}

export interface StatisticsSummaryData {
  date: string;
  token_usage: TokenUsageData;
  latency: LatencyData;
  intent_distribution: IntentDistributionData;
  errors: ErrorStatsData;
  heartbeat: HeartbeatStatsData;
  trigger_distribution: TriggerDistributionData;
  rag: RagStatsData;
  memory: MemoryStatsData;
  efficiency?: EfficiencyStatsData;
  active_users: ActiveUserItem[];
}

export const aiStatisticsApi = {
  getSummary: (date?: string) => {
    const query = new URLSearchParams();
    if (date) query.set('date', date);
    const queryStr = query.toString();
    return api.get<StatisticsSummaryData>(
      `/api/ai/statistics/summary${queryStr ? `?${queryStr}` : ''}`,
    );
  },

  getTokenByModel: (date?: string) => {
    const query = new URLSearchParams();
    if (date) query.set('date', date);
    const queryStr = query.toString();
    return api.get<TokenByModelItem[]>(
      `/api/ai/statistics/token-by-model${queryStr ? `?${queryStr}` : ''}`,
    );
  },

  /** 近 N 天每日 token（日历：展示 input_tokens 压缩文案，0 可禁用） */
  getDailyTokenCounts: (days: number = 60) =>
    api.get<
      Array<{
        date: string;
        input_tokens: number;
        output_tokens: number;
        total_tokens: number;
        total_cost?: number;
      }>
    >(`/api/ai/statistics/daily-token-counts?days=${days}`),

  getActiveUsers: (
    date?: string,
    limit: number = 20,
    range?: { start_date?: string; end_date?: string },
  ) => {
    const query = new URLSearchParams();
    if (range?.start_date) query.set('start_date', range.start_date);
    if (range?.end_date) query.set('end_date', range.end_date);
    if (!range?.start_date && !range?.end_date && date) query.set('date', date);
    query.set('limit', String(limit));
    return api.get<ActiveUserItem[]>(`/api/ai/statistics/active-users?${query.toString()}`);
  },

  getTokenTrendBreakdown: (groupBy: 'model' | 'type', start_date?: string, end_date?: string) => {
    const query = new URLSearchParams();
    query.set('group_by', groupBy);
    if (start_date) query.set('start_date', start_date);
    if (end_date) query.set('end_date', end_date);
    return api.get<TokenTrendBreakdownData>(
      `/api/ai/statistics/token-trend-breakdown?${query.toString()}`,
    );
  },

  getHeartbeatGroups: (start_date?: string, end_date?: string) => {
    const query = new URLSearchParams();
    if (start_date) query.set('start_date', start_date);
    if (end_date) query.set('end_date', end_date);
    const queryStr = query.toString();
    return api.get<HeartbeatGroupItem[]>(
      `/api/ai/statistics/heartbeat/groups${queryStr ? `?${queryStr}` : ''}`,
    );
  },

  /** 估算单次模型调用费用（USD）。旧后端无此接口时调用方静默降级（不显示费用项）。 */
  estimateCost: (params: {
    model: string;
    input_tokens: number;
    output_tokens: number;
    cache_read_tokens?: number;
    cache_write_tokens?: number;
  }) => {
    const query = new URLSearchParams();
    query.set('model', params.model);
    query.set('input_tokens', String(params.input_tokens));
    query.set('output_tokens', String(params.output_tokens));
    if (params.cache_read_tokens) query.set('cache_read_tokens', String(params.cache_read_tokens));
    if (params.cache_write_tokens)
      query.set('cache_write_tokens', String(params.cache_write_tokens));
    return api.get<{ cost: number; currency: string }>(
      `/api/ai/statistics/estimate-cost?${query.toString()}`,
    );
  },

  /** 批量估算模型调用费用（USD）。整 session 或多 step 时批量并发取回。 */
  estimateCostBatch: (
    items: Array<{
      model: string;
      input_tokens: number;
      output_tokens: number;
      cache_read_tokens?: number;
      cache_write_tokens?: number;
    }>,
  ) =>
    api.post<{ total_cost: number; costs: number[]; currency: string }>(
      '/api/ai/statistics/estimate-cost-batch',
      { items },
    ),

  getTriggerDistribution: (date?: string) => {
    const query = new URLSearchParams();
    if (date) query.set('date', date);
    const queryStr = query.toString();
    return api.get<TriggerDistributionData>(
      `/api/ai/statistics/trigger-distribution${queryStr ? `?${queryStr}` : ''}`,
    );
  },

  getIntentDistribution: (date?: string) => {
    const query = new URLSearchParams();
    if (date) query.set('date', date);
    const queryStr = query.toString();
    return api.get<IntentDistributionData>(
      `/api/ai/statistics/intent-distribution${queryStr ? `?${queryStr}` : ''}`,
    );
  },

  getErrors: (date?: string) => {
    const query = new URLSearchParams();
    if (date) query.set('date', date);
    const queryStr = query.toString();
    return api.get<ErrorStatsData>(`/api/ai/statistics/errors${queryStr ? `?${queryStr}` : ''}`);
  },

  getErrorEvents: (startDate: string, endDate: string) => {
    const query = new URLSearchParams();
    query.set('start_date', startDate);
    query.set('end_date', endDate);
    return api.get<AIErrorEvent[]>(`/api/ai/statistics/error-events?${query.toString()}`);
  },

  getHeartbeat: (date?: string) => {
    const query = new URLSearchParams();
    if (date) query.set('date', date);
    const queryStr = query.toString();
    return api.get<HeartbeatStatsData>(
      `/api/ai/statistics/heartbeat${queryStr ? `?${queryStr}` : ''}`,
    );
  },

  getRag: (date?: string) => {
    const query = new URLSearchParams();
    if (date) query.set('date', date);
    const queryStr = query.toString();
    return api.get<RagStatsData>(`/api/ai/statistics/rag${queryStr ? `?${queryStr}` : ''}`);
  },

  getRagDocuments: () => api.get<RagDocumentItem[]>('/api/ai/statistics/rag/documents'),

  getHistory: (days: number = 7) =>
    api.get<
      Array<{
        date: string;
        data?: {
          token_usage?: {
            total_input_tokens?: number;
            total_output_tokens?: number;
            total_cache_read_tokens?: number;
            total_cache_write_tokens?: number;
          };
          efficiency?: EfficiencyStatsData;
          memory?: {
            observations?: number;
            ingestions?: number;
            ingestion_errors?: number;
            retrievals?: number;
          };
          errors?: { total?: number };
          heartbeat?: { conversion_rate?: number };
        };
      }>
    >(`/api/ai/statistics/history?days=${days}`),

  // 时间段 Token 消耗统计:[start_date, end_date] 闭区间逐日聚合
  // 默认 6 天前 ~ 今天(共 7 天);start_date > end_date 时后端自动交换。
  getTokenByRange: (start_date?: string, end_date?: string) => {
    const query = new URLSearchParams();
    if (start_date) query.set('start_date', start_date);
    if (end_date) query.set('end_date', end_date);
    const queryStr = query.toString();
    return api.get<TokenRangeData>(
      `/api/ai/statistics/token-by-range${queryStr ? `?${queryStr}` : ''}`,
    );
  },

  /** User Turn / Agent Run 效率（与 summary.efficiency 同源） */
  getEfficiency: (date?: string) => {
    const query = new URLSearchParams();
    if (date) query.set('date', date);
    const queryStr = query.toString();
    return api.get<EfficiencyStatsData>(
      `/api/ai/statistics/efficiency${queryStr ? `?${queryStr}` : ''}`,
    );
  },
};

// ===================
// AI Performance API - /api/ai/performance
// ===================

export interface HourlyPerformanceProvider {
  provider: string;
  model: string;
  request_count: number;
  ttft_min_ms: number;
  ttft_max_ms: number;
  ttft_avg_ms: number;
  ttft_sample_count?: number;
  tps_min: number;
  tps_max: number;
  tps_avg: number;
  tps_sample_count?: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  tool_call_count: number;
}

export interface HourlyPerformanceItem {
  hour: number;
  providers: HourlyPerformanceProvider[];
}

export interface HourlyPerformanceRangeItem {
  date: string;
  hour: number;
  provider: string;
  model: string;
  request_count: number;
  ttft_min_ms: number;
  ttft_max_ms: number;
  ttft_avg_ms: number;
  ttft_sample_count?: number;
  tps_min: number;
  tps_max: number;
  tps_avg: number;
  tps_sample_count?: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  tool_call_count: number;
}

export const aiPerformanceApi = {
  getHourly: (date?: string) => {
    const query = new URLSearchParams();
    if (date) query.set('date', date);
    const queryStr = query.toString();
    return api.get<HourlyPerformanceItem[]>(
      `/api/ai/performance/hourly${queryStr ? `?${queryStr}` : ''}`,
    );
  },

  getHourlyRange: (startDate?: string, endDate?: string) => {
    const query = new URLSearchParams();
    if (startDate) query.set('start_date', startDate);
    if (endDate) query.set('end_date', endDate);
    const queryStr = query.toString();
    return api.get<HourlyPerformanceRangeItem[]>(
      `/api/ai/performance/hourly/range${queryStr ? `?${queryStr}` : ''}`,
    );
  },

  getPrefixBreaks: () => api.get<Record<string, number>>('/api/ai/performance/prefix_breaks'),
};

// ===================
// AI Budget API
// ===================

export interface AIBudgetConfig {
  enable: boolean;
  count_mode: 'input_output' | 'total_with_cache' | 'output_only';
  count_exempt_usage: boolean;
  exempt_masters: boolean;
  notify_on_block: boolean;
  notify_cooldown: number;
  block_message: string;
}

export interface AIBudgetRule {
  id: number;
  name: string;
  scope_type: 'global' | 'group' | 'member' | 'user';
  scope_id: string;
  member_id: string;
  bot_id: string;
  enabled: boolean;
  priority: number;
  period_mode: 'rolling' | 'fixed';
  short_window_hours: number;
  limit_short: number;
  limit_day: number;
  limit_week: number;
  note: string;
  created_at: number;
  updated_at: number;
  usage?: AIBudgetRuleUsage;
}

export interface AIBudgetWindowUsage {
  window: 'short' | 'day' | 'week';
  window_seconds: number;
  limit: number;
  used: number;
  remaining: number;
  over: boolean;
  reset_at: number | null;
}

export interface AIBudgetRuleUsage {
  rule_id: number;
  rule_name: string;
  scope_type: string;
  scope_label: string;
  period_mode: string;
  blocked: boolean;
  windows: AIBudgetWindowUsage[];
}

export interface AIBudgetWhitelistEntry {
  id: number;
  user_id: string;
  group_id: string;
  bot_id: string;
  enabled: boolean;
  note: string;
  created_at: number;
}

export interface AIBudgetOverview {
  enabled: boolean;
  rule_count: number;
  enabled_rule_count: number;
  whitelist_count: number;
  total_tokens_24h: number;
  blocked_rules: {
    rule_id: number;
    scope_label: string;
    blocked: boolean;
    windows: AIBudgetWindowUsage[];
  }[];
  top_groups_24h: { group_id: string; total_tokens: number }[];
  top_users_24h: { user_id: string; total_tokens: number }[];
}

export interface AIBudgetCheckResult {
  allowed: boolean;
  enabled: boolean;
  exempt: boolean;
  exempt_reason: string;
  rule_statuses: {
    rule_id: number;
    rule_name: string;
    scope_type: string;
    scope_label: string;
    period_mode: string;
    blocked: boolean;
    windows: AIBudgetWindowUsage[];
  }[];
  block_rule_id: number | null;
  block_scope_label: string;
  block_window: AIBudgetWindowUsage | null;
  message: string;
  notify: boolean;
}

export interface AIBudgetUsageTopItem {
  group_id?: string;
  user_id?: string;
  total_tokens: number;
}

export interface AIBudgetUsageTopResult {
  dimension: string;
  window: string;
  since_ts: number;
  items: AIBudgetUsageTopItem[];
}

export interface AIBudgetScopeUsage {
  scope_type: string;
  scope_id: string;
  member_id: string;
  enabled: boolean;
  exempt: boolean;
  exempt_reason: string;
  rules: {
    rule_id: number;
    scope_label: string;
    blocked: boolean;
    windows: AIBudgetWindowUsage[];
  }[];
}

export const aiBudgetApi = {
  // 41.1 获取全局配置
  getConfig: () => api.get<AIBudgetConfig>('/api/ai/budget/config'),

  // 41.2 更新全局配置
  updateConfig: (data: Partial<AIBudgetConfig>) =>
    api.put<AIBudgetConfig>('/api/ai/budget/config', data),

  // 41.3 规则列表
  getRules: (
    params: { scope_type?: string; enabled?: string; q?: string; with_usage?: boolean } = {},
  ) => {
    const query = new URLSearchParams();
    if (params.scope_type) query.set('scope_type', params.scope_type);
    if (params.enabled) query.set('enabled', params.enabled);
    if (params.q) query.set('q', params.q);
    if (params.with_usage) query.set('with_usage', 'true');
    const queryStr = query.toString();
    return api.get<AIBudgetRule[]>(`/api/ai/budget/rules${queryStr ? `?${queryStr}` : ''}`);
  },

  // 41.4 创建规则
  createRule: (data: Partial<AIBudgetRule>) => api.post<AIBudgetRule>('/api/ai/budget/rules', data),

  // 41.5 规则详情（含实时用量）
  getRule: (ruleId: number) => api.get<AIBudgetRule>(`/api/ai/budget/rules/${ruleId}`),

  // 41.6 更新规则
  updateRule: (ruleId: number, data: Partial<AIBudgetRule>) =>
    api.put<AIBudgetRule>(`/api/ai/budget/rules/${ruleId}`, data),

  // 41.7 启用/停用规则
  toggleRule: (ruleId: number) =>
    api.post<{ id: number; enabled: boolean }>(`/api/ai/budget/rules/${ruleId}/toggle`, {}),

  // 41.8 删除规则
  deleteRule: (ruleId: number) => api.delete<{ id: number }>(`/api/ai/budget/rules/${ruleId}`),

  // 41.9 白名单列表
  getWhitelist: (params: { user_id?: string; group_id?: string } = {}) => {
    const query = new URLSearchParams();
    if (params.user_id) query.set('user_id', params.user_id);
    if (params.group_id) query.set('group_id', params.group_id);
    const queryStr = query.toString();
    return api.get<AIBudgetWhitelistEntry[]>(
      `/api/ai/budget/whitelist${queryStr ? `?${queryStr}` : ''}`,
    );
  },

  // 41.10 新增白名单
  createWhitelistEntry: (data: Partial<AIBudgetWhitelistEntry>) =>
    api.post<AIBudgetWhitelistEntry>('/api/ai/budget/whitelist', data),

  // 41.11 更新白名单
  updateWhitelistEntry: (entryId: number, data: Partial<AIBudgetWhitelistEntry>) =>
    api.put<AIBudgetWhitelistEntry>(`/api/ai/budget/whitelist/${entryId}`, data),

  // 41.11 删除白名单
  deleteWhitelistEntry: (entryId: number) =>
    api.delete<{ id: number }>(`/api/ai/budget/whitelist/${entryId}`),

  // 41.12 用量排行
  getUsageTop: (params: {
    dimension: string;
    window: string;
    limit?: number;
    bot_id?: string;
    include_exempt?: boolean;
  }) => {
    const query = new URLSearchParams();
    query.set('dimension', params.dimension);
    query.set('window', params.window);
    if (params.limit) query.set('limit', String(params.limit));
    if (params.bot_id) query.set('bot_id', params.bot_id);
    if (params.include_exempt !== undefined)
      query.set('include_exempt', String(params.include_exempt));
    return api.get<AIBudgetUsageTopResult>(`/api/ai/budget/usage?${query.toString()}`);
  },

  // 41.13 查看 scope 逐窗口用量
  getScopeUsage: (params: {
    scope_type: string;
    scope_id: string;
    member_id?: string;
    bot_id?: string;
  }) => {
    const query = new URLSearchParams();
    query.set('scope_type', params.scope_type);
    query.set('scope_id', params.scope_id);
    if (params.member_id) query.set('member_id', params.member_id);
    if (params.bot_id) query.set('bot_id', params.bot_id);
    return api.get<AIBudgetScopeUsage>(`/api/ai/budget/usage/scope?${query.toString()}`);
  },

  // 41.14 干跑预演
  check: (data: { user_id: string; group_id?: string; bot_id?: string }) =>
    api.post<AIBudgetCheckResult>('/api/ai/budget/check', data),

  // 41.15 手动放行
  reset: (data: {
    scope_type: string;
    scope_id: string;
    member_id?: string;
    bot_id?: string;
    window?: string;
  }) => api.post<{ deleted: number }>('/api/ai/budget/reset', data),

  // 41.16 看板汇总
  getOverview: () => api.get<AIBudgetOverview>('/api/ai/budget/overview'),
};

// ===================
// Brand API
// ===================

export interface BrandDefaultInfo {
  icon: string;
  title: string;
  subtitle: string;
}

export interface BrandInfo {
  title: string;
  subtitle: string;
  icon_url: string;
  icon_source: 'user' | 'default';
  default: BrandDefaultInfo;
}

export interface BrandUploadResponse {
  icon_url: string;
  icon_source: 'user' | 'default';
  size_bytes: number;
}

/**
 * 构建品牌 ICON 图片 URL。
 * 后端 /api/brand/icon 是公开接口，<img src> 可直接使用。
 * 同时加一个时间戳参数，避免代理/浏览器缓存导致换图不立即可见。
 */
export function getBrandIconUrl(timestamp?: number): string {
  // Demo：用 hub 自带真实 PNG（public/ICON.png → /hub/ICON.png），而非 emoji 占位图。
  if (import.meta.env.VITE_DEMO) return `${import.meta.env.BASE_URL}ICON.png`;
  const base = `${getCustomApiHost()}/api/brand/icon`;
  const ts = timestamp ?? Date.now();
  return `${base}?t=${ts}`;
}

export const brandApi = {
  // 42.1 获取品牌信息（公开）
  getBrand: () => api.getRaw<BrandInfo>('/api/brand'),

  // 42.2 更新品牌标题/副标题
  updateBrand: (data: { title?: string; subtitle?: string }) =>
    api.post<{ title: string; subtitle: string }>('/api/brand', data),

  // 42.3 上传品牌 ICON（multipart/form-data）
  uploadIcon: async (file: File): Promise<BrandUploadResponse> => {
    const formData = new FormData();
    formData.append('icon', file);

    const token = getAuthToken();
    const response = await fetch(`${getCustomApiHost()}/api/brand/icon`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
      credentials: 'include',
    });

    if (response.status === 401) {
      handleUnauthorized();
    }

    const data: ApiResponse<BrandUploadResponse> = await response.json();
    if (data.status !== 0) {
      throw new Error(data.msg || '上传失败');
    }
    return data.data;
  },

  // 42.4 删除品牌 ICON（回退到默认）
  deleteIcon: () => api.delete<{ icon_source: 'default' }>('/api/brand/icon'),
};

// ===================
// Version API
// ===================

export const versionApi = {
  // 获取框架版本与后端环境信�?
  getVersion: () => api.get<VersionInfo>('/api/version'),

  // 获取当前 active_bot 列表与数�?
  getBots: () => api.get<ActiveBotsInfo>('/api/version/bots'),

  // 获取当前 active_bot 数量
  getBotsCount: () => api.get<{ count: number }>('/api/version/bots/count'),

  // 获取当前 active_bot 名称列表
  getBotNames: () => api.get<{ names: string[] }>('/api/version/bots/names'),
};

// ===================
// Ops Diagnostics API - /api/ops/*
// ===================

export const opsApi = {
  getBots: () =>
    api.get<{
      count: number;
      connected_count: number;
      items: Array<{
        ws_bot_id: string;
        bot_id: string;
        bot_self_id?: string | null;
        connected: boolean;
        has_ws: boolean;
      }>;
      ts: number;
    }>('/api/ops/bots'),

  getSessions: () =>
    api.get<{
      count: number;
      idle_threshold: number;
      max_ai_history: number;
      items: Array<{
        session_id: string;
        persona_name?: string | null;
        create_by?: string | null;
        history_length: number;
        model_config_name?: string | null;
        last_access?: number | null;
        idle_seconds?: number | null;
      }>;
      ts: number;
    }>('/api/ops/sessions'),

  getFollowup: () =>
    api.get<{
      window_seconds: number;
      max_total_seconds: number;
      active_count: number;
      items: Array<{
        session_id: string;
        user_id: string;
        burst_start: number;
        last_hard_ts: number;
        age_since_hard: number;
        age_since_burst: number;
        remaining_window: number;
        remaining_ceiling: number;
        active: boolean;
      }>;
      ts: number;
    }>('/api/ops/followup'),

  getMultimodal: () =>
    api.get<{
      queue_size: number;
      queue_max: number;
      queue_utilization: number;
      worker_running: boolean;
      understand_concurrency: number;
      rate_window_seconds: number;
      rate_max_per_window: number;
      tracked_scopes: number;
      recent_url_scopes: number;
      min_desc_len: number;
      pinned_groups?: number;
      ts?: number;
    }>('/api/ops/multimodal'),

  getLifecycle: () =>
    api.get<{ report: Record<string, unknown> | null; ts: number }>('/api/ops/lifecycle'),

  runLifecycle: () =>
    api.post<{ report: Record<string, unknown> | null; ts: number }>('/api/ops/lifecycle/run', {}),

  classifyIntent: (text: string) =>
    api.post<{ text?: string; intent?: string; conf?: number; reason?: string }>(
      '/api/ops/intent',
      { text },
    ),

  triggerReplay: (body: {
    text: string;
    user_id?: string;
    group_id?: string | null;
    bot_id?: string;
    bot_self_id?: string;
    is_tome?: boolean;
    is_private?: boolean;
    at_list?: string[];
    persona_name?: string | null;
  }) =>
    api.post<{
      outcome: string;
      trigger_type?: string;
      soft_triggered?: boolean;
      persona_name?: string | null;
      session_id?: string;
      intent?: unknown;
      steps: Array<{ step: string; pass: boolean; detail?: unknown }>;
      reason?: string;
    }>('/api/ops/trigger-replay', body),

  outputPreview: (body: { text: string; user_text?: string; tier?: string }) =>
    api.post<{
      firewall_enabled: boolean;
      ooc_hit: { category: string; matched: string[] } | null;
      stages: Record<string, string>;
      final: string;
    }>('/api/ops/output-preview', body),

  getToolTopology: (personaName?: string) => {
    const q = personaName ? `?persona_name=${encodeURIComponent(personaName)}` : '';
    return api.get<{
      persona_name?: string | null;
      tool_packs: string[];
      tool_names: string[];
      core_pool: Array<{ name: string; plugin?: string | null }>;
      core_pool_size: number;
      category_counts: Record<string, number>;
      tool_search_recall?: number;
      tool_extra_pool_max?: number;
      tool_context_window?: number;
      ts: number;
    }>(`/api/ops/tool-topology${q}`);
  },

  exportSnapshot: () => api.get<Record<string, unknown>>('/api/ops/config-snapshot'),

  importSnapshot: (body: {
    snapshot: Record<string, unknown>;
    apply_ai_config?: boolean;
    apply_access?: boolean;
    apply_security?: boolean;
    apply_memory?: boolean;
  }) =>
    api.post<{ applied: string[]; skipped: string[]; applied_count: number }>(
      '/api/ops/config-snapshot/import',
      body,
    ),

  getAccess: () => api.get<{ black_list: string[]; white_list: string[] }>('/api/ops/access'),

  setAccess: (body: { black_list?: string[]; white_list?: string[] }) =>
    api.put<{ black_list: string[]; white_list: string[] }>('/api/ops/access', body),

  getSecurityOutput: () => api.get<Record<string, unknown>>('/api/ops/security-output'),

  setSecurityOutput: (values: Record<string, unknown>) =>
    api.put<Record<string, unknown>>('/api/ops/security-output', { values }),

  getPluginsDiagnostics: () =>
    api.get<{
      plugin_count: number;
      module_cache_size: number;
      active_bots: string[];
      items: Array<{
        name: string;
        enabled: boolean;
        sv_count: number;
        has_config: boolean;
        keys: string[];
      }>;
      ts: number;
    }>('/api/ops/plugins-diagnostics'),
};

// ===================
// Agent kits / relationship / cognition — /api/agent_kits/* /api/relationship/* /api/cognition/*
// ===================

export interface AgentKitCandidate {
  kit_id: string;
  display_name: string;
  owns_tools: string[];
}

export interface AgentKitSlot {
  name: string;
  description: string;
  default_kit_id: string;
  exclusive: boolean;
  sealed: boolean;
  configured: string[];
  occupants: string[];
  healthy: boolean;
  candidates: AgentKitCandidate[];
}

export interface AgentKitSlotsData {
  slots: AgentKitSlot[];
}

export interface AgentHookPointInfo {
  id: string;
  name: string;
  anchor: string;
  capabilities: string[];
  default_timeout_ms: number;
  wired?: boolean;
  owners: string[];
}

export interface AgentKitHooksData {
  enabled: boolean;
  total_hooks: number;
  points: AgentHookPointInfo[];
}

export interface RelationshipViewData {
  user_id: string;
  bot_id?: string;
  scored: boolean;
  score?: number;
  zone: string;
  zone_label: string;
  line: string;
  last_delta?: number;
  last_reason?: string;
  last_eval_at?: number;
  daily_gain?: number;
  daily_loss?: number;
  daily_ymd?: string;
  last_positive_interact_at?: number;
  interaction_count?: number;
}

export interface RelationshipListItem extends RelationshipViewData {
  id: number;
  user_name: string;
  bot_id: string;
  is_master: boolean;
  score: number;
  scored: true;
}

export interface RelationshipListData {
  items: RelationshipListItem[];
  total: number;
  offset: number;
  limit: number;
}

export interface CognitionAttachment {
  id: number | null;
  node_id: number;
  slot: string;
  title: string;
  summary: string;
  as_of: string;
  source: string;
  writable: boolean;
  ref: string;
  handle: string;
}

export interface CognitionNode {
  id: number | null;
  kind: string;
  ref: string;
  scope_key: string;
  owner_user_id: string;
  title: string;
  summary: string;
  as_of: string;
  source: string;
  handle: string;
  canon?: string;
  decay: number;
  attachments?: CognitionAttachment[];
}

export interface CognitionNodesData {
  nodes: CognitionNode[];
}

export interface CognitionRebuildMountData {
  hubs: number;
  attachments: number;
  linked_env: number;
  skipped_ambiguous: number;
  skipped_unresolved: number;
  last_error: string | null;
}

export interface CognitionArticlePreview {
  handle: string;
  source: string;
  mime: string;
  text: string;
  truncated: boolean;
  size_bytes: number;
}

/**
 * 兼容标准封套 `{status:0,data}` 与旧版 `{status_code:200,data}`。
 * 旧 gsuid_core 若尚未改封套，控制台仍能读到 data。
 */
function unwrapConsolePayload<T>(raw: ApiResponse<T> | Record<string, unknown>): T {
  const rec = raw as unknown as Record<string, unknown>;
  if (
    (raw as ApiResponse<T>).status === 0 &&
    (raw as ApiResponse<T>).data !== undefined &&
    (raw as ApiResponse<T>).data !== null
  ) {
    return (raw as ApiResponse<T>).data as T;
  }
  if (rec.status_code === 200 && rec.data !== undefined && rec.data !== null) {
    return rec.data as T;
  }
  throw new Error(getApiErrorMessage(raw, 'API request failed'));
}

async function getConsolePayload<T>(endpoint: string): Promise<T> {
  return unwrapConsolePayload<T>(await api.getRaw<T>(endpoint));
}

async function postConsolePayload<T>(endpoint: string, body?: unknown): Promise<T> {
  return unwrapConsolePayload<T>(await api.postRaw<T>(endpoint, body));
}

export const agentKitsApi = {
  getSlots: () => getConsolePayload<AgentKitSlotsData>('/api/agent_kits/slots'),

  getHooks: () => getConsolePayload<AgentKitHooksData>('/api/agent_kits/hooks'),
};

export const relationshipApi = {
  getView: (params: { user_id: string; bot_id?: string }) => {
    const query = new URLSearchParams();
    query.set('user_id', params.user_id);
    if (params.bot_id) query.set('bot_id', params.bot_id);
    return getConsolePayload<RelationshipViewData>(`/api/relationship/view?${query.toString()}`);
  },

  list: (params: { bot_id?: string; keyword?: string; offset?: number; limit?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.bot_id) query.set('bot_id', params.bot_id);
    if (params.keyword) query.set('keyword', params.keyword);
    if (params.offset !== undefined) query.set('offset', String(params.offset));
    if (params.limit !== undefined) query.set('limit', String(params.limit));
    const qs = query.toString();
    return getConsolePayload<RelationshipListData>(`/api/relationship/list${qs ? `?${qs}` : ''}`);
  },
};

export const cognitionApi = {
  getNodes: (
    params: { keyword?: string; scope_key?: string; owner_user_id?: string; limit?: number } = {},
  ) => {
    const query = new URLSearchParams();
    if (params.keyword) query.set('keyword', params.keyword);
    if (params.scope_key) query.set('scope_key', params.scope_key);
    if (params.owner_user_id) query.set('owner_user_id', params.owner_user_id);
    if (params.limit !== undefined) query.set('limit', String(params.limit));
    const qs = query.toString();
    return getConsolePayload<CognitionNodesData>(`/api/cognition/nodes${qs ? `?${qs}` : ''}`);
  },

  readArticle: (handle: string, limit = 20000) => {
    const query = new URLSearchParams();
    query.set('handle', handle);
    query.set('limit', String(limit));
    return getConsolePayload<CognitionArticlePreview>(
      `/api/cognition/articles?${query.toString()}`,
    );
  },

  getNode: (nodeId: number, params: { scope_key?: string; owner_user_id?: string } = {}) => {
    const query = new URLSearchParams();
    if (params.scope_key) query.set('scope_key', params.scope_key);
    if (params.owner_user_id) query.set('owner_user_id', params.owner_user_id);
    const qs = query.toString();
    return getConsolePayload<CognitionNode>(`/api/cognition/nodes/${nodeId}${qs ? `?${qs}` : ''}`);
  },

  rebuildMount: () => postConsolePayload<CognitionRebuildMountData>('/api/cognition/rebuild_mount'),
};

// ===================
// Image / Media Host Management APIs
// ===================

export type MediaHostKind = 'image' | 'video' | 'audio' | 'file';

export type ImageHostRoutingStrategy =
  | 'priority'
  | 'round_robin'
  | 'weighted_round_robin'
  | 'random'
  | 'weighted_random';

export type ImageHostFinalFallbackMode = 'base64' | 'local' | 'error';

export type ImageHostCircuitState = 'closed' | 'open' | 'half_open';

export interface ImageHostRoutingPolicy {
  strategy: ImageHostRoutingStrategy;
  failover_enabled: boolean;
  max_attempts: number;
  timeout_sec: number;
  final_fallback: ImageHostFinalFallbackMode;
}

export interface ImageHostCircuitBreakerPolicy {
  enabled: boolean;
  failure_threshold: number;
  cooldown_sec: number;
}

export interface ImageHostCleanupPolicy {
  chat_delay_sec: number;
  markdown_delay_sec: number;
}

export interface ImageHostInstancePolicy {
  enabled: boolean;
  priority: number;
  weight: number;
  auto_delete?: boolean;
}

export interface ImageHostCapabilities {
  kind: 'remote' | 'local';
  supported_media_kinds: MediaHostKind[];
  supports_delete: boolean;
  supports_auto_delete: boolean;
  max_file_bytes: number | null;
}

export interface ImageHostRuntimeMetrics {
  circuit_state: ImageHostCircuitState;
  consecutive_failures: number;
  total_requests: number;
  total_successes: number;
  total_failures: number;
  success_rate: number | null;
  avg_latency_ms: number | null;
  cooldown_remaining_sec: number;
  last_error: string | null;
}

export interface ImageHostDriverInfo {
  driver_key: string;
  plugin_name: string;
  name: string;
  display_name: string;
  description: string;
  builtin: boolean;
  icon: string;
  plugin_icon_url: string | null;
  supports_multi_profile: boolean;
  default_priority: number;
  default_weight: number;
  capabilities: ImageHostCapabilities;
  config_schema: Record<string, PluginConfigItem>;
}

export interface ImageHostInstanceItem {
  instance_id: string;
  driver_key: string;
  plugin_name: string;
  driver_name: string;
  driver_display_name: string;
  builtin: boolean;
  plugin_icon_url: string | null;
  icon: string;
  profile_id: string;
  label: string;
  is_default: boolean;
  source_kind: 'plugin_config' | 'custom_profile';
  supports_multi_profile: boolean;
  configured: boolean;
  config_issue: string;
  capabilities: ImageHostCapabilities;
  policy: ImageHostInstancePolicy;
  runtime: ImageHostRuntimeMetrics;
  config: Record<string, PluginConfigItem>;
}

export interface ImageHostOrphanItem {
  instance_id: string;
  policy: ImageHostInstancePolicy;
}

export interface ImageHostOverview {
  enable_pic_srv: boolean;
  policy_version: number;
  routing: ImageHostRoutingPolicy;
  circuit_breaker: ImageHostCircuitBreakerPolicy;
  cleanup?: ImageHostCleanupPolicy;
  drivers: ImageHostDriverInfo[];
  instances: ImageHostInstanceItem[];
  orphaned_instances: ImageHostOrphanItem[];
}

export interface ImageHostSavePolicyPayload {
  enable_pic_srv?: boolean;
  routing?: Partial<ImageHostRoutingPolicy>;
  circuit_breaker?: Partial<ImageHostCircuitBreakerPolicy>;
  cleanup?: Partial<ImageHostCleanupPolicy>;
  instances?: Record<string, ImageHostInstancePolicy>;
}

export interface ImageHostCreateInstancePayload {
  driver_key: string;
  label: string;
  config: Record<string, unknown>;
  clone_from_instance_id?: string | null;
  policy?: ImageHostInstancePolicy;
}

export interface ImageHostUpdateConfigPayload {
  instance_id: string;
  label?: string;
  config: Record<string, unknown>;
}

export interface ImageHostTestResult {
  ok: boolean;
  latency_ms: number;
  url: string | null;
  deleted: boolean;
  error: string | null;
  instance: ImageHostInstanceItem | null;
}

export const imageHostApi = {
  getOverview: () => api.get<ImageHostOverview>('/api/image-hosts/overview'),

  savePolicy: (payload: ImageHostSavePolicyPayload) =>
    api.put<ImageHostOverview>('/api/image-hosts/policy', payload),

  createInstance: (payload: ImageHostCreateInstancePayload) =>
    api.post<{ instance: ImageHostInstanceItem | null; overview: ImageHostOverview }>(
      '/api/image-hosts/instances',
      payload,
    ),

  updateInstanceConfig: (payload: ImageHostUpdateConfigPayload) =>
    api.put<{ instance: ImageHostInstanceItem | null; overview: ImageHostOverview }>(
      '/api/image-hosts/instances/config',
      payload,
    ),

  deleteInstance: (instanceId: string) =>
    api.post<ImageHostOverview>('/api/image-hosts/instances/delete', {
      instance_id: instanceId,
    }),

  testInstance: (instanceId: string, resetCircuitOnSuccess = true) =>
    api.post<ImageHostTestResult>('/api/image-hosts/instances/test', {
      instance_id: instanceId,
      reset_circuit_on_success: resetCircuitOnSuccess,
    }),

  resetCircuit: (payload: { instance_id?: string; reset_all?: boolean }) =>
    api.post<ImageHostOverview>('/api/image-hosts/instances/circuit/reset', payload),
};
