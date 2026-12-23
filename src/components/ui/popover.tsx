import * as React from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';

import { useModalOverlayContext } from '@/components/ui/modal-overlay-context';
import { cn } from '@/lib/utils';

const Popover = PopoverPrimitive.Root;

const PopoverTrigger = PopoverPrimitive.Trigger;

const PopoverAnchor = PopoverPrimitive.Anchor;

/** 仅在 PopoverContent 挂载期间向外层 modal 弹层登记计数，防止点外层遮罩误关 Dialog。 */
function NestedPopoverRegistration() {
  const { registerNestedPopover } = useModalOverlayContext();
  React.useEffect(() => registerNestedPopover?.(), [registerNestedPopover]);
  return null;
}

const PopoverContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(
  (
    {
      className,
      align = 'center',
      sideOffset = 4,
      collisionPadding = 8,
      onWheel,
      onTouchMove,
      children,
      ...props
    },
    ref,
  ) => {
    const { insideModalOverlay } = useModalOverlayContext();
    return (
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          ref={ref}
          align={align}
          sideOffset={sideOffset}
          collisionPadding={collisionPadding}
          className={cn(
            // 显式 pointer-events-auto：防止 body 被 modal Dialog 置为 pointer-events: none 时继承失效；
            // 关闭退场期间立即放行指针事件，不挡住用户紧接着点下方字段。
            'pointer-events-auto data-[state=closed]:pointer-events-none z-50 w-72 rounded-md border bg-popover p-4 text-popover-foreground shadow-md outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2',
            // 嵌套在 Dialog/Sheet (z-50) 内时抬到 z-55（仍低于 Tooltip 的 z-60）
            insideModalOverlay && 'z-[55]',
            className,
          )}
          onWheel={(event) => {
            // 阻止滚轮冒泡到外层 Dialog 的 react-remove-scroll 监听，避免弹窗内列表滚不动
            if (insideModalOverlay) event.stopPropagation();
            onWheel?.(event);
          }}
          onTouchMove={(event) => {
            if (insideModalOverlay) event.stopPropagation();
            onTouchMove?.(event);
          }}
          {...props}
        >
          {insideModalOverlay && <NestedPopoverRegistration />}
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    );
  },
);
PopoverContent.displayName = PopoverPrimitive.Content.displayName;

export { Popover, PopoverTrigger, PopoverContent, PopoverAnchor };
