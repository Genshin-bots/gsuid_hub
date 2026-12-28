/** 产出物页工具条弹层：搜索与高级筛选两个页签共用。 */
import { useId, useRef, useState, type ReactNode } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';

import { useLanguage } from '@/contexts/LanguageContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LabelWithHelp } from '@/components/ui/label-with-help';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { tabToolbarControlClass, tabToolbarIconButtonClass } from '@/components/ui/TabButtonGroup';
import { cn } from '@/lib/utils';

export interface OutputsSearchPopoverProps {
  keyword: string;
  keywordDraft: string;
  onKeywordDraftChange: (value: string) => void;
  onSearch: () => void;
  onClear: () => void;
  searchBody: boolean;
  onSearchBodyChange: (value: boolean) => void;
  placeholder: string;
  submitLabel: string;
}

export function OutputsSearchPopover({
  keyword,
  keywordDraft,
  onKeywordDraftChange,
  onSearch,
  onClear,
  searchBody,
  onSearchBodyChange,
  placeholder,
  submitLabel,
}: OutputsSearchPopoverProps) {
  const { t } = useLanguage();
  const searchBodyId = useId();
  const [open, setOpen] = useState(false);
  const skipResetOnCloseRef = useRef(false);
  const hasKeyword = keyword.trim().length > 0;

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      skipResetOnCloseRef.current = false;
      setOpen(true);
      return;
    }
    if (!skipResetOnCloseRef.current && keywordDraft !== keyword) {
      onKeywordDraftChange(keyword);
    }
    skipResetOnCloseRef.current = false;
    setOpen(false);
  };

  const submit = () => {
    skipResetOnCloseRef.current = true;
    onSearch();
    setOpen(false);
    window.setTimeout(() => {
      skipResetOnCloseRef.current = false;
    }, 0);
  };

  return (
    <div className="inline-flex min-w-0 shrink-0 items-center">
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            aria-label={t('aiOutputs.search')}
            title={t('aiOutputs.search')}
            className={cn(
              hasKeyword
                ? cn(
                    tabToolbarControlClass,
                    'w-10 max-w-[160px] justify-center gap-2 rounded-r-none border-r-0 px-0 lg:w-auto lg:justify-start lg:px-3',
                  )
                : tabToolbarIconButtonClass,
            )}
          >
            <Search
              className="h-4 w-4 shrink-0"
              style={hasKeyword ? { color: 'hsl(var(--primary))' } : undefined}
            />
            {hasKeyword && (
              <span className="hidden min-w-0 truncate lg:inline" title={keyword}>
                {keyword}
              </span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          sideOffset={8}
          className="w-[min(400px,calc(100vw-1.5rem))] p-3"
        >
          <div className="flex items-center gap-2">
            <Input
              autoFocus
              className="h-9 min-w-0 flex-1"
              placeholder={placeholder}
              value={keywordDraft}
              onChange={(event) => onKeywordDraftChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  submit();
                }
              }}
            />
            <Button type="button" className="h-9 shrink-0" onClick={submit}>
              {submitLabel}
            </Button>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Switch id={searchBodyId} checked={searchBody} onCheckedChange={onSearchBodyChange} />
            <LabelWithHelp
              htmlFor={searchBodyId}
              label={t('aiOutputs.searchBody')}
              description={t('aiOutputs.searchBodyHint')}
              className="cursor-pointer text-sm font-normal"
            />
          </div>
        </PopoverContent>
      </Popover>
      {hasKeyword && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t('aiOutputs.clearSearch')}
          title={t('aiOutputs.clearSearch')}
          className={cn(tabToolbarControlClass, 'w-10 shrink-0 rounded-l-none px-0')}
          onClick={onClear}
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );
}

export interface OutputsFilterPopoverProps {
  activeCount: number;
  onReset: () => void;
  children: ReactNode;
}

export function OutputsFilterPopover({
  activeCount,
  onReset,
  children,
}: OutputsFilterPopoverProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const keepNestedOverlayOpen = (event: {
    target: EventTarget | null;
    preventDefault: () => void;
  }) => {
    if (
      event.target instanceof Element &&
      event.target.closest('[data-radix-popper-content-wrapper]')
    ) {
      event.preventDefault();
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label={
            activeCount > 0 ? `${t('aiOutputs.filters')} (${activeCount})` : t('aiOutputs.filters')
          }
          title={t('aiOutputs.filters')}
          className={cn(tabToolbarIconButtonClass, 'relative shrink-0')}
        >
          <SlidersHorizontal
            className="h-4 w-4"
            style={activeCount > 0 ? { color: 'hsl(var(--primary))' } : undefined}
          />
          {activeCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground ring-2 ring-background">
              {activeCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[min(320px,calc(100vw-1.5rem))] p-3"
        onInteractOutside={keepNestedOverlayOpen}
        onFocusOutside={keepNestedOverlayOpen}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="min-w-0 truncate text-sm font-semibold">{t('aiOutputs.filters')}</div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 shrink-0 px-2"
            disabled={activeCount === 0}
            onClick={onReset}
          >
            {t('aiOutputs.resetFilters')}
          </Button>
        </div>
        <div className="space-y-3">{children}</div>
      </PopoverContent>
    </Popover>
  );
}
