/** 设置值 100% 对应的实际根字号比例；只调整体观感，不改用户已保存的 ui_scale。 */
const UI_SCALE_BASE = 0.9;

/** 设置值（85–120）→ 实际缩放系数 */
export function getUiScaleFactor(uiScale: number): number {
  return (uiScale * UI_SCALE_BASE) / 100;
}

export function applyUiScale(uiScale: number): void {
  document.documentElement.style.fontSize = `${(getUiScaleFactor(uiScale) * 100).toFixed(2)}%`;
}
