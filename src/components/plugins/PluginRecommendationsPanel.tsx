import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Download,
  Loader2,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  type BundleInstallResult,
  type PluginDependenciesSnapshot,
  getApiErrorMessage,
  pluginStoreApi,
  pluginsApi,
} from '@/lib/api';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { LabelWithHelp } from '@/components/ui/label-with-help';
import { DepPluginIcon, META_BADGE_CLASS } from './PluginInstallPlanDialog';
import {
  collectThirdPartyReposForSelection,
  computeInitialSelectedRecommendations,
  deselectAllRecommendations,
  isSelectableRecommendation,
  selectAllRecommendations,
} from './installPlanUtils';

interface PluginRecommendationsPanelProps {
  pluginName: string;
  isAdmin: boolean;
  defaultOpen?: boolean;
  onInstalled?: (result: BundleInstallResult) => void;
}

export function PluginRecommendationsPanel({
  pluginName,
  isAdmin,
  defaultOpen = true,
  onInstalled,
}: PluginRecommendationsPanelProps) {
  const { t } = useLanguage();
  const [snapshot, setSnapshot] = useState<PluginDependenciesSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedRecs, setSelectedRecs] = useState<string[]>([]);
  const [thirdPartyApproved, setThirdPartyApproved] = useState(false);
  const [installingRecs, setInstallingRecs] = useState(false);
  const [repairingReq, setRepairingReq] = useState(false);

  const loadSnapshot = useCallback(async () => {
    if (!pluginName) return;
    setLoading(true);
    try {
      const data = await pluginsApi.getPluginDependencies(pluginName);
      setSnapshot(data);
      setSelectedRecs(computeInitialSelectedRecommendations(data.recommended));
      setThirdPartyApproved(false);
    } catch {
      setSnapshot(null);
    } finally {
      setLoading(false);
    }
  }, [pluginName]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const unmetRequired = useMemo(
    () => (snapshot ? snapshot.required.filter((d) => d.status !== 'installed') : []),
    [snapshot],
  );
  const missingRecommended = useMemo(
    () => (snapshot ? snapshot.recommended.filter(isSelectableRecommendation) : []),
    [snapshot],
  );
  const thirdPartyRecRepos = useMemo(
    () =>
      snapshot
        ? collectThirdPartyReposForSelection(
            snapshot.required,
            snapshot.recommended,
            selectedRecs,
            'recommendations_only',
          )
        : [],
    [snapshot, selectedRecs],
  );

  if (loading || !snapshot) return null;
  if (unmetRequired.length === 0 && missingRecommended.length === 0) return null;

  const toggleRec = (id: string, checked: boolean) => {
    setSelectedRecs((prev) =>
      checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((item) => item !== id),
    );
  };

  const handleInstallRecommended = async () => {
    if (selectedRecs.length === 0) return;
    try {
      setInstallingRecs(true);
      const resp = await pluginStoreApi.installBundle({
        plugin_id: snapshot.plugin_name,
        mode: 'recommendations_only',
        selected_recommendations: selectedRecs,
        approved_third_party_repos: thirdPartyApproved ? thirdPartyRecRepos : [],
      });
      if (resp.status === 0) {
        toast.success(resp.msg || t('pluginStore.installSuccess'));
      } else {
        toast.error(getApiErrorMessage(resp, t('pluginStore.installError')));
      }
      if (resp.data && onInstalled) {
        onInstalled(resp.data);
      }
      await loadSnapshot();
    } catch (error) {
      toast.error(getApiErrorMessage(error, t('pluginStore.installError')));
    } finally {
      setInstallingRecs(false);
    }
  };

  const handleRepairRequired = async () => {
    try {
      setRepairingReq(true);
      const reqThirdParty = collectThirdPartyReposForSelection(
        snapshot.required,
        [],
        [],
        'repair_required',
      );
      const resp = await pluginStoreApi.installBundle({
        plugin_id: snapshot.plugin_name,
        mode: 'repair_required',
        approved_third_party_repos: thirdPartyApproved ? reqThirdParty : [],
      });
      if (resp.status === 0) {
        toast.success(resp.msg || t('pluginStore.installSuccess'));
      } else {
        toast.error(getApiErrorMessage(resp, t('pluginStore.installError')));
      }
      if (resp.data && onInstalled) {
        onInstalled(resp.data);
      }
      await loadSnapshot();
    } catch (error) {
      toast.error(getApiErrorMessage(error, t('pluginStore.installError')));
    } finally {
      setRepairingReq(false);
    }
  };

  const canInstallRecs =
    isAdmin &&
    selectedRecs.length > 0 &&
    (thirdPartyRecRepos.length === 0 || thirdPartyApproved) &&
    !installingRecs;

  return (
    <Collapsible
      defaultOpen={defaultOpen}
      className="group/depsPanel rounded-xl border border-amber-500/30 bg-amber-500/5 mb-4"
    >
      <CollapsibleTrigger asChild>
        <div className="flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-amber-500/10 transition-colors rounded-xl">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <Sparkles className="h-4 w-4 text-amber-500 shrink-0" />
            <span className="text-sm font-medium">{t('plugins.depsAndRecommendationsTitle')}</span>
            {unmetRequired.length > 0 && (
              <Badge variant="destructive" className="text-xs font-normal">
                {t('plugins.unmetRequiredBadge', { count: unmetRequired.length })}
              </Badge>
            )}
            {missingRecommended.length > 0 && (
              <Badge
                variant="outline"
                className="text-xs font-normal border-amber-500/50 text-amber-700 dark:text-amber-300"
              >
                {t('plugins.missingRecommendedBadge', { count: missingRecommended.length })}
              </Badge>
            )}
          </div>
          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-200 group-data-[state=open]/depsPanel:rotate-180 shrink-0" />
        </div>
      </CollapsibleTrigger>

      <CollapsibleContent className="px-4 pb-4 space-y-4">
        {unmetRequired.length > 0 && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>{t('plugins.unmetRequiredTitle')}</AlertTitle>
            <AlertDescription className="space-y-2 mt-1">
              <ul className="list-disc pl-4 space-y-1 text-xs">
                {unmetRequired.map((dep) => (
                  <li key={dep.id}>
                    <span className="font-medium">{dep.name}</span>
                    {dep.min_version ? ` (>=${dep.min_version})` : ''} —{' '}
                    {dep.status === 'outdated'
                      ? t('pluginStore.depStatusUpgrade', {
                          current: dep.installed_version || '?',
                          min: dep.min_version,
                        })
                      : dep.reason || dep.status}
                  </li>
                ))}
              </ul>
              {isAdmin && (
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={repairingReq}
                  onClick={() => void handleRepairRequired()}
                >
                  {repairingReq ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Wrench className="h-3.5 w-3.5 mr-1.5" />
                  )}
                  {t('plugins.repairRequiredButton')}
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )}

        {missingRecommended.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <LabelWithHelp
                  label={t('pluginStore.recommendedDepsTitle')}
                  description={t('pluginStore.recommendedDepsHint')}
                  className="text-xs font-semibold"
                />
                <span className="text-xs text-muted-foreground shrink-0">
                  {t('pluginStore.selectedCount', {
                    selected: selectedRecs.length,
                    total: missingRecommended.length,
                  })}
                </span>
              </div>
              {isAdmin && missingRecommended.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs px-2.5"
                    onClick={() => setSelectedRecs(selectAllRecommendations(snapshot.recommended))}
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

            <div className="divide-y divide-border/50 rounded-lg bg-background/60 px-3">
              {missingRecommended.map((rec) => {
                const checked = selectedRecs.includes(rec.id);
                return (
                  <div key={rec.id} className="py-2.5 flex items-start gap-2.5">
                    <Checkbox
                      id={`panel-rec-${pluginName}-${rec.id}`}
                      checked={checked}
                      disabled={!isAdmin}
                      onCheckedChange={(val) => toggleRec(rec.id, val === true)}
                      className="mt-2 shrink-0"
                    />
                    <DepPluginIcon cover={rec.cover} name={rec.name} />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <label
                        htmlFor={`panel-rec-${pluginName}-${rec.id}`}
                        className="flex items-center gap-1.5 flex-wrap cursor-pointer text-sm font-medium"
                      >
                        <span>{rec.name}</span>
                        {rec.kind === 'meta' && (
                          <Badge variant="outline" className={META_BADGE_CLASS}>
                            Meta
                          </Badge>
                        )}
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

            {isAdmin && thirdPartyRecRepos.length > 0 && (
              <Alert variant="destructive">
                <ShieldAlert className="h-4 w-4" />
                <AlertTitle>{t('pluginStore.thirdPartyWarningTitle')}</AlertTitle>
                <AlertDescription className="space-y-2 mt-1">
                  <ul className="list-disc pl-4 font-mono text-xs break-all">
                    {thirdPartyRecRepos.map((repo) => (
                      <li key={repo}>{repo}</li>
                    ))}
                  </ul>
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-medium">
                    <Checkbox
                      checked={thirdPartyApproved}
                      onCheckedChange={(val) => setThirdPartyApproved(val === true)}
                    />
                    <span>{t('pluginStore.thirdPartyApproveCheckbox')}</span>
                  </label>
                </AlertDescription>
              </Alert>
            )}

            {isAdmin && (
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  disabled={!canInstallRecs}
                  onClick={() => void handleInstallRecommended()}
                >
                  {installingRecs ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5 mr-1.5" />
                  )}
                  {t('pluginStore.installSelectedRecommendations', {
                    count: selectedRecs.length,
                  })}
                </Button>
              </div>
            )}
          </div>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
