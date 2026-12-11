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

// 对齐原版 RangeSlider sm 档（轨道高 8px = 原 h-2），完整保留色散 + 速度挤压拉伸 + 弹簧按压透镜
const TRACK = 32;
const TRACK_PX = 8;
const UNIT = TRACK_PX / TRACK;
const LENS = { w: 245, h: 120 };
const REST = { w: 132, h: 68 };
const PRESS_LEAD = 22;
const MARGIN = { x: 80, top: 80, bottom: 220 };

export interface SliderSimState {
  value: Spring;
  press: Spring;
  stretch: number;
  pressed: boolean;
}

export interface LiquidSliderCanvasProps {
  fraction: number;
  width: number;
  accentColor: string;
  simRef: MutableRefObject<SliderSimState>;
  onReadyChange?: (ready: boolean) => void;
}

export function LiquidSliderCanvas({
  fraction,
  width,
  accentColor,
  simRef,
  onReadyChange,
}: LiquidSliderCanvasProps) {
  const safeWidth = Math.max(width, 24);
  const length = Math.max(safeWidth / UNIT, 1);

  const fractionRef = useRef(fraction);
  fractionRef.current = fraction;
  const lengthRef = useRef(length);
  lengthRef.current = length;
  const widthRef = useRef(safeWidth);
  widthRef.current = safeWidth;
  const accentRef = useRef(accentColor);
  accentRef.current = accentColor;

  const optics = scaleOptics(
    {
      ...sliderOptics,
      refraction: 37,
      dispersion: 0.12,
      rimIntensity: 0.55,
      magnification: 0,
    },
    1,
  );

  const { canvasRef, invalidate, ready } = useGlassCanvas({
    width: safeWidth + MARGIN.x * 2 * UNIT,
    height: (MARGIN.top + MARGIN.bottom) * UNIT,
    unit: UNIT,
    cursorLight: true,
    step(dt, reduced) {
      const s = simRef.current;
      const pressTarget = s.pressed ? 1 : 0;
      const targetFrac = fractionRef.current;
      if (reduced) {
        s.value = { x: targetFrac, v: 0 };
        s.press = { x: pressTarget, v: 0 };
        s.stretch = 0;
        return false;
      }
      const moving = stepSpring(s.value, targetFrac, 30, 1, dt);
      const speed = s.value.v * lengthRef.current;
      const stretch = Math.max(-0.04, Math.min(0.04, speed * 3e-5 * 3));
      s.stretch += (stretch - s.stretch) * Math.min(1, dt * 18);
      const pressing = stepSpring(s.press, pressTarget, PRESS.omega, PRESS.zeta, dt);
      return moving || pressing || Math.abs(s.stretch) > 1e-4;
    },
    draw(bg, _fg, tokens) {
      const s = simRef.current;
      const curLength = lengthRef.current;
      const curWidth = widthRef.current;
      const accent = accentRef.current || tokens.accent;
      const nearWhiteAccent = hexLuminance(accent) > 0.82;
      drawTrack(bg, {
        x: MARGIN.x * UNIT,
        y: MARGIN.top * UNIT,
        length: curWidth,
        height: TRACK * UNIT,
        fillEnd: (MARGIN.x + s.value.x * curLength) * UNIT,
        track: tokens.track,
        accent,
      });
      const lens = pressedLens(s.press.x, REST, LENS, nearWhiteAccent ? 0.78 : 1, optics);
      const pc = saturate(s.press.x);
      const inset = lens.hx * (1 - 0.44 * pc);
      const x = Math.min(
        curLength - inset,
        Math.max(inset, s.value.x * curLength - PRESS_LEAD * pc),
      );
      return {
        ...lens,
        x: MARGIN.x + x,
        y: MARGIN.top,
        stretchX: 1 + Math.abs(s.stretch),
        stretchY: 1 - Math.abs(s.stretch) * 0.45,
        shiftX: s.stretch * -60,
        frostCenter: '#ffffff',
        frostEdge: nearWhiteAccent ? '#a1a8b8' : '#e9ebef',
      };
    },
  });

  useEffect(() => {
    onReadyChange?.(ready);
  }, [ready, onReadyChange]);

  useEffect(() => {
    invalidate();
  }, [fraction, safeWidth, accentColor, invalidate]);

  return (
    <canvas
      ref={canvasRef}
      tabIndex={-1}
      className="pointer-events-none absolute"
      style={{
        left: -MARGIN.x * UNIT,
        top: '50%',
        marginTop: -MARGIN.top * UNIT,
        width: safeWidth + MARGIN.x * 2 * UNIT,
        height: (MARGIN.top + MARGIN.bottom) * UNIT,
      }}
    />
  );
}

export default LiquidSliderCanvas;
