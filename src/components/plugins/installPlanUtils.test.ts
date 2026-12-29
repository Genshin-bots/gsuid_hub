import { describe, expect, it } from 'vitest';
import type { BundleInstallResult, InstallPlanDepItem, PluginInstallPlan } from '@/lib/api';
import {
  buildPluginCoverMap,
  canSubmitInstallPlan,
  collectThirdPartyReposForSelection,
  computeFailedRecommendationIds,
  computeInitialSelectedRecommendations,
  deselectAllRecommendations,
  selectAllRecommendations,
  summarizeRequiredChanges,
  summarizeStoreCardDeps,
} from './installPlanUtils';

function makeDep(overrides: Partial<InstallPlanDepItem>): InstallPlanDepItem {
  return {
    id: 'demo_dep',
    name: 'demo_dep',
    description: '',
    author: 'demo',
    link: 'https://github.com/demo/demo_dep',
    branch: 'main',
    cover: '',
    kind: 'plugin',
    provides: null,
    in_store: true,
    is_third_party: false,
    status: 'not_installed',
    installed_version: '',
    min_version: '',
    reason: '测试推荐理由',
    required_by: [],
    recommended_by: ['DemoPlugin'],
    extra_required: [],
    depth: 1,
    default_checked: true,
    locked: false,
    ...overrides,
  };
}

function makePlan(overrides: Partial<PluginInstallPlan> = {}): PluginInstallPlan {
  return {
    target: {
      id: 'DemoPlugin',
      name: 'DemoPlugin',
      description: '测试插件',
      author: 'demo',
      link: 'https://github.com/demo/DemoPlugin',
      branch: 'main',
      cover: '',
      kind: 'plugin',
      provides: null,
      in_store: true,
      installed_version: '',
      status: 'not_installed',
    },
    manifest_source: 'remote_toml',
    manifest_warning: null,
    can_install: true,
    blocking_reasons: [],
    needs_confirmation: true,
    required: [],
    recommended: [],
    ...overrides,
  };
}

describe('installPlanUtils', () => {
  it('computes default selection, select-all, and deselect-all while skipping installed/disabled items', () => {
    const recs = [
      makeDep({ id: 'rec_a', status: 'not_installed', default_checked: true }),
      makeDep({ id: 'rec_b', status: 'not_installed', default_checked: false }),
      makeDep({ id: 'rec_c', status: 'outdated', default_checked: true }),
      makeDep({ id: 'rec_installed', status: 'installed', default_checked: true }),
      makeDep({ id: 'rec_disabled', status: 'disabled', default_checked: true }),
    ];

    expect(computeInitialSelectedRecommendations(recs)).toEqual(['rec_a', 'rec_c']);
    expect(selectAllRecommendations(recs)).toEqual(['rec_a', 'rec_b', 'rec_c']);
    expect(deselectAllRecommendations()).toEqual([]);
  });

  it('summarizes required dependency states accurately', () => {
    const required = [
      makeDep({ id: 'r1', status: 'installed', locked: true }),
      makeDep({ id: 'r2', status: 'not_installed', locked: true }),
      makeDep({ id: 'r3', status: 'outdated', min_version: '0.2.0', locked: true }),
      makeDep({ id: 'r4', status: 'disabled', locked: true }),
    ];
    expect(summarizeRequiredChanges(required)).toEqual({
      toInstallCount: 1,
      toUpgradeCount: 1,
      readyCount: 1,
      blockedCount: 1,
    });
  });

  it('enforces D4 third-party approval gate for required, selected recommendations, and extra_required', () => {
    const tpReq = makeDep({
      id: 'custom_meta',
      in_store: false,
      is_third_party: true,
      link: 'https://github.com/org/custom_meta',
      status: 'not_installed',
      locked: true,
    });
    const tpExtra = makeDep({
      id: 'extra_tp',
      in_store: false,
      is_third_party: true,
      link: 'https://github.com/org/extra_tp',
      status: 'not_installed',
    });
    const recWithExtra = makeDep({
      id: 'rec_with_extra',
      status: 'not_installed',
      extra_required: [tpExtra],
    });
    const plan = makePlan({ required: [tpReq], recommended: [recWithExtra] });

    expect(collectThirdPartyReposForSelection(plan.required, plan.recommended, [], 'full')).toEqual(
      ['https://github.com/org/custom_meta'],
    );
    expect(
      collectThirdPartyReposForSelection(
        plan.required,
        plan.recommended,
        ['rec_with_extra'],
        'full',
      ),
    ).toEqual(['https://github.com/org/custom_meta', 'https://github.com/org/extra_tp']);

    expect(canSubmitInstallPlan(plan, ['rec_with_extra'], false, 'full')).toBe(false);
    expect(canSubmitInstallPlan(plan, ['rec_with_extra'], true, 'full')).toBe(true);

    // recommendations_only mode ignores target's required repos and checks only selected recommendations
    expect(canSubmitInstallPlan(plan, [], true, 'recommendations_only')).toBe(false);
    expect(canSubmitInstallPlan(plan, ['rec_with_extra'], false, 'recommendations_only')).toBe(
      false,
    );
    expect(canSubmitInstallPlan(plan, ['rec_with_extra'], true, 'recommendations_only')).toBe(true);
  });

  it('extracts failed recommendation IDs for retry', () => {
    const result: BundleInstallResult = {
      target_id: 'DemoPlugin',
      target_ok: true,
      installed_ids: ['DemoPlugin'],
      upgraded_ids: [],
      partial_failure: true,
      restart_recommended: false,
      post_discovered_recommendations: [],
      items: [
        {
          id: 'DemoPlugin',
          role: 'target',
          action: 'install',
          ok: true,
          skipped: false,
          msg: 'ok',
        },
        {
          id: 'rec_ok',
          role: 'recommended',
          action: 'install',
          ok: true,
          skipped: false,
          msg: 'ok',
        },
        {
          id: 'rec_fail',
          role: 'recommended',
          action: 'install',
          ok: false,
          skipped: false,
          msg: 'err',
        },
      ],
    };
    expect(computeFailedRecommendationIds(result)).toEqual(['rec_fail']);
  });

  it('summarizes store card dependency badges separately for uninstalled preview and installed gaps', () => {
    expect(
      summarizeStoreCardDeps({
        installed: false,
        required_plugins: ['core_mihoyo', ''],
        recommended_plugins: ['GsMail'],
        unmet_required_count: 1,
        missing_recommended_count: 1,
      }),
    ).toEqual({
      installedUnmetRequiredCount: 0,
      installedMissingRecommendedCount: 0,
      previewRequiredIds: ['core_mihoyo'],
      previewRecommendedIds: ['GsMail'],
    });

    expect(
      summarizeStoreCardDeps({
        installed: true,
        required_plugins: ['core_mihoyo'],
        recommended_plugins: ['GsMail'],
        unmet_required_count: 1,
        missing_recommended_count: 2,
      }),
    ).toEqual({
      installedUnmetRequiredCount: 1,
      installedMissingRecommendedCount: 2,
      previewRequiredIds: [],
      previewRecommendedIds: [],
    });
  });
});

describe('buildPluginCoverMap', () => {
  it('ID 不区分大小写、支持 provides，且真实 ID 优先', () => {
    expect(
      buildPluginCoverMap([
        { id: 'Core_Demo', cover: 'core.png' },
        { id: 'MetaDemo', provides: 'demo_api', cover: 'meta.png' },
        { id: 'OtherDemo', provides: 'core_demo', cover: 'other.png' },
        { id: 'NoCover', cover: '' },
      ]),
    ).toEqual({
      core_demo: 'core.png',
      metademo: 'meta.png',
      demo_api: 'meta.png',
      otherdemo: 'other.png',
    });
  });
});
