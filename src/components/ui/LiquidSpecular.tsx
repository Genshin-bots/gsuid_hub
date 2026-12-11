import { useEffect } from 'react';
import { useThemeStyle } from '@/contexts/ThemeContext';

/* 与 index.css 中读取 --lg-mx/--lg-my 的液态表面保持一致 */
const SURFACE_SELECTOR =
  '.glass-card, .floating-sidebar, .glass-sidebar, .tab-segment-row, .glass-float, .searchable-menu-panel';

/**
 * 液态玻璃的镜面光跟随指针。
 * 只写两条自定义属性（相对卡片坐标的百分比），渐变与高光边仍在 CSS 里，
 * 因此每帧最多一次 getBoundingClientRect，没有额外合成层。
 */
export function LiquidSpecular() {
  const { style } = useThemeStyle();

  useEffect(() => {
    if (style !== 'liquid') {
      return;
    }
    // 触摸设备没有悬停，别为每次点击付一次 rAF 与布局读取
    if (!window.matchMedia('(pointer: fine)').matches) {
      return;
    }

    let hovered: HTMLElement | null = null;
    let frame = 0;
    let px = 0;
    let py = 0;

    const clear = (el: HTMLElement | null) => {
      el?.style.removeProperty('--lg-mx');
      el?.style.removeProperty('--lg-my');
    };

    const commit = () => {
      frame = 0;
      const el = hovered;
      if (!el?.isConnected) {
        return;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return;
      }
      el.style.setProperty('--lg-mx', `${((px - rect.left) / rect.width) * 100}%`);
      el.style.setProperty('--lg-my', `${((py - rect.top) / rect.height) * 100}%`);
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') {
        return;
      }
      const target = event.target;
      const surface =
        target instanceof Element ? (target.closest(SURFACE_SELECTOR) as HTMLElement | null) : null;
      if (surface !== hovered) {
        clear(hovered);
        hovered = surface;
      }
      if (!hovered) {
        return;
      }
      px = event.clientX;
      py = event.clientY;
      if (!frame) {
        frame = requestAnimationFrame(commit);
      }
    };

    const onLeave = () => {
      clear(hovered);
      hovered = null;
    };

    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave, { passive: true });
    window.addEventListener('blur', onLeave);

    return () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onLeave);
      if (frame) {
        cancelAnimationFrame(frame);
      }
      clear(hovered);
      hovered = null;
    };
  }, [style]);

  return null;
}
