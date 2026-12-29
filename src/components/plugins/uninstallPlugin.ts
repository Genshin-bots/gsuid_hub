import { toast } from 'sonner';
import { getApiErrorMessage, pluginStoreApi } from '@/lib/api';
import { clearPluginCache, GIT_MIRROR_CACHE_KEY } from '@/lib/pluginCache';

/** 执行卸载并提示结果，成功时清理相关缓存。返回是否真正卸载成功。 */
export async function uninstallPluginWithFeedback(
  pluginId: string,
  force: boolean,
  t: (key: string) => string,
): Promise<boolean> {
  try {
    const res = await pluginStoreApi.uninstallPlugin(pluginId, force);
    const rawMsg = typeof res?.msg === 'string' ? res.msg : '';
    // 兼容旧版后端：文件被锁定时返回 ⚠️ 且不含 ✅ 但 status=0，严禁当作卸载成功。
    const isLegacyLockFailure =
      res.status === 0 &&
      rawMsg.length > 0 &&
      !rawMsg.includes('✅') &&
      (rawMsg.includes('❌') || rawMsg.includes('锁定'));
    if (res.status !== 0 || isLegacyLockFailure) {
      toast.error(getApiErrorMessage(res, t('pluginStore.uninstallError')));
      return false;
    }
    if (rawMsg.includes('⚠️')) {
      toast.warning(rawMsg);
    } else {
      toast.success(t('pluginStore.uninstallSuccess'));
    }
    clearPluginCache();
    localStorage.removeItem(GIT_MIRROR_CACHE_KEY);
    return true;
  } catch (error) {
    toast.error(getApiErrorMessage(error, t('pluginStore.uninstallError')));
    return false;
  }
}
