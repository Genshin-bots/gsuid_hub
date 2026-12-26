import { describe, expect, it } from 'vitest';
import {
  evaluateIsolationGate,
  filterAndSortPluginRuntimes,
  formatMemoryMb,
  formatWorkerUptime,
  isRuntimeSwitchBlocked,
  resolvePluginMemory,
  summarizePluginRuntimes,
  workerStateBadgeClass,
} from '../runtimeIsolationUtils';
import type { PluginListItem } from '@/lib/api';

describe('runtimeIsolationUtils', () => {
  it('blocks incompatible plugins with FORBIDDEN diagnostics on frontend', () => {
    const decision = evaluateIsolationGate({
      can_isolate: false,
      can_hot_switch_without_restart: false,
      isolation_lock_reason: '插件挂载了 AI 主环内部 Hook 总线',
      isolation_diagnostics: [
        {
          code: 'B_HOST_INTERNAL',
          level: 'FORBIDDEN',
          reason: '插件挂载了 AI 主环内部 Hook 总线',
          location: 'hooks.py:12',
        },
      ],
    });
    expect(decision.allowed).toBe(false);
    expect(decision.forbiddenDiagnostics).toHaveLength(1);
    expect(decision.lockReason).toContain('Hook');
    expect(
      isRuntimeSwitchBlocked(
        {
          can_isolate: false,
          isolation_diagnostics: decision.forbiddenDiagnostics,
        },
        'isolated',
      ),
    ).toBe(true);
    // Switching back to in_process is always allowed
    expect(
      isRuntimeSwitchBlocked(
        {
          can_isolate: false,
          isolation_diagnostics: decision.forbiddenDiagnostics,
        },
        'in_process',
      ),
    ).toBe(false);
  });

  it('allows compatible plugins and flags restart advisory when WARN diagnostics exist', () => {
    const clean = evaluateIsolationGate({
      can_isolate: true,
      can_hot_switch_without_restart: true,
      isolation_diagnostics: [],
    });
    expect(clean.allowed).toBe(true);
    expect(clean.needsRestartAdvisory).toBe(false);

    const warnOnly = evaluateIsolationGate({
      can_isolate: true,
      can_hot_switch_without_restart: false,
      isolation_diagnostics: [
        {
          code: 'W_UNMANAGED_THREAD',
          level: 'WARN',
          reason: '插件创建了后台线程且未声明回收',
          location: 'bg.py:42',
        },
      ],
    });
    expect(warnOnly.allowed).toBe(true);
    expect(warnOnly.needsRestartAdvisory).toBe(true);
    expect(warnOnly.warnDiagnostics).toHaveLength(1);
  });

  it('blocks switching when backend metadata is absent (legacy Core fallback)', () => {
    const legacy = evaluateIsolationGate({});
    expect(legacy.allowed).toBe(false);
    expect(isRuntimeSwitchBlocked({}, 'isolated')).toBe(true);
  });

  it('formats worker uptime and state badge classes deterministically', () => {
    expect(formatWorkerUptime(0)).toBe('0s');
    expect(formatWorkerUptime(42)).toBe('42s');
    expect(formatWorkerUptime(125)).toBe('2m 5s');
    expect(formatWorkerUptime(7320)).toBe('2h 2m');
    expect(formatWorkerUptime(90061)).toBe('1d 1h');

    expect(workerStateBadgeClass('running')).toContain('emerald');
    expect(workerStateBadgeClass('crashed')).toContain('rose');
    expect(workerStateBadgeClass('restarting')).toContain('amber');
    expect(workerStateBadgeClass('stopped')).toContain('slate');
  });

  it('blocks real store incompatible verdict patterns (cross-plugin, Qdrant, embedding, buildin)', () => {
    const blockedCases = [
      {
        code: 'B_CROSS_PLUGIN',
        reason: '插件被活跃主进程插件 account_system 反向直接导入',
        location: 'account_system/admin_routes.py:366',
      },
      {
        code: 'B_HOST_INTERNAL',
        reason: '插件直接访问宿主内嵌 Qdrant client，受单进程本地文件锁约束',
        location: 'MaterialLibrary/startup.py:94',
      },
      {
        code: 'B_SYNC_HOOK',
        reason: '注册了宿主本地 Embedding 提供方，需保持主进程运行',
        location: 'STEmbedding/stembedding_provider/__init__.py:9',
      },
      {
        code: 'B_BUILDIN_PLUGIN',
        reason: '框架内置系统插件固定运行在主进程，不支持切入独立进程',
        location: 'core_command',
      },
    ];
    for (const diag of blockedCases) {
      const gate = evaluateIsolationGate({
        can_isolate: false,
        can_hot_switch_without_restart: false,
        isolation_lock_reason: diag.reason,
        isolation_diagnostics: [{ ...diag, level: 'FORBIDDEN' }],
      });
      expect(gate.allowed).toBe(false);
      expect(gate.lockReason).toBe(diag.reason);
      expect(gate.forbiddenDiagnostics).toHaveLength(1);
    }
  });

  it('resolves memory, summarizes counts, and sorts/filters plugin runtimes', () => {
    const items: PluginListItem[] = [
      {
        id: 'heavy_host',
        name: 'heavy_host',
        description: '重型主进程插件',
        enabled: true,
        status: 'running',
        memory_mb: 142.5,
        runtime_mode: 'in_process',
        active_runtime_mode: 'in_process',
        can_isolate: true,
        isolation_diagnostics: [],
      },
      {
        id: 'iso_worker',
        name: 'iso_worker',
        description: '独立进程插件',
        enabled: true,
        status: 'running',
        memory_mb: 5.0,
        runtime_mode: 'isolated',
        active_runtime_mode: 'isolated',
        can_isolate: true,
        isolation_diagnostics: [],
        worker_status: {
          state: 'running',
          pid: 12345,
          rss_mb: 98.4,
          uss_mb: 64.2,
          uptime_s: 300,
          restart_count: 0,
          last_error: '',
          protocol_version: '1.0',
          max_memory_mb: 512,
          auto_restart: true,
          concurrency: 16,
        },
      },
      {
        id: 'locked_plg',
        name: 'locked_plg',
        description: '不可隔离插件',
        enabled: true,
        status: 'running',
        memory_mb: 24.0,
        runtime_mode: 'in_process',
        active_runtime_mode: 'in_process',
        can_isolate: false,
        isolation_lock_reason: '内部模块依赖',
        isolation_diagnostics: [
          {
            code: 'B_HOST_INTERNAL',
            level: 'FORBIDDEN',
            reason: '内部模块依赖',
            location: 'a.py:1',
          },
        ],
      },
    ];

    expect(resolvePluginMemory(items[1])).toEqual({
      primaryMb: 64.2,
      ussMb: 64.2,
      rssMb: 98.4,
      source: 'worker',
    });
    expect(resolvePluginMemory(items[0])).toEqual({
      primaryMb: 142.5,
      ussMb: null,
      rssMb: null,
      source: 'import',
    });
    expect(formatMemoryMb(null)).toBe('-');
    expect(formatMemoryMb(64.24)).toBe('64.2 MB');

    const summary = summarizePluginRuntimes(items);
    expect(summary.total).toBe(3);
    expect(summary.isolatedCount).toBe(1);
    expect(summary.inProcessCount).toBe(2);
    expect(summary.isolatableCount).toBe(2);
    expect(summary.blockedCount).toBe(1);
    expect(summary.isolatedUssMb).toBeCloseTo(64.2, 1);
    expect(summary.isolatedRssMb).toBeCloseTo(98.4, 1);
    expect(summary.inProcessImportMb).toBeCloseTo(166.5, 1);
    expect(summary.maxMemoryMb).toBe(142.5);

    const byMem = filterAndSortPluginRuntimes(items, {
      filter: 'all',
      query: '',
      sortBy: 'memory_desc',
    });
    expect(byMem.map((p) => p.name)).toEqual(['heavy_host', 'iso_worker', 'locked_plg']);

    const byMode = filterAndSortPluginRuntimes(items, {
      filter: 'all',
      query: '',
      sortBy: 'mode',
    });
    expect(byMode.map((p) => p.name)).toEqual(['iso_worker', 'heavy_host', 'locked_plg']);

    const onlyBlocked = filterAndSortPluginRuntimes(items, {
      filter: 'blocked',
      query: 'locked',
      sortBy: 'name_asc',
    });
    expect(onlyBlocked.map((p) => p.name)).toEqual(['locked_plg']);
  });
});
