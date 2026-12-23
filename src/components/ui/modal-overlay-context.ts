import * as React from 'react';

export interface ModalOverlayContextValue {
  /** 当前子树是否位于 modal 弹层（Dialog / AlertDialog / Sheet）内部 */
  insideModalOverlay: boolean;
  /**
   * 向外层 modal 弹层登记一个已打开的嵌套 Popover，返回幂等注销函数。
   * 存在打开中的嵌套 Popover 时，外层 Dialog 忽略本次外部点击，避免点遮罩误把整个弹窗关掉。
   */
  registerNestedPopover?: () => () => void;
}

const DEFAULT_CONTEXT: ModalOverlayContextValue = {
  insideModalOverlay: false,
};

const ModalOverlayContext = React.createContext<ModalOverlayContextValue>(DEFAULT_CONTEXT);

export const ModalOverlayProvider = ModalOverlayContext.Provider;

export function useModalOverlayContext(): ModalOverlayContextValue {
  return React.useContext(ModalOverlayContext);
}

/** 纯逻辑计数器：追踪同一 modal 弹层内当前已挂载的嵌套 Popover 数量（注销幂等）。 */
export function createNestedPopoverTracker() {
  let count = 0;
  return {
    register(): () => void {
      count += 1;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        count = Math.max(0, count - 1);
      };
    },
    hasOpen(): boolean {
      return count > 0;
    },
  };
}

/**
 * 为 Dialog / AlertDialog / Sheet 维护「当前打开的嵌套 Popover 计数」。
 * 返回稳定的 contextValue 与实时判定函数 hasOpenNestedPopover。
 */
export function useModalOverlayController(isModal: boolean) {
  const trackerRef = React.useRef<ReturnType<typeof createNestedPopoverTracker> | null>(null);
  if (!trackerRef.current) {
    trackerRef.current = createNestedPopoverTracker();
  }

  const registerNestedPopover = React.useCallback(() => trackerRef.current!.register(), []);
  const hasOpenNestedPopover = React.useCallback(() => trackerRef.current!.hasOpen(), []);

  const contextValue = React.useMemo<ModalOverlayContextValue>(
    () => (isModal ? { insideModalOverlay: true, registerNestedPopover } : DEFAULT_CONTEXT),
    [isModal, registerNestedPopover],
  );

  return { contextValue, hasOpenNestedPopover };
}
