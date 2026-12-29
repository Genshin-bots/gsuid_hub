const NUMERIC_ID_RE = /^\d{5,12}$/;

/**
 * QQ 号 / 群号的公开头像源。OneBot 等协议端基本不上报 group_icon，
 * 后端库里是空的，只能前端按数字 id 兜底；非数字 id（官方 Bot openid 等）返回空串。
 */
export function qqAvatarFallback(kind: 'group' | 'user', id?: string | null): string {
  const numericId = (id ?? '').trim();
  if (!NUMERIC_ID_RE.test(numericId)) return '';
  return kind === 'group'
    ? `https://p.qlogo.cn/gh/${numericId}/${numericId}/100`
    : `https://q1.qlogo.cn/g?b=qq&nk=${numericId}&s=100`;
}
