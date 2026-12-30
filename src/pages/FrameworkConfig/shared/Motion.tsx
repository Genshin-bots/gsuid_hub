import * as React from 'react';
import { cn } from '@/lib/utils';

// 注意：不读 prefers-reduced-motion。部分内嵌/定制 Chromium 会误报 reduce，
// 导致展开引导全部消失；这里的位移很小，不属于前庭敏感型动画。

export interface SmoothCollapseProps {
  open: boolean;
  children: React.ReactNode;
  /** 收起动画结束后卸载子树（保留「关闭即不挂载」的旧语义） */
  unmountOnExit?: boolean;
  /** 仅展开时生效的延迟，用于与上方区块错开节奏、形成逐层展开的引导感 */
  enterDelayMs?: number;
  className?: string;
  innerClassName?: string;
}

const ENTER_MS = 460;
const EXIT_MS = 260;
const ENTER_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const EXIT_EASE = 'cubic-bezier(0.4, 0, 0.2, 1)';

/**
 * 高度自适应的展开/收起容器（grid-template-rows 0fr ↔ 1fr）。
 * 展开时内容同时自上而下滑入、淡入，形成「向下弹出」的引导；收起更快更干脆。
 * 展开动画结束后才放开 overflow，避免裁掉输入框 focus ring 与阴影。
 */
export function SmoothCollapse({
  open,
  children,
  unmountOnExit = false,
  enterDelayMs = 0,
  className,
  innerClassName,
}: SmoothCollapseProps) {
  const [prevOpen, setPrevOpen] = React.useState(open);
  const [settled, setSettled] = React.useState(true);

  if (prevOpen !== open) {
    setPrevOpen(open);
    setSettled(false);
  }

  const shouldRender = !unmountOnExit || open || !settled;
  const ms = open ? ENTER_MS : EXIT_MS;
  const ease = open ? ENTER_EASE : EXIT_EASE;
  const delay = open ? enterDelayMs : 0;
  const timing = `${ms}ms ${ease} ${delay}ms`;

  return (
    <div
      className={cn(
        'grid',
        open ? 'visible grid-rows-[1fr] opacity-100' : 'invisible grid-rows-[0fr] opacity-0',
        className,
      )}
      style={{
        transition: `grid-template-rows ${timing}, opacity ${timing}, visibility ${timing}`,
      }}
      aria-hidden={!open}
      onTransitionEnd={(e) => {
        if (e.target === e.currentTarget && e.propertyName === 'grid-template-rows') {
          setSettled(true);
        }
      }}
    >
      <div className={cn('min-h-0', open && settled ? 'overflow-visible' : 'overflow-hidden')}>
        {shouldRender && (
          <div
            className={innerClassName}
            style={{
              transform: open ? 'none' : 'translateY(-16px)',
              transition: `transform ${timing}`,
            }}
          >
            {children}
          </div>
        )}
      </div>
    </div>
  );
}

const FLIP_ATTR = 'data-flip-id';
const FLIP_SELECTOR = `:scope > [${FLIP_ATTR}]`;

type RectSnapshot = Map<string, DOMRect> | null;

interface FlipListProps {
  /** 顺序签名：只有它变化时才测量并播放位移动画，普通重渲染零开销 */
  orderKey: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * FLIP 重排动画列表：直接子元素需带 `data-flip-id`。
 * 用 getSnapshotBeforeUpdate 在 DOM 变更前取位置，这是 React 唯一的提交前测量入口。
 */
export class FlipList extends React.Component<FlipListProps> {
  private rootRef = React.createRef<HTMLDivElement>();

  getSnapshotBeforeUpdate(prevProps: FlipListProps): RectSnapshot {
    const root = this.rootRef.current;
    if (!root || prevProps.orderKey === this.props.orderKey) {
      return null;
    }
    const rects = new Map<string, DOMRect>();
    root.querySelectorAll<HTMLElement>(FLIP_SELECTOR).forEach((el) => {
      const id = el.getAttribute(FLIP_ATTR);
      if (id) rects.set(id, el.getBoundingClientRect());
    });
    return rects;
  }

  componentDidUpdate(_prevProps: FlipListProps, _prevState: unknown, snapshot: RectSnapshot) {
    const root = this.rootRef.current;
    if (!root || !snapshot) return;
    root.querySelectorAll<HTMLElement>(FLIP_SELECTOR).forEach((el) => {
      if (typeof el.animate !== 'function') return;
      const id = el.getAttribute(FLIP_ATTR);
      const prev = id ? snapshot.get(id) : undefined;
      if (!prev) {
        el.animate(
          [
            { opacity: 0, transform: 'translateY(-6px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 240, easing: 'ease-out' },
        );
        return;
      }
      const dy = prev.top - el.getBoundingClientRect().top;
      if (Math.abs(dy) < 1) return;
      el.animate(
        [
          { transform: `translateY(${dy}px)`, opacity: 1 },
          { opacity: 0.55, offset: 0.5 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    });
  }

  render() {
    return (
      <div ref={this.rootRef} className={this.props.className}>
        {this.props.children}
      </div>
    );
  }
}
