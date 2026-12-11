import * as React from 'react';
import * as SwitchPrimitives from '@radix-ui/react-switch';

import { cn } from '@/lib/utils';
import { useOptionalThemeColor, useOptionalThemeStyle } from '@/contexts/ThemeContext';
import { hslTripletToHex } from '@/lib/liquidGlass/colorUtils';
import type { SwitchSimState } from '@/lib/liquidGlass/LiquidSwitchCanvas';

const LazyLiquidSwitchCanvas = React.lazy(() => import('@/lib/liquidGlass/LiquidSwitchCanvas'));

// 与 LiquidSwitchCanvas 共享同一套 iOS 26 比例常量（静态导入不拖入 WebGL2 chunk）
const SWITCH_WIDTH_PX = 52;
const SWITCH_HEIGHT_PX = 24;
const SWITCH_TRAVEL_PX = (130 - 78 - 9) * (SWITCH_HEIGHT_PX / 60);
const FLICK_SPEED = 0.11;
const FLICK_WINDOW_MS = 80;

type SwitchRootProps = React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>;

const ClassicSwitch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  SwitchRootProps
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    className={cn(
      'peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input',
      className,
    )}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb
      className={cn(
        'pointer-events-none block h-5 w-5 rounded-full bg-background shadow-lg ring-0 transition-transform duration-200 ease-out will-change-transform data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0',
      )}
    />
  </SwitchPrimitives.Root>
));
ClassicSwitch.displayName = 'ClassicSwitch';

interface LiquidSwitchProps extends SwitchRootProps {
  primary?: string;
}

const LiquidSwitch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  LiquidSwitchProps
>(
  (
    {
      className,
      style,
      checked,
      defaultChecked,
      onCheckedChange,
      onClick,
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      disabled,
      primary,
      ...props
    },
    ref,
  ) => {
    const isControlled = checked !== undefined;
    const [uncontrolledChecked, setUncontrolledChecked] = React.useState(Boolean(defaultChecked));
    const currentChecked = isControlled ? Boolean(checked) : uncontrolledChecked;
    const [webglReady, setWebglReady] = React.useState(false);

    const simRef = React.useRef<SwitchSimState>({
      pos: { x: currentChecked ? 1 : 0, v: 0 },
      press: { x: 0, v: 0 },
      pressed: false,
      dragPos: null,
    });
    const dragRef = React.useRef<{
      id: number;
      startX: number;
      startPos: number;
      moved: boolean;
      trail: { x: number; t: number }[];
    } | null>(null);
    const suppressClickRef = React.useRef(false);

    const accentColor = React.useMemo(() => hslTripletToHex(primary), [primary]);

    const commitChecked = React.useCallback(
      (next: boolean) => {
        if (!isControlled) setUncontrolledChecked(next);
        onCheckedChange?.(next);
      },
      [isControlled, onCheckedChange],
    );

    const localX = (e: React.PointerEvent<HTMLButtonElement>) =>
      e.clientX - e.currentTarget.getBoundingClientRect().left;

    const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
      onPointerDown?.(e);
      if (disabled || !webglReady || e.button !== 0 || dragRef.current) return;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // 忽略合成事件下无活动指针的异常
      }
      simRef.current.pressed = true;
      const x = localX(e);
      dragRef.current = {
        id: e.pointerId,
        startX: x,
        startPos: currentChecked ? 1 : 0,
        moved: false,
        trail: [{ x, t: e.timeStamp }],
      };
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
      onPointerMove?.(e);
      const d = dragRef.current;
      if (!d || e.pointerId !== d.id) return;
      const x = localX(e);
      d.trail.push({ x, t: e.timeStamp });
      while (d.trail.length > 2 && e.timeStamp - d.trail[0].t > FLICK_WINDOW_MS) {
        d.trail.shift();
      }
      const dx = x - d.startX;
      if (!d.moved && Math.abs(dx) < 3) return;
      d.moved = true;
      simRef.current.dragPos = Math.max(0, Math.min(1, d.startPos + dx / SWITCH_TRAVEL_PX));
    };

    const finishDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
      const d = dragRef.current;
      if (d && e.pointerId !== d.id) return;
      dragRef.current = null;
      const s = simRef.current;
      s.pressed = false;
      if (!d) return;
      if (e.type === 'pointercancel') {
        s.dragPos = null;
        return;
      }
      if (!d.moved) {
        s.dragPos = null;
        return;
      }
      const first = d.trail[0];
      const span = e.timeStamp - first.t;
      const speed = span > 0 && span <= FLICK_WINDOW_MS * 2 ? (localX(e) - first.x) / span : 0;
      const next =
        Math.abs(speed) >= FLICK_SPEED ? speed > 0 : (s.dragPos ?? (currentChecked ? 1 : 0)) > 0.5;
      s.dragPos = null;
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
      if (next !== currentChecked) {
        commitChecked(next);
      }
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
      onPointerUp?.(e);
      finishDrag(e);
    };

    const handlePointerCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
      onPointerCancel?.(e);
      finishDrag(e);
    };

    const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
      if (suppressClickRef.current) {
        suppressClickRef.current = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      onClick?.(e);
    };

    return (
      <SwitchPrimitives.Root
        ref={ref}
        checked={currentChecked}
        onCheckedChange={commitChecked}
        disabled={disabled}
        data-liquid-webgl={webglReady ? 'true' : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onClick={handleClick}
        className={cn(
          'peer relative inline-flex h-6 w-11 shrink-0 cursor-pointer touch-none items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input',
          webglReady && 'overflow-visible border-0',
          className,
        )}
        style={webglReady ? { width: SWITCH_WIDTH_PX, height: SWITCH_HEIGHT_PX, ...style } : style}
        {...props}
      >
        <SwitchPrimitives.Thumb
          className={cn(
            'pointer-events-none block h-5 w-5 rounded-full bg-background shadow-lg ring-0 transition-transform duration-200 ease-out will-change-transform data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0',
            webglReady && 'opacity-0',
          )}
        />
        <React.Suspense fallback={null}>
          <LazyLiquidSwitchCanvas
            checked={currentChecked}
            accentColor={accentColor}
            simRef={simRef}
            onReadyChange={setWebglReady}
          />
        </React.Suspense>
      </SwitchPrimitives.Root>
    );
  },
);
LiquidSwitch.displayName = 'LiquidSwitch';

const Switch = React.forwardRef<React.ElementRef<typeof SwitchPrimitives.Root>, SwitchRootProps>(
  (props, ref) => {
    const themeStyle = useOptionalThemeStyle();
    const themeColor = useOptionalThemeColor();
    if (themeStyle?.style === 'liquid') {
      return <LiquidSwitch {...props} primary={themeColor?.primary} ref={ref} />;
    }
    return <ClassicSwitch {...props} ref={ref} />;
  },
);
Switch.displayName = SwitchPrimitives.Root.displayName;

export { Switch };
