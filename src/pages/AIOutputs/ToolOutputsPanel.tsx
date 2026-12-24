/**
 * 工具落盘面板 —— 合并页的「工具落盘」页签（原 /ai-tool-outputs）
 *
 * 后端：tool_outputs_api.py（`/api/ai/tool-outputs*`）
 * 与产出物面板的 res_* 不同：本面板管 FileOS 工具全文落盘（to_ / sa_ 等）。
 *
 * 页面壳（标题 / 页签 / 常驻筛选行）由 AIOutputsPage 负责，本文件只出内容：
 * - ToolOutputsFilters：受控筛选行，挂到合并页 PinnedPage 的 toolbar
 * - ToolOutputsPanel：列表卡片 + 详情 Dialog
 *
 * 筛选 / 翻页状态提升到合并页，列表加载留在本组件内；
 * 回车 / 查询 / 刷新由合并页递增 refreshKey 触发，不跨组件传函数引用。
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Check, Copy, Download, Eye, FileText, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { useLanguage } from '@/contexts/LanguageContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { tabToolbarControlClass } from '@/components/ui/TabButtonGroup';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { TruncatedText } from '@/components/ui/truncated-text';
import {
  aiToolOutputsApi,
  getApiErrorMessage,
  type AIOutputsIndexStatus,
  type AIToolOutputDetail,
  type AIToolOutputItem,
} from '@/lib/api';
import { cn, copyTextToClipboard, formatBytes } from '@/lib/utils';
import { formatCompactTimestamp, TOOL_ALL } from './constants';
import { DateRangePicker } from './DateRangePicker';
import {
  detailAsideClass,
  detailBodyClass,
  detailDialogClass,
  detailHeaderClass,
  detailMainClass,
  detailSectionTitleClass,
} from './detailLayout';
import {
  IndexProgressBadge,
  MatchSnippetsBox,
  MetaRow,
  OutputsPagination,
  SearchDegradedBadge,
} from './shared';
import { useOutputsIndexPolling } from './useOutputsIndexPolling';

const PAGE_SIZE = 50;

export interface ToolOutputsPanelProps {
  /** 已提交的查询词（回车 / 点「查询」才写入） */
  keyword: string;
  keywordDraft: string;
  onKeywordDraftChange: (value: string) => void;
  onSearch: () => void;
  /** true = 同步检索落盘正文全文（FTS5） */
  searchBody: boolean;
  onSearchBodyChange: (value: boolean) => void;
  createdFrom: string;
  createdTo: string;
  onCreatedRangeChange: (range: { from: string; to: string }) => void;
  toolName: string;
  onToolNameChange: (value: string) => void;
  toolNames: string[];
  includeExpired: boolean;
  onIncludeExpiredChange: (value: boolean) => void;
  offset: number;
  onOffsetChange: (value: number) => void;
  refreshKey: number;
  onRefresh: () => void;
}

/** 常驻筛选行。控件高度对齐 TabButtonGroup 外壳（tabToolbarControlClass）。 */
export function ToolOutputsFilters(props: ToolOutputsPanelProps) {
  const { t } = useLanguage();
  const expiredSwitchId = useId();
  const {
    keywordDraft,
    onKeywordDraftChange,
    onSearch,
    searchBody,
    onSearchBodyChange,
    createdFrom,
    createdTo,
    onCreatedRangeChange,
    toolName,
    onToolNameChange,
    toolNames,
    includeExpired,
    onIncludeExpiredChange,
  } = props;

  return (
    <div className="grid w-full min-w-0 grid-cols-2 items-center gap-2 md:flex md:flex-wrap md:items-center">
      <Input
        className={cn(tabToolbarControlClass, 'col-span-2 min-w-0 md:min-w-[220px] md:flex-1')}
        placeholder={
          searchBody
            ? t('aiToolOutputs.toolbar.keywordBodyPlaceholder')
            : t('aiToolOutputs.toolbar.keywordPlaceholder')
        }
        value={keywordDraft}
        onChange={(e) => onKeywordDraftChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onSearch();
        }}
      />
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant={searchBody ? 'default' : 'outline'}
            className={cn(
              tabToolbarControlClass,
              'order-3 w-full gap-1.5 md:order-none md:w-auto md:shrink-0',
            )}
            onClick={() => onSearchBodyChange(!searchBody)}
          >
            <FileText className="h-4 w-4 shrink-0" />
            <span className="truncate">{t('aiOutputs.searchBody')}</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t('aiOutputs.searchBodyHint')}</TooltipContent>
      </Tooltip>
      <DateRangePicker
        from={createdFrom}
        to={createdTo}
        onChange={onCreatedRangeChange}
        className="order-1 min-w-0 w-full md:order-none md:w-[196px] md:flex-none"
      />
      <Select value={toolName} onValueChange={onToolNameChange}>
        <SelectTrigger
          className={cn(
            tabToolbarControlClass,
            'order-2 min-w-0 w-full md:order-none md:w-[170px] md:flex-none',
          )}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={TOOL_ALL}>{t('aiToolOutputs.toolbar.toolAll')}</SelectItem>
          {toolNames.map((n) => (
            <SelectItem key={n} value={n}>
              {n}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        type="button"
        className={cn(
          tabToolbarControlClass,
          'order-5 col-span-2 w-full md:order-none md:w-auto md:shrink-0',
        )}
        onClick={onSearch}
      >
        {t('aiToolOutputs.toolbar.search')}
      </Button>
      <div className="order-4 flex h-10 items-center justify-center gap-2 md:order-none md:h-auto md:shrink-0 md:justify-start md:pl-1">
        <Switch
          id={expiredSwitchId}
          checked={includeExpired}
          onCheckedChange={onIncludeExpiredChange}
        />
        <Label htmlFor={expiredSwitchId} className="whitespace-nowrap cursor-pointer">
          {t('aiToolOutputs.toolbar.includeExpired')}
        </Label>
      </div>
    </div>
  );
}

export function ToolOutputsPanel(props: ToolOutputsPanelProps) {
  const { t } = useLanguage();
  const {
    keyword,
    searchBody,
    createdFrom,
    createdTo,
    toolName,
    includeExpired,
    offset,
    refreshKey,
    onOffsetChange,
  } = props;
  const [items, setItems] = useState<AIToolOutputItem[]>([]);
  const [total, setTotal] = useState(0);
  const [indexStatus, setIndexStatus] = useState<AIOutputsIndexStatus | null>(null);
  const [searchEngine, setSearchEngine] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AIToolOutputDetail | null>(null);
  const [payloadCopied, setPayloadCopied] = useState(false);
  const payloadCopyTimerRef = useRef<number | null>(null);
  const loadReqIdRef = useRef(0);
  const detailReqIdRef = useRef(0);

  const effectiveSearchBody = Boolean(keyword.trim() && searchBody);

  const load = useCallback(async () => {
    const reqId = ++loadReqIdRef.current;
    setLoading(true);
    try {
      const res = await aiToolOutputsApi.list({
        keyword: keyword.trim() || undefined,
        search_body: effectiveSearchBody || undefined,
        created_from: createdFrom || undefined,
        created_to: createdTo || undefined,
        tool_name: toolName === TOOL_ALL ? undefined : toolName,
        include_expired: includeExpired,
        limit: PAGE_SIZE,
        offset,
      });
      if (reqId !== loadReqIdRef.current) return;
      setIndexStatus(res.index_status ?? null);
      setSearchEngine(res.search_engine ?? null);
      setItems(res.items ?? []);
      setTotal(res.total ?? 0);
      setSelected(new Set());
    } catch (e) {
      if (reqId !== loadReqIdRef.current) return;
      toast.error(getApiErrorMessage(e, t('aiToolOutputs.messages.loadFail')));
      setItems([]);
      setTotal(0);
      setSearchEngine(null);
    } finally {
      if (reqId === loadReqIdRef.current) {
        setLoading(false);
      }
    }
  }, [keyword, effectiveSearchBody, createdFrom, createdTo, toolName, includeExpired, offset, t]);

  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    void loadRef.current();
  }, [
    keyword,
    effectiveSearchBody,
    createdFrom,
    createdTo,
    toolName,
    includeExpired,
    offset,
    refreshKey,
  ]);

  useOutputsIndexPolling(indexStatus, setIndexStatus, () => void loadRef.current());

  useEffect(() => {
    if (!openId) {
      detailReqIdRef.current += 1;
      if (payloadCopyTimerRef.current) {
        window.clearTimeout(payloadCopyTimerRef.current);
        payloadCopyTimerRef.current = null;
        setPayloadCopied(false);
      }
    }
    return () => {
      if (payloadCopyTimerRef.current) {
        window.clearTimeout(payloadCopyTimerRef.current);
      }
    };
  }, [openId]);

  const openDetail = async (id: string) => {
    const reqId = ++detailReqIdRef.current;
    setOpenId(id);
    setDetail(null);
    try {
      const data = await aiToolOutputsApi.getDetail(id, 12000, keyword.trim() || undefined);
      if (reqId !== detailReqIdRef.current) return;
      setDetail(data);
    } catch (e) {
      if (reqId !== detailReqIdRef.current) return;
      toast.error(getApiErrorMessage(e, t('aiToolOutputs.messages.loadFail')));
    }
  };

  const removeOne = async (id: string) => {
    if (!window.confirm(t('aiToolOutputs.confirmDelete', { id }))) return;
    try {
      await aiToolOutputsApi.delete(id);
      toast.success(t('aiToolOutputs.messages.deleted'));
      if (openId === id) setOpenId(null);
      void loadRef.current();
    } catch (e) {
      toast.error(getApiErrorMessage(e, t('aiToolOutputs.messages.deletedFail')));
    }
  };

  /** 移动端卡片与桌面表格共用，避免两处各写一份下载逻辑 */
  const downloadRow = async (id: string) => {
    try {
      const blob = await aiToolOutputsApi.downloadRaw(id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${id}.md`;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('aiToolOutputs.messages.downloadFail')));
    }
  };

  const removeBatch = async () => {
    const ids = Array.from(selected);
    if (ids.length === 0) return;
    if (!window.confirm(t('aiToolOutputs.confirmBatchDelete', { count: ids.length }))) {
      return;
    }
    try {
      const res = await aiToolOutputsApi.batchDelete(ids);
      toast.success(t('aiToolOutputs.messages.batchDeleted', { count: res.deleted }));
      void loadRef.current();
    } catch (e) {
      toast.error(getApiErrorMessage(e, t('aiToolOutputs.messages.deletedFail')));
    }
  };

  const toggleAll = (checked: boolean) => {
    if (checked) setSelected(new Set(items.map((i) => i.id)));
    else setSelected(new Set());
  };

  const toggleOne = (id: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleCopyPayload = async () => {
    const text = detail?.payload_preview;
    if (!text) return;
    try {
      await copyTextToClipboard(text);
      setPayloadCopied(true);
      if (payloadCopyTimerRef.current) {
        window.clearTimeout(payloadCopyTimerRef.current);
      }
      payloadCopyTimerRef.current = window.setTimeout(() => setPayloadCopied(false), 1500);
    } catch {
      toast.error(t('aiToolOutputs.detail.copyFailed'));
    }
  };

  const pageFrom = total === 0 ? 0 : offset + 1;
  const pageTo = Math.min(offset + items.length, total);

  return (
    <>
      <Card className="glass-card">
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div className="min-w-0 space-y-1.5">
            <CardTitle>{t('aiToolOutputs.title')}</CardTitle>
            <CardDescription>
              {t('aiToolOutputs.modeSummary', {
                from: pageFrom,
                to: pageTo,
                total,
              })}
            </CardDescription>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <SearchDegradedBadge
              show={effectiveSearchBody && searchEngine === 'sql' && !indexStatus?.indexing}
            />
            <IndexProgressBadge
              status={indexStatus}
              kind="tool_output"
              onStatusChange={setIndexStatus}
            />
            {selected.size > 0 && (
              <Button variant="destructive" className="whitespace-nowrap" onClick={removeBatch}>
                <Trash2 className="w-4 h-4" />
                {t('aiToolOutputs.toolbar.batchDelete', { count: selected.size })}
              </Button>
            )}
            <Button variant="outline" className="whitespace-nowrap" onClick={props.onRefresh}>
              <RefreshCw className="w-4 h-4" />
              {t('aiToolOutputs.toolbar.refresh')}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 md:space-y-4">
          {loading ? (
            <Skeleton className="h-32 w-full rounded-md" />
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              {t('aiToolOutputs.table.noData')}
            </p>
          ) : (
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <Checkbox
                        checked={items.length > 0 && selected.size === items.length}
                        onCheckedChange={(c) => toggleAll(c === true)}
                        aria-label="select all"
                      />
                    </TableHead>
                    <TableHead>{t('aiToolOutputs.table.tool')}</TableHead>
                    <TableHead>{t('aiToolOutputs.table.summary')}</TableHead>
                    <TableHead>{t('aiToolOutputs.table.owner')}</TableHead>
                    <TableHead>{t('aiToolOutputs.table.size')}</TableHead>
                    <TableHead>{t('aiToolOutputs.table.createdAt')}</TableHead>
                    <TableHead className="text-right">{t('aiToolOutputs.table.actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((row) => (
                    <TableRow
                      key={row.id}
                      className="cursor-pointer"
                      onClick={() => openDetail(row.id)}
                    >
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={selected.has(row.id)}
                          onCheckedChange={(c) => toggleOne(row.id, c === true)}
                        />
                      </TableCell>
                      <TableCell>
                        <Badge className="whitespace-normal max-w-full">
                          {row.tool_name || '—'}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-[280px]">
                        <TruncatedText text={row.summary || row.id} />
                      </TableCell>
                      <TableCell className="font-mono text-xs max-w-[120px]">
                        <TruncatedText text={row.owner_user_id || '—'} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {formatBytes(row.size_bytes)}
                      </TableCell>
                      <TableCell
                        className="whitespace-nowrap text-xs text-muted-foreground tabular-nums"
                        title={row.created_at ?? undefined}
                      >
                        {formatCompactTimestamp(row.created_at)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={(e) => {
                              e.stopPropagation();
                              openDetail(row.id);
                            }}
                          >
                            <Eye className="w-4 h-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={(e) => {
                              e.stopPropagation();
                              void downloadRow(row.id);
                            }}
                          >
                            <Download className="w-4 h-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-destructive"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeOne(row.id);
                            }}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {/* 移动端：7 列表格在 ~311px 内只剩复选框一列，操作列够不到 → 卡片替代表格 */}
          {!loading && items.length > 0 && (
            <div className="md:hidden space-y-2">
              {items.map((row) => (
                <div key={row.id} className="rounded-lg border border-border/50 p-3 space-y-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <Checkbox
                      className="mt-0.5 shrink-0"
                      checked={selected.has(row.id)}
                      onCheckedChange={(c) => toggleOne(row.id, c === true)}
                    />
                    <div className="min-w-0 flex-1">
                      <Badge className="whitespace-normal max-w-full">{row.tool_name || '—'}</Badge>
                      <p className="mt-1 text-sm line-clamp-2 break-words">
                        {row.summary || row.id}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="truncate font-mono">{row.owner_user_id || '—'}</span>
                    <span aria-hidden>·</span>
                    <span className="shrink-0 tabular-nums">{formatBytes(row.size_bytes)}</span>
                    <span aria-hidden>·</span>
                    <span className="shrink-0 tabular-nums">
                      {formatCompactTimestamp(row.created_at)}
                    </span>
                    <div className="ml-auto flex shrink-0 gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-9 w-9"
                        aria-label={t('aiToolOutputs.table.actions')}
                        onClick={() => openDetail(row.id)}
                      >
                        <Eye className="w-4 h-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-9 w-9"
                        onClick={() => void downloadRow(row.id)}
                      >
                        <Download className="w-4 h-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-9 w-9 text-destructive"
                        onClick={() => removeOne(row.id)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <OutputsPagination
            label={t('aiToolOutputs.pagination.label', { from: pageFrom, to: pageTo, total })}
            offset={offset}
            pageSize={PAGE_SIZE}
            total={total}
            paging
            loading={loading}
            prevLabel={t('aiToolOutputs.pagination.prev')}
            nextLabel={t('aiToolOutputs.pagination.next')}
            onOffsetChange={onOffsetChange}
          />
        </CardContent>
      </Card>

      <Dialog
        open={!!openId}
        onOpenChange={(o) => {
          if (!o) {
            detailReqIdRef.current += 1;
            setOpenId(null);
          }
        }}
      >
        <DialogContent className={detailDialogClass}>
          <DialogHeader className={detailHeaderClass}>
            <DialogTitle className="font-mono text-base break-all">{openId ?? '—'}</DialogTitle>
            <DialogDescription className="text-xs">
              {detail?.tool_name ?? '…'} · {formatBytes(detail?.size_bytes ?? 0)}
            </DialogDescription>
          </DialogHeader>

          <div className={detailBodyClass}>
            <aside className={detailAsideClass}>
              {detail ? (
                <div className="space-y-4">
                  <section className="min-w-0">
                    <h4 className={detailSectionTitleClass}>{t('aiToolOutputs.table.summary')}</h4>
                    <p className="mt-2 whitespace-pre-wrap break-words rounded-lg border border-border/50 bg-muted/30 p-2.5 text-sm leading-relaxed">
                      {detail.summary || '…'}
                    </p>
                  </section>

                  <section className="min-w-0">
                    <h4 className={detailSectionTitleClass}>
                      {t('aiToolOutputs.detail.metadataTitle')}
                    </h4>
                    <dl className="mt-2 space-y-1.5 text-xs">
                      <MetaRow label="id" value={detail.id} mono />
                      <MetaRow label="tool_name" value={detail.tool_name || '—'} mono />
                      <MetaRow label="owner_user_id" value={detail.owner_user_id || '—'} mono />
                      <MetaRow label="scope_key" value={detail.scope_key || '—'} mono />
                      <MetaRow label="session_id" value={detail.session_id || '—'} mono />
                      <MetaRow label="task_id" value={detail.task_id || '—'} mono />
                      <MetaRow label="root_task_id" value={detail.root_task_id || '—'} mono />
                      <MetaRow label="created_at" value={detail.created_at ?? '—'} mono />
                      <MetaRow label="expires_at" value={detail.expires_at ?? '—'} mono />
                      <MetaRow
                        label="storage"
                        value={
                          detail.has_payload_path ? 'disk' : detail.has_inline ? 'inline' : '—'
                        }
                      />
                    </dl>
                  </section>
                </div>
              ) : (
                <div className="space-y-3">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-20 w-full rounded-md" />
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-32 w-full rounded-md" />
                </div>
              )}
            </aside>

            <section className={detailMainClass}>
              <div className="flex min-w-0 items-center justify-between gap-2">
                <h4 className="min-w-0 truncate text-sm font-medium">
                  {detail?.payload_truncated
                    ? t('aiToolOutputs.detail.payloadTruncated', {
                        chars: detail.payload_full_chars,
                      })
                    : t('aiToolOutputs.detail.payloadTitle')}
                </h4>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 shrink-0 text-xs"
                  onClick={handleCopyPayload}
                  disabled={!detail?.payload_preview}
                >
                  {payloadCopied ? (
                    <Check className="w-3.5 h-3.5 text-green-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {payloadCopied ? t('aiToolOutputs.detail.copied') : t('common.copy')}
                </Button>
              </div>

              {detail && <MatchSnippetsBox snippets={detail.match_snippets} />}

              {detail ? (
                <div className="min-w-0 rounded-xl border border-border bg-background shadow-sm">
                  <div className="p-3">
                    <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed [overflow-wrap:anywhere]">
                      {detail.payload_preview || t('aiToolOutputs.detail.payloadEmpty')}
                    </pre>
                  </div>
                </div>
              ) : (
                <Skeleton className="h-64 w-full rounded-md" />
              )}
            </section>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
