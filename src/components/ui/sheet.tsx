import * as SheetPrimitive from '@radix-ui/react-dialog';
import { cva, type VariantProps } from 'class-variance-authority';
import { X } from 'lucide-react';
import * as React from 'react';

import {
  ModalOverlayProvider,
  useModalOverlayController,
} from '@/components/ui/modal-overlay-context';
import { useOverlayEnterCallback } from '@/components/ui/overlay-enter';
import { cn } from '@/lib/utils';

const SheetModalContext = React.createContext(true);

const Sheet = ({
  modal = true,
  children,
  ...props
}: React.ComponentPropsWithoutRef<typeof SheetPrimitive.Root>) => (
  <SheetModalContext.Provider value={modal}>
    <SheetPrimitive.Root modal={modal} {...props}>
      {children}
    </SheetPrimitive.Root>
  </SheetModalContext.Provider>
);

const SheetTrigger = SheetPrimitive.Trigger;

const SheetClose = SheetPrimitive.Close;

const SheetPortal = SheetPrimitive.Portal;

const SheetOverlay = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Overlay> & {
    overlayClassName?: string;
  }
>(({ className, overlayClassName, ...props }, ref) => {
  const markEnter = useOverlayEnterCallback();
  const mergedRef = React.useCallback(
    (node: React.ElementRef<typeof SheetPrimitive.Overlay> | null) => {
      markEnter(node);
      if (typeof ref === 'function') ref(node);
      else if (ref) ref.current = node;
    },
    [markEnter, ref],
  );
  return (
    <SheetPrimitive.Overlay
      className={cn(
        'fixed inset-0 z-50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
        overlayClassName || 'bg-white/40 dark:bg-black/50',
        className,
      )}
      {...props}
      ref={mergedRef}
      data-dialog-overlay=""
      data-deferred-enter=""
    />
  );
});
SheetOverlay.displayName = SheetPrimitive.Overlay.displayName;

const sheetVariants = cva(
  'fixed z-50 gap-4 bg-background p-6 shadow-lg transition ease-in-out data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:duration-300 data-[state=open]:duration-500',
  {
    variants: {
      side: {
        top: 'inset-x-0 top-0 border-b data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top',
        bottom:
          'inset-x-0 bottom-0 border-t data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom',
        left: 'inset-y-0 left-0 h-full w-3/4 border-r data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:max-w-sm',
        right:
          'inset-y-0 right-0 h-full w-3/4  border-l data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:max-w-sm',
      },
    },
    defaultVariants: {
      side: 'right',
    },
  },
);

interface SheetContentProps
  extends React.ComponentPropsWithoutRef<typeof SheetPrimitive.Content>,
    VariantProps<typeof sheetVariants> {
  overlayClassName?: string;
}

const SheetContent = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Content>,
  SheetContentProps
>(
  (
    {
      side = 'right',
      className,
      overlayClassName,
      children,
      onPointerDownOutside,
      onInteractOutside,
      ...props
    },
    ref,
  ) => {
    const markEnter = useOverlayEnterCallback();
    const isModal = React.useContext(SheetModalContext);
    const { contextValue, hasOpenNestedPopover } = useModalOverlayController(isModal);
    const mergedRef = React.useCallback(
      (node: React.ElementRef<typeof SheetPrimitive.Content> | null) => {
        markEnter(node);
        if (typeof ref === 'function') ref(node);
        else if (ref) ref.current = node;
      },
      [markEnter, ref],
    );
    return (
      <SheetPortal>
        <SheetOverlay overlayClassName={overlayClassName} />
        <SheetPrimitive.Content
          ref={mergedRef}
          className={cn(sheetVariants({ side }), className)}
          onPointerDownOutside={(event) => {
            if (hasOpenNestedPopover()) {
              event.preventDefault();
              return;
            }
            onPointerDownOutside?.(event);
          }}
          onInteractOutside={(event) => {
            if (hasOpenNestedPopover()) {
              event.preventDefault();
              return;
            }
            onInteractOutside?.(event);
          }}
          {...props}
          data-deferred-enter=""
        >
          <ModalOverlayProvider value={contextValue}>{children}</ModalOverlayProvider>
          <SheetPrimitive.Close className="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity data-[state=open]:bg-secondary hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none">
            <X className="h-4 w-4" />
            <span className="sr-only">Close</span>
          </SheetPrimitive.Close>
        </SheetPrimitive.Content>
      </SheetPortal>
    );
  },
);
SheetContent.displayName = SheetPrimitive.Content.displayName;

const SheetHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex flex-col space-y-2 text-center sm:text-left', className)} {...props} />
);
SheetHeader.displayName = 'SheetHeader';

const SheetFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn('flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2', className)}
    {...props}
  />
);
SheetFooter.displayName = 'SheetFooter';

const SheetTitle = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Title>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Title
    ref={ref}
    className={cn('text-lg font-semibold text-foreground', className)}
    {...props}
  />
));
SheetTitle.displayName = SheetPrimitive.Title.displayName;

const SheetDescription = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Description>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Description
    ref={ref}
    className={cn('text-sm text-muted-foreground', className)}
    {...props}
  />
));
SheetDescription.displayName = SheetPrimitive.Description.displayName;

export {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetOverlay,
  SheetPortal,
  SheetTitle,
  SheetTrigger,
};
