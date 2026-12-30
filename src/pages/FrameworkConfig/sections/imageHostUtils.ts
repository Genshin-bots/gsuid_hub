import { pluginConfigItemToFieldDef } from '@/components/config';
import type {
  ImageHostInstanceItem,
  ImageHostInstancePolicy,
  ImageHostRoutingPolicy,
  PluginConfigItem,
} from '@/lib/api';
import { convertPluginConfigValueForSave } from '@/lib/configSaveValue';
import { isFieldValueEqual, isNonEditableField } from '../classifyGroups';

export type InstanceFilterMode = 'all' | 'enabled' | 'builtin' | 'plugin';

/**
 * 计算已启用实例在当前路由策略下的有效权重百分比（0-100）。
 */
export function computeWeightSharePercent(
  _target: ImageHostInstanceItem,
  targetPolicy: ImageHostInstancePolicy,
  allInstances: ImageHostInstanceItem[],
  policyMap: Record<string, ImageHostInstancePolicy>,
  routing: ImageHostRoutingPolicy,
): { percent: number; scope: 'tier' | 'global' } | null {
  if (!targetPolicy.enabled) return null;

  const enabledList = allInstances.filter((item) => {
    const pol = policyMap[item.instance_id] ?? item.policy;
    return pol.enabled;
  });

  if (routing.strategy === 'weighted_round_robin' || routing.strategy === 'weighted_random') {
    if (enabledList.length < 2) return null;
    const total = enabledList.reduce((acc, item) => {
      const pol = policyMap[item.instance_id] ?? item.policy;
      return acc + Math.max(1, pol.weight);
    }, 0);
    return total > 0
      ? { percent: Math.round((Math.max(1, targetPolicy.weight) / total) * 100), scope: 'global' }
      : null;
  }

  if (routing.strategy === 'priority') {
    const sameTier = enabledList.filter((item) => {
      const pol = policyMap[item.instance_id] ?? item.policy;
      return pol.priority === targetPolicy.priority;
    });
    if (sameTier.length < 2) return null;
    const total = sameTier.reduce((acc, item) => {
      const pol = policyMap[item.instance_id] ?? item.policy;
      return acc + Math.max(1, pol.weight);
    }, 0);
    return total > 0
      ? { percent: Math.round((Math.max(1, targetPolicy.weight) / total) * 100), scope: 'tier' }
      : null;
  }

  return null;
}

/**
 * 按已保存的策略做稳定展示排序（已启用优先，按优先级/权重/ID 排）。
 * 调用方应传入「已保存」的策略表：编辑中途不重排，保存后再由 FLIP 动画平滑归位。
 */
export function sortInstancesForDisplay(
  instances: ImageHostInstanceItem[],
  policyMap: Record<string, ImageHostInstancePolicy>,
): ImageHostInstanceItem[] {
  return [...instances].sort((a, b) => {
    const pa = policyMap[a.instance_id] ?? a.policy;
    const pb = policyMap[b.instance_id] ?? b.policy;
    if (pa.enabled !== pb.enabled) return pa.enabled ? -1 : 1;
    if (pa.priority !== pb.priority) return pa.priority - pb.priority;
    if (pa.weight !== pb.weight) return pb.weight - pa.weight;
    return a.instance_id.localeCompare(b.instance_id);
  });
}

export function filterInstances(
  instances: ImageHostInstanceItem[],
  policyMap: Record<string, ImageHostInstancePolicy>,
  filter: InstanceFilterMode,
): ImageHostInstanceItem[] {
  return instances.filter((item) => {
    const pol = policyMap[item.instance_id] ?? item.policy;
    switch (filter) {
      case 'enabled':
        // 已保存或草稿任一为启用即保留，避免刚关掉的账号在眼前消失
        return pol.enabled || item.policy.enabled;
      case 'builtin':
        return item.builtin;
      case 'plugin':
        return !item.builtin;
      default:
        return true;
    }
  });
}

export function buildConfigRecordPayload(
  config: Record<string, PluginConfigItem>,
  originalConfig?: Record<string, PluginConfigItem>,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const [fieldKey, item] of Object.entries(config)) {
    const def = pluginConfigItemToFieldDef(fieldKey, item);
    const converted = convertPluginConfigValueForSave({
      type: def.type,
      rawType: item.type,
      value: item.value,
    });
    if (converted.skip) continue;
    let finalVal = converted.value;
    if (typeof finalVal === 'number' && Number.isNaN(finalVal)) {
      const origVal = originalConfig?.[fieldKey]?.value;
      finalVal = typeof origVal === 'number' && !Number.isNaN(origVal) ? origVal : 0;
    }
    payload[fieldKey] = finalVal;
  }
  return payload;
}

export function countModifiedConfigFields(
  current: Record<string, PluginConfigItem> | undefined,
  original: Record<string, PluginConfigItem> | undefined,
): number {
  if (!current || !original) return 0;
  let count = 0;
  for (const [key, item] of Object.entries(current)) {
    if (isNonEditableField(item)) continue;
    const orig = original[key];
    if (!orig) continue;
    if (!isFieldValueEqual(item.value, orig.value)) {
      count += 1;
    }
  }
  return count;
}

export function formatMaxFileBytes(bytes: number | null): string | null {
  if (bytes == null || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) {
    return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
  }
  const kb = Math.round(bytes / 1024);
  return `${kb} KB`;
}
