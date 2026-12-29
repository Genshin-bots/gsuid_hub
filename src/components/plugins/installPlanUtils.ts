import type {
  BundleInstallMode,
  BundleInstallResult,
  InstallPlanDepItem,
  PluginInstallPlan,
  StorePlugin,
} from '@/lib/api';

export interface StoreCardDepSummary {
  installedUnmetRequiredCount: number;
  installedMissingRecommendedCount: number;
  previewRequiredIds: string[];
  previewRecommendedIds: string[];
}

/** 计算商店卡片应展示的依赖/推荐徽标状态：已装展示缺失计数，未装展示商店预声明清单。 */
export function summarizeStoreCardDeps(
  plugin: Pick<
    StorePlugin,
    | 'installed'
    | 'unmet_required_count'
    | 'missing_recommended_count'
    | 'required_plugins'
    | 'recommended_plugins'
  >,
): StoreCardDepSummary {
  const requiredIds = Array.isArray(plugin.required_plugins)
    ? plugin.required_plugins.filter(
        (id): id is string => typeof id === 'string' && id.trim() !== '',
      )
    : [];
  const recommendedIds = Array.isArray(plugin.recommended_plugins)
    ? plugin.recommended_plugins.filter(
        (id): id is string => typeof id === 'string' && id.trim() !== '',
      )
    : [];
  if (plugin.installed) {
    return {
      installedUnmetRequiredCount: Math.max(0, plugin.unmet_required_count ?? 0),
      installedMissingRecommendedCount: Math.max(0, plugin.missing_recommended_count ?? 0),
      previewRequiredIds: [],
      previewRecommendedIds: [],
    };
  }
  return {
    installedUnmetRequiredCount: 0,
    installedMissingRecommendedCount: 0,
    previewRequiredIds: requiredIds,
    previewRecommendedIds: recommendedIds,
  };
}

/** 建立「小写插件 ID / provides 名 → 商店封面」索引；真实 ID 优先于 provides。 */
export function buildPluginCoverMap(
  plugins: Pick<StorePlugin, 'id' | 'provides' | 'cover'>[],
): Record<string, string> {
  const byId: Record<string, string> = {};
  const byProvides: Record<string, string> = {};
  for (const { id, provides, cover } of plugins) {
    if (!cover) continue;
    if (id) byId[id.toLowerCase()] = cover;
    if (provides) byProvides[provides.toLowerCase()] = cover;
  }
  return { ...byProvides, ...byId };
}

/** 判断单个推荐插件当前是否可参与勾选安装或升级。 */
export function isSelectableRecommendation(dep: InstallPlanDepItem): boolean {
  return dep.status === 'not_installed' || dep.status === 'outdated';
}

/** 计算初始勾选的推荐插件 ID（默认勾选作者 default_checked !== false 的未装/待升级项）。 */
export function computeInitialSelectedRecommendations(recommended: InstallPlanDepItem[]): string[] {
  return recommended
    .filter((item) => isSelectableRecommendation(item) && item.default_checked !== false)
    .map((item) => item.id);
}

/** 全选所有可安装的推荐插件。 */
export function selectAllRecommendations(recommended: InstallPlanDepItem[]): string[] {
  return recommended.filter(isSelectableRecommendation).map((item) => item.id);
}

/** 全取消推荐插件勾选。 */
export function deselectAllRecommendations(): string[] {
  return [];
}

export interface RequiredSummary {
  toInstallCount: number;
  toUpgradeCount: number;
  readyCount: number;
  blockedCount: number;
}

/** 汇总必需依赖的安装/升级/就绪/阻塞数量。 */
export function summarizeRequiredChanges(required: InstallPlanDepItem[]): RequiredSummary {
  let toInstallCount = 0;
  let toUpgradeCount = 0;
  let readyCount = 0;
  let blockedCount = 0;
  for (const dep of required) {
    if (dep.status === 'installed') readyCount += 1;
    else if (dep.status === 'not_installed') toInstallCount += 1;
    else if (dep.status === 'outdated') toUpgradeCount += 1;
    else blockedCount += 1;
  }
  return { toInstallCount, toUpgradeCount, readyCount, blockedCount };
}

/** 收集当前拟安装项涉及的所有非商店第三方仓库 URL（用于 D4 显式确认与透传后端）。 */
export function collectThirdPartyReposForSelection(
  required: InstallPlanDepItem[],
  recommended: InstallPlanDepItem[],
  selectedRecIds: string[],
  mode: BundleInstallMode = 'full',
): string[] {
  const selectedSet = new Set(selectedRecIds.map((id) => id.toLowerCase()));
  const repos: string[] = [];
  const pushRepo = (dep: InstallPlanDepItem) => {
    if (
      dep.is_third_party &&
      dep.link &&
      dep.status === 'not_installed' &&
      !repos.includes(dep.link)
    ) {
      repos.push(dep.link);
    }
  };

  if (mode === 'full' || mode === 'repair_required') {
    for (const req of required) {
      pushRepo(req);
    }
  }
  if (mode === 'full' || mode === 'recommendations_only') {
    for (const rec of recommended) {
      if (!selectedSet.has(rec.id.toLowerCase())) continue;
      pushRepo(rec);
      for (const extra of rec.extra_required || []) {
        pushRepo(extra);
      }
    }
  }
  return repos;
}

/** 判断当前弹窗状态是否允许提交安装请求。 */
export function canSubmitInstallPlan(
  plan: PluginInstallPlan,
  selectedRecIds: string[],
  thirdPartyApproved: boolean,
  mode: BundleInstallMode = 'full',
): boolean {
  if (mode !== 'recommendations_only' && !plan.can_install) {
    return false;
  }
  if (mode === 'recommendations_only' && selectedRecIds.length === 0) {
    return false;
  }
  const thirdPartyRepos = collectThirdPartyReposForSelection(
    plan.required,
    plan.recommended,
    selectedRecIds,
    mode,
  );
  if (thirdPartyRepos.length > 0 && !thirdPartyApproved) {
    return false;
  }
  return true;
}

/** 提取本次组合安装中失败的推荐插件 ID，供一键重试。 */
export function computeFailedRecommendationIds(result: BundleInstallResult | null): string[] {
  if (!result) return [];
  return result.items
    .filter((item) => item.role === 'recommended' && !item.ok && !item.skipped)
    .map((item) => item.id);
}
