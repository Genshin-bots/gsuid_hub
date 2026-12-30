import { describe, expect, it } from 'vitest';
import type {
  ImageHostInstanceItem,
  ImageHostInstancePolicy,
  ImageHostRoutingPolicy,
} from '@/lib/api';
import {
  computeWeightSharePercent,
  filterInstances,
  formatMaxFileBytes,
  sortInstancesForDisplay,
} from './imageHostUtils';

function makeInst(
  id: string,
  opts: { builtin?: boolean; enabled?: boolean; priority?: number; weight?: number } = {},
): ImageHostInstanceItem {
  const [driverKey, profileId] = id.split('#');
  const [pluginName, driverName] = driverKey.split('/');
  return {
    instance_id: id,
    driver_key: driverKey,
    plugin_name: pluginName,
    driver_name: driverName,
    driver_display_name: driverName,
    builtin: opts.builtin ?? pluginName === 'GsCore',
    plugin_icon_url: null,
    icon: driverName,
    profile_id: profileId,
    label: id,
    is_default: profileId === 'default',
    source_kind: profileId === 'default' ? 'plugin_config' : 'custom_profile',
    supports_multi_profile: true,
    configured: true,
    config_issue: '',
    capabilities: {
      kind: 'remote',
      supported_media_kinds: ['image', 'video'],
      supports_delete: true,
      supports_auto_delete: true,
      max_file_bytes: null,
    },
    policy: {
      enabled: opts.enabled ?? true,
      priority: opts.priority ?? 10,
      weight: opts.weight ?? 50,
    },
    runtime: {
      circuit_state: 'closed',
      consecutive_failures: 0,
      total_requests: 0,
      total_successes: 0,
      total_failures: 0,
      success_rate: null,
      avg_latency_ms: null,
      cooldown_remaining_sec: 0,
      last_error: null,
    },
    config: {},
  };
}

const baseRouting: ImageHostRoutingPolicy = {
  strategy: 'priority',
  failover_enabled: true,
  max_attempts: 3,
  timeout_sec: 20,
  final_fallback: 'base64',
};

describe('imageHostUtils', () => {
  it('computes tier share under priority strategy and global share under weighted strategies', () => {
    const a = makeInst('GsCore/s3#default', { priority: 10, weight: 70 });
    const b = makeInst('GsCore/s3#acc2', { priority: 10, weight: 30 });
    const c = makeInst('CNBUpload/cnb#default', { priority: 20, weight: 100 });
    const list = [a, b, c];
    const polMap: Record<string, ImageHostInstancePolicy> = {
      [a.instance_id]: a.policy,
      [b.instance_id]: b.policy,
      [c.instance_id]: c.policy,
    };

    expect(computeWeightSharePercent(a, a.policy, list, polMap, baseRouting)).toEqual({
      percent: 70,
      scope: 'tier',
    });
    expect(computeWeightSharePercent(b, b.policy, list, polMap, baseRouting)).toEqual({
      percent: 30,
      scope: 'tier',
    });
    // P20 档位只有 1 个实例，无需展示同级分流占比
    expect(computeWeightSharePercent(c, c.policy, list, polMap, baseRouting)).toBeNull();

    const globalRouting: ImageHostRoutingPolicy = {
      ...baseRouting,
      strategy: 'weighted_round_robin',
    };
    expect(computeWeightSharePercent(c, c.policy, list, polMap, globalRouting)).toEqual({
      percent: 50,
      scope: 'global',
    });
  });

  it('sorts enabled first by priority then weight, and filters by source', () => {
    const a = makeInst('GsCore/s3#default', { enabled: false, priority: 1, weight: 90 });
    const b = makeInst('CNBUpload/cnb#default', { enabled: true, priority: 20, weight: 40 });
    const c = makeInst('GsCore/smms#default', { enabled: true, priority: 10, weight: 10 });
    const polMap = {
      [a.instance_id]: a.policy,
      [b.instance_id]: b.policy,
      [c.instance_id]: c.policy,
    };

    expect(sortInstancesForDisplay([a, b, c], polMap).map((x) => x.instance_id)).toEqual([
      c.instance_id,
      b.instance_id,
      a.instance_id,
    ]);
    expect(filterInstances([a, b, c], polMap, 'plugin').map((x) => x.instance_id)).toEqual([
      b.instance_id,
    ]);
    // 草稿刚关闭但已保存为启用的账号，在「已启用」过滤下仍保留，不会在编辑中消失
    const draftMap = { ...polMap, [b.instance_id]: { ...b.policy, enabled: false } };
    expect(filterInstances([a, b, c], draftMap, 'enabled').map((x) => x.instance_id)).toEqual([
      b.instance_id,
      c.instance_id,
    ]);
    expect(formatMaxFileBytes(5 * 1024 * 1024)).toBe('5 MB');
  });
});
