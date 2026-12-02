import type { EChartsOption } from 'echarts';

export type Currency = 'CNY' | 'USD';

export type DetailModalKind =
  | 'data-detail'
  | 'perf-detail'
  | 'cache'
  | 'latency'
  | 'error'
  | 'ttft'
  | 'tps'
  | 'requests'
  | 'efficiency'
  | 'daily-trend'
  | 'by-model'
  | 'by-type'
  | 'intent'
  | 'trigger'
  | 'rag'
  | 'heartbeat'
  | 'memory'
  | null;

export interface TokenByModel {
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens?: number;
  cache_write_tokens?: number;
  total_tokens?: number;
  cost?: number;
}

export interface TokenByType {
  type: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens?: number;
  cache_write_tokens?: number;
  total_tokens?: number;
  request_count?: number;
}

export interface TokenUsage {
  total_input_tokens: number;
  total_output_tokens: number;
  total_cache_read_tokens?: number;
  total_cache_write_tokens?: number;
  total_cost?: number;
  by_model: TokenByModel[];
  by_type: TokenByType[];
}

export interface Latency {
  avg: number;
  p95: number;
}

export interface IntentDistribution {
  [key: string]: { count: number; percentage: number };
}

export interface TriggerDistribution {
  [key: string]: { count: number; percentage: number } | number;
}

export interface ErrorStats {
  timeout: number;
  rate_limit: number;
  network_error: number;
  usage_limit: number;
  agent_error: number;
  api_529_error: number;
  total: number;
}

export interface HeartbeatStats {
  should_speak_true: number;
  should_speak_false: number;
  conversion_rate: number;
}

export interface RagStats {
  hit_count: number;
  miss_count: number;
  hit_rate: number;
}

export interface RagDocument {
  document_name: string;
  hit_count: number;
}

export interface MemoryStats {
  observations: number;
  ingestions: number;
  ingestion_errors: number;
  extraction_errors?: number;
  retrievals: number;
  entities_created: number;
  edges_created: number;
  episodes_created: number;
}

export interface ActiveUser {
  group_id: string;
  user_id: string;
  ai_interaction: number;
  message_count: number;
}

export interface EfficiencyStats {
  user_turn_count: number;
  agent_run_count: number;
  root_agent_run_count: number;
  nested_agent_run_count: number;
  user_turn_agent_run_count: number;
  user_turn_input_tokens: number;
  user_turn_output_tokens: number;
  user_turn_cache_read_tokens?: number;
  user_turn_cache_write_tokens?: number;
  avg_tokens_per_user_turn: number;
  avg_input_tokens_per_user_turn: number;
  avg_output_tokens_per_user_turn: number;
  avg_tokens_per_agent_run: number;
  avg_input_tokens_per_agent_run: number;
  avg_output_tokens_per_agent_run: number;
  avg_agent_runs_per_user_turn: number;
}

export interface StatisticsSummary {
  date: string;
  token_usage: TokenUsage;
  latency: Latency;
  intent_distribution: IntentDistribution;
  errors: ErrorStats;
  heartbeat: HeartbeatStats;
  trigger_distribution: TriggerDistribution;
  rag: RagStats;
  memory: MemoryStats;
  efficiency?: EfficiencyStats;
  active_users: ActiveUser[];
}

export interface DateRangeWindow {
  start_date?: string;
  end_date?: string;
}

export const EMPTY_EFFICIENCY: EfficiencyStats = {
  user_turn_count: 0,
  agent_run_count: 0,
  root_agent_run_count: 0,
  nested_agent_run_count: 0,
  user_turn_agent_run_count: 0,
  user_turn_input_tokens: 0,
  user_turn_output_tokens: 0,
  user_turn_cache_read_tokens: 0,
  user_turn_cache_write_tokens: 0,
  avg_tokens_per_user_turn: 0,
  avg_input_tokens_per_user_turn: 0,
  avg_output_tokens_per_user_turn: 0,
  avg_tokens_per_agent_run: 0,
  avg_input_tokens_per_agent_run: 0,
  avg_output_tokens_per_agent_run: 0,
  avg_agent_runs_per_user_turn: 0,
};

export function formatCompactNumber(num: number): string {
  if (!Number.isFinite(num)) return '0';
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(2)}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(2)}K`;
  return Math.round(num).toLocaleString();
}

export function formatCostWithCurrency(
  costInUSD?: number,
  cur: Currency = 'CNY',
  rate: number = 7.2,
): string {
  const sym = cur === 'CNY' ? '¥' : '$';
  if (costInUSD === undefined || costInUSD === null || Number.isNaN(costInUSD) || costInUSD <= 0) {
    return `${sym}0.00`;
  }
  const val = cur === 'CNY' ? costInUSD * rate : costInUSD;
  if (val < 0.01) return `${sym}${val.toFixed(4)}`;
  return `${sym}${val.toFixed(2)}`;
}

export function formatShare(part: number, base: number): string {
  if (base <= 0 || !Number.isFinite(part)) return '0.0%';
  return `${((part / base) * 100).toFixed(1)}%`;
}

/** 详情大图里系列超过 4 条时的扩展配色：前 4 条用主题色阶，超出补充高区分度色板。 */
const EXTENDED_SERIES_COLORS = [
  '#10b981',
  '#f59e0b',
  '#06b6d4',
  '#ec4899',
  '#8b5cf6',
  '#f97316',
  '#14b8a6',
  '#e11d48',
];

export function pickSeriesColor(ramp: string[], idx: number): string {
  if (idx < 4 && ramp[idx]) return ramp[idx];
  return EXTENDED_SERIES_COLORS[(idx - 4) % EXTENDED_SERIES_COLORS.length] ?? ramp[0];
}

export function detailBottomLegend(names: string[], mutedColor: string): EChartsOption['legend'] {
  return {
    type: 'scroll',
    orient: 'horizontal',
    data: names,
    bottom: 0,
    left: 'center',
    width: '96%',
    icon: 'roundRect',
    itemWidth: 12,
    itemHeight: 8,
    itemGap: 14,
    pageIconSize: 12,
    pageButtonGap: 6,
    textStyle: { fontSize: 11, color: mutedColor },
  };
}
