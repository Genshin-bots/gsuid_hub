import * as React from 'react';
import * as SliderPrimitive from '@radix-ui/react-slider';

import { cn } from '@/lib/utils';
import { useOptionalThemeColor, useOptionalThemeStyle } from '@/contexts/ThemeContext';
import { hslTripletToHex } from '@/lib/liquidGlass/colorUtils';
import type { SliderSimState } from '@/lib/liquidGlass/LiquidSliderCanvas';

const LazyLiquidSliderCanvas = React.lazy(() => import('@/lib/liquidGlass/LiquidSliderCanvas'));

export interface SliderProps extends React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root> {
  animate?: boolean;
}

const ClassicSlider = React.forwardRef<React.ElementRef<typeof SliderPrimitive.Root>, SliderProps>(
  ({ className, animate = false, ...props }, ref) => (
    <SliderPrimitive.Root
      ref={ref}
      className={cn(
        'relative flex w-full touch-none select-none items-center',
        animate && [
          '[&>span:has([role=slider])]:transition-[left,right,top,bottom] [&>span:has([role=slider])]:duration-350 [&>span:has([role=slider])]:ease-spring',
          '[&>span[style*="absolute"]]:transition-[left,right,top,bottom] [&>span[style*="absolute"]]:duration-350 [&>span[style*="absolute"]]:ease-spring',
        ],
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Track className="relative h-2 w-full grow overflow-hidden rounded-full bg-secondary">
        <SliderPrimitive.Range
          className={cn(
            'absolute h-full bg-primary',
            animate && 'transition-[left,right,top,bottom] duration-350 ease-spring',
          )}
        />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        className={cn(
          'block h-5 w-5 rounded-full border-2 border-primary bg-background ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
          animate && 'transition-[left,right,top,bottom,colors] duration-350 ease-spring',
        )}
      />
    </SliderPrimitive.Root>
  ),
);
ClassicSlider.displayName = 'ClassicSlider';

interface LiquidSliderProps extends SliderProps {
  primary?: string;
}

const LiquidSlider = React.forwardRef<
  React.ElementRef<typeof SliderPrimitive.Root>,
  LiquidSliderProps
>(
  (
    {
      className,
      animate: _animate,
      value,
      defaultValue,
      min = 0,
      max = 100,
      disabled,
      onValueChange,
      onPointerDown,
      primary,
      ...props
    },
    forwardedRef,
  ) => {
    const rootRef = React.useRef<HTMLSpanElement | null>(null);
    const [width, setWidth] = React.useState(0);
    const [webglReady, setWebglReady] = React.useState(false);

    const [uncontrolledVal, setUncontrolledVal] = React.useState<number>(defaultValue?.[0] ?? min);
    const currentVal = value?.[0] ?? uncontrolledVal;
    const fraction = max > min ? Math.max(0, Math.min(1, (currentVal - min) / (max - min))) : 0;

    const simRef = React.useRef<SliderSimState>({
      value: { x: fraction, v: 0 },
      press: { x: 0, v: 0 },
      stretch: 0,
      pressed: false,
    });

    const accentColor = React.useMemo(() => hslTripletToHex(primary), [primary]);

    const setRefs = React.useCallback(
      (node: HTMLSpanElement | null) => {
        rootRef.current = node;
        if (typeof forwardedRef === 'function') forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      },
      [forwardedRef],
    );

    React.useEffect(() => {
      const el = rootRef.current;
      if (!el) return;
      const update = () => setWidth(el.offsetWidth);
      update();
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }, []);

    const handleValueChange = React.useCallback(
      (next: number[]) => {
        if (value === undefined && next[0] !== undefined) {
          setUncontrolledVal(next[0]);
        }
        onValueChange?.(next);
      },
      [value, onValueChange],
    );

    const handlePointerDown: NonNullable<SliderProps['onPointerDown']> = (e) => {
      onPointerDown?.(e);
      if (disabled || e.button !== 0) return;
      simRef.current.pressed = true;
      const release = () => {
        simRef.current.pressed = false;
        window.removeEventListener('pointerup', release);
        window.removeEventListener('pointercancel', release);
      };
      window.addEventListener('pointerup', release, { once: true });
      window.addEventListener('pointercancel', release, { once: true });
    };

    return (
      <SliderPrimitive.Root
        ref={setRefs}
        value={value}
        defaultValue={defaultValue}
        min={min}
        max={max}
        disabled={disabled}
        onValueChange={handleValueChange}
        onPointerDown={handlePointerDown}
        data-liquid-webgl={webglReady ? 'true' : undefined}
        className={cn(
          'relative flex w-full touch-none select-none items-center',
          webglReady &&
            'min-h-[24px] cursor-grab overflow-visible rounded-full active:cursor-grabbing has-[[role=slider]:focus-visible]:ring-2 has-[[role=slider]:focus-visible]:ring-ring has-[[role=slider]:focus-visible]:ring-offset-2',
          disabled && 'cursor-not-allowed opacity-50',
          className,
        )}
        {...props}
      >
        <SliderPrimitive.Track
          className={cn(
            'relative h-2 w-full grow overflow-hidden rounded-full bg-secondary',
            webglReady && 'opacity-0',
          )}
        >
          <SliderPrimitive.Range className="absolute h-full bg-primary" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          className={cn(
            'block h-5 w-5 rounded-full border-2 border-primary bg-background ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
            webglReady && 'opacity-0',
          )}
        />
        {width > 0 && (
          <React.Suspense fallback={null}>
            <LazyLiquidSliderCanvas
              fraction={fraction}
              width={width}
              accentColor={accentColor}
              simRef={simRef}
              onReadyChange={setWebglReady}
            />
          </React.Suspense>
        )}
      </SliderPrimitive.Root>
    );
  },
);
LiquidSlider.displayName = 'LiquidSlider';

const Slider = React.forwardRef<React.ElementRef<typeof SliderPrimitive.Root>, SliderProps>(
  (props, ref) => {
    const themeStyle = useOptionalThemeStyle();
    const themeColor = useOptionalThemeColor();
    const isSingleThumb = (props.value?.length ?? props.defaultValue?.length ?? 1) <= 1;
    if (themeStyle?.style === 'liquid' && isSingleThumb) {
      return <LiquidSlider {...props} primary={themeColor?.primary} ref={ref} />;
    }
    return <ClassicSlider {...props} ref={ref} />;
  },
);
Slider.displayName = SliderPrimitive.Root.displayName;

export { Slider };
