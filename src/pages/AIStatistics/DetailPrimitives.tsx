import { Children } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

export const DETAIL_TH =
  'py-2 px-3 text-left text-[11px] font-medium text-muted-foreground whitespace-nowrap';
export const DETAIL_TH_NUM =
  'py-2 px-3 text-right text-[11px] font-medium text-muted-foreground whitespace-nowrap';
export const DETAIL_TD = 'py-2 px-3 text-[13px] whitespace-nowrap';
export const DETAIL_TD_NUM = 'py-2 px-3 text-right text-[13px] tabular-nums whitespace-nowrap';

export interface DetailDialogShellProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  icon: LucideIcon;
  scopeBadge?: string;
  headerExtra?: React.ReactNode;
  toolbar?: React.ReactNode;
  maxWidthClass?: string;
  children: React.ReactNode;
}

/**
 * 统计详情弹窗统一骨架：DialogContent 本身已是 glass-card，内部一律扁平排版，
 * 用细线与留白分层，绝不套第二层卡片/毛玻璃壳。
 */
export function DetailDialogShell({
  open,
  onOpenChange,
  title,
  description,
  icon: Icon,
  scopeBadge,
  headerExtra,
  toolbar,
  maxWidthClass = 'max-w-6xl 2xl:max-w-[1440px]',
  children,
}: DetailDialogShellProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn('flex max-h-[88vh] w-[96vw] flex-col gap-0 p-0', maxWidthClass)}>
        <DialogHeader className="shrink-0 space-y-0 border-b border-border/40 px-5 pb-3.5 pt-4 pr-12 sm:px-6 sm:pt-5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <DialogTitle className="flex min-w-0 items-center gap-2 text-base font-semibold leading-tight sm:text-lg">
              <Icon className="h-5 w-5 shrink-0 text-primary" />
              <span className="truncate">{title}</span>
            </DialogTitle>
            {scopeBadge ? (
              <span className="inline-flex shrink-0 items-center rounded-md bg-muted/60 px-2 py-0.5 text-xs font-normal tabular-nums text-muted-foreground">
                {scopeBadge}
              </span>
            ) : null}
            {headerExtra ? (
              <div className="ml-auto flex shrink-0 items-center gap-2">{headerExtra}</div>
            ) : null}
          </div>
          <DialogDescription className="sr-only">{description}</DialogDescription>
          {toolbar ? <div className="pt-3">{toolbar}</div> : null}
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
          <div className="space-y-5">{children}</div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export interface DetailKpiItem {
  label: string;
  value: string;
  sub?: string;
  accentClass?: string;
}

/** 弹窗顶部的扁平指标条：细竖线分隔，不叠卡片边框。 */
export function DetailKpiStrip({
  items,
  className,
}: {
  items: DetailKpiItem[];
  className?: string;
}) {
  const colsClass =
    items.length <= 2
      ? 'sm:grid-cols-2'
      : items.length === 3
        ? 'sm:grid-cols-3'
        : items.length === 5
          ? 'sm:grid-cols-5'
          : 'sm:grid-cols-4';
  return (
    <div
      className={cn(
        'grid grid-cols-2 gap-y-3 border-b border-border/40 pb-4 sm:divide-x sm:divide-border/40',
        colsClass,
        className,
      )}
    >
      {items.map((item, idx) => (
        <div key={item.label} className={cn('min-w-0 pr-3', idx > 0 && 'sm:pl-4')}>
          <p className="truncate text-[11px] text-muted-foreground" title={item.label}>
            {item.label}
          </p>
          <p
            className={cn(
              'mt-1 truncate text-xl font-bold leading-none tabular-nums tracking-tight sm:text-2xl',
              item.accentClass,
            )}
            title={item.value}
          >
            {item.value}
          </p>
          {item.sub ? (
            <p
              className="mt-1 truncate text-[11px] tabular-nums text-muted-foreground"
              title={item.sub}
            >
              {item.sub}
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** 弹窗内扁平分区：只用图标标题 + 右侧附加信息，不包外框。 */
export function DetailSection({
  title,
  icon: Icon,
  extra,
  className,
  children,
}: {
  title: string;
  icon?: LucideIcon;
  extra?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn('space-y-2.5', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-foreground">
          {Icon ? <Icon className="h-4 w-4 shrink-0 text-muted-foreground" /> : null}
          <span className="truncate">{title}</span>
        </h3>
        {extra ? <div className="shrink-0">{extra}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** 弹窗内扁平表格：上下细线 + 轻量表头底色，不套圆角玻璃卡片。 */
export function DetailTable({
  head,
  footer,
  emptyLabel,
  maxHeightClass,
  children,
}: {
  head: React.ReactNode;
  footer?: React.ReactNode;
  emptyLabel: string;
  maxHeightClass?: string;
  children: React.ReactNode;
}) {
  const isEmpty = Children.count(children) === 0;
  return (
    <div
      className={cn(
        'overflow-x-auto border-y border-border/40',
        maxHeightClass && `overflow-y-auto ${maxHeightClass}`,
      )}
    >
      <table className="w-full text-sm">
        <thead className="bg-muted/25">
          <tr className="border-b border-border/40">{head}</tr>
        </thead>
        <tbody className="divide-y divide-border/25">
          {isEmpty ? (
            <tr>
              <td colSpan={16} className={cn(DETAIL_TD, 'py-6 text-center text-muted-foreground')}>
                {emptyLabel}
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
        {footer && !isEmpty ? (
          <tfoot className="border-t border-border/50 bg-muted/20 font-medium">{footer}</tfoot>
        ) : null}
      </table>
    </div>
  );
}

export function DetailEmpty({ label, height = 180 }: { label: string; height?: number }) {
  return (
    <div
      className="flex items-center justify-center text-sm text-muted-foreground"
      style={{ height }}
    >
      {label}
    </div>
  );
}

export function DetailSplitBar({
  segments,
}: {
  segments: { label: string; value: number; color: string }[];
}) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  if (total <= 0) {
    return <div className="h-2.5 w-full rounded-full bg-muted/50" />;
  }
  const visible = segments.filter((s) => s.value > 0);
  return (
    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted/50">
      {visible.map((seg, idx) => (
        <div
          key={seg.label}
          className={cn(
            'h-full',
            idx === 0 && 'rounded-l-full',
            idx === visible.length - 1 && 'rounded-r-full',
          )}
          style={{ width: `${(seg.value / total) * 100}%`, backgroundColor: seg.color }}
        />
      ))}
    </div>
  );
}
