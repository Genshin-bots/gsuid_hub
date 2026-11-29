import { useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { tabToolbarControlClass } from '@/components/ui/TabButtonGroup';

export interface SplitButtonProps {
  /** 主区点击（直达默认动作） */
  onClick: () => void;
  /** 主区内容（图标 + 文案） */
  children: ReactNode;
  /** DropdownMenuContent 的子项（DropdownMenuItem 等） */
  menuContent: ReactNode;
  /** ▾ 按钮的 aria-label / title */
  menuLabel: string;
  align?: 'start' | 'center' | 'end';
  disabled?: boolean;
  className?: string;
}

/**
 * 操作拆分按钮：主色填充壳 = 主区直达 + 细分隔线 + 右侧 ▾ 下拉。
 * 仅 ▾ 是 DropdownMenuTrigger，禁止整钮展开菜单（同 TabButtonGroup.dropdown 规则）。
 * 阴影由 .split-button 的 CSS 提供（对齐相邻主色按钮，见 index.css 2.1b）。
 * 菜单宽度跟随整个拆分壳（不是 ▾ 触发器宽度）：打开时量壳宽，width / minWidth 都用它。
 */
export function SplitButton({
  onClick,
  children,
  menuContent,
  menuLabel,
  align = 'end',
  disabled,
  className,
}: SplitButtonProps) {
  const [open, setOpen] = useState(false);
  const [menuWidth, setMenuWidth] = useState<number>();
  const wrapperRef = useRef<HTMLDivElement>(null);

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setMenuWidth(wrapperRef.current?.getBoundingClientRect().width);
      }}
    >
      <div
        ref={wrapperRef}
        className={cn(
          tabToolbarControlClass,
          'split-button inline-flex shrink-0 items-stretch overflow-hidden rounded-md bg-primary text-primary-foreground',
          className,
        )}
      >
        <button
          type="button"
          disabled={disabled}
          onClick={onClick}
          className={cn(
            'flex items-center gap-1.5 whitespace-nowrap px-4',
            'hover:bg-black/10 dark:hover:bg-white/10',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
            disabled && 'cursor-not-allowed opacity-60',
          )}
        >
          {children}
        </button>
        <span className="my-2 w-px shrink-0 self-stretch bg-primary-foreground/25" aria-hidden />
        <DropdownMenuTrigger asChild disabled={disabled}>
          <button
            type="button"
            disabled={disabled}
            aria-label={menuLabel}
            title={menuLabel}
            className={cn(
              'flex items-center justify-center px-2.5',
              'hover:bg-black/10 dark:hover:bg-white/10',
              'data-[state=open]:bg-black/10 dark:data-[state=open]:bg-white/10',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
              disabled && 'cursor-not-allowed opacity-60',
            )}
          >
            <ChevronDown
              className={cn(
                'h-3.5 w-3.5 opacity-70 transition-transform duration-200',
                open && 'rotate-180',
              )}
            />
          </button>
        </DropdownMenuTrigger>
      </div>
      <DropdownMenuContent
        align={align}
        className="min-w-0"
        style={menuWidth ? { width: menuWidth, minWidth: menuWidth } : undefined}
      >
        {menuContent}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
