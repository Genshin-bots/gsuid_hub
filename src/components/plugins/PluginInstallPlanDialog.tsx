import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  Loader2,
  Lock,
  Package,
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
import { ScrollArea } from '@/components/ui/scroll-area';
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
      <DialogContent className="w-[94vw] max-w-2xl max-h-[88vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-5 pb-3 border-b shrink-0">
          <div className="flex items-center gap-2 pr-6">
            <Package className="h-5 w-5 text-primary shrink-0" />
            <DialogTitle className="truncate">
              {mode === 'recommendations_only'
                ? t('pluginStore.recPromptTitle', { name: plan.target.name })
                : t('pluginStore.installPlanTitle', { name: plan.target.name })}
            </DialogTitle>
            {plan.target.kind === 'meta' && (
              <Badge variant="secondary" className="text-xs shrink-0">
                Meta
              </Badge>
            )}
          </div>
          <DialogDescription>
            {mode === 'recommendations_only'
              ? t('pluginStore.recPromptDesc')
              : plan.target.description || t('pluginStore.installPlanDesc')}
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="flex-1 min-h-0 px-6 py-4">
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
              <div className="space-y-2">
                {result.items.map((item) => (
                  <div
                    key={`${item.role}:${item.id}`}
                    className="flex items-start gap-2.5 rounded-lg border p-3 text-sm"
                  >
                    {item.ok ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium">{item.id}</span>
                        <Badge variant="outline" className="text-xs font-normal">
                          {item.role}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1 whitespace-pre-wrap break-words">
                        {item.msg}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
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
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Lock className="h-4 w-4 text-primary" />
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
                  <div className="space-y-2">
                    {plan.required.map((dep) => (
                      <div
                        key={dep.id}
                        className="rounded-lg border bg-muted/20 p-3 flex items-start gap-3"
                      >
                        <Checkbox checked disabled className="mt-0.5" />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium text-sm">{dep.name}</span>
                            {dep.kind === 'meta' && (
                              <Badge variant="secondary" className="text-[11px] px-1.5 py-0">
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
                            <p className="text-xs text-muted-foreground">{dep.reason}</p>
                          )}
                          {dep.required_by.length > 0 && (
                            <p className="text-[11px] text-muted-foreground/80">
                              {t('pluginStore.requiredByLabel', {
                                list: dep.required_by.join(', '),
                              })}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {showRecommendedSection && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Sparkles className="h-4 w-4 text-amber-500" />
                      <span>{t('pluginStore.recommendedDepsTitle')}</span>
                      <span className="text-xs font-normal text-muted-foreground">
                        {t('pluginStore.selectedCount', {
                          selected: selectedRecs.length,
                          total: selectableRecs.length,
                        })}
                      </span>
                    </div>
                    {selectableRecs.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs px-2.5"
                          onClick={() =>
                            setSelectedRecs(selectAllRecommendations(plan.recommended))
                          }
                        >
                          {t('pluginStore.selectAll')}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs px-2.5"
                          onClick={() => setSelectedRecs(deselectAllRecommendations())}
                        >
                          {t('pluginStore.deselectAll')}
                        </Button>
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t('pluginStore.recommendedDepsHint')}
                  </p>
                  <div className="space-y-2">
                    {plan.recommended.map((rec) => {
                      const selectable = isSelectableRecommendation(rec);
                      const checked = selectable && selectedRecs.includes(rec.id);
                      return (
                        <div
                          key={rec.id}
                          className={`rounded-lg border p-3 flex items-start gap-3 transition-colors ${
                            selectable ? 'hover:bg-muted/30' : 'opacity-60 bg-muted/10'
                          }`}
                        >
                          <Checkbox
                            id={`rec-${rec.id}`}
                            checked={rec.status === 'installed' ? true : checked}
                            disabled={!selectable}
                            onCheckedChange={(val) => toggleRec(rec.id, val === true)}
                            className="mt-0.5"
                          />
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <label
                              htmlFor={`rec-${rec.id}`}
                              className={`flex items-center gap-2 flex-wrap ${
                                selectable ? 'cursor-pointer' : 'cursor-default'
                              }`}
                            >
                              <span className="font-medium text-sm">{rec.name}</span>
                              {rec.kind === 'meta' && (
                                <Badge variant="secondary" className="text-[11px] px-1.5 py-0">
                                  Meta
                                </Badge>
                              )}
                              {renderStatusBadge(rec)}
                            </label>
                            <div className="rounded-md bg-amber-500/10 border border-amber-500/20 px-2.5 py-1.5 text-xs text-amber-800 dark:text-amber-200">
                              <span className="font-medium">
                                {t('pluginStore.impactIfSkipped')}
                              </span>
                              {rec.reason}
                            </div>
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

        <DialogFooter className="px-6 py-4 border-t shrink-0 gap-2">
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
