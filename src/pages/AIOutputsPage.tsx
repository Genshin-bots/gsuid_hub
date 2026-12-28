/**
 * /ai-artifacts —— AI 产出物与工具落盘（合并页）
 *
 * 原 /ai-artifacts 与 /ai-tool-outputs 合并：页面壳（标题 / 页签 / 常驻筛选组）只有一份，
 * 数据面板按 TabButtonGroup 页签切换。产出物、工具落盘、自主行动后端不同，
 * 因此各留一块面板，不合成一张表。「关系温度」从 /ai-runtime（现 /ai-debug）挪入，
 * 作为最后一个页签——它属于 AI 运行产物（人格关系分），不是运维诊断。
 *
 * 页签走 `?tab=`（toolOutputs / autonomy / relationship），因此：
 * - 侧边栏只有一个入口（/ai-artifacts），pathname 不变，展开态侧栏高亮稳定；
 * - /ai-tool-outputs 旧深链重定向过来，cognition.ts 的 to_ / sa_ 跳转仍落在工具落盘页签；
 * - 分享 / 刷新 URL 能回到同一个页签。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Compass, FileSearch, Heart, PackageOpen } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';

import { useLanguage } from '@/contexts/LanguageContext';
import { PinnedPage } from '@/components/layout/PinnedPage';
import { cn } from '@/lib/utils';
import {
  TabButtonGroup,
  type TabButtonOption,
  tabToolbarGroupWrapShrinkClass,
} from '@/components/ui/TabButtonGroup';
import { aiArtifactsApi, aiToolOutputsApi, capabilityAgentsApi } from '@/lib/api';
import { resolveKindIconPlugin } from '@/components/ai-history/taskFilter';
import {
  ArtifactsFilters,
  ArtifactsPanel,
  type ArtifactsPanelProps,
} from './AIOutputs/ArtifactsPanel';
import {
  ToolOutputsFilters,
  ToolOutputsPanel,
  type ToolOutputsPanelProps,
} from './AIOutputs/ToolOutputsPanel';
import { AutonomyFilters, AutonomyPanel, type AutonomyPanelProps } from './AIOutputs/AutonomyPanel';
import { RelationshipPanel } from './AIOutputs/RelationshipPanel';
import {
  ARTIFACT_KIND_ALL,
  AUTONOMY_PERSONA_ALL,
  DEFAULT_ARTIFACT_KINDS,
  TOOL_ALL,
} from './AIOutputs/constants';

const TAB_OUTPUTS = 'toolOutputs';
const TAB_AUTONOMY = 'autonomy';
const TAB_RELATIONSHIP = 'relationship';

function pageTab(
  value: string | null,
): 'artifacts' | typeof TAB_OUTPUTS | typeof TAB_AUTONOMY | typeof TAB_RELATIONSHIP {
  if (value === TAB_OUTPUTS) return TAB_OUTPUTS;
  if (value === TAB_AUTONOMY) return TAB_AUTONOMY;
  if (value === TAB_RELATIONSHIP) return TAB_RELATIONSHIP;
  return 'artifacts';
}

export default function AIOutputsPage() {
  const { t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  // 产出物是默认页签，URL 保持干净；只有切到工具落盘才带 ?tab=
  const tab = pageTab(searchParams.get('tab'));
  const urlRootTaskId = (searchParams.get('root_task_id') ?? '').trim();

  const changeTab = useCallback(
    (value: string) => {
      if (value === TAB_OUTPUTS || value === TAB_AUTONOMY || value === TAB_RELATIONSHIP) {
        setSearchParams({ tab: value }, { replace: true });
        return;
      }
      setSearchParams({}, { replace: true });
    },
    [setSearchParams],
  );

  // ── 产出物面板的筛选状态（筛选组在常驻区，故提升到这里） ──────────────
  const [artifactsKeyword, setArtifactsKeyword] = useState('');
  const [artifactsKeywordDraft, setArtifactsKeywordDraft] = useState('');
  const [artifactsSearchBody, setArtifactsSearchBody] = useState(false);
  const [artifactsDateFrom, setArtifactsDateFrom] = useState('');
  const [artifactsDateTo, setArtifactsDateTo] = useState('');
  const [artifactKind, setArtifactKind] = useState(ARTIFACT_KIND_ALL);
  const [artifactKinds, setArtifactKinds] = useState<string[]>([...DEFAULT_ARTIFACT_KINDS]);
  const [fromProfile, setFromProfile] = useState('');
  const [fromProfiles, setFromProfiles] = useState<string[]>([]);
  /** from_profile（= AgentNode node_id）→ ICON 插件名；查不到节点的历史产出物留空走兜底图标 */
  const [profileIconPlugins, setProfileIconPlugins] = useState<Record<string, string>>({});
  const [artifactsExpired, setArtifactsExpired] = useState(false);
  const [artifactsOffset, setArtifactsOffset] = useState(0);
  const [artifactsRefreshKey, setArtifactsRefreshKey] = useState(0);
  const lastUrlRootRef = useRef(urlRootTaskId);

  useEffect(() => {
    if (urlRootTaskId === lastUrlRootRef.current) return;
    lastUrlRootRef.current = urlRootTaskId;
    setArtifactsOffset(0);
  }, [urlRootTaskId]);

  const clearUrlRootTaskId = useCallback(() => {
    const next = new URLSearchParams(searchParams);
    next.delete('root_task_id');
    setSearchParams(next, { replace: true });
    setArtifactsOffset(0);
  }, [searchParams, setSearchParams]);

  const bumpArtifactsRefresh = useCallback(() => setArtifactsRefreshKey((k) => k + 1), []);
  const submitArtifactsSearch = useCallback(() => {
    setArtifactsOffset(0);
    setArtifactsKeyword(artifactsKeywordDraft.trim());
    bumpArtifactsRefresh();
  }, [artifactsKeywordDraft, bumpArtifactsRefresh]);
  const clearArtifactsSearch = useCallback(() => {
    setArtifactsKeywordDraft('');
    setArtifactsKeyword('');
    setArtifactsOffset(0);
  }, []);

  // ── 工具落盘面板的筛选状态 ───────────────────────────────────────────
  const [keyword, setKeyword] = useState('');
  const [keywordDraft, setKeywordDraft] = useState('');
  const [outputsSearchBody, setOutputsSearchBody] = useState(false);
  const [outputsDateFrom, setOutputsDateFrom] = useState('');
  const [outputsDateTo, setOutputsDateTo] = useState('');
  const [toolName, setToolName] = useState(TOOL_ALL);
  const [toolNames, setToolNames] = useState<string[]>([]);
  const [outputsExpired, setOutputsExpired] = useState(false);
  const [outputsOffset, setOutputsOffset] = useState(0);
  const [outputsRefreshKey, setOutputsRefreshKey] = useState(0);

  const bumpOutputsRefresh = useCallback(() => setOutputsRefreshKey((k) => k + 1), []);

  const [autonomyPersona, setAutonomyPersona] = useState(AUTONOMY_PERSONA_ALL);
  const [autonomyPersonas, setAutonomyPersonas] = useState<string[]>([]);
  const [autonomyOffset, setAutonomyOffset] = useState(0);
  const [autonomyRefreshKey, setAutonomyRefreshKey] = useState(0);
  const refreshAutonomy = useCallback(() => {
    setAutonomyOffset(0);
    setAutonomyRefreshKey((k) => k + 1);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await aiToolOutputsApi.toolNames();
        setToolNames(res.tool_names ?? []);
      } catch {
        // 后端未升级时忽略
      }
    })();
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await aiArtifactsApi.fromProfiles({ includeExpired: artifactsExpired });
        if (cancelled) return;
        setFromProfiles((res.items ?? []).map((item) => item.from_profile).filter(Boolean));
        if (Array.isArray(res.artifact_kinds) && res.artifact_kinds.length > 0) {
          const merged = Array.from(new Set([...DEFAULT_ARTIFACT_KINDS, ...res.artifact_kinds]));
          setArtifactKinds(merged);
        }
      } catch (e) {
        if (cancelled) return;
        setFromProfiles([]);
        console.warn('[AIArtifacts] from-profiles unavailable, backend may need upgrade:', e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [artifactsExpired, artifactsRefreshKey]);

  // From 下拉要挂插件 ICON：产出物只存 node_id，插件名去 AgentNode 注册表查（进程内存，只拉一次）
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await capabilityAgentsApi.getList();
        if (cancelled) return;
        const map: Record<string, string> = {};
        for (const node of res.items ?? []) {
          const iconPlugin = resolveKindIconPlugin({
            node_source: node.source,
            plugin: node.plugin,
          });
          if (node.node_id && iconPlugin) map[node.node_id] = iconPlugin;
        }
        setProfileIconPlugins(map);
      } catch (e) {
        if (cancelled) return;
        setProfileIconPlugins({});
        console.warn('[AIArtifacts] capability-agents unavailable, From icons fall back:', e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /** 回车 / 「查询」：回到第一页并重新提交关键词（词没变时靠 refreshKey 仍会重查） */
  const submitToolOutputsSearch = useCallback(() => {
    setOutputsOffset(0);
    setKeyword(keywordDraft.trim());
    bumpOutputsRefresh();
  }, [keywordDraft, bumpOutputsRefresh]);
  const clearToolOutputsSearch = useCallback(() => {
    setKeywordDraft('');
    setKeyword('');
    setOutputsOffset(0);
  }, []);

  /** 切换「搜正文」时同步已输入但未按回车的草稿词，并在有词变化时回第一页。 */
  const toggleSearchBody = (
    next: boolean,
    draft: string,
    committed: string,
    setSearchBody: (v: boolean) => void,
    setCommitted: (v: string) => void,
    setOffset: (v: number) => void,
  ) => {
    setSearchBody(next);
    const nextKw = draft.trim();
    if (nextKw !== committed) {
      setCommitted(nextKw);
      setOffset(0);
    } else if (nextKw) {
      setOffset(0);
    }
  };

  const artifactsProps: ArtifactsPanelProps = {
    rootTaskId: urlRootTaskId,
    onClearRootTaskId: clearUrlRootTaskId,
    keyword: artifactsKeyword,
    keywordDraft: artifactsKeywordDraft,
    onKeywordDraftChange: setArtifactsKeywordDraft,
    onSearch: submitArtifactsSearch,
    onClearSearch: clearArtifactsSearch,
    searchBody: artifactsSearchBody,
    onSearchBodyChange: (value) =>
      toggleSearchBody(
        value,
        artifactsKeywordDraft,
        artifactsKeyword,
        setArtifactsSearchBody,
        setArtifactsKeyword,
        setArtifactsOffset,
      ),
    createdFrom: artifactsDateFrom,
    createdTo: artifactsDateTo,
    onCreatedRangeChange: ({ from, to }) => {
      setArtifactsDateFrom(from);
      setArtifactsDateTo(to);
      setArtifactsOffset(0);
    },
    artifactKind,
    onArtifactKindChange: (value) => {
      setArtifactKind(value);
      setArtifactsOffset(0);
    },
    artifactKinds,
    fromProfile,
    onFromProfileChange: (value) => {
      setFromProfile(value);
      setArtifactsOffset(0);
    },
    fromProfiles,
    profileIconPlugins,
    includeExpired: artifactsExpired,
    onIncludeExpiredChange: (value) => {
      setArtifactsExpired(value);
      setArtifactsOffset(0);
    },
    offset: artifactsOffset,
    onOffsetChange: setArtifactsOffset,
    refreshKey: artifactsRefreshKey,
    onRefresh: bumpArtifactsRefresh,
  };

  const toolOutputsProps: ToolOutputsPanelProps = {
    keyword,
    keywordDraft,
    onKeywordDraftChange: setKeywordDraft,
    onSearch: submitToolOutputsSearch,
    onClearSearch: clearToolOutputsSearch,
    searchBody: outputsSearchBody,
    onSearchBodyChange: (value) =>
      toggleSearchBody(
        value,
        keywordDraft,
        keyword,
        setOutputsSearchBody,
        setKeyword,
        setOutputsOffset,
      ),
    createdFrom: outputsDateFrom,
    createdTo: outputsDateTo,
    onCreatedRangeChange: ({ from, to }) => {
      setOutputsDateFrom(from);
      setOutputsDateTo(to);
      setOutputsOffset(0);
    },
    toolName,
    onToolNameChange: (value) => {
      setToolName(value);
      setOutputsOffset(0);
    },
    toolNames,
    includeExpired: outputsExpired,
    onIncludeExpiredChange: (value) => {
      setOutputsExpired(value);
      setOutputsOffset(0);
    },
    offset: outputsOffset,
    onOffsetChange: setOutputsOffset,
    refreshKey: outputsRefreshKey,
    onRefresh: bumpOutputsRefresh,
  };

  const autonomyProps: AutonomyPanelProps = {
    personaName: autonomyPersona,
    onPersonaNameChange: (value) => {
      setAutonomyPersona(value);
      setAutonomyOffset(0);
    },
    personaNames: autonomyPersonas,
    onPersonaNames: setAutonomyPersonas,
    offset: autonomyOffset,
    onOffsetChange: setAutonomyOffset,
    refreshKey: autonomyRefreshKey,
    onRefresh: refreshAutonomy,
  };

  const tabOptions: TabButtonOption[] = [
    {
      value: 'artifacts',
      label: t('aiArtifacts.title'),
      icon: <PackageOpen className="h-4 w-4" />,
    },
    {
      value: 'toolOutputs',
      label: t('aiToolOutputs.title'),
      icon: <FileSearch className="h-4 w-4" />,
    },
    {
      value: TAB_AUTONOMY,
      label: t('aiAutonomy.title'),
      icon: <Compass className="h-4 w-4" />,
    },
    {
      value: TAB_RELATIONSHIP,
      label: t('aiRuntime.tabs.relationship'),
      icon: <Heart className="h-4 w-4" />,
    },
  ];

  return (
    <PinnedPage
      header={
        <div className="min-w-0">
          <h1 className="text-3xl font-bold flex items-center gap-3">
            <PackageOpen className="w-8 h-8 shrink-0" />
            {t('aiOutputs.title')}
          </h1>
          <p className="text-muted-foreground mt-1">{t('aiOutputs.description')}</p>
        </div>
      }
      toolbar={
        <div
          className={cn(
            'flex w-full min-w-0 items-center justify-between gap-2',
            tab === TAB_AUTONOMY && 'max-md:flex-wrap',
          )}
        >
          <div className={cn(tabToolbarGroupWrapShrinkClass, 'flex-1')}>
            <TabButtonGroup
              options={tabOptions}
              value={tab}
              onValueChange={changeTab}
              collapseOnMobile
              className="md:flex-nowrap"
            />
          </div>
          {tab === 'artifacts' ? (
            <ArtifactsFilters {...artifactsProps} />
          ) : tab === TAB_OUTPUTS ? (
            <ToolOutputsFilters {...toolOutputsProps} />
          ) : tab === TAB_AUTONOMY ? (
            <div className="flex min-w-0 flex-1 items-center justify-end">
              <AutonomyFilters {...autonomyProps} />
            </div>
          ) : null}
        </div>
      }
    >
      {tab === 'artifacts' ? (
        <ArtifactsPanel {...artifactsProps} />
      ) : tab === TAB_OUTPUTS ? (
        <ToolOutputsPanel {...toolOutputsProps} />
      ) : tab === TAB_AUTONOMY ? (
        <AutonomyPanel {...autonomyProps} />
      ) : (
        <RelationshipPanel />
      )}
    </PinnedPage>
  );
}
