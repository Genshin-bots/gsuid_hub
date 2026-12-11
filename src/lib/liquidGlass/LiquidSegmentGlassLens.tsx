import { useEffect, useRef, type CSSProperties, type RefObject } from 'react';
import { drawDom } from './dom-snapshot';
import {
  SPRINGS,
  clamp,
  getGlassEngine,
  lerp,
  mixRgb,
  stepSpring,
  surfaceColorOf,
  type GlassView,
  type Rgb,
  type Spring,
} from './engine';
import { ensureGlassStyles } from './glass-layer';

/** 紧凑分段条光学标尺：起飞弹性膨胀为清澈色散透镜，落地阻尼收缩并平滑交叉融回半透明静止玻璃胶囊 */
const OPTION_UNITS = 80;
const OPTICS = (OPTION_UNITS * 1.28) / 120;
const TRAVEL_W = 0.1;
const TRAVEL_H = 0.24;
const HOLD_MS = 100;
const GRACE_MS = 80;
/** 大尺寸选项瓷砖（如主题设置 88px 卡片行）使用更舒缓的滑行弹簧，呈现优雅从容的液态滑移感 */
const TILE_SLIDE_SPRING = { omega: 11.5, zeta: 0.84 };
/** 落地专用近临界阻尼弹簧：平滑收拢不负向过冲，让交叉渐变过渡自然可感知 */
const LAND_SPRING = { omega: 10.5, zeta: 0.92 };
/** 降落阶段开始交叉淡入静止胶囊的 press 阈值 */
const HANDOFF_AT = 0.58;

/** 稳定样式常量（不含 opacity，防止 React 重渲染覆写命令式动画透明度） */
const LENS_CANVAS_STYLE: CSSProperties = {
  position: 'absolute',
  zIndex: 30,
  maxWidth: 'none',
  pointerEvents: 'none',
  width: 0,
  height: 0,
};

type Box = { x: number; y: number; w: number; h: number; r: number | null; rPx: number };

function cornerOf(el: Element, w: number, h: number): number {
  const v = getComputedStyle(el).borderTopLeftRadius;
  const px = v.endsWith('%')
    ? (Math.min(w, h) * Number.parseFloat(v)) / 100
    : Number.parseFloat(v) || 0;
  return Math.min(px, Math.min(w, h) / 2);
}

const svgCache = new WeakMap<Element, Map<string, HTMLImageElement>>();

function drawSvg(
  ctx: CanvasRenderingContext2D,
  el: SVGSVGElement,
  color: string,
  x: number,
  y: number,
  w: number,
  h: number,
  redraw: () => void,
) {
  let byColor = svgCache.get(el);
  if (!byColor) {
    byColor = new Map();
    svgCache.set(el, byColor);
  }
  let img = byColor.get(color);
  if (!img) {
    const clone = el.cloneNode(true) as SVGSVGElement;
    clone.removeAttribute('class');
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(w));
    clone.setAttribute('height', String(h));
    clone.style.color = color;
    img = new Image();
    img.onload = redraw;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
    byColor.set(color, img);
  }
  if (img.complete && img.naturalWidth) {
    ctx.drawImage(img, x, y, w, h);
  }
}

const visibleColor = (c: string) =>
  !!c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c) && !/\/\s*0\)$/.test(c);

const cleanImages = new WeakMap<HTMLImageElement, boolean>();
function isDrawableImage(img: HTMLImageElement): boolean {
  if (!img.complete || img.naturalWidth <= 0) return false;
  const cached = cleanImages.get(img);
  if (cached !== undefined) return cached;
  let ok = false;
  try {
    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    const pctx = probe.getContext('2d', { willReadFrequently: true });
    if (pctx) {
      pctx.drawImage(img, 0, 0, 1, 1);
      pctx.getImageData(0, 0, 1, 1);
      ok = true;
    }
  } catch {
    // 跨域图片未带 CORS 会污染画布，跳过绘制保证 WebGL 纹理可读
  }
  cleanImages.set(img, ok);
  return ok;
}

/** 解析 CSS filter/backdrop-filter 字符串中的 blur(Npx) 数值 */
function parseBlurPx(filterStr: string): number {
  const m = /blur\(([\d.]+)px\)/.exec(filterStr);
  return m ? Number.parseFloat(m[1]) || 0 : 0;
}

/**
 * 将真实背景壁纸（仅绘制 1 个固定壁纸节点，零全树遍历）、承载卡片的毛玻璃染色层、
 * 以及分段容器内的选项边框/文字/图标绘制到 back（镜片折射底层）与 front（前景层）。
 */
function paintOptions(
  back: CanvasRenderingContext2D,
  front: CanvasRenderingContext2D,
  root: HTMLElement,
  padX: number,
  padTop: number,
  padBottom: number,
  selectedColor: string,
  through: (own: string) => string,
  redraw: () => void,
) {
  const o = root.getBoundingClientRect();
  let lang: string | undefined;
  try {
    lang = Intl.getCanonicalLocales(document.documentElement.lang)[0];
  } catch {
    // 忽略非标准 lang 标签，使用默认区域规则
  }

  // 1) 先把视口背景壁纸（含黑红光影网格、图片、渐变或视频当前帧）绘制到透镜区域，
  //    仅扫描 data-app-wallpaper 单个节点，避免灰色假底并让真实网格/光团透过透镜发生物理折射
  const isBarShell =
    root.classList.contains('tab-segment-row') || root.classList.contains('mobile-floating-tabbar');
  const glassHost =
    root.closest<HTMLElement>('.glass-card, .floating-sidebar, .glass-sidebar') ??
    (isBarShell ? root : null);
  const wp = document.querySelector<HTMLElement>('[data-app-wallpaper]');
  if (wp && o.width > 1 && o.height > 1) {
    const wpStyle = getComputedStyle(wp);
    const wpBlur = parseBlurPx(wpStyle.filter);
    const hostBefore = glassHost ? getComputedStyle(glassHost, '::before') : null;
    const hostBlur = hostBefore
      ? parseBlurPx(
          hostBefore.backdropFilter || hostBefore.getPropertyValue('-webkit-backdrop-filter') || '',
        )
      : 0;
    const totalBlur = Math.min(18, wpBlur + hostBlur);
    const region = {
      left: o.left - padX,
      top: o.top - padTop,
      right: o.right + padX,
      bottom: o.bottom + padBottom,
    };

    back.save();
    if (totalBlur > 0.3) {
      back.filter = `blur(${totalBlur.toFixed(1)}px) saturate(1.45)`;
    }
    drawDom(back, wp, {
      origin: { left: o.left, top: o.top },
      region,
      onStale: redraw,
    });
    back.restore();

    // 叠上承载卡片 / 分段条 ::before 自身的半透明玻璃染色层，让透镜内部与外部卡片无缝衔接
    if (hostBefore && visibleColor(hostBefore.backgroundColor)) {
      back.save();
      if (isBarShell && glassHost === root) {
        back.beginPath();
        back.roundRect(0, 0, o.width, o.height, cornerOf(root, o.width, o.height));
        back.clip();
      }
      back.fillStyle = hostBefore.backgroundColor;
      back.fillRect(-padX, -padTop, o.width + padX * 2, o.height + padTop + padBottom);
      back.restore();
    }
  } else if (isBarShell && o.width > 1 && o.height > 1) {
    const rootStyle = getComputedStyle(root);
    const beforeBg = getComputedStyle(root, '::before').backgroundColor;
    const trackBg = visibleColor(rootStyle.backgroundColor)
      ? rootStyle.backgroundColor
      : visibleColor(beforeBg)
        ? beforeBg
        : '';
    if (trackBg) {
      back.beginPath();
      back.roundRect(0, 0, o.width, o.height, cornerOf(root, o.width, o.height));
      back.fillStyle = trackBg;
      back.fill();
    }
  }

  const walk = (el: Element) => {
    if (
      el instanceof HTMLCanvasElement ||
      el.classList.contains('liquid-segment-thumb') ||
      el.hasAttribute('data-glass-skip')
    ) {
      return;
    }
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden') return;
    const r = el.getBoundingClientRect();
    const x = r.left - o.left;
    const y = r.top - o.top;

    if (el instanceof SVGSVGElement) {
      if (r.width < 1 || r.height < 1) return;
      drawSvg(back, el, through(st.color), x, y, r.width, r.height, redraw);
      drawSvg(front, el, selectedColor, x, y, r.width, r.height, redraw);
      return;
    }

    if (el instanceof HTMLImageElement) {
      if (r.width >= 1 && r.height >= 1 && isDrawableImage(el)) {
        const rad = cornerOf(el, r.width, r.height);
        for (const ctx of [back, front]) {
          ctx.save();
          if (rad > 0) {
            ctx.beginPath();
            ctx.roundRect(x, y, r.width, r.height, rad);
            ctx.clip();
          }
          ctx.drawImage(el, x, y, r.width, r.height);
          ctx.restore();
        }
      }
      return;
    }

    if (el !== root && st.display !== 'contents' && r.width > 1 && r.height > 1) {
      const radius = cornerOf(el, r.width, r.height);
      if (visibleColor(st.backgroundColor)) {
        back.beginPath();
        back.roundRect(x, y, r.width, r.height, radius);
        back.fillStyle = st.backgroundColor;
        back.fill();
      }
      const bw = Number.parseFloat(st.borderTopWidth) || 0;
      if (bw > 0 && st.borderTopStyle !== 'none' && visibleColor(st.borderTopColor)) {
        back.beginPath();
        back.roundRect(
          x + bw / 2,
          y + bw / 2,
          r.width - bw,
          r.height - bw,
          Math.max(0, radius - bw / 2),
        );
        back.lineWidth = bw;
        back.strokeStyle = st.borderTopColor;
        back.stroke();
      }
    }

    for (const n of el.childNodes) {
      if (n instanceof Element) {
        walk(n);
      } else if (n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) {
        const range = document.createRange();
        range.selectNodeContents(n);
        const m = range.getBoundingClientRect();
        if (m.width < 1) continue;
        const raw = n.textContent.trim();
        const text =
          st.textTransform === 'uppercase'
            ? raw.toLocaleUpperCase(lang)
            : st.textTransform === 'lowercase'
              ? raw.toLocaleLowerCase(lang)
              : raw;
        for (const [ctx, color] of [
          [back, through(st.color)],
          [front, selectedColor],
        ] as const) {
          ctx.font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
          ctx.letterSpacing = st.letterSpacing === 'normal' ? '0px' : st.letterSpacing;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          const mt = ctx.measureText(text);
          ctx.fillStyle = color;
          ctx.fillText(
            text,
            m.left - o.left,
            m.top -
              o.top +
              (m.height - mt.fontBoundingBoxAscent - mt.fontBoundingBoxDescent) / 2 +
              mt.fontBoundingBoxAscent,
          );
        }
      }
    }
  };
  walk(root);
}

function isHiddenContainer(root: HTMLElement): boolean {
  return (
    root.closest('[hidden]') != null ||
    root.offsetParent === null ||
    root.getClientRects().length === 0
  );
}

export interface LiquidSegmentGlassLensProps {
  containerRef: RefObject<HTMLElement | null>;
  activeSelector: string;
}

export function LiquidSegmentGlassLens({
  containerRef,
  activeSelector,
}: LiquidSegmentGlassLensProps) {
  const pillRef = useRef<HTMLSpanElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const syncRef = useRef<((slide: boolean) => void) | null>(null);

  useEffect(() => {
    ensureGlassStyles();
    const root = containerRef.current;
    const pill = pillRef.current;
    const canvas = canvasRef.current;
    if (!root || !pill || !canvas) return;

    canvas.style.opacity = '0';

    const ctx = canvas.getContext('2d');
    const engine = ctx ? getGlassEngine() : null;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

    /** 仅写入位置与尺寸（不动 opacity），避免覆盖降落阶段的连续淡入透明度 */
    const placePillGeometry = (b: Box) => {
      pill.style.width = `${b.w}px`;
      pill.style.height = `${b.h}px`;
      pill.style.borderRadius = b.r === null ? '9999px' : `${b.rPx}px`;
      pill.style.transform = `translate3d(${b.x - b.w / 2}px, ${b.y - b.h / 2}px, 0)`;
    };

    const syncPill = (b: Box | null) => {
      if (!b || b.w <= 0 || b.h <= 0) {
        pill.style.opacity = '0';
        return;
      }
      placePillGeometry(b);
      pill.style.opacity = '1';
    };

    const getOptions = () => {
      const a = root.getBoundingClientRect();
      return [...root.children]
        .filter(
          (el): el is HTMLElement =>
            el instanceof HTMLElement &&
            !el.classList.contains('liquid-segment-thumb') &&
            !el.hasAttribute('data-glass-skip'),
        )
        .map((el) => {
          const b = el.getBoundingClientRect();
          return {
            el,
            x: b.left - a.left + b.width / 2,
            y: b.top - a.top + b.height / 2,
            w: b.width,
            h: b.height,
          };
        })
        .filter((o) => o.w > 1 && o.h > 1);
    };

    const measureActive = (): { box: Box; el: HTMLElement } | null => {
      if (isHiddenContainer(root)) return null;
      const el = root.querySelector<HTMLElement>(activeSelector);
      if (!el || !root.contains(el)) return null;
      const a = root.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      if (b.width < 2 || b.height < 2) return null;
      const rPx = cornerOf(el, b.width, b.height);
      const isPill = rPx >= Math.min(b.width, b.height) / 2 - 0.5;
      return {
        el,
        box: {
          x: b.left - a.left + b.width / 2,
          y: b.top - a.top + b.height / 2,
          w: b.width,
          h: b.height,
          r: isPill ? null : rPx,
          rPx,
        },
      };
    };

    // WebGL2 不可用时平滑退回静止玻璃胶囊
    if (!engine || !ctx) {
      const fallbackSync = () => {
        const m = measureActive();
        syncPill(m?.box ?? null);
      };
      syncRef.current = fallbackSync;
      fallbackSync();
      const ro = new ResizeObserver(fallbackSync);
      ro.observe(root);
      return () => {
        ro.disconnect();
        syncRef.current = null;
      };
    }

    let target: Box | null = null;
    let lastActiveEl: HTMLElement | null = null;
    let wasHidden = true;
    let active = false;
    let hasDrawn = false;
    let pressed = false;
    let finger = -1;
    let byKey = false;
    let dragX: number | null = null;
    let dragY: number | null = null;
    let apart = false;
    let leaving = false;
    let holdTimer = 0;
    let graceTimer = 0;
    let fade: Animation | null = null;
    let color: Rgb = [0.95, 0.96, 0.98];
    let surface: Rgb = [0.94, 0.95, 0.97];
    let selectedColor = '#000000';
    let track: Rgb = [0.94, 0.95, 0.97];

    const luminance = (c: readonly number[]) => {
      const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const reads = (css: string) => {
      const c = engine.resolveColor(css);
      const a = luminance([0, 1, 2].map((i) => lerp(track[i], c[i], c[3])));
      const b = luminance(track);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    };
    const through = (own: string) => (reads(selectedColor) >= reads(own) ? selectedColor : own);

    const mx: Spring = { x: 0, v: 0 };
    const my: Spring = { x: 0, v: 0 };
    const mw: Spring = { x: 0, v: 0 };
    const mh: Spring = { x: 0, v: 0 };
    const mr: Spring = { x: 0, v: 0 };
    const press: Spring = { x: 0, v: 0 };
    const bud: Spring = { x: 1, v: 0 };

    const place = (b: Box) => {
      mx.x = b.x;
      my.x = b.y;
      mw.x = b.w;
      mh.x = b.h;
      mr.x = b.r ?? Math.min(b.w, b.h) / 2;
      mx.v = my.v = mw.v = mh.v = mr.v = 0;
    };

    const isMultiRow = (list: ReturnType<typeof getOptions>) => {
      if (list.length < 2) return false;
      const ys = list.map((o) => o.y);
      const minH = Math.min(...list.map((o) => o.h));
      return Math.max(...ys) - Math.min(...ys) > minH * 0.45;
    };

    const clampGoal = (
      x: number,
      y: number,
      all: ReturnType<typeof getOptions>,
      near: ReturnType<typeof getOptions>[number],
      r: number | null,
      rPx: number,
    ): Box => {
      const xs = all.map((o) => o.x);
      if (isMultiRow(all)) {
        const ys = all.map((o) => o.y);
        return {
          x: clamp(x, Math.min(...xs), Math.max(...xs)),
          y: clamp(y, Math.min(...ys), Math.max(...ys)),
          w: near.w,
          h: near.h,
          r,
          rPx,
        };
      }
      return {
        x: clamp(x, Math.min(...xs), Math.max(...xs)),
        y: near.y,
        w: near.w,
        h: near.h,
        r,
        rPx,
      };
    };

    const nearest = (x: number, y: number, list = getOptions()) => {
      const multi = isMultiRow(list);
      let best: ReturnType<typeof getOptions>[number] | null = null;
      let bestDist = Infinity;
      for (const o of list) {
        const d = multi ? Math.hypot(o.x - x, o.y - y) : Math.abs(o.x - x) + Math.abs(o.y - y) * 4;
        if (d < bestDist) {
          bestDist = d;
          best = o;
        }
      }
      return best;
    };

    const stop = () => {
      active = false;
      hasDrawn = false;
      press.x = press.v = 0;
      apart = leaving = false;
      bud.x = 1;
      bud.v = 0;
      fade?.cancel();
      fade = null;
      canvas.style.opacity = '0';
      if (target) {
        place(target);
        syncPill(target);
      }
      delete root.dataset.glassTraveling;
      view.dirty = true;
    };

    const start = () => {
      if (active || !target) return;
      place(target);
      active = true;
      hasDrawn = false;
    };

    const view: GlassView = {
      canvas,
      ctx,
      dirty: false,
      visible: false,
      step: (dt, still) => {
        if (!active || !target) return false;
        if (still) {
          stop();
          return false;
        }
        let goal: Box = target;
        const dragging = dragX !== null || dragY !== null;
        if (dragging) {
          const all = getOptions();
          const px = dragX ?? mx.x;
          const py = dragY ?? my.x;
          const near = nearest(px, py, all);
          if (near && all.length) goal = clampGoal(px, py, all, near, target.r, target.rPx);
        } else if (apart) {
          goal = { x: mx.x, y: my.x, w: mw.x, h: mh.x, r: target.r, rPx: target.rPx };
        }
        const isLargeTile = target.h >= 60;
        const spring = dragging ? SPRINGS.drag : isLargeTile ? TILE_SLIDE_SPRING : SPRINGS.slide;
        const a = stepSpring(mx, goal.x, spring, dt);
        const b = stepSpring(my, goal.y, spring, dt);
        const c = stepSpring(mw, goal.w, spring, dt);
        const d = stepSpring(mh, goal.h, spring, dt);
        const f = goal.r !== null && stepSpring(mr, goal.r, spring, dt);
        const traveling =
          !dragging &&
          Math.hypot(mx.x - goal.x, my.x - goal.y) > Math.min(target.w, target.h) * 0.08;
        const open = pressed || traveling || apart;

        // 起飞用弹性弹簧，落地用近临界阻尼弹簧平滑收拢，不负向过冲
        const e = stepSpring(press, open ? 1 : 0, open ? SPRINGS.press : LAND_SPRING, dt);
        const g = stepSpring(bud, leaving ? 0 : 1, SPRINGS.press, dt);
        if (leaving && bud.x < 0.02) {
          stop();
          return false;
        }

        const pc = clamp(press.x);
        const peakOpacity = 0.98;

        if (hasDrawn) {
          if (apart || leaving) {
            canvas.style.opacity = String(peakOpacity);
            delete root.dataset.glassTraveling;
          } else if (open || pc >= HANDOFF_AT) {
            // 滑行/按住中：清澈透镜满质感显示，静止胶囊在目标处隐身待命
            canvas.style.opacity = String(peakOpacity);
            pill.style.opacity = '0';
            root.dataset.glassTraveling = '';
          } else {
            // 降落融化阶段：透镜收缩淡出 + 静止玻璃胶囊同步从 0 -> 1 平滑浮现，恒定衔接永不消失
            const t = clamp(pc / HANDOFF_AT);
            const ease = t * t * (3 - 2 * t);
            placePillGeometry(target);
            canvas.style.opacity = String(ease * peakOpacity);
            pill.style.opacity = String(1 - ease);
            if (t < 0.5) delete root.dataset.glassTraveling;
          }
        }

        if (!open && !pressed && !apart && pc < 0.025 && !a && !b) {
          stop();
          return false;
        }

        const moving = a || b || c || d || e || f || g;
        if (!moving && !pressed && !apart) stop();
        return moving;
      },
      lens: () => {
        if (!active || !target) return null;
        const s = clamp(bud.x, 0, 1.15);
        if (s < 0.02) return null;
        const p = clamp(press.x, 0, 1.12);
        const pc = clamp(press.x);
        // 抬起态全程 0 雾度真透明折射玻璃，仅折射真实壁纸 + 网格 + 选项元素
        const glassFrost = 0;
        const padX = 16;
        const tall = Math.max(target.h, mh.x);
        // 大瓷砖（88px）按像素封顶膨胀与底部阴影留白，既保持清晰浮起折射感又不溢出撞标题、不建巨型画布
        const travelW = Math.min(TRAVEL_W, 14 / Math.max(mw.x, 1));
        const travelH = Math.min(TRAVEL_H, 14 / Math.max(mh.x, 1));
        const padTop = Math.min(Math.round(tall * 0.28 + 6), 24);
        const padBottom = Math.min(Math.round(tall * 0.9 + 8), 46);
        const box = root.getBoundingClientRect();
        // 光学标尺上限按 54px 高度折算，大瓷砖保持细腻清晰的玻璃折边而非过粗模糊带
        const opticalH = Math.min(mh.x, 54);
        const unit = (opticalH / OPTION_UNITS) * s;
        const swellY = 1 + travelH * p;
        const hx = (mw.x / 2) * (1 + travelW * p) * s;
        const hy = (mh.x / 2) * swellY * s;
        const bevel = lerp(OPTION_UNITS * 0.42, 62 * OPTICS, pc);
        const isPill = target.r === null;
        const radius = isPill ? 999 : Math.min(mr.x * swellY * s, hx, hy);
        const isDark = document.documentElement.classList.contains('dark');
        return {
          left: -padX,
          top: -padTop,
          width: root.offsetWidth + 2 * padX,
          height: root.offsetHeight + padTop + padBottom,
          unit,
          cx: padX + mx.x,
          cy: padTop + my.x,
          hx,
          hy,
          radius,
          bodyX: 0,
          bevel: isPill ? bevel : Math.min(bevel, (radius / unit) * 1.2),
          band: isPill ? undefined : bevel * 0.35,
          shadow: 0.14 * lerp(0.35, 1, pc),
          shadowSoftness: 32 * OPTICS * lerp(0.55, 1, pc),
          shadowOffset: 18 * OPTICS * lerp(0.45, 1, pc),
          strength: Math.max(0.45, pc),
          color,
          surface,
          edgeClear: 0,
          border: isDark ? [1, 1, 1] : undefined,
          borderAlpha: isDark ? 0.32 * Math.max(0.35, pc) : 0,
          borderWidth: 1,
          tune: isDark
            ? {
                rim: 1.65,
                fresnel: 1.75,
                inner: 0.22,
                reflection: 0.18,
                caustic: 0.55,
                saturation: 1.3,
              }
            : {
                rim: 1.15,
                fresnel: 1.15,
                inner: 0.65,
                reflection: 0.65,
                caustic: 0.85,
              },
          refraction: {
            paint: (back, front) => {
              back.translate(padX, padTop);
              front.translate(padX, padTop);
              paintOptions(
                back,
                front,
                root,
                padX,
                padTop,
                padBottom,
                selectedColor,
                through,
                () => {
                  view.dirty = true;
                  engine.wake();
                },
              );
            },
            refract: lerp(14, 42, pc) * OPTICS,
            magnify: 0.11 * pc,
            dispersion: 0.16 * Math.max(0.4, pc),
            blurCenter: 0.25,
            blurEdge: 2.0,
            frost: glassFrost,
          },
          cursorLight: true,
          pointerLight: false,
          screenX: box.left + mx.x,
          screenY: box.top + my.x,
        };
      },
      // 仅在 WebGL2 绘制首帧时执行一次交接，后续透明度完全由 step() 连续控制，绝不再覆写
      drawn: () => {
        if (!active || hasDrawn) return;
        hasDrawn = true;
        canvas.style.opacity = '0.98';
        if (!apart && !leaving) {
          pill.style.opacity = '0';
          if (target) placePillGeometry(target);
          root.dataset.glassTraveling = '';
        }
      },
      lost: () => {
        window.clearTimeout(holdTimer);
        window.clearTimeout(graceTimer);
        pressed = false;
        finger = -1;
        dragX = dragY = null;
        stop();
      },
    };

    const readPalette = (activeEl: HTMLElement) => {
      const isDark = document.documentElement.classList.contains('dark');
      // 兜底底色贴合真实暗色/亮色页面底，不再垫假灰底（真实壁纸已在 paintOptions 中绘制进 uBack）
      const fallbackSurface: Rgb = isDark ? [0.05, 0.05, 0.07] : [0.95, 0.96, 0.98];
      const rawSurface = engine.resolveColor(surfaceColorOf(root.parentElement));
      const sLum = luminance([rawSurface[0], rawSurface[1], rawSurface[2]]);
      surface = isDark
        ? fallbackSurface
        : rawSurface[3] < 0.1 || sLum < 0.25
          ? fallbackSurface
          : [rawSurface[0], rawSurface[1], rawSurface[2]];

      const pillBg = engine.resolveColor(getComputedStyle(pill).backgroundColor);
      color =
        pillBg[3] > 0.02
          ? mixRgb(surface, [pillBg[0], pillBg[1], pillBg[2]], pillBg[3])
          : isDark
            ? [0.24, 0.25, 0.29]
            : [0.96, 0.97, 0.99];

      const rootBg = getComputedStyle(root).backgroundColor;
      const beforeBg = getComputedStyle(root, '::before').backgroundColor;
      const t = engine.resolveColor(visibleColor(rootBg) ? rootBg : beforeBg);
      track = [
        lerp(surface[0], t[0], t[3]),
        lerp(surface[1], t[1], t[3]),
        lerp(surface[2], t[2], t[3]),
      ];

      selectedColor = isDark ? '#ffffff' : '#000000';
      if (!active && !('glassTraveling' in root.dataset)) {
        const computed = getComputedStyle(activeEl).color;
        if (visibleColor(computed)) selectedColor = computed;
      }
    };

    const sync = (slide: boolean) => {
      if (isHiddenContainer(root)) {
        wasHidden = true;
        target = null;
        lastActiveEl = null;
        syncPill(null);
        if (active) stop();
        return;
      }

      const old = target;
      const prevEl = lastActiveEl;
      const measured = measureActive();
      if (!measured) {
        target = null;
        lastActiveEl = null;
        syncPill(null);
        return;
      }

      readPalette(measured.el);
      const next = measured.box;
      const same =
        !!old &&
        measured.el === prevEl &&
        Math.abs(next.x - old.x) < 1.5 &&
        Math.abs(next.y - old.y) < 1.5 &&
        Math.abs(next.w - old.w) < 1.5 &&
        Math.abs(next.h - old.h) < 1.5 &&
        next.r === old.r;
      if (same) {
        if (!active) syncPill(next);
        wasHidden = false;
        return;
      }

      if (apart) {
        apart = leaving = false;
        window.clearTimeout(graceTimer);
        fade?.cancel();
        fade = null;
      }

      const switchedOption = prevEl !== null && measured.el !== prevEl;
      lastActiveEl = measured.el;
      if (
        !slide ||
        !switchedOption ||
        byKey ||
        wasHidden ||
        !old ||
        !view.visible ||
        reduced.matches
      ) {
        target = next;
        wasHidden = false;
        if (active && !pressed) stop();
        else syncPill(next);
        return;
      }

      wasHidden = false;
      start();
      target = next;
      engine.wake();
    };

    syncRef.current = sync;
    sync(false);

    let downX = 0;
    let downY = 0;
    let moved = false;
    const localX = (e: PointerEvent) => e.clientX - root.getBoundingClientRect().left;
    const localY = (e: PointerEvent) => e.clientY - root.getBoundingClientRect().top;

    const appear = () => {
      holdTimer = 0;
      if (!pressed || active || !target || !view.visible) return;
      const all = getOptions();
      if (!all.length) return;
      const x = dragX ?? downX;
      const y = dragY ?? downY;
      const near = nearest(x, y, all);
      if (!near) return;
      place(clampGoal(x, y, all, near, target.r, target.rPx));
      bud.x = bud.v = 0;
      press.x = 1;
      press.v = 0;
      apart = active = true;
      hasDrawn = false;
      dragX = x;
      dragY = y;
      fade =
        pill.animate([{ opacity: getComputedStyle(pill).opacity }, { opacity: 0 }], {
          duration: 120,
          easing: 'ease-out',
          fill: 'both',
        }) ?? null;
      engine.wake();
    };

    const leave = () => {
      graceTimer = 0;
      if (!apart || pressed) return;
      leaving = true;
      fade?.reverse();
      engine.wake();
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== finger) return;
      const x = localX(e);
      const y = localY(e);
      if (!moved && Math.hypot(x - downX, y - downY) < 4) return;
      moved = true;
      dragX = x;
      dragY = y;
      if (holdTimer) {
        window.clearTimeout(holdTimer);
        appear();
      }
      engine.wake();
    };

    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== finger) return;
      finger = -1;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.clearTimeout(holdTimer);
      holdTimer = 0;
      pressed = false;

      if (moved && (dragX !== null || dragY !== null) && e.type === 'pointerup') {
        const near = nearest(dragX ?? mx.x, dragY ?? my.x);
        const activeEl = root.querySelector<HTMLElement>(activeSelector);
        if (near && near.el !== activeEl) {
          const clickTarget =
            near.el.tagName === 'BUTTON' ? near.el : (near.el.querySelector('button') ?? near.el);
          clickTarget.click();
        } else {
          apart = false;
        }
      }

      if (apart) {
        if (e.type === 'pointercancel') leave();
        else graceTimer = window.setTimeout(leave, GRACE_MS);
      }
      dragX = dragY = null;
      engine.wake();
    };

    const onDown = (e: PointerEvent) => {
      byKey = false;
      if (e.button !== 0 || finger !== -1 || reduced.matches || !target || !view.visible) return;
      const rawTarget = e.target instanceof Element ? e.target : null;
      if (!rawTarget) return;
      if (
        rawTarget.closest(
          'button[aria-haspopup], [aria-label="Open filter menu"], [data-radix-collection-item]',
        )
      ) {
        return;
      }
      const optionEl = getOptions().find((o) => o.el.contains(rawTarget))?.el ?? null;
      if (!optionEl) return;
      if (optionEl.matches(':disabled, [aria-disabled="true"], [data-disabled]')) return;

      window.clearTimeout(holdTimer);
      window.clearTimeout(graceTimer);
      if (leaving) stop();
      pressed = true;
      finger = e.pointerId;
      moved = false;
      downX = localX(e);
      downY = localY(e);

      const activeEl = root.querySelector<HTMLElement>(activeSelector);
      const isOther = !active && optionEl !== activeEl;
      if (isOther) holdTimer = window.setTimeout(appear, HOLD_MS);
      else start();

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      engine.wake();
    };

    const onKey = () => {
      byKey = true;
    };
    const onDragStart = (e: DragEvent) => {
      if (finger !== -1) e.preventDefault();
    };

    root.dataset.glassLensHost = '';
    root.addEventListener('pointerdown', onDown);
    root.addEventListener('keydown', onKey, { capture: true });
    root.addEventListener('dragstart', onDragStart);

    const io = new IntersectionObserver(([entry]) => {
      view.visible = entry.isIntersecting;
      if (view.visible && !active) sync(false);
    });
    io.observe(root);

    let resizeTimer = 0;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (!active) sync(false);
      }, 60);
    });
    ro.observe(root);

    const themeObserver = new MutationObserver(() => {
      requestAnimationFrame(() => {
        if (!root.isConnected || isHiddenContainer(root)) return;
        if (active) {
          // 滑行中发生明暗/色板切换（如点击「亮色/暗色」瓷砖）：不打断滑行，实时刷新新主题色板继续平滑播完
          const curEl = root.querySelector<HTMLElement>(activeSelector);
          if (curEl) readPalette(curEl);
          view.dirty = true;
          engine.wake();
        } else {
          sync(false);
        }
      });
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-preset', 'style'],
    });

    const ancestorObserver = new MutationObserver(() => {
      if (isHiddenContainer(root)) {
        wasHidden = true;
        target = null;
        lastActiveEl = null;
        syncPill(null);
        if (active) stop();
      } else if (wasHidden) {
        requestAnimationFrame(() => {
          if (root.isConnected && !isHiddenContainer(root)) sync(false);
        });
      }
    });
    let ancestor = root.parentElement;
    while (ancestor) {
      ancestorObserver.observe(ancestor, {
        attributes: true,
        attributeFilter: ['hidden', 'class', 'style'],
      });
      ancestor = ancestor.parentElement;
    }

    engine.add(view);

    return () => {
      engine.remove(view);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      io.disconnect();
      ro.disconnect();
      themeObserver.disconnect();
      ancestorObserver.disconnect();
      window.clearTimeout(resizeTimer);
      window.clearTimeout(holdTimer);
      window.clearTimeout(graceTimer);
      root.removeEventListener('pointerdown', onDown);
      root.removeEventListener('keydown', onKey, { capture: true });
      root.removeEventListener('dragstart', onDragStart);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      fade?.cancel();
      delete root.dataset.glassLensHost;
      delete root.dataset.glassTraveling;
      syncRef.current = null;
    };
  }, [containerRef, activeSelector]);

  useEffect(() => {
    syncRef.current?.(true);
  });

  return (
    <span aria-hidden="true" className="liquid-segment-thumb liquid-glass-lens-layer">
      <span ref={pillRef} className="liquid-segment-thumb-pill" />
      <canvas ref={canvasRef} tabIndex={-1} style={LENS_CANVAS_STYLE} />
    </span>
  );
}

export default LiquidSegmentGlassLens;
