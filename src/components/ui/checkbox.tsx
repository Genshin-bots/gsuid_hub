import * as React from 'react';
import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import { Check } from 'lucide-react';

import { cn } from '@/lib/utils';
import { useOptionalThemeColor, useOptionalThemeStyle } from '@/contexts/ThemeContext';
import { hslTripletToHex } from '@/lib/liquidGlass/colorUtils';

const LazyLiquidCheckboxCanvas = React.lazy(() => import('@/lib/liquidGlass/LiquidCheckboxCanvas'));

type CheckboxRootProps = React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>;

const ClassicCheckbox = React.forwardRef<
  React.ElementRef<typeof CheckboxPrimitive.Root>,
  CheckboxRootProps
>(({ className, ...props }, ref) => (
  <CheckboxPrimitive.Root
    ref={ref}
    className={cn(
      'peer h-4 w-4 shrink-0 rounded-sm border border-primary ring-offset-background data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
      className,
    )}
    {...props}
  >
    <CheckboxPrimitive.Indicator className={cn('flex items-center justify-center text-current')}>
      <Check className="h-4 w-4" />
    </CheckboxPrimitive.Indicator>
  </CheckboxPrimitive.Root>
));
ClassicCheckbox.displayName = 'ClassicCheckbox';

interface LiquidCheckboxProps extends CheckboxRootProps {
  primary?: string;
}

const LiquidCheckbox = React.forwardRef<
  React.ElementRef<typeof CheckboxPrimitive.Root>,
  LiquidCheckboxProps
>(
  (
    {
      className,
      checked,
      defaultChecked,
      onCheckedChange,
      onPointerDown,
      onPointerUp,
      onPointerLeave,
      onPointerCancel,
      disabled,
      primary,
      ...props
    },
    forwardedRef,
  ) => {
    const rootRef = React.useRef<HTMLButtonElement | null>(null);
    const pressedRef = React.useRef(false);
    const [boxSize, setBoxSize] = React.useState(18);
    const [webglReady, setWebglReady] = React.useState(false);
    const [domIndeterminate, setDomIndeterminate] = React.useState(false);
    const [uncontrolledChecked, setUncontrolledChecked] = React.useState<boolean | 'indeterminate'>(
      defaultChecked ?? false,
    );

    const resolvedChecked: boolean | 'indeterminate' =
      checked !== undefined
        ? checked === 'indeterminate' || domIndeterminate
          ? 'indeterminate'
          : Boolean(checked)
        : domIndeterminate
          ? 'indeterminate'
          : uncontrolledChecked;

    const accentColor = React.useMemo(() => hslTripletToHex(primary), [primary]);

    const setRefs = React.useCallback(
      (node: HTMLButtonElement | null) => {
        rootRef.current = node;
        if (typeof forwardedRef === 'function') forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      },
      [forwardedRef],
    );

    React.useEffect(() => {
      const el = rootRef.current;
      if (!el) return;
      const syncSize = () => {
        const w = el.offsetWidth;
        if (w >= 12) setBoxSize(w);
      };
      syncSize();
      const ro = new ResizeObserver(syncSize);
      ro.observe(el);
      return () => ro.disconnect();
    }, []);

    // 兼容部分调用方通过 ref 命令式写入 el.indeterminate = true 的写法
    React.useEffect(() => {
      const el = rootRef.current as (HTMLButtonElement & { indeterminate?: boolean }) | null;
      if (!el) return;
      const next = Boolean(el.indeterminate);
      setDomIndeterminate((prev) => (prev === next ? prev : next));
    }, [checked, uncontrolledChecked]);

    const handleCheckedChange = React.useCallback(
      (next: CheckboxPrimitive.CheckedState) => {
        if (checked === undefined) setUncontrolledChecked(next);
        onCheckedChange?.(next);
      },
      [checked, onCheckedChange],
    );

    return (
      <CheckboxPrimitive.Root
        ref={setRefs}
        checked={checked}
        defaultChecked={defaultChecked}
        onCheckedChange={handleCheckedChange}
        disabled={disabled}
        data-liquid-webgl={webglReady ? 'true' : undefined}
        onPointerDown={(e) => {
          onPointerDown?.(e);
          if (!disabled) pressedRef.current = true;
        }}
        onPointerUp={(e) => {
          onPointerUp?.(e);
          pressedRef.current = false;
        }}
        onPointerLeave={(e) => {
          onPointerLeave?.(e);
          pressedRef.current = false;
        }}
        onPointerCancel={(e) => {
          onPointerCancel?.(e);
          pressedRef.current = false;
        }}
        className={cn(
          'peer relative h-4 w-4 shrink-0 rounded-sm border border-primary ring-offset-background data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
          webglReady &&
            'overflow-visible border-transparent bg-transparent data-[state=checked]:bg-transparent',
          className,
        )}
        {...props}
      >
        <CheckboxPrimitive.Indicator
          className={cn('flex items-center justify-center text-current', webglReady && 'opacity-0')}
        >
          <Check className="h-4 w-4" />
        </CheckboxPrimitive.Indicator>
        <React.Suspense fallback={null}>
          <LazyLiquidCheckboxCanvas
            checked={resolvedChecked}
            boxSize={boxSize}
            accentColor={accentColor}
            pressedRef={pressedRef}
            onReadyChange={setWebglReady}
          />
        </React.Suspense>
      </CheckboxPrimitive.Root>
    );
  },
);
LiquidCheckbox.displayName = 'LiquidCheckbox';

const Checkbox = React.forwardRef<
  React.ElementRef<typeof CheckboxPrimitive.Root>,
  CheckboxRootProps
>((props, ref) => {
  const themeStyle = useOptionalThemeStyle();
  const themeColor = useOptionalThemeColor();
  if (themeStyle?.style === 'liquid') {
    return <LiquidCheckbox {...props} primary={themeColor?.primary} ref={ref} />;
  }
  return <ClassicCheckbox {...props} ref={ref} />;
});
Checkbox.displayName = CheckboxPrimitive.Root.displayName;

export { Checkbox };
