import { useEffect, useState } from 'react';
import { AlertTriangle, Info, Loader2, RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';

import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TruncatedText } from '@/components/ui/truncated-text';
import { aiOutputsApi, getApiErrorMessage, type AIOutputsIndexStatus } from '@/lib/api';
import { buildSnippetKeys, clampPageNumber } from './constants';

/**
 * 详情 Dialog 里的元数据行：<dl>/<dt>/<dd> 保证语义，font-mono 长 ID 不变形。
 * page-local helper，不进 components/ui：只服务产出物浏览这一块。
 */

export function MetaRow({
  label,
  value,
  mono,
  className,
}: {
  label: string;
  value: string;
  mono?: boolean;
  className?: string;
}) {
  return (
    <div className={`flex items-baseline gap-2 min-w-0 ${className ?? ''}`}>
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className={mono ? 'font-mono min-w-0 flex-1' : 'min-w-0 flex-1'}>
        <TruncatedText text={value} />
      </dd>
    </div>
  );
}

/** 后台全文索引状态徽章：构建中显示进度，失败时提供手动重试入口，就绪后隐藏。 */
export function IndexProgressBadge({
  status,
  kind,
  onStatusChange,
}: {
  status: AIOutputsIndexStatus | null;
  kind: 'artifact' | 'tool_output';
  onStatusChange?: (next: AIOutputsIndexStatus) => void;
}) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [retrying, setRetrying] = useState(false);

  if (status?.indexing) {
    const indexed = kind === 'artifact' ? status.indexed_artifacts : status.indexed_tool_outputs;
    const total = kind === 'artifact' ? status.total_artifacts : status.total_tool_outputs;
    return (
      <Badge
        variant="secondary"
        className="inline-flex max-w-full items-center gap-1.5 whitespace-normal text-xs font-normal"
      >
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
        <span className="truncate">{t('aiOutputs.indexBuilding', { indexed, total })}</span>
      </Badge>
    );
  }

  if (!status?.failed) return null;

  const handleRetry = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      const next = await aiOutputsApi.reconcileIndex();
      onStatusChange?.(next);
    } catch (e) {
      toast.error(getApiErrorMessage(e, t('aiOutputs.indexFailed')));
    } finally {
      setRetrying(false);
    }
  };

  return (
    <Badge
      variant="outline"
      className="inline-flex max-w-full items-center gap-1.5 border-amber-500/50 text-xs font-normal text-amber-600 dark:text-amber-400"
    >
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">{t('aiOutputs.indexFailed')}</span>
      {onStatusChange && isAdmin && (
        <button
          type="button"
          disabled={retrying}
          className="ml-0.5 inline-flex shrink-0 items-center gap-1 rounded px-1 py-0.5 font-medium hover:bg-amber-500/10 disabled:opacity-50"
          onClick={() => void handleRetry()}
        >
          <RefreshCw className={retrying ? 'h-3 w-3 animate-spin' : 'h-3 w-3'} />
          <span>{t('aiOutputs.indexRetry')}</span>
        </button>
      )}
    </Badge>
  );
}

/** 开启「搜正文」但后端因索引未就绪/不可用回退 SQL 元字段检索时的轻量提示。 */
export function SearchDegradedBadge({ show }: { show: boolean }) {
  const { t } = useLanguage();
  if (!show) return null;
  return (
    <Badge
      variant="outline"
      className="inline-flex max-w-full items-center gap-1.5 border-amber-500/40 text-xs font-normal text-amber-600 dark:text-amber-400"
      title={t('aiOutputs.searchBodyFallback')}
    >
      <Info className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">{t('aiOutputs.searchBodyFallback')}</span>
    </Badge>
  );
}

/** 详情弹窗中的全文关键词命中片段区。 */
export function MatchSnippetsBox({ snippets }: { snippets?: string[] }) {
  const { t } = useLanguage();
  if (!snippets || snippets.length === 0) return null;
  const snippetKeys = buildSnippetKeys(snippets);
  return (
    <div className="min-w-0 rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-2">
      <div className="flex items-center gap-1.5 text-xs font-medium text-primary">
        <Search className="h-3.5 w-3.5 shrink-0" />
        <span>{t('aiOutputs.matchSnippetsTitle', { count: snippets.length })}</span>
      </div>
      <div className="space-y-1.5">
        {snippets.map((snippet, idx) => (
          <pre
            key={snippetKeys[idx]}
            className="whitespace-pre-wrap break-words rounded-md border border-border/50 bg-background/80 p-2 font-mono text-xs leading-relaxed [overflow-wrap:anywhere]"
          >
            {snippet}
          </pre>
        ))}
      </div>
    </div>
  );
}

/** 分页条：支持上/下一页与直接跳页（便于万级文档快速定位）。 */
export function OutputsPagination({
  label,
  offset,
  pageSize,
  total,
  paging,
  loading,
  prevLabel,
  nextLabel,
  onOffsetChange,
}: {
  label: string;
  offset: number;
  pageSize: number;
  total: number;
  paging: boolean;
  loading: boolean;
  prevLabel: string;
  nextLabel: string;
  onOffsetChange: (nextOffset: number) => void;
}) {
  const { t } = useLanguage();
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(totalPages, Math.floor(offset / pageSize) + 1);
  const [pageDraft, setPageDraft] = useState(String(currentPage));

  useEffect(() => {
    setPageDraft(String(currentPage));
  }, [currentPage]);

  const canPrev = offset > 0;
  const canNext = paging && offset + pageSize < total;

  const jumpToPage = () => {
    const target = clampPageNumber(pageDraft, totalPages);
    if (target === null) {
      setPageDraft(String(currentPage));
      return;
    }
    const nextOffset = (target - 1) * pageSize;
    if (nextOffset !== offset) onOffsetChange(nextOffset);
    else setPageDraft(String(currentPage));
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs text-muted-foreground tabular-nums">{label}</span>
      <div className="flex flex-wrap items-center gap-2">
        {paging && totalPages > 1 && (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Input
              inputMode="numeric"
              aria-label={t('aiOutputs.pagination.jumpAria')}
              className="h-9 w-16 px-2 text-center font-mono text-xs tabular-nums"
              value={pageDraft}
              disabled={loading}
              onChange={(e) => setPageDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') jumpToPage();
              }}
              onBlur={() => {
                if (pageDraft.trim() !== String(currentPage)) jumpToPage();
                else setPageDraft(String(currentPage));
              }}
            />
            <span className="whitespace-nowrap tabular-nums">/ {totalPages}</span>
          </div>
        )}
        <Button
          variant="outline"
          className="h-9"
          disabled={!canPrev || loading}
          onClick={() => onOffsetChange(Math.max(0, offset - pageSize))}
        >
          {prevLabel}
        </Button>
        <Button
          variant="outline"
          className="h-9"
          disabled={!canNext || loading}
          onClick={() => onOffsetChange(offset + pageSize)}
        >
          {nextLabel}
        </Button>
      </div>
    </div>
  );
}
