import { useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { tabToolbarControlClass } from '@/components/ui/TabButtonGroup';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export interface SplitButtonProps {
  /** 主区点击（直达默认动作） */
  onClick: () => void;
  /** 主区内容（图标 + 文案） */
  children: ReactNode;
  /** DropdownMenuContent 的子项（DropdownMenuItem 等） */
  menuContent: ReactNode;
  /** ▾ 按钮的 aria-label 与主题 Tooltip 文案 */
  menuLabel: string;
  /** 主区按钮的主题 Tooltip 文案 */
  primaryTooltip?: ReactNode;
  /** 主区按钮的 aria-label（纯图标紧凑态使用） */
  primaryAriaLabel?: string;
  /** 视觉变体：default 为主色填充，outline 为描边次要按钮 */
  variant?: 'default' | 'outline';
  /** 尺寸：default 对齐页面操作栏 h-10，sm 适用于卡片内工具栏 h-9 */
  size?: 'default' | 'sm';
  /** outline 变体下主区是否处于激活高亮态 */
  primaryActive?: boolean;
  /** 下拉菜单宽度是否严格跟随触发器外壳宽度（紧凑图标态建议 false） */
  matchTriggerWidth?: boolean;
  menuClassName?: string;
  primaryClassName?: string;
  align?: 'start' | 'center' | 'end';
  disabled?: boolean;
  className?: string;
}

/**
 * 操作拆分按钮：主区直达 + 细分隔线 + 右侧 ▾ 下拉。
 * 仅 ▾ 是 DropdownMenuTrigger，禁止整钮展开菜单（同 TabButtonGroup.dropdown 规则）。
 * 阴影由 .split-button 的 CSS 提供（对齐相邻主色按钮，见 index.css 2.1b）。
 * 菜单宽度默认跟随整个拆分壳（不是 ▾ 触发器宽度）：打开时量壳宽，width / minWidth 都用它。
 */
export function SplitButton({
  onClick,
  children,
  menuContent,
  menuLabel,
  primaryTooltip,
  primaryAriaLabel,
  variant = 'default',
  size = 'default',
  primaryActive = false,
  matchTriggerWidth = true,
  menuClassName,
  primaryClassName,
  align = 'end',
  disabled,
  className,
}: SplitButtonProps) {
  const [open, setOpen] = useState(false);
  const [menuTooltipOpen, setMenuTooltipOpen] = useState(false);
  const [menuWidth, setMenuWidth] = useState<number>();
  const wrapperRef = useRef<HTMLDivElement>(null);

  const isOutline = variant === 'outline';
  const isSm = size === 'sm';

  const primaryButton = (
    <button
      type="button"
      disabled={disabled}
      aria-label={primaryAriaLabel}
      onClick={onClick}
      className={cn(
        'flex items-center gap-1.5 whitespace-nowrap font-medium transition-colors',
        isSm ? 'px-3 text-xs' : 'px-4',
        isOutline
          ? primaryActive
            ? 'bg-primary text-primary-foreground hover:bg-primary/90'
            : 'hover:bg-accent hover:text-accent-foreground'
          : 'hover:bg-black/10 dark:hover:bg-white/10',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
        disabled && 'cursor-not-allowed opacity-60',
        primaryClassName,
      )}
    >
      {children}
    </button>
  );

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setMenuTooltipOpen(false);
          setMenuWidth(wrapperRef.current?.getBoundingClientRect().width);
        }
      }}
    >
      <div
        ref={wrapperRef}
        className={cn(
          isSm ? 'h-9 text-xs' : tabToolbarControlClass,
          'inline-flex shrink-0 items-stretch overflow-hidden rounded-md',
          isOutline
            ? 'border border-input bg-background text-foreground'
            : 'split-button bg-primary text-primary-foreground',
          className,
        )}
      >
        {primaryTooltip ? (
          <Tooltip>
            <TooltipTrigger asChild>{primaryButton}</TooltipTrigger>
            <TooltipContent side="bottom">{primaryTooltip}</TooltipContent>
          </Tooltip>
        ) : (
          primaryButton
        )}
        <span
          className={cn(
            'w-px shrink-0 self-stretch',
            isOutline ? 'bg-border' : 'my-2 bg-primary-foreground/25',
          )}
          aria-hidden
        />
        <Tooltip
          open={open ? false : menuTooltipOpen}
          onOpenChange={(next) => setMenuTooltipOpen(open ? false : next)}
        >
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild disabled={disabled}>
              <button
                type="button"
                disabled={disabled}
                aria-label={menuLabel}
                className={cn(
                  'flex items-center justify-center transition-colors',
                  isSm ? 'px-2' : 'px-2.5',
                  isOutline
                    ? 'hover:bg-accent hover:text-accent-foreground data-[state=open]:bg-accent data-[state=open]:text-accent-foreground'
                    : 'hover:bg-black/10 dark:hover:bg-white/10 data-[state=open]:bg-black/10 dark:data-[state=open]:bg-white/10',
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
          </TooltipTrigger>
          <TooltipContent side="bottom">{menuLabel}</TooltipContent>
        </Tooltip>
      </div>
      <DropdownMenuContent
        align={align}
        className={cn(matchTriggerWidth ? 'min-w-0' : 'min-w-[10.5rem]', menuClassName)}
        style={
          matchTriggerWidth && menuWidth ? { width: menuWidth, minWidth: menuWidth } : undefined
        }
      >
        {menuContent}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
