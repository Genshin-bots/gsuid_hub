/**
 * 生成时间区间筛选器（AI 产出物 & 工具落盘共用）。
 * 复用 Calendar(mode="range") + Popover，高度严格对齐 tabToolbarControlClass。
 */
import { useState } from 'react';
import { CalendarDays, X } from 'lucide-react';
import type { DateRange } from 'react-day-picker';

import { useLanguage } from '@/contexts/LanguageContext';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { tabToolbarControlClass } from '@/components/ui/TabButtonGroup';
import { cn } from '@/lib/utils';
import {
  computeDatePresetRange,
  formatDateRangeLabel,
  formatYmd,
  parseYmd,
  resolveDateRangeSelect,
  type DateRangePreset,
} from './constants';

export interface DateRangePickerProps {
  from: string;
  to: string;
  onChange: (next: { from: string; to: string }) => void;
  className?: string;
}

export function DateRangePicker({ from, to, onChange, className }: DateRangePickerProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>(undefined);

  const committed: DateRange | undefined =
    from || to
      ? {
          from: parseYmd(from),
          to: parseYmd(to),
        }
      : undefined;

  const selected = open ? draft : committed;
  const hasValue = Boolean(from || to);
  const label = formatDateRangeLabel(from, to, t('aiOutputs.dateRange.placeholder'));

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setDraft(committed);
      setOpen(true);
      return;
    }
    if (draft?.from && !draft.to) {
      const ymd = formatYmd(draft.from);
      if (ymd !== from || ymd !== to) onChange({ from: ymd, to: ymd });
    }
    setOpen(false);
  };

  const applyPreset = (preset: DateRangePreset) => {
    setDraft(undefined);
    onChange(computeDatePresetRange(preset));
    setOpen(false);
  };

  const clearRange = () => {
    setDraft(undefined);
    onChange({ from: '', to: '' });
  };

  return (
    <div className={cn('inline-flex min-w-0 items-center', className)}>
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className={cn(
              tabToolbarControlClass,
              'min-w-0 justify-start gap-2 font-normal',
              hasValue
                ? 'w-10 max-w-[190px] justify-center rounded-r-none border-r-0 px-0 lg:w-auto lg:justify-start lg:px-3'
                : 'w-10 justify-center px-0 text-muted-foreground xl:w-auto xl:justify-start xl:px-3',
            )}
            title={
              hasValue ? `${from || '…'} → ${to || '…'}` : t('aiOutputs.dateRange.placeholder')
            }
          >
            <CalendarDays
              className="h-4 w-4 shrink-0"
              style={hasValue ? { color: 'hsl(var(--primary))' } : undefined}
            />
            <span
              className={cn(
                'truncate tabular-nums',
                hasValue ? 'hidden max-w-[140px] lg:inline' : 'hidden xl:inline',
              )}
            >
              {label}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-3 z-[60]" align="start" side="bottom" sideOffset={8}>
          <div className="mb-2 flex flex-wrap items-center gap-1.5 border-b border-border/50 pb-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => applyPreset('today')}
            >
              {t('aiOutputs.dateRange.today')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => applyPreset('7d')}
            >
              {t('aiOutputs.dateRange.last7d')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => applyPreset('30d')}
            >
              {t('aiOutputs.dateRange.last30d')}
            </Button>
            {hasValue && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="ml-auto h-7 px-2 text-xs text-muted-foreground"
                onClick={() => {
                  clearRange();
                  setOpen(false);
                }}
              >
                {t('aiOutputs.dateRange.clear')}
              </Button>
            )}
          </div>
          <Calendar
            mode="range"
            selected={selected}
            defaultMonth={selected?.from}
            onSelect={(range, selectedDay) => {
              const next = resolveDateRangeSelect(draft, range, selectedDay);
              setDraft(next.draft);
              if (next.committed) {
                onChange(next.committed);
                setOpen(false);
              }
            }}
          />
        </PopoverContent>
      </Popover>
      {hasValue && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t('aiOutputs.dateRange.clear')}
          className={cn(tabToolbarControlClass, 'w-10 shrink-0 rounded-l-none px-0')}
          onClick={clearRange}
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );
}
