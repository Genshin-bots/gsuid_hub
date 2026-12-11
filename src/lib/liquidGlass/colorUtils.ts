/**
 * 将 gsuid_hub 的 CSS HSL 三元组（如 "220 70% 50%" / "240 10% 4%"）转换为 #rrggbb，
 * 供液态玻璃 WebGL2 控件同步当前主题主色与对比度。
 */
export function hslTripletToHex(triplet: string | undefined, fallback = '#3291ff'): string {
  if (!triplet) return fallback;
  const match = triplet.trim().match(/^([\d.]+)\s+([\d.]+)%\s+([\d.]+)%$/);
  if (!match) return fallback;

  const h = (((Number.parseFloat(match[1]) % 360) + 360) % 360) / 360;
  const s = Math.max(0, Math.min(1, Number.parseFloat(match[2]) / 100));
  const l = Math.max(0, Math.min(1, Number.parseFloat(match[3]) / 100));

  let r: number;
  let g: number;
  let b: number;

  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p: number, q: number, tInput: number) => {
      let t = tInput;
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }

  const toByte = (v: number) =>
    Math.round(Math.max(0, Math.min(255, v * 255)))
      .toString(16)
      .padStart(2, '0');

  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

/** 计算 #rrggbb 的相对亮度（0–1），用于在极浅主色（如暗色 shadcn 预设）上自动反转对勾/旋钮对比色。 */
export function hexLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.replace(/./g, '$&$&') : clean.slice(0, 6);
  const n = Number.parseInt(full, 16);
  if (Number.isNaN(n)) return 0.5;
  const toLinear = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const r = toLinear((n >> 16) & 255);
  const g = toLinear((n >> 8) & 255);
  const b = toLinear(n & 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** 为给定填充色挑选高对比度前景色（对勾/横杠）。 */
export function contrastMarkColor(fillHex: string): string {
  return hexLuminance(fillHex) > 0.7 ? '#18181b' : '#ffffff';
}
