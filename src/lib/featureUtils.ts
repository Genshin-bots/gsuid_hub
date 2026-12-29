/**
 * Pure helpers for P0–P2 console features (unit-tested, no React deps).
 */

/** Detect tools that are registered but likely never recalled by vector search. */
export function isEmptyToolDescription(description: string | null | undefined): boolean {
  if (description == null) return true;
  return description.trim().length === 0;
}

export type ToolDiagnosticLevel = 'ok' | 'warn' | 'error';

export interface ToolDiagnostic {
  level: ToolDiagnosticLevel;
  reasons: string[];
}

export function diagnoseTool(tool: {
  name: string;
  description?: string | null;
  category?: string | null;
}): ToolDiagnostic {
  const reasons: string[] = [];
  if (isEmptyToolDescription(tool.description)) {
    reasons.push('empty_description');
  }
  if (!tool.name?.trim()) {
    reasons.push('empty_name');
  }
  if (reasons.includes('empty_description')) {
    return { level: 'error', reasons };
  }
  if (tool.category === 'meta') {
    reasons.push('meta_not_vector_searchable');
    return { level: 'warn', reasons };
  }
  return { level: 'ok', reasons };
}

export function countToolDiagnostics(
  tools: Array<{ name: string; description?: string | null; category?: string | null }>,
): { total: number; emptyDescription: number; meta: number; ok: number } {
  let emptyDescription = 0;
  let meta = 0;
  let ok = 0;
  for (const tool of tools) {
    const d = diagnoseTool(tool);
    if (d.reasons.includes('empty_description')) emptyDescription += 1;
    else if (d.reasons.includes('meta_not_vector_searchable')) meta += 1;
    else ok += 1;
  }
  return { total: tools.length, emptyDescription, meta, ok };
}

/** Validate dual-route memory search form before calling API. */
export function validateMemorySearchInput(input: {
  query: string;
  groupId: string;
  topK?: number;
}): { ok: true } | { ok: false; error: 'empty_query' | 'empty_group' | 'bad_top_k' } {
  const query = input.query.trim();
  const groupId = input.groupId.trim();
  if (!query) return { ok: false, error: 'empty_query' };
  if (!groupId) return { ok: false, error: 'empty_group' };
  if (input.topK != null && (input.topK < 1 || input.topK > 50 || !Number.isFinite(input.topK))) {
    return { ok: false, error: 'bad_top_k' };
  }
  return { ok: true };
}

/** ISO date YYYY-MM-DD in local timezone. */
export function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Inclusive date range ending today for the last N days. */
export function dateRangeLastDays(days: number, now = new Date()): { start: string; end: string } {
  const safeDays = Math.max(1, Math.min(366, Math.floor(days) || 1));
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(end);
  start.setDate(start.getDate() - (safeDays - 1));
  return { start: formatLocalDate(start), end: formatLocalDate(end) };
}

export interface MemoryPipelineStats {
  observations: number;
  ingestions: number;
  ingestion_errors: number;
  retrievals: number;
  entities_created: number;
  edges_created: number;
  episodes_created: number;
}

/** Derive a simple health ratio for memory pipeline cards. */
export function memoryIngestHealth(stats: Partial<MemoryPipelineStats> | null | undefined): {
  ratio: number;
  hasErrors: boolean;
  label: 'healthy' | 'degraded' | 'empty';
} {
  const observations = stats?.observations ?? 0;
  const ingestions = stats?.ingestions ?? 0;
  const errors = stats?.ingestion_errors ?? 0;
  if (observations === 0 && ingestions === 0) {
    return { ratio: 0, hasErrors: errors > 0, label: 'empty' };
  }
  const ratio = observations > 0 ? Math.min(1, ingestions / observations) : ingestions > 0 ? 1 : 0;
  if (errors > 0 || ratio < 0.5) {
    return { ratio, hasErrors: errors > 0, label: 'degraded' };
  }
  return { ratio, hasErrors: false, label: 'healthy' };
}

/** Extract daily token totals from statistics history payload. */
export function extractHistoryTokenSeries(
  history: Array<{
    date: string;
    data?: {
      token_usage?: { total_input_tokens?: number; total_output_tokens?: number };
      efficiency?: {
        user_turn_count?: number;
        agent_run_count?: number;
        avg_tokens_per_user_turn?: number;
        avg_tokens_per_agent_run?: number;
        avg_agent_runs_per_user_turn?: number;
      };
    };
  }>,
): Array<{
  date: string;
  input: number;
  output: number;
  total: number;
  userTurns: number;
  agentRuns: number;
  avgPerTurn: number;
  avgPerRun: number;
  avgRunsPerTurn: number;
}> {
  return history.map((row) => {
    const input = row.data?.token_usage?.total_input_tokens ?? 0;
    const output = row.data?.token_usage?.total_output_tokens ?? 0;
    const eff = row.data?.efficiency;
    return {
      date: row.date,
      input,
      output,
      total: input + output,
      userTurns: eff?.user_turn_count ?? 0,
      agentRuns: eff?.agent_run_count ?? 0,
      avgPerTurn: eff?.avg_tokens_per_user_turn ?? 0,
      avgPerRun: eff?.avg_tokens_per_agent_run ?? 0,
      avgRunsPerTurn: eff?.avg_agent_runs_per_user_turn ?? 0,
    };
  });
}

/** 性能剖面的统一形状。单日 hourly 和区间 hourly-range 是两种返回结构，
 *  但三张 24 小时图只认「某小时的每个模型各是多少」，所以先拍平成同一个形状。 */
export interface PerfHourModel {
  provider: string;
  model: string;
  request_count: number;
  ttft_avg_ms: number;
  tps_avg: number;
  ttft_min_ms?: number;
  ttft_max_ms?: number;
  ttft_sample_count?: number;
  tps_min?: number;
  tps_max?: number;
  tps_sample_count?: number;
  input_tokens?: number;
  output_tokens?: number;
  cache_read_tokens?: number;
  cache_write_tokens?: number;
  tool_call_count?: number;
}

export interface PerfHourPoint {
  hour: number;
  models: PerfHourModel[];
}

export interface PerfModelSummary {
  provider: string;
  model: string;
  requests: number;
  ttftMin: number;
  ttftAvg: number;
  ttftMax: number;
  ttftSamples: number;
  tpsMin: number;
  tpsAvg: number;
  tpsMax: number;
  tpsSamples: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  toolCalls: number;
}

export interface PerfDateModelPoint {
  date: string;
  models: PerfHourModel[];
}

interface PerfMetricAcc {
  provider: string;
  model: string;
  requests: number;
  ttftMin: number;
  ttftMax: number;
  ttftWeightedSum: number;
  ttftWeight: number;
  ttftSamples: number;
  tpsMin: number;
  tpsMax: number;
  tpsWeightedSum: number;
  tpsWeight: number;
  tpsSamples: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  toolCalls: number;
}

function createPerfMetricAcc(provider: string, model: string): PerfMetricAcc {
  return {
    provider,
    model,
    requests: 0,
    ttftMin: 0,
    ttftMax: 0,
    ttftWeightedSum: 0,
    ttftWeight: 0,
    ttftSamples: 0,
    tpsMin: 0,
    tpsMax: 0,
    tpsWeightedSum: 0,
    tpsWeight: 0,
    tpsSamples: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    toolCalls: 0,
  };
}

function mergePerfRowIntoAcc(acc: PerfMetricAcc, row: PerfHourModel): void {
  acc.requests += row.request_count || 0;
  acc.inputTokens += row.input_tokens || 0;
  acc.outputTokens += row.output_tokens || 0;
  acc.cacheReadTokens += row.cache_read_tokens || 0;
  acc.cacheWriteTokens += row.cache_write_tokens || 0;
  acc.toolCalls += row.tool_call_count || 0;

  const ttftAvg = row.ttft_avg_ms || 0;
  const hasExplicitTtftSamples = row.ttft_sample_count !== undefined;
  const ttftW = hasExplicitTtftSamples ? row.ttft_sample_count || 0 : 1;
  if (ttftW > 0 && (hasExplicitTtftSamples ? true : ttftAvg >= 0)) {
    acc.ttftWeightedSum += ttftAvg * ttftW;
    acc.ttftWeight += ttftW;
    if (hasExplicitTtftSamples) acc.ttftSamples += ttftW;
  }
  const ttftMin =
    row.ttft_min_ms && row.ttft_min_ms > 0 ? row.ttft_min_ms : ttftAvg > 0 ? ttftAvg : 0;
  const ttftMax =
    row.ttft_max_ms && row.ttft_max_ms > 0 ? row.ttft_max_ms : ttftAvg > 0 ? ttftAvg : 0;
  if (ttftMin > 0 && (acc.ttftMin === 0 || ttftMin < acc.ttftMin)) acc.ttftMin = ttftMin;
  if (ttftMax > acc.ttftMax) acc.ttftMax = ttftMax;

  const tpsAvg = row.tps_avg || 0;
  const hasExplicitTpsSamples = row.tps_sample_count !== undefined;
  const tpsW = hasExplicitTpsSamples ? row.tps_sample_count || 0 : 1;
  if (tpsW > 0 && (hasExplicitTpsSamples ? true : tpsAvg >= 0)) {
    acc.tpsWeightedSum += tpsAvg * tpsW;
    acc.tpsWeight += tpsW;
    if (hasExplicitTpsSamples) acc.tpsSamples += tpsW;
  }
  const tpsMin = row.tps_min && row.tps_min > 0 ? row.tps_min : tpsAvg > 0 ? tpsAvg : 0;
  const tpsMax = row.tps_max && row.tps_max > 0 ? row.tps_max : tpsAvg > 0 ? tpsAvg : 0;
  if (tpsMin > 0 && (acc.tpsMin === 0 || tpsMin < acc.tpsMin)) acc.tpsMin = tpsMin;
  if (tpsMax > acc.tpsMax) acc.tpsMax = tpsMax;
}

function accToPerfHourModel(acc: PerfMetricAcc): PerfHourModel {
  return {
    provider: acc.provider,
    model: acc.model,
    request_count: acc.requests,
    ttft_avg_ms: acc.ttftWeight > 0 ? acc.ttftWeightedSum / acc.ttftWeight : 0,
    tps_avg: acc.tpsWeight > 0 ? acc.tpsWeightedSum / acc.tpsWeight : 0,
    ttft_min_ms: acc.ttftMin,
    ttft_max_ms: acc.ttftMax,
    ttft_sample_count: acc.ttftSamples,
    tps_min: acc.tpsMin,
    tps_max: acc.tpsMax,
    tps_sample_count: acc.tpsSamples,
    input_tokens: acc.inputTokens,
    output_tokens: acc.outputTokens,
    cache_read_tokens: acc.cacheReadTokens,
    cache_write_tokens: acc.cacheWriteTokens,
    tool_call_count: acc.toolCalls,
  };
}

/** 单日 hourly（{hour, providers[]}）→ 统一形状。 */
export function toPerfHourSeries(
  items: Array<{ hour: number; providers: PerfHourModel[] }>,
): PerfHourPoint[] {
  return items.map((item) => ({ hour: item.hour, models: item.providers }));
}

/**
 * 区间 hourly-range（扁平的 date × hour × provider × model 行）→ 按 hour 聚成 24 点。
 *
 * 合并的是「同一天里同一小时」：7 天的 9 点叠成 7 天的 9 点，所以 x 轴仍然是
 * 00:00–23:00 的一天剖面；后端返回样本数时按样本数加权，旧版后端缺样本数时回退等权均值。
 */
export function aggregatePerformanceByHour(
  rows: Array<PerfHourModel & { hour: number }>,
): PerfHourPoint[] {
  const map = new Map<number, Map<string, PerfMetricAcc>>();
  for (const row of rows) {
    const hourKey = row.hour;
    const modelKey = `${row.provider}\x00${row.model}`;
    let byModel = map.get(hourKey);
    if (!byModel) {
      byModel = new Map();
      map.set(hourKey, byModel);
    }
    let acc = byModel.get(modelKey);
    if (!acc) {
      acc = createPerfMetricAcc(row.provider, row.model);
      byModel.set(modelKey, acc);
    }
    mergePerfRowIntoAcc(acc, row);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a - b)
    .map(([hour, byModel]) => ({
      hour,
      models: Array.from(byModel.values()).map(accToPerfHourModel),
    }));
}

/** 按 (provider, model) 聚合性能全量汇总（供 TTFT / TPS / 请求次数详情弹窗表格使用）。 */
export function aggregatePerformanceByModel(rows: PerfHourModel[]): PerfModelSummary[] {
  const map = new Map<string, PerfMetricAcc>();
  for (const row of rows) {
    const key = `${row.provider}\x00${row.model}`;
    let acc = map.get(key);
    if (!acc) {
      acc = createPerfMetricAcc(row.provider, row.model);
      map.set(key, acc);
    }
    mergePerfRowIntoAcc(acc, row);
  }
  return Array.from(map.values())
    .map((acc) => ({
      provider: acc.provider,
      model: acc.model,
      requests: acc.requests,
      ttftMin: acc.ttftMin,
      ttftAvg: acc.ttftWeight > 0 ? acc.ttftWeightedSum / acc.ttftWeight : 0,
      ttftMax: acc.ttftMax,
      ttftSamples: acc.ttftSamples,
      tpsMin: acc.tpsMin,
      tpsAvg: acc.tpsWeight > 0 ? acc.tpsWeightedSum / acc.tpsWeight : 0,
      tpsMax: acc.tpsMax,
      tpsSamples: acc.tpsSamples,
      inputTokens: acc.inputTokens,
      outputTokens: acc.outputTokens,
      cacheReadTokens: acc.cacheReadTokens,
      cacheWriteTokens: acc.cacheWriteTokens,
      toolCalls: acc.toolCalls,
    }))
    .sort((a, b) => b.requests - a.requests || b.outputTokens - a.outputTokens);
}

/** 区间 hourly-range 按 (date, provider, model) 聚成每日分模型序列（供详情弹窗按日趋势图）。 */
export function aggregatePerformanceByDateAndModel(
  rows: Array<PerfHourModel & { date: string }>,
): PerfDateModelPoint[] {
  const map = new Map<string, Map<string, PerfMetricAcc>>();
  for (const row of rows) {
    let byModel = map.get(row.date);
    if (!byModel) {
      byModel = new Map();
      map.set(row.date, byModel);
    }
    const key = `${row.provider}\x00${row.model}`;
    let acc = byModel.get(key);
    if (!acc) {
      acc = createPerfMetricAcc(row.provider, row.model);
      byModel.set(key, acc);
    }
    mergePerfRowIntoAcc(acc, row);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, byModel]) => ({
      date,
      models: Array.from(byModel.values()).map(accToPerfHourModel),
    }));
}

/** 剖面上的汇总读数，给三张图卡片的抬头用。口径：请求数求和，TTFT / TPS 各模型均值。 */
export function perfHourTotals(series: PerfHourPoint[]): {
  requests: number;
  ttft: number;
  tps: number;
  models: number;
} {
  let requests = 0;
  let ttftSum = 0;
  let ttftWeight = 0;
  let tpsSum = 0;
  let tpsWeight = 0;
  for (const point of series) {
    for (const p of point.models) {
      requests += p.request_count || 0;
      const tw = p.ttft_sample_count && p.ttft_sample_count > 0 ? p.ttft_sample_count : 1;
      const pw = p.tps_sample_count && p.tps_sample_count > 0 ? p.tps_sample_count : 1;
      ttftSum += (p.ttft_avg_ms || 0) * tw;
      ttftWeight += tw;
      tpsSum += (p.tps_avg || 0) * pw;
      tpsWeight += pw;
    }
  }
  return {
    requests,
    ttft: ttftWeight > 0 ? ttftSum / ttftWeight : 0,
    tps: tpsWeight > 0 ? tpsSum / tpsWeight : 0,
    models: new Set(series.flatMap((p) => p.models.map((m) => `${m.provider}-${m.model}`))).size,
  };
}

/** Aggregate hourly performance range rows by date. */
export function aggregatePerformanceByDate(
  rows: Array<{
    date: string;
    request_count: number;
    ttft_avg_ms: number;
    tps_avg: number;
    ttft_min_ms?: number;
    ttft_max_ms?: number;
    ttft_sample_count?: number;
    tps_min?: number;
    tps_max?: number;
    tps_sample_count?: number;
    tool_call_count?: number;
    input_tokens?: number;
    output_tokens?: number;
  }>,
): Array<{
  date: string;
  requests: number;
  ttftAvg: number;
  ttftMin: number;
  ttftMax: number;
  tpsAvg: number;
  tpsMin: number;
  tpsMax: number;
  toolCalls: number;
  inputTokens: number;
  outputTokens: number;
}> {
  const map = new Map<string, PerfMetricAcc>();
  for (const row of rows) {
    let acc = map.get(row.date);
    if (!acc) {
      acc = createPerfMetricAcc('', '');
      map.set(row.date, acc);
    }
    mergePerfRowIntoAcc(acc, { provider: '', model: '', ...row });
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, acc]) => ({
      date,
      requests: acc.requests,
      ttftAvg: acc.ttftWeight > 0 ? acc.ttftWeightedSum / acc.ttftWeight : 0,
      ttftMin: acc.ttftMin,
      ttftMax: acc.ttftMax,
      tpsAvg: acc.tpsWeight > 0 ? acc.tpsWeightedSum / acc.tpsWeight : 0,
      tpsMin: acc.tpsMin,
      tpsMax: acc.tpsMax,
      toolCalls: acc.toolCalls,
      inputTokens: acc.inputTokens,
      outputTokens: acc.outputTokens,
    }));
}

/** Group profile state-store scope used by gsuid_core. */
export const GROUP_PROFILE_STATE_SCOPE = '__gscore_group_profile__';

export function isGroupProfileScope(scope: string): boolean {
  return scope === GROUP_PROFILE_STATE_SCOPE;
}

/** Normalize group profile JSON for UI. */
export function normalizeGroupProfile(
  raw: unknown,
  scopeKey: string,
): {
  scope_key: string;
  tag_counts: Record<string, number>;
  term_mappings: Record<string, string>;
  member_alias_ids: Record<string, string[]>;
  last_updated: string;
} {
  const empty = {
    scope_key: scopeKey,
    tag_counts: {} as Record<string, number>,
    term_mappings: {} as Record<string, string>,
    member_alias_ids: {} as Record<string, string[]>,
    last_updated: '',
  };
  if (!raw || typeof raw !== 'object') return empty;
  const obj = raw as Record<string, unknown>;
  const tag_counts =
    obj.tag_counts && typeof obj.tag_counts === 'object' && !Array.isArray(obj.tag_counts)
      ? (obj.tag_counts as Record<string, number>)
      : {};
  const term_mappings =
    obj.term_mappings && typeof obj.term_mappings === 'object' && !Array.isArray(obj.term_mappings)
      ? (obj.term_mappings as Record<string, string>)
      : {};
  const member_alias_ids: Record<string, string[]> = {};
  const rawAliases = obj.member_alias_ids;
  if (rawAliases && typeof rawAliases === 'object' && !Array.isArray(rawAliases)) {
    for (const [k, v] of Object.entries(rawAliases as Record<string, unknown>)) {
      if (Array.isArray(v)) member_alias_ids[k] = v.map(String);
      else if (v != null) member_alias_ids[k] = [String(v)];
    }
  }
  return {
    scope_key: typeof obj.scope_key === 'string' ? obj.scope_key : scopeKey,
    tag_counts,
    term_mappings,
    member_alias_ids,
    last_updated: typeof obj.last_updated === 'string' ? obj.last_updated : '',
  };
}

export function filterToolsByDiagnostic<
  T extends { name: string; description?: string | null; category?: string | null },
>(tools: T[], mode: 'all' | 'issues' | 'empty_description'): T[] {
  if (mode === 'all') return tools;
  return tools.filter((tool) => {
    const d = diagnoseTool(tool);
    if (mode === 'empty_description') return d.reasons.includes('empty_description');
    return d.level !== 'ok';
  });
}

// ── Ops diagnostics helpers ──────────────────────────────────────

export type TriggerOutcome = 'would_enter_ai' | 'no_response' | 'blocked' | 'unknown';

export function summarizeTriggerReplay(data: {
  outcome?: string;
  reason?: string;
  trigger_type?: string;
  steps?: Array<{ step: string; pass: boolean }>;
}): {
  outcome: TriggerOutcome;
  failedStep: string | null;
  passedSteps: number;
  totalSteps: number;
  labelKey: string;
} {
  const outcome = (data.outcome as TriggerOutcome) || 'unknown';
  const steps = data.steps ?? [];
  const failed = steps.find((s) => !s.pass);
  return {
    outcome,
    failedStep: failed?.step ?? data.reason ?? null,
    passedSteps: steps.filter((s) => s.pass).length,
    totalSteps: steps.length,
    labelKey:
      outcome === 'would_enter_ai'
        ? 'wouldEnterAi'
        : outcome === 'blocked'
          ? 'blocked'
          : outcome === 'no_response'
            ? 'noResponse'
            : 'unknown',
  };
}

export function multimodalHealthLevel(
  util: number,
  workerRunning: boolean,
): 'ok' | 'warn' | 'critical' {
  if (!workerRunning && util > 0) return 'critical';
  if (util >= 0.85) return 'critical';
  if (util >= 0.5 || !workerRunning) return 'warn';
  return 'ok';
}

export function botConnectionSummary(items: Array<{ connected: boolean }>): {
  total: number;
  connected: number;
  offline: number;
  allOnline: boolean;
} {
  const total = items.length;
  const connected = items.filter((b) => b.connected).length;
  return {
    total,
    connected,
    offline: total - connected,
    allOnline: total > 0 && connected === total,
  };
}

export function validateSnapshotImport(raw: unknown): {
  ok: boolean;
  error?: string;
  snapshot?: Record<string, unknown>;
} {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'not_object' };
  }
  const snap = raw as Record<string, unknown>;
  if (snap.version == null && snap.ai_config == null && snap.access == null) {
    return { ok: false, error: 'missing_fields' };
  }
  return { ok: true, snapshot: snap };
}

export function downloadJsonFilename(prefix: string, now = new Date()): string {
  const stamp = formatLocalDate(now).replace(/-/g, '');
  return `${prefix}-${stamp}.json`;
}

export function oocHitLabel(
  hit: { category: string; matched: string[] } | null | undefined,
): string {
  if (!hit) return 'clean';
  return `${hit.category}:${(hit.matched || []).slice(0, 3).join(',')}`;
}

export function sessionIdleBucket(
  idleSeconds: number | null | undefined,
  threshold = 1800,
): 'active' | 'idle' | 'unknown' {
  if (idleSeconds == null || !Number.isFinite(idleSeconds)) return 'unknown';
  return idleSeconds < threshold ? 'active' : 'idle';
}

// ── Batch push image helpers ─────────────────────────────────────
//
// Large base64 must NOT live in the editable textarea (freezes the page).
// Editor keeps short placeholders; payload Map holds data URLs; expand only
// for preview + BatchPush submit.

export type BatchPushImageAsset = {
  dataUrl: string;
  width: number;
  height: number;
};

/** Whether a File is a usable image payload for batch-push body. */
export function isImageFile(file: File | Blob | null | undefined): boolean {
  if (!file) return false;
  const type = 'type' in file ? file.type : '';
  return typeof type === 'string' && type.startsWith('image/');
}

function clampPositiveInt(n: number, fallback = 1): number {
  const v = Math.round(Number.isFinite(n) ? n : fallback);
  return Math.max(1, v);
}

/**
 * Build the HTML img tag the BatchPush backend expects.
 * Backend: `base64_data = "base64://" + src.split(",")[-1]` and requires width/height strings.
 */
export function buildBatchPushImageTag(dataUrl: string, width: number, height: number): string {
  const w = clampPositiveInt(width);
  const h = clampPositiveInt(height);
  // Ensure data URL still has a comma so split(",")[-1] yields pure base64.
  const src = dataUrl.includes(',') ? dataUrl : `data:image/png;base64,${dataUrl}`;
  return `<img src="${src}" width="${w}" height="${h}" />`;
}

/** Short editor-only img tag (no base64). */
export function buildBatchPushImagePlaceholder(id: string, width: number, height: number): string {
  const safeId = String(id).replace(/[^a-zA-Z0-9_-]/g, '');
  const w = clampPositiveInt(width);
  const h = clampPositiveInt(height);
  return `<img data-bp-id="${safeId}" width="${w}" height="${h}" alt="image" />`;
}

export function makeBatchPushImageId(): string {
  return `bp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

const BP_PLACEHOLDER_RE = /<img\b[^>]*\bdata-bp-id\s*=\s*["']([^"']+)["'][^>]*\/?>/gi;
const BP_DATA_URL_IMG_RE = /<img\b[^>]*\bsrc\s*=\s*["'](data:image\/[^"']+)["'][^>]*\/?>/gi;

/** Expand editor placeholders into backend-ready full img tags. */
export function expandBatchPushBody(
  text: string,
  assets: Record<string, BatchPushImageAsset>,
): string {
  if (!text) return text;
  return text.replace(BP_PLACEHOLDER_RE, (full, id: string) => {
    const asset = assets[id];
    if (!asset?.dataUrl) return full;
    return buildBatchPushImageTag(asset.dataUrl, asset.width, asset.height);
  });
}

/**
 * If the user pasted/typed full data-URL `<img src="data:image...">` tags,
 * extract them into assets and replace with short placeholders so the textarea stays light.
 */
export function normalizeBatchPushBodyImages(
  text: string,
  existingAssets: Record<string, BatchPushImageAsset> = {},
): { text: string; assets: Record<string, BatchPushImageAsset>; extracted: number } {
  const assets: Record<string, BatchPushImageAsset> = { ...existingAssets };
  let extracted = 0;
  if (!text?.includes('data:image')) {
    return { text, assets, extracted: 0 };
  }
  const next = text.replace(BP_DATA_URL_IMG_RE, (full, dataUrl: string) => {
    // Already a placeholder? (shouldn't also have data URL src)
    const existingId = /\bdata-bp-id\s*=\s*["']([^"']+)["']/i.exec(full)?.[1];
    if (existingId && assets[existingId]) {
      return buildBatchPushImagePlaceholder(
        existingId,
        assets[existingId].width,
        assets[existingId].height,
      );
    }
    const wMatch = /\bwidth\s*=\s*["']?(\d+)/i.exec(full);
    const hMatch = /\bheight\s*=\s*["']?(\d+)/i.exec(full);
    const width = wMatch ? Number(wMatch[1]) : 1;
    const height = hMatch ? Number(hMatch[1]) : 1;
    const id = makeBatchPushImageId();
    assets[id] = {
      dataUrl: String(dataUrl),
      width: clampPositiveInt(width),
      height: clampPositiveInt(height),
    };
    extracted += 1;
    return buildBatchPushImagePlaceholder(id, width, height);
  });
  return { text: next, assets, extracted };
}

/** Drop assets no longer referenced by placeholders (free large base64 after delete). */
export function pruneBatchPushImageAssets(
  text: string,
  assets: Record<string, BatchPushImageAsset>,
): Record<string, BatchPushImageAsset> {
  const used = new Set<string>();
  BP_PLACEHOLDER_RE.lastIndex = 0;
  const re = new RegExp(BP_PLACEHOLDER_RE.source, 'gi');
  let m = re.exec(text);
  while (m !== null) {
    used.add(m[1]);
    m = re.exec(text);
  }
  const next: Record<string, BatchPushImageAsset> = {};
  for (const id of used) {
    if (assets[id]) next[id] = assets[id];
  }
  return next;
}

/** Insert text at a textarea selection range. */
export function insertTextAt(
  value: string,
  insert: string,
  start: number,
  end: number,
): { next: string; caret: number } {
  const s = Math.max(0, Math.min(start, value.length));
  const e = Math.max(s, Math.min(end, value.length));
  const next = value.slice(0, s) + insert + value.slice(e);
  return { next, caret: s + insert.length };
}

/** Collect image Files from a DataTransfer (paste / drop). */
export function collectImageFilesFromDataTransfer(dt: DataTransfer | null | undefined): File[] {
  if (!dt) return [];
  const out: File[] = [];
  if (dt.files && dt.files.length > 0) {
    for (let i = 0; i < dt.files.length; i += 1) {
      const f = dt.files.item(i);
      if (f && isImageFile(f)) out.push(f);
    }
  }
  if (out.length > 0) return out;
  // Some browsers put paste images only in items
  if (dt.items) {
    for (let i = 0; i < dt.items.length; i += 1) {
      const item = dt.items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) out.push(f);
      }
    }
  }
  return out;
}

// ── Dashboard command colors ─────────────────────────────────────
// Hardcoded mock name maps fall back to gray for real command names.
// Use a stable hash → palette so each command keeps a distinct color.

/** Vibrant palette (no gray) for per-command bars. */
export const COMMAND_COLOR_PALETTE = [
  '#3b82f6', // blue
  '#ef4444', // red
  '#22c55e', // green
  '#f59e0b', // amber
  '#8b5cf6', // violet
  '#06b6d4', // cyan
  '#ec4899', // pink
  '#14b8a6', // teal
  '#f97316', // orange
  '#6366f1', // indigo
  '#84cc16', // lime
  '#e11d48', // rose
  '#0ea5e9', // sky
  '#a855f7', // purple
  '#eab308', // yellow
  '#10b981', // emerald
  '#f43f5e', // rose-2
  '#d946ef', // fuchsia
  '#2dd4bf', // teal-2
  '#fb923c', // orange-2
] as const;

/** Optional well-known overrides (legacy mock names + common labels). */
export const COMMAND_COLOR_OVERRIDES: Record<string, string> = {
  全天候: '#3b82f6',
  删除自选: '#ef4444',
  加入自选: '#22c55e',
  我的自选: '#f59e0b',
  mr: '#8b5cf6',
  添加自选: '#06b6d4',
  信息: '#ec4899',
  其他命令: '#64748b',
  other: '#64748b',
  Other: '#64748b',
};

/** djb2-ish stable hash for palette indexing. */
export function hashCommandName(name: string): number {
  let h = 5381;
  const s = String(name ?? '');
  for (let i = 0; i < s.length; i += 1) {
    h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0;
  }
  return h;
}

/**
 * Color for a command name: override map first, else stable palette pick.
 * Same name always returns the same color across charts / reloads.
 */
export function getCommandColor(command: string): string {
  const key = String(command ?? '').trim();
  if (!key) return COMMAND_COLOR_PALETTE[0];
  if (COMMAND_COLOR_OVERRIDES[key]) return COMMAND_COLOR_OVERRIDES[key];
  const idx = hashCommandName(key) % COMMAND_COLOR_PALETTE.length;
  return COMMAND_COLOR_PALETTE[idx];
}

/**
 * Collect stacked-bar command keys from group/user trigger rows.
 * Skips id columns (`group`, `user`, …).
 */
export function collectCommandKeysFromTriggerRows(
  rows: Array<Record<string, unknown>>,
  idKeys: readonly string[] = ['group', 'user'],
): string[] {
  const idSet = new Set(idKeys);
  const keys = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    for (const k of Object.keys(row)) {
      if (!idSet.has(k)) keys.add(k);
    }
  }
  return Array.from(keys).sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

/**
 * 把 allSettled 结果降级为数组：失败的分支给空数组，成功分支原样返回。
 *
 * Dashboard 三个每日统计接口并发请求，任一失败不应连带清空其它已成功的图
 * （Promise.all 会一起 reject）。rejected 的原因走 onError 单独上报。
 */
export function unwrapSettledRows<T>(
  result: PromiseSettledResult<T[]>,
  onError?: (reason: unknown) => void,
): T[] {
  if (result.status === 'rejected') {
    onError?.(result.reason);
    return [];
  }
  return result.value ?? [];
}

/**
 * Compact metric for calendar day cells (e.g. 3M, 12.5k, 42).
 * Keeps labels short enough for 2.75rem day buttons.
 */
export function formatCompactMetric(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  const abs = Math.abs(n);
  if (abs < 1000) return String(Math.round(n));
  if (abs < 1_000_000) {
    const v = n / 1000;
    return `${v >= 100 ? Math.round(v) : Number(v.toFixed(1))}k`;
  }
  if (abs < 1_000_000_000) {
    const v = n / 1_000_000;
    return `${v >= 100 ? Math.round(v) : Number(v.toFixed(1))}M`;
  }
  const v = n / 1_000_000_000;
  return `${Number(v.toFixed(1))}B`;
}

/** Pick latest date (YYYY-MM-DD) with metric > 0; null if none. */
export function latestDateWithMetric(metrics: Record<string, number>): string | null {
  const dates = Object.keys(metrics)
    .filter((d) => (metrics[d] ?? 0) > 0)
    .sort();
  return dates.length > 0 ? dates[dates.length - 1]! : null;
}

/**
 * 补回百分号。
 *
 * 后端 `dashboard_api.py` 把 `DAU_MAU` / `DAG_MAG` 的 `%` 用 rstrip 剥掉后
 * 分别塞进 dauMauRatio / dagMagRatio（retention 那边保留原串），所以这两个字段
 * 的数值本身就是百分数，前端只差一个单位。已经带 % 的原样返回，免得补成 `20%%`。
 */
export function asPercent(value: string | number): string {
  const text = String(value).trim();
  if (!text || text === '0') return '0%';
  return text.endsWith('%') ? text : `${text}%`;
}

/**
 * 看板小倍数的抬头读数（指标名右侧那个大数字）。
 *
 * 月度序列的最后一天是「今天」，而今天只过了一半，数字偏低是事实而非故障。
 * 但旧版后端（`CoreDataSummary.get_day_trends` 用 `date < today`）会让这一天恒为 0，
 * 六个格子共用同一行数据，于是最显眼的读数会一起变成 0 —— 那不是「今天没人用」，
 * 是根本没查到今天。这种情况下退回最后一个非零值。
 *
 * 读数旁边不挂日期角标：后端修好后取到的就是今天真值，挂出来只会是六个一模一样的
 * 「今日」；后端没修时挂出的又是过期日期，反而把「数字不是今天的」这件事说得比它更响。
 *
 * @param dates   与 values 等长，MM-DD
 * @param values  序列值
 * @param todayMD 当天的 MM-DD
 */
export function sparkHeadline(dates: string[], values: number[], todayMD: string): string {
  const last = values[values.length - 1] ?? 0;
  if (last !== 0 || dates[dates.length - 1] !== todayMD) {
    return last.toLocaleString();
  }
  for (let i = values.length - 2; i >= 0; i--) {
    if (values[i] > 0) return values[i].toLocaleString();
  }
  return last.toLocaleString();
}

/** Strip Python ExceptionGroup traceback gutter pipes (`| `) for readable display. */
export function stripExceptionGroupGutters(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^(\s*)\| ?/, '$1'))
    .join('\n');
}

/** structlog TimeStamper is `%m-%d %H:%M:%S`; Date.parse without a year becomes 2001. */
export function composeLogTimestamp(timestamp: string, date?: string): string {
  const ts = timestamp.trim();
  if (!ts) return '';
  const yearMatch = date ? /^(\d{4})-\d{2}-\d{2}$/.exec(date.trim()) : null;
  const year = yearMatch ? yearMatch[1] : '';
  if (year && !ts.includes(year)) {
    return `${year}-${ts}`;
  }
  return ts;
}

export function formatLogTimestamp(timestamp: string, date?: string, locale = 'zh-CN'): string {
  const composed = composeLogTimestamp(timestamp, date);
  if (!composed) return '';
  const parsed = new Date(composed.includes('T') ? composed : composed.replace(' ', 'T'));
  if (Number.isNaN(parsed.getTime())) return timestamp;
  return parsed.toLocaleString(locale);
}

/** 实体索引条目。结构与 `api.ts` 的 `AIEntityIndexEntry` 一致，这里保持零依赖。 */
export interface EntityIndexEntry {
  surface: string;
  plugins: string[];
  ambiguous: boolean;
}

/** 实体索引的**已提交**筛选条件（翻页时复用，不读输入框即时值）。 */
export interface EntityIndexFilter {
  search: string;
  conflictOnly: boolean;
}

/**
 * 取当前页要显示的实体条目。
 *
 * 新后端：`items` 已是服务端按已提交条件过滤并切好的一页，直接用——**不能**再筛一遍，
 * 对当前页二次过滤会让第二页变空。旧后端：不认 search / ambiguous_only / limit，
 * 只回全量 `entries`，这时才在前端过滤。
 */
export function resolveEntityIndexEntries(
  response: { items?: EntityIndexEntry[]; entries?: EntityIndexEntry[] } | null | undefined,
  filter: EntityIndexFilter,
): EntityIndexEntry[] {
  if (!response) return [];
  if (response.items) return response.items;
  const all = response.entries ?? [];
  const q = filter.search.trim().toLowerCase();
  return all.filter((entry) => {
    if (filter.conflictOnly && !entry.ambiguous) return false;
    if (!q) return true;
    return (
      entry.surface.toLowerCase().includes(q) ||
      entry.plugins.some((p) => p.toLowerCase().includes(q))
    );
  });
}

/** 分页条数区间（用于「第 N–M 条 / 共 K 条」）。空列表时 from/to 都是 0。 */
export function entityIndexPageRange(
  offset: number,
  shown: number,
  total: number,
): { from: number; to: number } {
  if (total === 0 || shown === 0) return { from: 0, to: 0 };
  return { from: offset + 1, to: offset + shown };
}

/** 插件商店条目（只取列表视图需要的字段）。 */
export interface PluginStoreItem {
  id: string;
  name?: string;
  description: string;
  author?: string;
  tags: string[];
  alias?: string[];
  installed: boolean;
  hasUpdate: boolean;
  type?: string;
  content?: string;
  kind?: string;
  isFun?: boolean;
  isTool?: boolean;
  isAdapter?: boolean;
}

/** 插件商店各页签计数（对全量统计，不随翻页/搜索变化）。 */
export interface PluginStoreCounts {
  all: number;
  installed: number;
  updates: number;
  fun: number;
  tool: number;
  adapter: number;
  meta: number;
}

/** 插件商店的三类 ID 分组（从接口响应解析出的已提交分组列表）。 */
export interface PluginStoreGroups {
  fun: string[];
  tool: string[];
  adapter: string[];
}

const asStringIdList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

/**
 * 提取插件商店分组列表。远端 JSON 随时可能新增 `xxx_plugins` 键：
 * 显式字段优先、`plugin_groups` 透传兜底；值不是字符串数组一律降级为空，
 * 未识别的分组键直接忽略 —— 新分组永远不能让页面打不开。
 */
export function resolvePluginStoreGroups(raw: unknown): PluginStoreGroups {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const groups =
    obj.plugin_groups && typeof obj.plugin_groups === 'object'
      ? (obj.plugin_groups as Record<string, unknown>)
      : {};
  const pick = (primary: unknown, key: string): string[] => {
    const direct = asStringIdList(primary);
    return direct.length > 0 ? direct : asStringIdList(groups[key]);
  };
  return {
    fun: pick(obj.fun_plugins, 'fun_plugins'),
    tool: pick(obj.tool_plugins, 'tool_plugins'),
    adapter: pick(obj.adapter_plugins, 'adapter_plugins'),
  };
}

/** 判断插件商店条目的 `content` 字段是否标注为 AI 插件（忽略大小写与首尾空白）。 */
export function isPluginAiContent(plugin: Pick<PluginStoreItem, 'content'>): boolean {
  return typeof plugin.content === 'string' && plugin.content.trim().toUpperCase() === 'AI';
}

// github.com/owner/repo 与 git@github.com:owner/repo 两种形态
const GITHUB_REPO_RE = /github\.com[/:]([^/]+)\/([^/?#]+)/i;

/**
 * 从仓库链接解析 ``owner/repo``（剥离 .git 后缀与多余路径段，校验 GitHub 命名规则）。
 * 无法解析或非 github.com 链接时返回 null。
 */
export function parseGitHubRepo(link: string | null | undefined): string | null {
  if (!link) return null;
  const match = link.match(GITHUB_REPO_RE);
  if (!match) return null;
  const owner = match[1].trim();
  let repo = match[2].trim();
  if (repo.toLowerCase().endsWith('.git')) repo = repo.slice(0, -4);
  if (!/^[A-Za-z0-9-]+$/.test(owner) || !/^[A-Za-z0-9._-]+$/.test(repo)) return null;
  return `${owner}/${repo}`;
}

/** star 数紧凑展示：≥1000 用 k 形式（1200 → 1.2k，10000 → 10k）。 */
export function formatStarCount(count: number): string {
  if (count < 1000) return String(count);
  const k = count / 1000;
  return `${k >= 10 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, '')}k`;
}

/** 插件商店列表页要用的视图数据。 */
export interface PluginStoreView<T extends PluginStoreItem = PluginStoreItem> {
  /** 当前页要显示的插件 */
  items: T[];
  /** 命中筛选的总条数 */
  total: number;
  /** 总页数 */
  totalPages: number;
  /** 各页签计数（总数，不随翻页变化） */
  counts: PluginStoreCounts;
}

const EMPTY_PLUGIN_STORE_COUNTS: PluginStoreCounts = {
  all: 0,
  installed: 0,
  updates: 0,
  fun: 0,
  tool: 0,
  adapter: 0,
  meta: 0,
};

/** 关键词是否命中插件：名称 / 描述 / 标签 / 别名 / 作者，全部模糊子串匹配（忽略大小写）。 */
export function matchesPluginStoreSearch(plugin: PluginStoreItem, keyword: string): boolean {
  if (!keyword) return true;
  const fields: unknown[] = [plugin.id, plugin.name, plugin.description, plugin.author];
  if (Array.isArray(plugin.tags)) fields.push(...plugin.tags);
  if (Array.isArray(plugin.alias)) fields.push(...plugin.alias);
  return fields.some((field) =>
    String(field ?? '')
      .toLowerCase()
      .includes(keyword),
  );
}

/** 按已提交的页签与关键词（小写）过滤条目，并把停止维护的排到最后（与服务端同语义）。 */
function filterPluginStoreItems<T extends PluginStoreItem>(
  items: T[],
  tab: string,
  keyword: string,
  deprecatedText: string,
): T[] {
  const isMeta = (p: PluginStoreItem) => p.kind === 'meta';
  let filtered = items;
  if (tab === 'installed') {
    filtered = filtered.filter((p) => p.installed);
  } else if (tab === 'updates') {
    filtered = filtered.filter((p) => p.hasUpdate);
  } else if (tab === 'meta') {
    filtered = filtered.filter((p) => isMeta(p));
  } else if (tab === 'fun') {
    filtered = filtered.filter((p) => p.isFun && !isMeta(p));
  } else if (tab === 'tool') {
    filtered = filtered.filter((p) => p.isTool && !isMeta(p));
  } else if (tab === 'adapter') {
    filtered = filtered.filter((p) => p.isAdapter && !isMeta(p));
  } else if (tab === 'all') {
    filtered = filtered.filter((p) => !isMeta(p));
  }
  if (keyword) {
    filtered = filtered.filter((p) => matchesPluginStoreSearch(p, keyword));
  }
  const isDeprecated = (p: PluginStoreItem) => p.type === 'danger' && p.content === deprecatedText;
  return [...filtered].sort((a, b) => Number(isDeprecated(a)) - Number(isDeprecated(b)));
}

function computePluginStoreCounts<T extends PluginStoreItem>(all: T[]): PluginStoreCounts {
  const isMeta = (p: PluginStoreItem) => p.kind === 'meta';
  const regular = all.filter((p) => !isMeta(p));
  return {
    all: regular.length,
    installed: all.filter((p) => p.installed).length,
    updates: all.filter((p) => p.hasUpdate).length,
    fun: regular.filter((p) => p.isFun).length,
    tool: regular.filter((p) => p.isTool).length,
    adapter: regular.filter((p) => p.isAdapter).length,
    meta: all.filter((p) => isMeta(p)).length,
  };
}

/** 归一服务端 counts：adapter / meta 由后端新增，旧响应里可能缺省或为 undefined，必须归一成数字。 */
function normalizePluginStoreCounts(counts: Partial<PluginStoreCounts>): PluginStoreCounts {
  return {
    ...EMPTY_PLUGIN_STORE_COUNTS,
    ...counts,
    adapter: counts.adapter ?? 0,
    meta: counts.meta ?? 0,
  };
}

/**
 * 插件商店列表视图。筛选与分页**必须**同时生效，所以筛选交给后端做，前端不再二次过滤。
 *
 * - 新后端（返回 `counts`）：`plugins` 已是服务端按页签/搜索过滤并切好的一页，直接用。
 * - 旧后端（不认 tab / search / limit）：退回前端过滤 + 切片。
 *
 * 页签计数在两条路径下都是**总数**，不会因为翻页而变。
 */
export function resolvePluginStoreView<T extends PluginStoreItem>(
  payload: {
    plugins?: T[];
    count?: number;
    total_count?: number;
    counts?: Partial<PluginStoreCounts>;
  } | null,
  filter: { tab: string; search: string },
  page: number,
  pageSize: number,
  deprecatedText: string,
): PluginStoreView<T> {
  if (!payload) {
    return {
      items: [],
      total: 0,
      totalPages: 1,
      counts: EMPTY_PLUGIN_STORE_COUNTS,
    };
  }

  if (payload.counts) {
    // 旧后端不认识 adapter / meta 页签（counts 无对应键），此时不能把整页原样当该分类列表
    const tabUnsupported =
      (filter.tab === 'adapter' && payload.counts.adapter == null) ||
      (filter.tab === 'meta' && payload.counts.meta == null);
    const allItems = Array.isArray(payload.plugins) ? payload.plugins : [];
    const items = tabUnsupported ? [] : allItems;
    const total = tabUnsupported ? 0 : (payload.count ?? items.length);
    return {
      items,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      counts: normalizePluginStoreCounts(payload.counts),
    };
  }

  // plugins 不是数组（如旧后端透传原始 JSON 的 dict）时降级为空列表，绝不在渲染期抛错
  const all = Array.isArray(payload.plugins) ? payload.plugins : [];
  const filtered = filterPluginStoreItems(
    all,
    filter.tab,
    filter.search.trim().toLowerCase(),
    deprecatedText,
  );

  const start = (page - 1) * pageSize;
  return {
    items: filtered.slice(start, start + pageSize),
    total: filtered.length,
    totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
    counts: computePluginStoreCounts(all),
  };
}

/**
 * 搜索态视图：请求的是**不分页的全量列表**（服务端只按页签过滤），
 * 关键词（含作者）由前端模糊匹配后再按页切片，因此不依赖后端是否支持作者检索。
 * 页签计数仍取服务端的全量统计，缺失时按全量列表自行计算。
 */
export function resolvePluginStoreSearchView<T extends PluginStoreItem>(
  payload: {
    plugins?: T[];
    counts?: Partial<PluginStoreCounts>;
  } | null,
  filter: { tab: string; search: string },
  page: number,
  pageSize: number,
  deprecatedText: string,
): PluginStoreView<T> {
  if (!payload) {
    return {
      items: [],
      total: 0,
      totalPages: 1,
      counts: EMPTY_PLUGIN_STORE_COUNTS,
    };
  }

  // plugins 不是数组时降级为空列表，绝不在渲染期抛错
  const all = Array.isArray(payload.plugins) ? payload.plugins : [];
  const filtered = filterPluginStoreItems(
    all,
    filter.tab,
    filter.search.trim().toLowerCase(),
    deprecatedText,
  );
  const start = (page - 1) * pageSize;
  return {
    items: filtered.slice(start, start + pageSize),
    total: filtered.length,
    totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
    counts: payload.counts
      ? normalizePluginStoreCounts(payload.counts)
      : computePluginStoreCounts(all),
  };
}

/** 工具列表条目。结构与 `api.ts` 的 `AITool` 一致，这里保持零依赖。 */
export interface ToolListItem {
  name: string;
  description?: string | null;
  plugin: string;
  category: string;
}

/** 工具诊断筛选模式（对应控制台「全部 / 有问题 / 空描述」）。 */
export type ToolDiagnosticMode = 'all' | 'issues' | 'empty_description';

/** 工具列表接口的原始响应（只取本模块用到的字段）。 */
export interface ToolsListPayload {
  /** 新后端：当前页；旧后端：全量（已按 category / plugin 过滤） */
  tools?: ToolListItem[];
  /** 旧后端的全量分组，缺它就算不出分面计数 */
  by_category?: Record<string, ToolListItem[]>;
  /** 命中筛选的总条数 */
  count?: number;
  /** 新后端的分面计数（总数，不随分页变化） */
  category_counts?: Record<string, number>;
  plugin_counts?: Record<string, number>;
  diagnostic_counts?: { total: number; empty_description: number; meta: number; ok: number };
}

/** 工具列表页要用的视图数据。 */
export interface ToolsListView {
  /** 当前页要显示的工具 */
  items: ToolListItem[];
  /** 过滤后的总条数 */
  total: number;
  /** 总页数 */
  totalPages: number;
  /** 按分类分组的总数（含 all），不随分页变化 */
  categoryCounts: Record<string, number>;
  /** 按插件分组的总数（含 all），不随分页变化 */
  pluginCounts: Record<string, number>;
  diagnosticCounts: { total: number; emptyDescription: number; meta: number; ok: number };
}

export const EMPTY_TOOLS_VIEW: ToolsListView = {
  items: [],
  total: 0,
  totalPages: 1,
  categoryCounts: {},
  pluginCounts: {},
  diagnosticCounts: { total: 0, emptyDescription: 0, meta: 0, ok: 0 },
};

/** 给分组计数补上 `all` 键——各分组之和就是「不限该维度」时的总数。 */
function withAllCount(counts: Record<string, number>): Record<string, number> {
  let sum = 0;
  for (const value of Object.values(counts)) sum += value;
  return { ...counts, all: sum };
}

/**
 * 工具列表视图。筛选与分页**必须**同时生效，所以筛选交给后端做，前端不再二次过滤。
 *
 * - 新后端（返回 `category_counts`）：`tools` 已是服务端按条件过滤并切好的一页，直接用。
 * - 旧后端（不认 search / diagnostic / limit）：退回前端过滤 + 切片。
 *
 * 分面计数（分类 / 插件）在两条路径下都是**总数**，不会因为翻页而变。
 */
export function resolveToolsListView(
  payload: ToolsListPayload | null,
  filter: {
    category: string;
    plugin: string;
    search: string;
    diagnostic: ToolDiagnosticMode;
  },
  page: number,
  pageSize: number,
): ToolsListView {
  if (!payload) return EMPTY_TOOLS_VIEW;

  if (payload.category_counts) {
    const total = payload.count ?? payload.tools?.length ?? 0;
    return {
      items: payload.tools ?? [],
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      categoryCounts: withAllCount(payload.category_counts),
      pluginCounts: withAllCount(payload.plugin_counts ?? {}),
      diagnosticCounts: {
        total: payload.diagnostic_counts?.total ?? 0,
        emptyDescription: payload.diagnostic_counts?.empty_description ?? 0,
        meta: payload.diagnostic_counts?.meta ?? 0,
        ok: payload.diagnostic_counts?.ok ?? 0,
      },
    };
  }

  const full = payload.by_category
    ? Object.values(payload.by_category).flat()
    : (payload.tools ?? []);
  const keyword = filter.search.trim().toLowerCase();
  const matchKeyword = (tool: ToolListItem) =>
    !keyword ||
    tool.name.toLowerCase().includes(keyword) ||
    (tool.description ?? '').toLowerCase().includes(keyword);

  const filtered = full.filter(
    (tool) =>
      (filter.category === 'all' || tool.category === filter.category) &&
      (filter.plugin === 'all' || tool.plugin === filter.plugin) &&
      matchKeyword(tool),
  );
  const diagnosed = filterToolsByDiagnostic(filtered, filter.diagnostic);
  const start = (page - 1) * pageSize;

  const categoryCounts: Record<string, number> = {};
  for (const tool of full) {
    if (filter.plugin !== 'all' && tool.plugin !== filter.plugin) continue;
    if (!matchKeyword(tool)) continue;
    categoryCounts[tool.category] = (categoryCounts[tool.category] ?? 0) + 1;
  }
  const pluginCounts: Record<string, number> = {};
  for (const tool of full) {
    if (filter.category !== 'all' && tool.category !== filter.category) continue;
    if (!matchKeyword(tool)) continue;
    pluginCounts[tool.plugin] = (pluginCounts[tool.plugin] ?? 0) + 1;
  }

  const diag = countToolDiagnostics(full);
  return {
    items: diagnosed.slice(start, start + pageSize),
    total: diagnosed.length,
    totalPages: Math.max(1, Math.ceil(diagnosed.length / pageSize)),
    categoryCounts: withAllCount(categoryCounts),
    pluginCounts: withAllCount(pluginCounts),
    diagnosticCounts: {
      total: diag.total,
      emptyDescription: diag.emptyDescription,
      meta: diag.meta,
      ok: diag.ok,
    },
  };
}

/** 调度任务条目（只取列表视图需要的字段）。 */
export interface SchedulerJobItem {
  id: string;
  name: string;
  description: string;
  status: 'running' | 'paused' | 'error';
}

/** 调度任务状态统计（对全量统计，不随搜索/翻页变化）。 */
export interface SchedulerStats {
  total: number;
  running: number;
  paused: number;
  error: number;
}

/** 调度任务列表页要用的视图数据。 */
export interface SchedulerJobsView<T extends SchedulerJobItem = SchedulerJobItem> {
  /** 当前页要显示的任务 */
  items: T[];
  /** 命中搜索的总条数 */
  total: number;
  /** 总页数 */
  totalPages: number;
  /** 各状态任务数 */
  stats: SchedulerStats;
}

/**
 * 调度任务列表视图。搜索与分页**必须**同时生效，所以搜索交给后端做。
 *
 * - 新后端（带 `meta`）：`data` 已是服务端过滤并切好的一页，直接用。
 * - 旧后端（不认 search / limit）：退回前端过滤 + 切片。
 *
 * 状态统计在两条路径下都是**总数**，不会因为翻页而变。
 */
export function resolveSchedulerJobsView<T extends SchedulerJobItem>(
  payload: {
    data?: T[];
    meta?: {
      total: number;
      count: number;
      has_more: boolean;
      counts: SchedulerStats;
    };
  } | null,
  filter: { search: string },
  page: number,
  pageSize: number,
): SchedulerJobsView<T> {
  const all = payload?.data ?? [];
  const keyword = filter.search.trim().toLowerCase();

  if (payload?.meta) {
    const total = payload.meta.total;
    return {
      items: all,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      stats: payload.meta.counts,
    };
  }

  const filtered = all.filter(
    (job) =>
      !keyword ||
      job.name.toLowerCase().includes(keyword) ||
      job.description.toLowerCase().includes(keyword),
  );
  const start = (page - 1) * pageSize;
  const stats: SchedulerStats = {
    total: all.length,
    running: all.filter((job) => job.status === 'running').length,
    paused: all.filter((job) => job.status === 'paused').length,
    error: all.filter((job) => job.status === 'error').length,
  };
  return {
    items: filtered.slice(start, start + pageSize),
    total: filtered.length,
    totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
    stats,
  };
}

/** 表情包市场列数、每页数量与翻页锚点必须从同一次测量推导，才能保证非末页正好铺满整行。 */
export function resolveMemeStoreColumns({
  width,
  gap,
  minCardWidth,
  forceTwoColumns = false,
}: {
  width: number;
  gap: number;
  minCardWidth: number;
  forceTwoColumns?: boolean;
}): number {
  if (forceTwoColumns || width <= 0) return 2;
  const safeGap = Math.max(0, gap);
  const safeMinWidth = Math.max(1, minCardWidth);
  const columns = Math.floor((width + safeGap) / (safeMinWidth + safeGap));
  return Number.isFinite(columns) ? Math.max(2, columns) : 2;
}

export function resolveMemeStorePageSize(columns: number, targetPageSize = 24): number {
  const safeColumns = Number.isFinite(columns) && columns > 0 ? Math.floor(columns) : 1;
  const safeTarget =
    Number.isFinite(targetPageSize) && targetPageSize > 0 ? Math.floor(targetPageSize) : 1;
  return safeColumns * Math.max(1, Math.ceil(safeTarget / safeColumns));
}

export function reanchorMemeStorePage(
  page: number,
  previousPageSize: number,
  nextPageSize: number,
): number {
  const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
  const safePrevious = Math.max(1, Math.floor(previousPageSize) || 1);
  const safeNext = Math.max(1, Math.floor(nextPageSize) || 1);
  return Math.floor(((safePage - 1) * safePrevious) / safeNext) + 1;
}

/**
 * 配置项当前值是否与后端下发的默认值一致。
 *
 * 控件会把数字型（如带 options 的 gsint）读成字符串，所以标量按字符串比较；
 * 数组（时间点/范围/列表）逐项递归，对象（按钮状态）按键递归。
 */
export function configValuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return a == null && b == null;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => configValuesEqual(item, b[index]));
  }
  if (typeof a === 'object' || typeof b === 'object') {
    if (typeof a !== 'object' || typeof b !== 'object') return false;
    const left = a as Record<string, unknown>;
    const right = b as Record<string, unknown>;
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    if (leftKeys.length !== rightKeys.length) return false;
    return leftKeys.every(
      (key) => rightKeys.includes(key) && configValuesEqual(left[key], right[key]),
    );
  }
  return String(a) === String(b);
}
