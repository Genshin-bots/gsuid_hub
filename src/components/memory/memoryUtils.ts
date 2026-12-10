import { getAuthToken, resolveApiAssetUrl } from '@/lib/api';

// 记忆列表与详情共用的身份 / 头像 / 时间纯函数（原散落在 AIMemoryPage）。

export function resolveMemoryAssetUrl(rawUrl: string): string {
  const raw = rawUrl.trim();
  if (!raw) return '';
  const resolved = resolveApiAssetUrl(raw);
  if (!raw.startsWith('/api/')) return resolved;
  const token = getAuthToken();
  if (!token || resolved.includes('token=')) return resolved;
  return `${resolved}${resolved.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
}

export function isValidScopeAvatarUrl(rawUrl: string | undefined): rawUrl is string {
  const raw = (rawUrl || '').trim();
  return /^https?:\/\//i.test(raw) || raw.startsWith('/api/') || raw.startsWith('data:image/');
}

export function scopeFallbackAvatarUrl(type: string, id: string): string {
  if (!/^\d{5,12}$/.test(id)) return '';
  if (type === 'group') return `https://p.qlogo.cn/gh/${id}/${id}/100`;
  if (type === 'user_global' || type === 'user_in_group') {
    return `https://q1.qlogo.cn/g?b=qq&nk=${id}&s=100`;
  }
  return '';
}

/** 说话者没有头像字段时的 QQ 兜底。 */
export function speakerFallbackAvatarUrl(userId: string): string {
  return /^\d{5,12}$/.test(userId) ? `https://q1.qlogo.cn/g?b=qq&nk=${userId}&s=100` : '';
}

export function formatScopeType(scopeKey: string): { type: string; id: string } {
  if (scopeKey.startsWith('group:')) return { type: 'group', id: scopeKey.replace('group:', '') };
  if (scopeKey.startsWith('user_global:'))
    return { type: 'user_global', id: scopeKey.replace('user_global:', '') };
  if (scopeKey.startsWith('user_in_group:')) {
    const parts = scopeKey.replace('user_in_group:', '').split('@');
    return { type: 'user_in_group', id: parts[0] };
  }
  if (scopeKey.startsWith('self:')) return { type: 'self', id: scopeKey.replace('self:', '') };
  return { type: 'unknown', id: scopeKey };
}

export const SCOPE_TYPE_LABEL_KEYS: Record<string, string> = {
  group: 'aiMemory.scopeTypeGroup',
  user_global: 'aiMemory.scopeTypeUserGlobal',
  user_in_group: 'aiMemory.scopeTypeUserInGroup',
  self: 'aiMemory.scopeTypeSelf',
  unknown: 'aiMemory.scopeTypeUnknown',
};

export function formatMemoryDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  try {
    return new Date(dateStr).toLocaleString();
  } catch {
    return dateStr;
  }
}
