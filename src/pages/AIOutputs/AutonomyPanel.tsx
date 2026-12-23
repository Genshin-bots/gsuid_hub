/**
 * 自主行动页签。后端 autonomy_api.py 的 GET /api/autonomy/feed。
 * 筛选行挂在合并页 toolbar；列表和详情留在这里。
 */
import { useEffect, useRef, useState } from 'react';
import { Compass, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import { useLanguage } from '@/contexts/LanguageContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PersonaAvatar } from '@/components/ui/persona-avatar';
import { tabToolbarControlClass } from '@/components/ui/TabButtonGroup';
import { TargetAvatar } from '@/components/ui/target-avatar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { TruncatedText } from '@/components/ui/truncated-text';
import { autonomyApi, getApiErrorMessage, type AutonomyActivity } from '@/lib/api';
import { pageGapClass, pageStackClass } from '@/components/layout/PinnedPage';
import { cn } from '@/lib/utils';
import { AUTONOMY_PERSONA_ALL } from './constants';
import {
  detailAsideClass,
  detailBodyClass,
  detailDialogClass,
  detailHeaderClass,
  detailMainClass,
  detailSectionTitleClass,
} from './detailLayout';

const PAGE_SIZE = 20;

const DRIVE_KINDS = ['care_user', 'group_topic', 'self_explore', 'rest'] as const;
const DELIVERY_MODES = ['immediate_push', 'staged_merge', 'silent_only'] as const;

type DriveKind = (typeof DRIVE_KINDS)[number];
type DeliveryMode = (typeof DELIVERY_MODES)[number];

export interface AutonomyPanelProps {
  personaName: string;
  onPersonaNameChange: (value: string) => void;
  personaNames: string[];
  onPersonaNames: (names: string[]) => void;
  offset: number;
  onOffsetChange: (value: number) => void;
  refreshKey: number;
  onRefresh: () => void;
}

function isDrive(value: string): value is DriveKind {
  return (
    value === 'care_user' || value === 'group_topic' || value === 'self_explore' || value === 'rest'
  );
}

function isDelivery(value: string): value is DeliveryMode {
  return value === 'immediate_push' || value === 'staged_merge' || value === 'silent_only';
}

function formatWhen(ts: number): string {
  if (!ts) return '';
  return new Date(ts * 1000).toLocaleString();
}

function formatSeconds(ms: number): string {
  const seconds = ms / 1000;
  if (seconds < 10) return seconds.toFixed(1);
  return String(Math.round(seconds));
}

export interface ParsedAutonomyTarget {
  kind: 'private' | 'group' | 'none';
  targetId: string;
  userId: string;
}

export function parseAutonomyTarget(
  row: Pick<AutonomyActivity, 'target_session_key' | 'target_user_id'>,
): ParsedAutonomyTarget {
  const sessionKey = (row.target_session_key || '').trim();
  const uid = (row.target_user_id || '').trim();
  if (sessionKey) {
    const privateMatch = sessionKey.match(/(?:^|:)(?:private|direct):(.+)$/);
    if (privateMatch?.[1]) {
      const targetId = privateMatch[1].trim();
      return { kind: 'private', targetId, userId: uid || targetId };
    }
    const groupMatch = sessionKey.match(/(?:^|:)group:(.+)$/);
    if (groupMatch?.[1]) {
      return { kind: 'group', targetId: groupMatch[1].trim(), userId: uid };
    }
  }
  if (uid) {
    return { kind: 'private', targetId: uid, userId: uid };
  }
  return { kind: 'none', targetId: '', userId: '' };
}

function TargetBadge({
  row,
  label,
}: {
  row: Pick<AutonomyActivity, 'target_session_key' | 'target_user_id'>;
  label: string;
}) {
  const parsed = parseAutonomyTarget(row);
  if (parsed.kind === 'none') return null;
  return (
    <Badge variant="outline" className="gap-1 font-mono text-[11px] font-normal">
      <TargetAvatar kind={parsed.kind === 'private' ? 'user' : 'group'} id={parsed.targetId} />
      <span className="truncate max-w-[160px]">{label}</span>
    </Badge>
  );
}

export function AutonomyFilters(props: AutonomyPanelProps) {
  const { t } = useLanguage();
  const { personaName, onPersonaNameChange, personaNames, onRefresh } = props;
  const known = personaName === AUTONOMY_PERSONA_ALL || personaNames.includes(personaName);

  return (
    // 窄屏整行铺满：下拉 flex-1 吃掉剩余宽度，和「刷新」同排占满一行；
    // ≥768 回到原样（下拉固定 200px，行右对齐）。
    <div className="flex w-full min-w-0 flex-wrap items-center justify-start gap-2 md:w-auto md:min-w-auto md:justify-end">
      <Select value={personaName} onValueChange={onPersonaNameChange}>
        <SelectTrigger
          className={cn(tabToolbarControlClass, 'w-full min-w-0 flex-1 md:w-[200px] md:flex-none')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={AUTONOMY_PERSONA_ALL}>{t('aiAutonomy.filters.personaAll')}</SelectItem>
          {personaNames.map((name) => (
            <SelectItem key={name} value={name}>
              {name}
            </SelectItem>
          ))}
          {known ? null : <SelectItem value={personaName}>{personaName}</SelectItem>}
        </SelectContent>
      </Select>
      <Button
        className={cn(tabToolbarControlClass, 'shrink-0')}
        variant="outline"
        onClick={onRefresh}
      >
        <RefreshCw className="h-4 w-4" />
        {t('aiAutonomy.filters.refresh')}
      </Button>
    </div>
  );
}

export function AutonomyPanel(props: AutonomyPanelProps) {
  const { t } = useLanguage();
  const { personaName, onPersonaNames, offset, onOffsetChange, refreshKey } = props;
  const copy = useRef(t);
  copy.current = t;
  const [items, setItems] = useState<AutonomyActivity[]>([]);
  const [latest, setLatest] = useState<AutonomyActivity[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<AutonomyActivity | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const data = await autonomyApi.feed({
          personaName: personaName === AUTONOMY_PERSONA_ALL ? '' : personaName,
          limit: PAGE_SIZE,
          offset,
        });
        if (cancelled) return;
        // 后端字段缺失时兜底成空数组：personas 缺失会让下拉 .map 直接崩掉整个页面
        setItems(data?.items ?? []);
        setLatest(data?.latest ?? []);
        setTotal(data?.total ?? 0);
        onPersonaNames(data?.personas ?? []);
      } catch (err: unknown) {
        if (!cancelled) toast.error(getApiErrorMessage(err, copy.current('aiAutonomy.loadFailed')));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [personaName, offset, refreshKey, onPersonaNames]);

  const driveLabel = (kind: string) => (isDrive(kind) ? t(`aiAutonomy.drive.${kind}`) : kind);
  const deliveryLabel = (mode: string) =>
    isDelivery(mode) ? t(`aiAutonomy.delivery.${mode}`) : mode;
  const targetLabel = (row: Pick<AutonomyActivity, 'target_session_key' | 'target_user_id'>) => {
    const parsed = parseAutonomyTarget(row);
    if (parsed.kind === 'private') return t('aiAutonomy.channel.private', { id: parsed.targetId });
    if (parsed.kind === 'group') return t('aiAutonomy.channel.group', { id: parsed.targetId });
    return t('aiAutonomy.channel.none');
  };
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + items.length, total);

  return (
    <div className={cn('min-h-0 flex-1', pageStackClass)}>
      <section className={pageStackClass}>
        <h2 className="text-sm font-medium text-muted-foreground">{t('aiAutonomy.latestTitle')}</h2>
        {loading && latest.length === 0 ? (
          <div className={cn('grid sm:grid-cols-2 xl:grid-cols-3', pageGapClass)}>
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
          </div>
        ) : latest.length === 0 ? (
          <Card className="glass-card">
            <CardContent className="flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
              <Compass className="mx-auto mb-2 h-8 w-8 opacity-60" />
              <p className="font-medium text-foreground">{t('aiAutonomy.empty')}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t('aiAutonomy.emptyHint')}</p>
            </CardContent>
          </Card>
        ) : (
          <div className={cn('glass-card-grid grid sm:grid-cols-2 xl:grid-cols-3', pageGapClass)}>
            {latest.map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => setSelected(row)}
                className="glass-card min-w-0 w-full rounded-lg border p-3.5 text-left transition-colors hover:bg-accent/40"
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <PersonaAvatar name={row.persona_name} className="h-6 w-6" />
                    <span className="truncate min-w-0 font-medium">{row.persona_name}</span>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatWhen(row.created_at)}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge variant="secondary">{driveLabel(row.drive_kind)}</Badge>
                  <Badge variant="outline">{deliveryLabel(row.delivery_mode)}</Badge>
                  <TargetBadge row={row} label={targetLabel(row)} />
                </div>
                <p className="mt-2 line-clamp-2 break-all text-sm text-muted-foreground">
                  {row.summary || t('aiAutonomy.noSummary')}
                </p>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="flex min-h-0 flex-1 flex-col gap-2">
        <h2 className="text-sm font-medium text-muted-foreground">
          {t('aiAutonomy.historyTitle')}
        </h2>
        <Card className="glass-card min-h-0 flex-1 flex flex-col">
          <CardContent className="p-0 min-h-0 flex-1 flex flex-col">
            <div className="min-h-0 flex-1 overflow-auto">
              {/* ≥lg：7 列表格；窄屏表格被挤成单字竖排，改走下方卡片列表 */}
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('aiAutonomy.table.when')}</TableHead>
                      <TableHead>{t('aiAutonomy.table.persona')}</TableHead>
                      <TableHead>{t('aiAutonomy.table.drive')}</TableHead>
                      <TableHead>{t('aiAutonomy.table.delivery')}</TableHead>
                      <TableHead>{t('aiAutonomy.table.target')}</TableHead>
                      <TableHead>{t('aiAutonomy.table.summary')}</TableHead>
                      <TableHead className="text-right">{t('aiAutonomy.table.steps')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loading && items.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7}>
                          <Skeleton className="h-8" />
                        </TableCell>
                      </TableRow>
                    ) : items.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                          {t('aiAutonomy.empty')}
                        </TableCell>
                      </TableRow>
                    ) : (
                      items.map((row) => (
                        <TableRow
                          key={row.id}
                          className="cursor-pointer hover:bg-muted/50"
                          onClick={() => setSelected(row)}
                        >
                          <TableCell className="whitespace-nowrap text-xs">
                            {formatWhen(row.created_at)}
                          </TableCell>
                          <TableCell>
                            <div className="flex min-w-0 items-center gap-2">
                              <PersonaAvatar name={row.persona_name} className="h-6 w-6" />
                              <TruncatedText text={row.persona_name} className="max-w-[20ch]" />
                            </div>
                          </TableCell>
                          <TableCell>{driveLabel(row.drive_kind)}</TableCell>
                          <TableCell>{deliveryLabel(row.delivery_mode)}</TableCell>
                          <TableCell className="whitespace-nowrap">
                            {parseAutonomyTarget(row).kind === 'none' ? (
                              <span className="text-xs text-muted-foreground">
                                {t('aiAutonomy.channel.none')}
                              </span>
                            ) : (
                              <TargetBadge row={row} label={targetLabel(row)} />
                            )}
                          </TableCell>
                          <TableCell className="max-w-[360px]">
                            <TruncatedText text={row.summary || t('aiAutonomy.noSummary')} />
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {row.step_count}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
              {/* <lg：与上方「最近在做什么」卡片同构的信息卡，点开同一详情 */}
              <div className="space-y-2.5 p-3 lg:hidden">
                {loading && items.length === 0 ? (
                  <Skeleton className="h-24" />
                ) : items.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    {t('aiAutonomy.empty')}
                  </p>
                ) : (
                  items.map((row) => (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => setSelected(row)}
                      className="w-full min-w-0 rounded-xl border border-border/50 bg-muted/30 p-3 text-left transition-colors hover:bg-accent/40"
                    >
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <div className="flex min-w-0 items-center gap-2">
                          <PersonaAvatar name={row.persona_name} className="h-6 w-6" />
                          <span className="truncate min-w-0 font-medium">{row.persona_name}</span>
                        </div>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                          {formatWhen(row.created_at)}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary">{driveLabel(row.drive_kind)}</Badge>
                        <Badge variant="outline">{deliveryLabel(row.delivery_mode)}</Badge>
                        <TargetBadge row={row} label={targetLabel(row)} />
                        <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">
                          {t('aiAutonomy.table.steps')} {row.step_count}
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 break-all text-sm text-muted-foreground">
                        {row.summary || t('aiAutonomy.noSummary')}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
            {total > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/40 p-3 text-sm">
                <span className="text-muted-foreground text-xs sm:text-sm">
                  {t('aiAutonomy.pagination.label', { from, to, total })}
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={offset === 0 || loading}
                    onClick={() => onOffsetChange(Math.max(0, offset - PAGE_SIZE))}
                  >
                    {t('aiAutonomy.pagination.prev')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={offset + PAGE_SIZE >= total || loading}
                    onClick={() => onOffsetChange(offset + PAGE_SIZE)}
                  >
                    {t('aiAutonomy.pagination.next')}
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      <ActivityDialog
        row={selected}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        driveLabel={driveLabel}
        deliveryLabel={deliveryLabel}
        targetLabel={targetLabel}
      />
    </div>
  );
}

function ActivityDialog({
  row,
  onOpenChange,
  driveLabel,
  deliveryLabel,
  targetLabel,
}: {
  row: AutonomyActivity | null;
  onOpenChange: (open: boolean) => void;
  driveLabel: (kind: string) => string;
  deliveryLabel: (mode: string) => string;
  targetLabel: (row: Pick<AutonomyActivity, 'target_session_key' | 'target_user_id'>) => string;
}) {
  const { t } = useLanguage();
  const observations = row?.fact_pack.factual_observations ?? [];
  const trails = row?.open_trails ?? [];
  const steps = row?.steps ?? [];
  const parsedTarget = row ? parseAutonomyTarget(row) : null;

  return (
    <Dialog open={row !== null} onOpenChange={onOpenChange}>
      <DialogContent className={detailDialogClass}>
        {row ? (
          <>
            <DialogHeader className={detailHeaderClass}>
              <DialogTitle className="flex min-w-0 items-center gap-2 text-base">
                <PersonaAvatar name={row.persona_name} className="h-7 w-7" />
                <span className="min-w-0 break-all">
                  {row.persona_name} · {t('aiAutonomy.detail.title')}
                </span>
              </DialogTitle>
              <DialogDescription className="break-all text-xs">
                {formatWhen(row.created_at)}
              </DialogDescription>
            </DialogHeader>

            <div className={detailBodyClass}>
              <aside className={detailAsideClass}>
                <div className="space-y-4">
                  <div className="flex min-w-0 flex-wrap gap-1.5">
                    <Badge variant="secondary">{driveLabel(row.drive_kind)}</Badge>
                    <Badge variant="outline">{deliveryLabel(row.delivery_mode)}</Badge>
                    <TargetBadge row={row} label={targetLabel(row)} />
                    {row.duration_ms > 0 ? (
                      <Badge variant="outline">
                        {t('aiAutonomy.detail.duration', {
                          seconds: formatSeconds(row.duration_ms),
                        })}
                      </Badge>
                    ) : null}
                  </div>

                  <section className="min-w-0">
                    <h4 className={detailSectionTitleClass}>{t('aiAutonomy.detail.summary')}</h4>
                    <p className="mt-2 whitespace-pre-wrap break-words rounded-lg border border-border/50 bg-muted/30 p-2.5 text-sm leading-relaxed">
                      {row.summary || t('aiAutonomy.noSummary')}
                    </p>
                  </section>

                  {parsedTarget && parsedTarget.kind !== 'none' ? (
                    <section className="min-w-0">
                      <h4 className={detailSectionTitleClass}>{t('aiAutonomy.detail.target')}</h4>
                      <div className="mt-2 space-y-1.5 text-sm">
                        <p className="flex items-start gap-2 break-all">
                          <TargetAvatar
                            kind={parsedTarget.kind === 'private' ? 'user' : 'group'}
                            id={parsedTarget.targetId}
                            className="mt-0.5 h-5 w-5"
                            iconClassName="h-3 w-3"
                          />
                          <span>{targetLabel(row)}</span>
                        </p>
                        {parsedTarget.kind === 'group' && parsedTarget.userId ? (
                          <p className="flex items-start gap-2 break-all">
                            <TargetAvatar
                              kind="user"
                              id={parsedTarget.userId}
                              className="mt-0.5 h-5 w-5"
                              iconClassName="h-3 w-3"
                            />
                            <span>
                              <span className="text-muted-foreground">
                                {t('aiAutonomy.detail.mentionUser')}
                              </span>{' '}
                              {parsedTarget.userId}
                            </span>
                          </p>
                        ) : null}
                      </div>
                    </section>
                  ) : null}

                  {row.session_id ? (
                    <Button asChild variant="outline" className="w-full">
                      <Link
                        to={`/ai-history?task_kind=autonomy&q=${encodeURIComponent(row.session_id)}`}
                      >
                        {t('aiAutonomy.detail.sessionLog')}
                      </Link>
                    </Button>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      {t('aiAutonomy.detail.noSessionLog')}
                    </p>
                  )}
                </div>
              </aside>

              <section className={detailMainClass}>
                {observations.length > 0 ? (
                  <section className="min-w-0">
                    <h4 className={detailSectionTitleClass}>
                      {t('aiAutonomy.detail.observations')}
                    </h4>
                    <ul className="mt-2 list-disc space-y-2 pl-4 text-sm leading-relaxed [overflow-wrap:anywhere]">
                      {observations.map((line, index) => (
                        <li key={`${line}-${index}`}>{line}</li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                {trails.length > 0 ? (
                  <section className="min-w-0">
                    <h4 className={detailSectionTitleClass}>{t('aiAutonomy.detail.trails')}</h4>
                    <ul className="mt-2 list-disc space-y-2 pl-4 text-sm leading-relaxed [overflow-wrap:anywhere]">
                      {trails.map((line, index) => (
                        <li key={`${line}-${index}`}>{line}</li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                <section className="min-w-0">
                  <h4 className={detailSectionTitleClass}>{t('aiAutonomy.detail.steps')}</h4>
                  {steps.length === 0 ? (
                    <p className="mt-2 text-sm text-muted-foreground">
                      {t('aiAutonomy.detail.noSteps')}
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {steps.map((step) => (
                        <li
                          key={`${step.step_index}-${step.tool_name}`}
                          className="min-w-0 rounded-lg border border-border/50 bg-background/60 p-3"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                              #{step.step_index}
                            </span>
                            <span className="min-w-0 flex-1 truncate font-mono text-sm font-medium">
                              {step.tool_name || '—'}
                            </span>
                            {step.duration_ms > 0 ? (
                              <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                                {formatSeconds(step.duration_ms)}s
                              </span>
                            ) : null}
                            {step.is_error ? (
                              <Badge variant="destructive" className="shrink-0">
                                {t('aiAutonomy.detail.stepError')}
                              </Badge>
                            ) : null}
                          </div>
                          {step.args_summary ? (
                            <Tooltip openOnClick={false}>
                              <TooltipTrigger asChild>
                                <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">
                                  {step.args_summary}
                                </p>
                              </TooltipTrigger>
                              <TooltipContent className="max-w-sm break-words">
                                {step.args_summary}
                              </TooltipContent>
                            </Tooltip>
                          ) : null}
                          {step.output_text ? (
                            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted/40 p-2 font-mono text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                              {step.output_text}
                            </pre>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </section>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
