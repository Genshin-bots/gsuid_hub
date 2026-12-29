import { useEffect, useState } from 'react';
import { pluginStoreApi } from '@/lib/api';
import { PLUGIN_CACHE_KEY } from '@/lib/pluginCache';
import { buildPluginCoverMap } from './installPlanUtils';

// 沿用商店缓存前缀，clearPluginCache 会一并清掉
const COVERS_CACHE_KEY = `${PLUGIN_CACHE_KEY}:covers`;
const COVERS_CACHE_TTL = 24 * 60 * 60 * 1000;

let inflight: Promise<Record<string, string>> | null = null;

function readCachedCovers(): Record<string, string> | null {
  try {
    const entry = JSON.parse(localStorage.getItem(COVERS_CACHE_KEY) || 'null');
    if (!entry?.data || Date.now() - entry.timestamp > COVERS_CACHE_TTL) return null;
    return entry.data;
  } catch {
    return null;
  }
}

/** 全商店「插件 ID / provides → 封面」索引，本地缓存 24h；并发调用共用一次请求。 */
export function loadStoreCovers(): Promise<Record<string, string>> {
  const cached = readCachedCovers();
  if (cached) return Promise.resolve(cached);
  if (!inflight) {
    // 不传 tab：「全部」页签不含元插件，缺省才返回所有条目
    inflight = pluginStoreApi
      .getPluginList()
      .then((data) => {
        const covers = buildPluginCoverMap(Array.isArray(data?.plugins) ? data.plugins : []);
        if (!data?.store_offline && Object.keys(covers).length > 0) {
          try {
            localStorage.setItem(
              COVERS_CACHE_KEY,
              JSON.stringify({ data: covers, timestamp: Date.now() }),
            );
          } catch {
            // localStorage 满时不缓存，下次重新拉取
          }
        }
        return covers;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** 后端没给封面时按插件 ID 从商店索引补；`enabled` 为 false 时不发请求。 */
export function useStoreCover(pluginId: string, enabled: boolean): string {
  const [resolved, setResolved] = useState({ pluginId: '', cover: '' });
  useEffect(() => {
    if (!enabled || !pluginId) return;
    let cancelled = false;
    loadStoreCovers()
      .then((covers) => {
        if (!cancelled) setResolved({ pluginId, cover: covers[pluginId.toLowerCase()] ?? '' });
      })
      .catch((error) => console.warn('Failed to fetch store covers:', error));
    return () => {
      cancelled = true;
    };
  }, [pluginId, enabled]);
  return enabled && resolved.pluginId === pluginId ? resolved.cover : '';
}
