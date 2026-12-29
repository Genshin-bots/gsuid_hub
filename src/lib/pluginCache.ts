/** 插件商店分页缓存前缀，实际键带页签 / 页码 / 排序后缀。 */
export const PLUGIN_CACHE_KEY = 'pluginStore_cache_v2';
export const GIT_MIRROR_CACHE_KEY = 'pluginStore_gitMirror_cache';
export const GIT_STATUS_CACHE_KEY = 'gitUpdate_status_cache';

/**
 * 插件安装 / 更新 / 卸载后清掉商店与更新管理两页的列表缓存。
 * 两页展示同一批本地插件，只清一边会让另一页在 24h 内停留在旧状态。
 */
export function clearPluginCache(): void {
  try {
    const keys: string[] = [GIT_STATUS_CACHE_KEY];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key?.startsWith(PLUGIN_CACHE_KEY)) keys.push(key);
    }
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    // localStorage 不可用时静默忽略
  }
}
