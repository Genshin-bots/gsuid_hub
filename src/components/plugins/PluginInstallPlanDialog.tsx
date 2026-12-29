import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  type BundleInstallMode,
  type BundleInstallResult,
  type InstallPlanDepItem,
  type PluginInstallPlan,
  getApiErrorMessage,
  pluginStoreApi,
} from '@/lib/api';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { LabelWithHelp } from '@/components/ui/label-with-help';
import { ScrollArea } from '@/components/ui/scroll-area';
import { PluginIcon } from '@/components/ui/plugin-icon';
import { isHttpUrl } from '@/lib/pluginSource';
import {
  canSubmitInstallPlan,
  collectThirdPartyReposForSelection,
  computeFailedRecommendationIds,
  computeInitialSelectedRecommendations,
  deselectAllRecommendations,
  isSelectableRecommendation,
  selectAllRecommendations,
  summarizeRequiredChanges,
} from './installPlanUtils';
import { useStoreCover } from './storeCovers';

export const META_BADGE_CLASS =
  'text-[11px] px-1.5 py-0 font-normal border-purple-500/35 bg-purple-500/10 text-purple-600 dark:text-purple-300';

/** 依赖 / 推荐项图标：后端封面 → 商店索引封面 → 本地 ICON（再缺则首字母头像）。 */
export function DepPluginIcon({
  cover,
  name,
  size = 'sm',
}: {
  cover?: string;
  name: string;
  size?: 'sm' | 'md';
}) {
  const [failedCovers, setFailedCovers] = useState<string[]>([]);
  const isUsable = (url?: string) => !!url && isHttpUrl(url) && !failedCovers.includes(url);
  // 后端商店索引降级时 cover 为空串，需要自行补齐
  const storeCover = useStoreCover(name, !isUsable(cover));
  const validCover = [cover, storeCover].find(isUsable);
  const sizeClass = size === 'md' ? 'h-9 w-9' : 'h-8 w-8';

  if (validCover) {
    return (
      <div
        className={`${sizeClass} rounded-full overflow-hidden border border-border/70 bg-background shrink-0`}
      >
        <img
          src={validCover}
          alt={name}
          className="h-full w-full object-cover"
          onError={() => setFailedCovers((prev) => [...prev, validCover])}
        />
      </div>
    );
  }
  return (
    <PluginIcon
      pluginName={name}
      variant="avatar"
      className={`${sizeClass} border border-border/70`}
    />
  );
}

interface PluginInstallPlanDialogProps {
  open: boolean;
  plan: PluginInstallPlan | null;
  mode?: BundleInstallMode;
  onOpenChange: (open: boolean) => void;
  onCompleted: (result: BundleInstallResult) => void;
}

export function PluginInstallPlanDialog({
  open,
  plan,
  mode = 'full',
  onOpenChange,
  onCompleted,
}: PluginInstallPlanDialogProps) {
  const { t } = useLanguage();
  const [selectedRecs, setSelectedRecs] = useState<string[]>([]);
  const [thirdPartyApproved, setThirdPartyApproved] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<BundleInstallResult | null>(null);

  useEffect(() => {
    if (!open || !plan) return;
    setSelectedRecs(computeInitialSelectedRecommendations(plan.recommended));
    setThirdPartyApproved(false);
    setSubmitting(false);
    setResult(null);
  }, [open, plan]);

  const selectableRecs = useMemo(
    () => (plan ? plan.recommended.filter(isSelectableRecommendation) : []),
    [plan],
  );
  const requiredSummary = useMemo(
    () => summarizeRequiredChanges(plan?.required ?? []),
    [plan?.required],
  );
  const thirdPartyRepos = useMemo(
    () =>
      plan
        ? collectThirdPartyReposForSelection(plan.required, plan.recommended, selectedRecs, mode)
        : [],
    [plan, selectedRecs, mode],
  );

  const canSubmit = useMemo(
    () => (plan ? canSubmitInstallPlan(plan, selectedRecs, thirdPartyApproved, mode) : false),
    [plan, selectedRecs, thirdPartyApproved, mode],
  );

  const failedRecIds = useMemo(() => computeFailedRecommendationIds(result), [result]);

  if (!plan) return null;

  const toggleRec = (id: string, checked: boolean) => {
    setSelectedRecs((prev) => {
      if (checked) {
        return prev.includes(id) ? prev : [...prev, id];
      }
      return prev.filter((item) => item !== id);
    });
  };

  const renderStatusBadge = (dep: InstallPlanDepItem) => {
    if (dep.status === 'installed') {
      return (
        <Badge
          variant="outline"
          className="text-xs font-normal border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
        >
          {t('pluginStore.depStatusReady')}
        </Badge>
      );
    }
    if (dep.status === 'outdated') {
      return (
        <Badge
          variant="outline"
          className="text-xs font-normal border-amber-500/50 text-amber-600 dark:text-amber-400 gap-1"
        >
          <ArrowUpCircle className="h-3 w-3" />
          {t('pluginStore.depStatusUpgrade', {
            current: dep.installed_version || '?',
            min: dep.min_version,
          })}
        </Badge>
      );
    }
    if (dep.status === 'not_installed') {
      return (
        <Badge
          variant="outline"
          className="text-xs font-normal border-blue-500/40 text-blue-600 dark:text-blue-400"
        >
          {dep.locked
            ? t('pluginStore.depStatusAutoInstall')
            : t('pluginStore.depStatusInstallable')}
        </Badge>
      );
    }
    if (dep.status === 'disabled') {
      return (
        <Badge variant="destructive" className="text-xs font-normal">
          {t('pluginStore.depStatusDisabled')}
        </Badge>
      );
    }
    return (
      <Badge variant="destructive" className="text-xs font-normal">
        {t('pluginStore.depStatusUnresolvable')}
      </Badge>
    );
  };

  const executeInstall = async (recIdsToInstall: string[], execMode: BundleInstallMode) => {
    try {
      setSubmitting(true);
      const approvedRepos = collectThirdPartyReposForSelection(
        plan.required,
        plan.recommended,
        recIdsToInstall,
        execMode,
      );
      const resp = await pluginStoreApi.installBundle({
        plugin_id: plan.target.in_store || execMode !== 'full' ? plan.target.id : '',
        url: !plan.target.in_store && execMode === 'full' ? plan.target.link : '',
        branch: plan.target.branch,
        mode: execMode,
        selected_recommendations: recIdsToInstall,
        approved_third_party_repos: thirdPartyApproved ? approvedRepos : [],
      });

      const bundleData = resp.data;
      if (bundleData) {
        onCompleted(bundleData);
        if (resp.status === 0 && !bundleData.partial_failure) {
          toast.success(
            bundleData.restart_recommended
              ? `${resp.msg}（${t('pluginStore.restartRecommendedHint')}）`
              : resp.msg || t('pluginStore.installSuccess'),
          );
          onOpenChange(false);
          return;
        }
        setResult(bundleData);
        if (bundleData.partial_failure) {
          toast.warning(resp.msg || t('pluginStore.partialFailureHint'));
        } else {
          toast.error(getApiErrorMessage(resp, t('pluginStore.installError')));
        }
        return;
      }

      if (resp.status === 0) {
        toast.success(resp.msg || t('pluginStore.installSuccess'));
        onOpenChange(false);
      } else {
        toast.error(getApiErrorMessage(resp, t('pluginStore.installError')));
      }
    } catch (error) {
      toast.error(getApiErrorMessage(error, t('pluginStore.installError')));
    } finally {
      setSubmitting(false);
    }
  };

  const showRequiredSection = mode !== 'recommendations_only' && plan.required.length > 0;
  const showRecommendedSection = plan.recommended.length > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (submitting) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="w-[94vw] max-w-[660px] max-h-[86vh] flex flex-col gap-0 p-0 sm:p-0 overflow-hidden">
        <DialogHeader className="px-5 py-4 border-b border-border/60 shrink-0 text-left space-y-0">
          <div className="flex items-center gap-3 pr-7">
            <DepPluginIcon cover={plan.target.cover} name={plan.target.name} size="md" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <DialogTitle className="truncate text-base">
                  {mode === 'recommendations_only'
                    ? t('pluginStore.recPromptTitle', { name: plan.target.name })
                    : t('pluginStore.installPlanTitle', { name: plan.target.name })}
                </DialogTitle>
                {plan.target.kind === 'meta' && (
                  <Badge variant="outline" className={`${META_BADGE_CLASS} shrink-0`}>
                    Meta
                  </Badge>
                )}
              </div>
              <DialogDescription className="text-xs mt-1 truncate">
                {mode === 'recommendations_only'
                  ? t('pluginStore.recPromptDesc')
                  : plan.target.description || t('pluginStore.installPlanDesc')}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <ScrollArea className="flex-1 min-h-0 px-5 py-3.5">
          {result ? (
            <div className="space-y-3">
              <Alert variant={result.target_ok ? 'warning' : 'destructive'}>
                {result.target_ok ? (
                  <AlertTriangle className="h-4 w-4" />
                ) : (
                  <XCircle className="h-4 w-4" />
                )}
                <AlertTitle>
                  {result.target_ok
                    ? t('pluginStore.partialFailureTitle')
                    : t('pluginStore.installFailedTitle')}
                </AlertTitle>
                <AlertDescription>
                  {result.restart_recommended
                    ? t('pluginStore.restartRecommendedHint')
                    : t('pluginStore.installResultDetailsDesc')}
                </AlertDescription>
              </Alert>
              <div className="divide-y divide-border/50">
                {result.items.map((item) => (
                  <div
                    key={`${item.role}:${item.id}`}
                    className="flex items-start gap-2.5 py-2.5 first:pt-1 last:pb-1 text-sm"
                  >
                    {item.ok ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium">{item.id}</span>
                        <Badge variant="outline" className="text-[11px] px-1.5 py-0 font-normal">
                          {item.role}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5 whitespace-pre-wrap break-words">
                        {item.msg}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {plan.manifest_warning && (
                <Alert variant="warning">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertDescription>{plan.manifest_warning}</AlertDescription>
                </Alert>
              )}

              {!plan.can_install && plan.blocking_reasons.length > 0 && (
                <Alert variant="destructive">
                  <XCircle className="h-4 w-4" />
                  <AlertTitle>{t('pluginStore.blockingTitle')}</AlertTitle>
                  <AlertDescription>
                    <ul className="list-disc pl-4 space-y-1 mt-1">
                      {plan.blocking_reasons.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}

              {showRequiredSection && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-sm font-semibold">
                      <Lock className="h-3.5 w-3.5 text-primary" />
                      <span>{t('pluginStore.requiredDepsTitle')}</span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {t('pluginStore.requiredDepsSummary', {
                        install: requiredSummary.toInstallCount,
                        upgrade: requiredSummary.toUpgradeCount,
                        ready: requiredSummary.readyCount,
                      })}
                    </span>
                  </div>
                  <div className="divide-y divide-border/50 rounded-lg bg-muted/20 px-3">
                    {plan.required.map((dep) => {
                      const showRequiredBy =
                        dep.required_by.length > 1 ||
                        (dep.required_by.length === 1 &&
                          dep.required_by[0].toLowerCase() !== plan.target.name.toLowerCase());
                      return (
                        <div key={dep.id} className="py-2.5 flex items-start gap-2.5">
                          <Checkbox checked disabled className="mt-2 shrink-0" />
                          <DepPluginIcon cover={dep.cover} name={dep.name} />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-medium text-sm">{dep.name}</span>
                              {dep.kind === 'meta' && (
                                <Badge variant="outline" className={META_BADGE_CLASS}>
                                  Meta
                                </Badge>
                              )}
                              {dep.min_version && (
                                <Badge
                                  variant="outline"
                                  className="text-[11px] font-mono px-1.5 py-0"
                                >
                                  &gt;={dep.min_version}
                                </Badge>
                              )}
                              {renderStatusBadge(dep)}
                            </div>
                            {dep.reason && (
                              <p className="text-xs text-muted-foreground leading-relaxed">
                                {dep.reason}
                              </p>
                            )}
                            {showRequiredBy && (
                              <p className="text-[11px] text-muted-foreground/80">
                                {t('pluginStore.requiredByLabel', {
                                  list: dep.required_by.join(', '),
                                })}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {showRecommendedSection && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0">
                      <LabelWithHelp
                        icon={<Sparkles className="h-3.5 w-3.5 text-amber-500 shrink-0" />}
                        label={t('pluginStore.recommendedDepsTitle')}
                        description={t('pluginStore.recommendedDepsHint')}
                      />
                      <span className="text-xs font-normal text-muted-foreground shrink-0">
                        {t('pluginStore.selectedCount', {
                          selected: selectedRecs.length,
                          total: selectableRecs.length,
                        })}
                      </span>
                    </div>
                    {selectableRecs.length > 1 && (
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 text-xs px-2"
                          onClick={() =>
                            setSelectedRecs(selectAllRecommendations(plan.recommended))
                          }
                        >
                          {t('pluginStore.selectAll')}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 text-xs px-2"
                          onClick={() => setSelectedRecs(deselectAllRecommendations())}
                        >
                          {t('pluginStore.deselectAll')}
                        </Button>
                      </div>
                    )}
                  </div>
                  <div className="divide-y divide-border/50 rounded-lg bg-muted/20 px-3">
                    {plan.recommended.map((rec) => {
                      const selectable = isSelectableRecommendation(rec);
                      const checked = selectable && selectedRecs.includes(rec.id);
                      return (
                        <div
                          key={rec.id}
                          className={`py-2.5 flex items-start gap-2.5 transition-opacity ${
                            selectable ? '' : 'opacity-60'
                          }`}
                        >
                          <Checkbox
                            id={`rec-${rec.id}`}
                            checked={rec.status === 'installed' ? true : checked}
                            disabled={!selectable}
                            onCheckedChange={(val) => toggleRec(rec.id, val === true)}
                            className="mt-2 shrink-0"
                          />
                          <DepPluginIcon cover={rec.cover} name={rec.name} />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <label
                              htmlFor={`rec-${rec.id}`}
                              className={`flex items-center gap-1.5 flex-wrap ${
                                selectable ? 'cursor-pointer' : 'cursor-default'
                              }`}
                            >
                              <span className="font-medium text-sm">{rec.name}</span>
                              {rec.kind === 'meta' && (
                                <Badge variant="outline" className={META_BADGE_CLASS}>
                                  Meta
                                </Badge>
                              )}
                              {renderStatusBadge(rec)}
                            </label>
                            <p className="text-xs text-muted-foreground leading-relaxed">
                              <span className="font-medium text-amber-600 dark:text-amber-400">
                                {t('pluginStore.impactIfSkipped')}
                              </span>
                              {rec.reason}
                            </p>
                            {rec.extra_required && rec.extra_required.length > 0 && (
                              <p className="text-[11px] text-muted-foreground">
                                {t('pluginStore.extraRequiredHint', {
                                  list: rec.extra_required.map((e) => e.id).join(', '),
                                })}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {thirdPartyRepos.length > 0 && (
                <Alert variant="destructive">
                  <ShieldAlert className="h-4 w-4" />
                  <AlertTitle>{t('pluginStore.thirdPartyWarningTitle')}</AlertTitle>
                  <AlertDescription className="space-y-2 mt-1">
                    <p>{t('pluginStore.thirdPartyWarningDesc')}</p>
                    <ul className="list-disc pl-4 space-y-0.5 font-mono text-xs break-all">
                      {thirdPartyRepos.map((repo) => (
                        <li key={repo}>{repo}</li>
                      ))}
                    </ul>
                    <label className="flex items-center gap-2 pt-1 cursor-pointer text-xs font-medium">
                      <Checkbox
                        checked={thirdPartyApproved}
                        onCheckedChange={(val) => setThirdPartyApproved(val === true)}
                      />
                      <span>{t('pluginStore.thirdPartyApproveCheckbox')}</span>
                    </label>
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}
        </ScrollArea>

        <DialogFooter className="px-5 py-3 border-t border-border/60 shrink-0 gap-2">
          {result ? (
            <>
              {result.target_ok && failedRecIds.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => void executeInstall(failedRecIds, 'recommendations_only')}
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4 mr-2" />
                  )}
                  {t('pluginStore.retryFailedRecommendations', { count: failedRecIds.length })}
                </Button>
              )}
              <Button type="button" onClick={() => onOpenChange(false)} disabled={submitting}>
                {t('common.close')}
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
              >
                {mode === 'recommendations_only' ? t('pluginStore.skipNow') : t('common.cancel')}
              </Button>
              <Button
                type="button"
                disabled={!canSubmit || submitting}
                onClick={() => void executeInstall(selectedRecs, mode)}
              >
                {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {mode === 'recommendations_only'
                  ? t('pluginStore.installSelectedRecommendations', { count: selectedRecs.length })
                  : t('pluginStore.confirmInstallPlan', {
                      count:
                        1 +
                        requiredSummary.toInstallCount +
                        requiredSummary.toUpgradeCount +
                        selectedRecs.length,
                    })}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
