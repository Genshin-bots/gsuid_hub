import type {
  IsolationDiagnostic,
  Plugin,
  PluginListItem,
  RuntimeMode,
  WorkerState,
} from '@/lib/api';

export interface IsolationGateDecision {
  allowed: boolean;
  lockReason: string;
  forbiddenDiagnostics: IsolationDiagnostic[];
  warnDiagnostics: IsolationDiagnostic[];
  needsRestartAdvisory: boolean;
}

export type RuntimeFilterTab = 'all' | 'isolated' | 'in_process' | 'isolatable' | 'blocked';
export type RuntimeSortKey = 'memory_desc' | 'mode' | 'name_asc';

export interface PluginMemoryInfo {
  primaryMb: number | null;
  ussMb: number | null;
  rssMb: number | null;
  source: 'worker' | 'import' | 'unknown';
}

export interface PluginRuntimeSummary {
  total: number;
  isolatedCount: number;
  inProcessCount: number;
  isolatableCount: number;
  blockedCount: number;
  crashedCount: number;
  isolatedUssMb: number;
  isolatedRssMb: number;
  inProcessImportMb: number;
  maxMemoryMb: number;
}

type RuntimeEvaluatable = Pick<
  Plugin,
  | 'can_isolate'
  | 'can_hot_switch_without_restart'
  | 'isolation_lock_reason'
  | 'isolation_diagnostics'
>;

type MemoryReadable = Pick<
  PluginListItem,
  'runtime_mode' | 'active_runtime_mode' | 'memory_mb' | 'worker_status'
>;

/** 结合后端 AST 预检结果计算前端独立进程开关门控状态。 */
export function evaluateIsolationGate(plugin: RuntimeEvaluatable): IsolationGateDecision {
  const diagnostics = Array.isArray(plugin.isolation_diagnostics)
    ? plugin.isolation_diagnostics
    : [];
  const forbiddenDiagnostics = diagnostics.filter((d) => d.level === 'FORBIDDEN');
  const warnDiagnostics = diagnostics.filter((d) => d.level === 'WARN');

  // 旧后端未下发 can_isolate 字段时默认不可切换，避免前端盲目请求
  const allowed = plugin.can_isolate === true && forbiddenDiagnostics.length === 0;
  const lockReason =
    plugin.isolation_lock_reason ||
    forbiddenDiagnostics[0]?.reason ||
    (plugin.can_isolate === undefined ? 'Backend does not support plugin process isolation' : '');

  const needsRestartAdvisory =
    allowed && (plugin.can_hot_switch_without_restart === false || warnDiagnostics.length > 0);

  return {
    allowed,
    lockReason,
    forbiddenDiagnostics,
    warnDiagnostics,
    needsRestartAdvisory,
  };
}

/** 判断目标模式切换是否被前端拦截。 */
export function isRuntimeSwitchBlocked(
  plugin: RuntimeEvaluatable,
  targetMode: RuntimeMode,
): boolean {
  if (targetMode === 'in_process') return false;
  return !evaluateIsolationGate(plugin).allowed;
}

/** 统一解析插件内存占用（独立进程优先读实时 USS/RSS，主进程读启动期导入增量）。 */
export function resolvePluginMemory(plugin: MemoryReadable): PluginMemoryInfo {
  const activeMode: RuntimeMode = plugin.active_runtime_mode ?? plugin.runtime_mode ?? 'in_process';
  const worker = plugin.worker_status ?? null;
  if (activeMode === 'isolated' && worker !== null) {
    const uss = Number.isFinite(worker.uss_mb) ? Math.max(0, worker.uss_mb) : 0;
    const rss = Number.isFinite(worker.rss_mb) ? Math.max(0, worker.rss_mb) : 0;
    const primary = uss > 0 ? uss : rss;
    return {
      primaryMb: primary > 0 ? primary : null,
      ussMb: uss > 0 ? uss : null,
      rssMb: rss > 0 ? rss : null,
      source: 'worker',
    };
  }
  if (typeof plugin.memory_mb === 'number' && Number.isFinite(plugin.memory_mb)) {
    return {
      primaryMb: Math.max(0, plugin.memory_mb),
      ussMb: null,
      rssMb: null,
      source: 'import',
    };
  }
  return {
    primaryMb: null,
    ussMb: null,
    rssMb: null,
    source: 'unknown',
  };
}

/** 格式化 MB 数值。 */
export function formatMemoryMb(mb: number | null): string {
  if (mb === null || !Number.isFinite(mb)) return '-';
  return `${mb.toFixed(1)} MB`;
}

/** 汇总所有插件的隔离与内存指标，供顶部统计卡片和占比条使用。 */
export function summarizePluginRuntimes(plugins: readonly PluginListItem[]): PluginRuntimeSummary {
  let isolatedCount = 0;
  let inProcessCount = 0;
  let isolatableCount = 0;
  let blockedCount = 0;
  let crashedCount = 0;
  let isolatedUssMb = 0;
  let isolatedRssMb = 0;
  let inProcessImportMb = 0;
  let maxMemoryMb = 0;

  for (const plugin of plugins) {
    const activeMode: RuntimeMode =
      plugin.active_runtime_mode ?? plugin.runtime_mode ?? 'in_process';
    const gate = evaluateIsolationGate(plugin);
    if (gate.allowed) {
      isolatableCount += 1;
    } else {
      blockedCount += 1;
    }

    const mem = resolvePluginMemory(plugin);
    if (mem.primaryMb !== null && mem.primaryMb > maxMemoryMb) {
      maxMemoryMb = mem.primaryMb;
    }

    if (activeMode === 'isolated') {
      isolatedCount += 1;
      if (plugin.worker_status?.state === 'crashed') {
        crashedCount += 1;
      }
      if (mem.ussMb !== null) isolatedUssMb += mem.ussMb;
      if (mem.rssMb !== null) isolatedRssMb += mem.rssMb;
    } else {
      inProcessCount += 1;
      if (mem.source === 'import' && mem.primaryMb !== null) {
        inProcessImportMb += mem.primaryMb;
      }
    }
  }

  return {
    total: plugins.length,
    isolatedCount,
    inProcessCount,
    isolatableCount,
    blockedCount,
    crashedCount,
    isolatedUssMb,
    isolatedRssMb,
    inProcessImportMb,
    maxMemoryMb,
  };
}

/** 按筛选页签、搜索词与排序策略过滤并排序插件运行列表。 */
export function filterAndSortPluginRuntimes(
  plugins: readonly PluginListItem[],
  options: {
    filter: RuntimeFilterTab;
    query: string;
    sortBy: RuntimeSortKey;
  },
): PluginListItem[] {
  const q = options.query.trim().toLowerCase();
  const filtered = plugins.filter((plugin) => {
    const activeMode: RuntimeMode =
      plugin.active_runtime_mode ?? plugin.runtime_mode ?? 'in_process';
    const gate = evaluateIsolationGate(plugin);

    if (options.filter === 'isolated' && activeMode !== 'isolated') return false;
    if (options.filter === 'in_process' && activeMode !== 'in_process') return false;
    if (options.filter === 'isolatable' && !gate.allowed) return false;
    if (options.filter === 'blocked' && gate.allowed) return false;

    if (q) {
      const hay = `${plugin.name} ${plugin.id} ${plugin.description ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (options.sortBy === 'name_asc') {
      return a.name.localeCompare(b.name);
    }
    if (options.sortBy === 'mode') {
      const modeRank = (item: PluginListItem): number => {
        const active: RuntimeMode = item.active_runtime_mode ?? item.runtime_mode ?? 'in_process';
        if (active === 'isolated') return 0;
        return evaluateIsolationGate(item).allowed ? 1 : 2;
      };
      const diff = modeRank(a) - modeRank(b);
      if (diff !== 0) return diff;
      const ma = resolvePluginMemory(a).primaryMb ?? -1;
      const mb = resolvePluginMemory(b).primaryMb ?? -1;
      if (mb !== ma) return mb - ma;
      return a.name.localeCompare(b.name);
    }
    // memory_desc
    const ma = resolvePluginMemory(a).primaryMb ?? -1;
    const mb = resolvePluginMemory(b).primaryMb ?? -1;
    if (mb !== ma) return mb - ma;
    return a.name.localeCompare(b.name);
  });
}

/** 将运行秒数格式化为简明时长文本。 */
export function formatWorkerUptime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const remSec = safe % 60;
  if (mins < 60) return `${mins}m ${remSec}s`;
  const hours = Math.floor(mins / 60);
  const remMin = mins % 60;
  if (hours < 24) return `${hours}h ${remMin}m`;
  const days = Math.floor(hours / 24);
  const remHour = hours % 24;
  return `${days}d ${remHour}h`;
}

/** 根据 Worker 运行状态返回对应徽标样式。 */
export function workerStateBadgeClass(state: WorkerState): string {
  switch (state) {
    case 'running':
      return 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:border-emerald-800';
    case 'starting':
    case 'restarting':
    case 'draining':
      return 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-800';
    case 'crashed':
      return 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950 dark:text-rose-200 dark:border-rose-800';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700';
  }
}
