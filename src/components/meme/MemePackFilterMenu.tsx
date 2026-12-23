import { useState } from 'react';
import { Check, ChevronDown, Lock, Pencil, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { tabToolbarControlClass } from '@/components/ui/TabButtonGroup';
import { useLanguage } from '@/contexts/LanguageContext';
import type { MemePackSummary } from '@/lib/api';

export interface MemePackFilterMenuProps {
  packs: MemePackSummary[];
  value: string;
  allValue: string;
  onValueChange: (value: string) => void;
  onRename: (pack: MemePackSummary) => void;
  className?: string;
}

/**
 * /ai-meme 表情包筛选下拉：Popover 单选菜单（非 Radix Select），
 * 行内才能放重命名按钮而不触发选中；仓库包只读，显示锁图标。
 */
export function MemePackFilterMenu({
  packs,
  value,
  allValue,
  onValueChange,
  onRename,
  className,
}: MemePackFilterMenuProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);

  const selectedPack = packs.find((p) => p.pack_id === value);
  const selectedLabel =
    value === allValue || !selectedPack ? t('aiMeme.filter.allPersonas') : selectedPack.name;

  const handleSelect = (next: string) => {
    onValueChange(next);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label={t('aiMeme.filter.persona')}
          className={cn(
            tabToolbarControlClass,
            'ui-select-trigger flex w-full min-w-0 items-center justify-between gap-1.5 px-3',
            className,
          )}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <Users className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">{selectedLabel}</span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="bottom"
        sideOffset={4}
        collisionPadding={8}
        className="glass-float searchable-menu-panel w-64 max-w-[calc(100vw-2rem)] overflow-hidden bg-transparent p-0 shadow-none"
      >
        <div className="max-h-80 overflow-y-auto p-1.5 space-y-0.5">
          <button
            type="button"
            onClick={() => handleSelect(allValue)}
            data-active={value === allValue ? 'true' : undefined}
            className={cn(
              'menu-option flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs transition-colors',
              value === allValue
                ? 'bg-accent text-accent-foreground font-medium'
                : 'hover:bg-accent/60',
            )}
          >
            <span className="min-w-0 flex-1 truncate">{t('aiMeme.filter.allPersonas')}</span>
            <Check
              className={cn(
                'h-3.5 w-3.5 shrink-0',
                value === allValue ? 'opacity-100 text-primary' : 'opacity-0',
              )}
            />
          </button>
          {packs.map((pack) => {
            const isSelected = value === pack.pack_id;
            return (
              <div key={pack.pack_id} className="group flex items-center">
                <button
                  type="button"
                  onClick={() => handleSelect(pack.pack_id)}
                  data-active={isSelected ? 'true' : undefined}
                  className={cn(
                    'menu-option flex min-w-0 flex-1 items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs transition-colors',
                    isSelected
                      ? 'bg-accent text-accent-foreground font-medium'
                      : 'hover:bg-accent/60',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{pack.name}</span>
                  <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">
                    {pack.member_count}
                  </span>
                  <Check
                    className={cn(
                      'h-3.5 w-3.5 shrink-0',
                      isSelected ? 'opacity-100 text-primary' : 'opacity-0',
                    )}
                  />
                </button>
                {pack.is_repo_pack ? (
                  <Tooltip openOnClick={false}>
                    <TooltipTrigger asChild>
                      <span className="mx-2 flex shrink-0 text-muted-foreground/60">
                        <Lock className="h-3.5 w-3.5" />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>{t('aiMeme.renamePack.repoLocked')}</TooltipContent>
                  </Tooltip>
                ) : (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label={t('aiMeme.renamePack.action')}
                        className="mx-1 shrink-0 rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                        onClick={(event) => {
                          event.stopPropagation();
                          setOpen(false);
                          onRename(pack);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>{t('aiMeme.renamePack.action')}</TooltipContent>
                  </Tooltip>
                )}
              </div>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
