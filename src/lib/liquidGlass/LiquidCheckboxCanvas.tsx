import { useEffect, useRef, type MutableRefObject } from 'react';
import { roundRect, scaleOptics } from './controls/draw';
import {
  PRESS,
  pressedLens,
  saturate,
  sliderOptics,
  stepSpring,
  type Spring,
} from './controls/physics';
import { useGlassCanvas } from './controls/useGlassCanvas';
import { contrastMarkColor } from './colorUtils';

const BOX = 100;
const MARGIN = { x: 40, top: 40, bottom: 120 };
const CAP = 1.2;
const REST_BEND = 0.55;
const RADIUS = 30;
const SWELL = 1.18;

export interface LiquidCheckboxCanvasProps {
  checked: boolean | 'indeterminate';
  boxSize: number;
  accentColor: string;
  pressedRef: MutableRefObject<boolean>;
  onReadyChange?: (ready: boolean) => void;
}

export function LiquidCheckboxCanvas({
  checked,
  boxSize,
  accentColor,
  pressedRef,
  onReadyChange,
}: LiquidCheckboxCanvasProps) {
  const box = Math.max(16, boxSize);
  const unit = box / BOX;
  const isFilled = checked === true || checked === 'indeterminate';

  const checkedRef = useRef(checked);
  checkedRef.current = checked;
  const accentRef = useRef(accentColor);
  accentRef.current = accentColor;

  const sim = useRef({
    fill: { x: isFilled ? 1 : 0, v: 0 } as Spring,
    press: { x: 0, v: 0 } as Spring,
  });

  const canvasW = (BOX + MARGIN.x * 2) * unit;
  const canvasH = (BOX + MARGIN.top + MARGIN.bottom) * unit;

  const { canvasRef, invalidate, ready } = useGlassCanvas({
    width: canvasW,
    height: canvasH,
    unit,
    cursorLight: true,
    step(dt, reduced) {
      const s = sim.current;
      const target = checkedRef.current === true || checkedRef.current === 'indeterminate' ? 1 : 0;
      if (reduced) {
        s.fill = { x: target, v: 0 };
        s.press = { x: pressedRef.current ? 1 : 0, v: 0 };
        return false;
      }
      const a = stepSpring(s.fill, target, 18, 1, dt);
      const b = stepSpring(s.press, pressedRef.current ? 1 : 0, PRESS.omega, PRESS.zeta, dt);
      return a || b;
    },
    draw(bg, _fg, tokens) {
      const s = sim.current;
      const x = MARGIN.x * unit;
      const y = MARGIN.top * unit;
      const r = (RADIUS / BOX) * box;
      const fillHex = accentRef.current || tokens.accent;

      // 凹槽底层 → 主题色填充 → 随填充进度绘制的对勾或半选横杠，全部置于透明玻璃罩之下
      roundRect(bg, x, y, box, box, r);
      bg.fillStyle = tokens.well;
      bg.fill();

      const p = saturate(s.fill.x);
      if (p > 0) {
        bg.save();
        bg.globalAlpha = p;
        roundRect(bg, x, y, box, box, r);
        bg.fillStyle = fillHex;
        bg.fill();

        if (p > 0.02) {
          const cx = x + box / 2;
          const cy = y + box / 2;
          bg.strokeStyle = contrastMarkColor(fillHex);
          bg.lineWidth = box * 0.13;
          bg.lineCap = 'round';
          bg.lineJoin = 'round';

          if (checkedRef.current === 'indeterminate') {
            const halfLen = box * 0.25 * p;
            bg.beginPath();
            bg.moveTo(cx - halfLen, cy);
            bg.lineTo(cx + halfLen, cy);
            bg.stroke();
          } else {
            const pts = [
              [-0.27, 0.02],
              [-0.08, 0.2],
              [0.29, -0.2],
            ].map(([px, py]) => [cx + px * box, cy + py * box]);
            const l1 = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
            const l2 = Math.hypot(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1]);
            bg.setLineDash([l1 + l2, l1 + l2]);
            bg.lineDashOffset = (l1 + l2) * (1 - p);
            bg.beginPath();
            bg.moveTo(pts[0][0], pts[0][1]);
            bg.lineTo(pts[1][0], pts[1][1]);
            bg.lineTo(pts[2][0], pts[2][1]);
            bg.stroke();
          }
        }
        bg.restore();
      }

      const scaled = scaleOptics(sliderOptics, (BOX * CAP * SWELL) / 120);
      const o = {
        ...scaled,
        restRefraction: scaled.refraction * REST_BEND,
        cornerRadius: RADIUS * CAP * SWELL,
      };
      const lens = pressedLens(
        s.press.x,
        { w: BOX * CAP, h: BOX * CAP },
        { w: BOX * CAP * SWELL, h: BOX * CAP * SWELL },
        0,
        o,
      );
      lens.radius = RADIUS * (lens.hy / (BOX / 2));
      return {
        ...lens,
        x: MARGIN.x + BOX / 2,
        y: MARGIN.top + BOX / 2,
        stretchX: 1,
        stretchY: 1,
        shiftX: 0,
      };
    },
  });

  useEffect(() => {
    onReadyChange?.(ready);
  }, [ready, onReadyChange]);

  useEffect(() => {
    invalidate();
  }, [checked, box, accentColor, invalidate]);

  return (
    <canvas
      ref={canvasRef}
      tabIndex={-1}
      className="pointer-events-none absolute"
      style={{
        left: -MARGIN.x * unit,
        top: -MARGIN.top * unit,
        width: canvasW,
        height: canvasH,
      }}
    />
  );
}

export default LiquidCheckboxCanvas;
