import { useEffect, useRef, type MutableRefObject } from 'react';
import { drawTrack, scaleOptics } from './controls/draw';
import {
  PRESS,
  pressedLens,
  saturate,
  sliderOptics,
  stepSpring,
  type Spring,
} from './controls/physics';
import { useGlassCanvas } from './controls/useGlassCanvas';
import { hexLuminance } from './colorUtils';

// iOS 26 液态玻璃开关比例（60 单位高轨道 + 51 单位宽胶囊旋钮），等比缩放到 24px（与原 h-6 严丝合缝）
const SWITCH_TRACK = { w: 130, h: 60 };
const SWITCH_KNOB = { w: 78, h: 51 };
const SWITCH_PAD = (SWITCH_TRACK.h - SWITCH_KNOB.h) / 2;
const SWITCH_MARGIN = { x: 60, top: 50, bottom: 130 };
const SWITCH_HEIGHT_PX = 24;
const SWITCH_UNIT = SWITCH_HEIGHT_PX / SWITCH_TRACK.h;
const SWITCH_WIDTH_PX = SWITCH_TRACK.w * SWITCH_UNIT;
const SWITCH_TRAVEL_UNITS = SWITCH_TRACK.w - SWITCH_KNOB.w - SWITCH_PAD * 2;

export interface SwitchSimState {
  pos: Spring;
  press: Spring;
  pressed: boolean;
  dragPos: number | null;
}

export interface LiquidSwitchCanvasProps {
  checked: boolean;
  accentColor: string;
  simRef: MutableRefObject<SwitchSimState>;
  onReadyChange?: (ready: boolean) => void;
}

export function LiquidSwitchCanvas({
  checked,
  accentColor,
  simRef,
  onReadyChange,
}: LiquidSwitchCanvasProps) {
  const unit = SWITCH_UNIT;
  const w = SWITCH_WIDTH_PX;
  const h = SWITCH_HEIGHT_PX;
  const travel = SWITCH_TRAVEL_UNITS;
  const lensScale = 1.55;
  const refraction = 26;
  const knobBounce = 0.3;

  const checkedRef = useRef(checked);
  checkedRef.current = checked;
  const accentRef = useRef(accentColor);
  accentRef.current = accentColor;

  const { canvasRef, invalidate, ready } = useGlassCanvas({
    width: (SWITCH_TRACK.w + SWITCH_MARGIN.x * 2) * unit,
    height: (SWITCH_TRACK.h + SWITCH_MARGIN.top + SWITCH_MARGIN.bottom) * unit,
    unit,
    cursorLight: true,
    step(dt, reduced) {
      const s = simRef.current;
      const target = s.dragPos ?? (checkedRef.current ? 1 : 0);
      if (reduced) {
        s.pos = { x: target, v: 0 };
        s.press = { x: s.pressed ? 1 : 0, v: 0 };
        return false;
      }
      // 滑过轨道途中自动膨胀为透明折射水滴，落地回落为实心胶囊
      const travelling = s.dragPos === null && Math.abs(s.pos.x - target) > 0.08;
      const a =
        s.dragPos !== null
          ? stepSpring(s.pos, target, 40, 1, dt)
          : stepSpring(s.pos, target, 15, 1 - knobBounce, dt);
      const b = stepSpring(s.press, s.pressed || travelling ? 1 : 0, PRESS.omega, PRESS.zeta, dt);
      return a || b;
    },
    draw(bg, _fg, tokens) {
      const s = simRef.current;
      const accent = accentRef.current || tokens.accent;
      // 暗色 shadcn 预设主色接近纯白：用深色静止旋钮保证对比度，按压滑行时照样化作清澈透镜
      const nearWhiteAccent = hexLuminance(accent) > 0.82 && s.pos.x > 0.5;
      drawTrack(bg, {
        x: SWITCH_MARGIN.x * unit,
        y: (SWITCH_MARGIN.top + SWITCH_TRACK.h / 2) * unit,
        length: w,
        height: h,
        fillEnd: (SWITCH_MARGIN.x + SWITCH_TRACK.w) * unit,
        track: tokens.track,
        accent,
        fillOpacity: saturate(s.pos.x),
      });
      const k = (SWITCH_KNOB.h * lensScale) / 120;
      const o = { ...scaleOptics(sliderOptics, k), refraction, cornerRadius: 999 };
      const lens = pressedLens(
        s.press.x,
        SWITCH_KNOB,
        { w: SWITCH_KNOB.w * lensScale, h: SWITCH_KNOB.h * lensScale },
        1,
        o,
      );
      return {
        ...lens,
        x: SWITCH_MARGIN.x + SWITCH_PAD + SWITCH_KNOB.w / 2 + s.pos.x * travel,
        y: SWITCH_MARGIN.top + SWITCH_TRACK.h / 2,
        stretchX: 1,
        stretchY: 1,
        shiftX: 0,
        frostCenter: nearWhiteAccent ? '#1f2024' : '#ffffff',
        frostEdge: nearWhiteAccent ? '#121316' : '#e9ebef',
      };
    },
  });

  useEffect(() => {
    onReadyChange?.(ready);
  }, [ready, onReadyChange]);

  useEffect(() => {
    invalidate();
  }, [checked, accentColor, invalidate]);

  return (
    <canvas
      ref={canvasRef}
      tabIndex={-1}
      className="pointer-events-none absolute"
      style={{
        left: -SWITCH_MARGIN.x * unit,
        top: -SWITCH_MARGIN.top * unit,
        width: (SWITCH_TRACK.w + SWITCH_MARGIN.x * 2) * unit,
        height: (SWITCH_TRACK.h + SWITCH_MARGIN.top + SWITCH_MARGIN.bottom) * unit,
      }}
    />
  );
}

export default LiquidSwitchCanvas;
