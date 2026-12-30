/**
 * Demo（演示）模式 Mock Server。
 *
 * 仅在 `import.meta.env.VITE_DEMO` 为真时，由 `main.tsx` 调用 `installMockServer()`。
 * 机制（见 plans/interactive-hub-showcase.md §4.2）：
 *   覆写全局 `window.fetch` → 拦截所有 `/api/*` 请求，按「method + 路径正则」匹配路由表，
 *   统一包成后端封套 `{ status: 0, msg: 'ok', data }`。非 `/api` 请求透传给原生 fetch。
 *
 * 为什么覆写全局 fetch 而非在 ApiClient 注入：api.ts 里除了 ApiClient 的请求，还有约 7 处
 * 内联 fetch（头像 / 品牌图标 / 表情包上传导入 / AI 图片上传）绕过了 ApiClient，覆写全局能一网打尽，
 * 且对 api.ts 零侵入。普通构建下本文件不会被引用（main.tsx 的 if 分支被 tree-shake）。
 */
import {
  // 看板：复用 mockData 已有生成器
  generateKeyMetrics,
  generateMonthlyCommandData,
  generateMonthlyUserGroupData,
  generateDailyCommandUsage,
  generateDailyGroupCommandTriggers,
  generateDailyPersonalCommandTriggers,
  mockLocalYmd,
} from './mockData';
import {
  DEMO_USER,
  generateVersionInfo,
  generateActiveBots,
  generateBrandInfo,
  generateAIWizardStatus,
  generateDashboardBots,
  generatePluginList,
  generatePluginDetail,
  generateThemeConfig,
  generateThemePresets,
  applyThemePreset,
  generateDatabasePlugins,
  generateTableMetadata,
  generateTableData,
  generateTableCsv,
  generateMemoryScopes,
  generateMemoryStats,
  generateMemoryEntities,
  generateMemoryEdges,
  generateMemoryEpisodes,
  generateMemoryPreferences,
  generateMemoryCategories,
  generateMemeList,
  generateMemePersonas,
  generateMemeStats,
  generateMemeDetail,
  updateDemoMeme,
  batchUpdateDemoMemes,
  batchRetagDemoMemes,
  batchDeleteDemoMemes,
  deleteDemoMeme,
  countDemoPackMembers,
  // Tier 2 · 补 demo 必崩页面所需 mock
  generateLogEntries,
  generateLogDates,
  generateLogSources,
  generateLogLevels,
  generateLogStats,
  generateLogConfig,
  applyLogConfig,
  generateErrorReports,
  generateErrorReportDetail,
  generateErrorReportDates,
  generatePersonaList,
  generatePersonaDetail,
  generatePersonaConfig,
  generatePersonaConfigAll,
  applyPersonaConfigUpdate,
  generateGlobalPersonaConfig,
  generatePlaceholderPreview,
  generatePromptGroups,
  generatePromptGroupDetail,
  applyPromptGroupCreate,
  applyPromptGroupSave,
  generatePersonaSettings,
  applyPersonaSettings,
  applyPersonaCopy,
  generateMCPConfigList,
  generateMCPConfigDetail,
  generateMCPPresets,
  generateAIStatisticsSummary,
  generateTokenByModel,
  generateTokenByType,
  generateActiveUsers,
  generateTriggerDistribution,
  generateIntentDistribution,
  generateErrorStats,
  generateHeartbeatStats,
  generateRAGStats,
  generateRagDocuments,
  generateStatisticsHistory,
  generateTokenByRange,
  generatePerformanceHourly,
  generatePerformanceHourlyRange,
  generateBudgetConfig,
  generateBudgetRules,
  generateBudgetWhitelist,
  generateBudgetOverview,
  generateBackupFileTree,
  generateBackupFiles,
  generateBackupConfig,
  generateBackupHints,
  generateRestorePreview,
  generateRestoreResult,
  generateKanbanBoard,
  generateKanbanTaskDetail,
  generateKanbanCandidates,
  generateKanbanWorkspaceFiles,
  generateProviderList,
  generateTaskConfig,
  generateProviderConfigsSummary,
  generateProviderConfigDetail,
  generateProviderOptions,
  generateEmbeddingProvider,
  generateEmbeddingLocal,
  generateEmbeddingOpenAI,
  generateEmbeddingSummary,
  generateMCPToolsConfigList,
  generateBatchPushTargets,
  generateAllArtifacts,
  generateArtifactFromProfiles,
  generateOutputsIndexStatus,
  generateAutonomyFeed,
  generateSystemCoreConfig,
  generateSystemCoreConfigOptions,
  applySystemCoreConfigSave,
  generateCoreFrameworkConfigList,
  generateCoreFrameworkConfigDetail,
  applyCoreFrameworkConfigSave,
  generateDemoMcpServerStatus,
} from './demoMock';
import type { StoreMemePack } from '@/lib/api';
import {
  deletePersonaMockBackup,
  generatePersonaResetPreview,
  generatePersonaRestorePreview,
  getPersonaMockActiveJob,
  getPersonaMockJob,
  listPersonaMockBackups,
  resumePersonaMockJob,
  startPersonaMockReset,
  startPersonaMockRestore,
} from './demoMockPersonaReset';

type Ctx = { url: URL; method: string; body: unknown };
type Handler = (ctx: Ctx) => unknown | Response;
interface Route {
  m: string;
  re: RegExp;
  h: Handler;
}

const pathSeg = (url: URL, index: number) =>
  decodeURIComponent(url.pathname.split('/')[index] ?? '');

const mockUploadDeclared = new Map<string, number>();

const mockMemePacks = [
  {
    pack_id: 'default-pack',
    name: '通用表情包',
    member_count: 1,
    tagged_count: 1,
    bound_personas: [] as string[],
    is_repo_pack: false,
  },
  {
    pack_id: 'collected-pack',
    name: '群聊采集',
    member_count: 0,
    tagged_count: 0,
    bound_personas: [] as string[],
    is_repo_pack: false,
  },
];

// 表情包市场演示数据：48 个包，足够任意列数下翻两页验证整行分页
const mockMemeStorePacks: StoreMemePack[] = Array.from({ length: 48 }, (_, i) => {
  const seriesNames = ['测试系列', '另一系列', ''];
  const series = seriesNames[i % 3];
  const installed = i % 5 === 0 || i % 7 === 0;
  const longName = i % 4 === 0;
  return {
    id: `store-pack-${i}`,
    name: longName ? `系列很长的测试表情包名字${i}` : `测试表情包${i}`,
    series,
    tags: ['演示'],
    alias: ['别名A', '别名B', '别名C'],
    count: 12 + i,
    size_kb: 512 + i * 7,
    repo: 'Genshin-bots/demo-meme-store',
    branch: 'main',
    commit: `demo${String(i).padStart(4, '0')}`,
    has_tags: true,
    cover_url: `/api/meme-store/asset/cover/store-pack-${i}`,
    sheet_url: '',
    installed,
    local_pack_id: installed ? `local-pack-${i}` : null,
    local_pack_name: installed ? `测试表情包${i}` : null,
    bound_personas: installed && i % 2 === 0 ? ['人格甲', '人格乙'] : [],
    hasUpdate: installed && i % 10 === 0,
    status: installed ? 'installed' : 'not_installed',
  };
});

const escapeXmlText = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const demoMemeCoverSvg = (seed: string, label: string) => {
  const hue = [...seed].reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % 360;
  const text = escapeXmlText(Array.from(label).slice(0, 2).join('') || '表情');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><rect width="160" height="160" rx="28" fill="hsl(${hue} 72% 88%)"/><circle cx="118" cy="42" r="34" fill="hsl(${hue} 82% 76%)" opacity="0.55"/><circle cx="38" cy="122" r="42" fill="hsl(${hue} 82% 76%)" opacity="0.35"/><text x="80" y="84" text-anchor="middle" dominant-baseline="middle" font-family="sans-serif" font-size="46" font-weight="700" fill="hsl(${hue} 45% 32%)">${text}</text></svg>`;
};

let mockPluginPrefs: { recent_plugins: string[]; last_edited_plugin: string } = {
  recent_plugins: ['GenshinUID', 'ZZZeroUID', 'StarRailUID', 'SayuStock'],
  last_edited_plugin: 'GenshinUID',
};

// GitHub 连接演示态：device 流程模拟两次 pending 后 connected
const mockGithub = { connected: false, pollCount: 0 };

const mockGithubStars = (repos: unknown) => {
  const stars: Record<string, { count: number | null; starred: boolean | null }> = {};
  if (Array.isArray(repos)) {
    for (const item of repos) {
      if (typeof item !== 'string') continue;
      const hash = [...item].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
      stars[item] = {
        count: 80 + (hash % 3000),
        starred: mockGithub.connected ? hash % 3 === 0 : null,
      };
    }
  }
  return { connected: mockGithub.connected, stars };
};

const DEMO_COGNITION_NODES = [
  {
    id: 101,
    kind: 'entity',
    ref: 'world:GenshinUID:钟离',
    scope_key: '',
    owner_user_id: '',
    title: '钟离',
    summary: '岩神摩拉克斯。公共世界枢纽，正文不在这个节点里。',
    as_of: '5.7',
    source: 'plugin',
    handle: '',
    canon: '',
    decay: 1,
    attachments: [
      {
        id: 1,
        node_id: 101,
        slot: '资料',
        title: '钟离角色图鉴',
        summary: '护盾与石化大招。插件只读篇。',
        as_of: '5.7',
        source: 'plugin',
        writable: false,
        ref: 'plugin:GenshinUID:zhongli',
        handle: 'kb_plugin:zhongli',
      },
      {
        id: 2,
        node_id: 101,
        slot: '资料',
        title: '钟离传说任务笔记',
        summary: 'Agent 补的一篇，可更新。',
        as_of: '2026-08',
        source: 'agent',
        writable: true,
        ref: 'kbdoc:zhongli-note',
        handle: 'kb_kbdoc:zhongli-note',
      },
    ],
  },
  {
    id: 102,
    kind: 'entity',
    ref: 'world:GenshinUID:原神',
    scope_key: '',
    owner_user_id: '',
    title: '原神',
    summary: '提瓦特大陆的开放世界游戏。公共世界枢纽。',
    as_of: '5.7',
    source: 'plugin',
    handle: '',
    canon: '',
    decay: 1,
    attachments: [
      {
        id: 3,
        node_id: 102,
        slot: '资料',
        title: '原神版本手册',
        summary: '当前版本活动与树脂规则。',
        as_of: '5.7',
        source: 'plugin',
        writable: false,
        ref: 'plugin:GenshinUID:genshin',
        handle: 'kb_plugin:genshin',
      },
    ],
  },
  {
    id: 103,
    kind: 'entity',
    ref: 'world:GenshinUID:提瓦特',
    scope_key: '',
    owner_user_id: '',
    title: '提瓦特',
    summary: '七国所在的世界。',
    as_of: '5.7',
    source: 'plugin',
    handle: '',
    canon: '',
    decay: 1,
    attachments: [],
  },
  {
    id: 201,
    kind: 'entity',
    ref: 'ent:ent-4',
    scope_key: 'group:114514',
    owner_user_id: '',
    title: '钟离',
    summary: '本群对钟离的环境镜像，canon 指向世界枢纽。',
    as_of: '',
    source: 'memory',
    handle: '',
    canon: 'world:GenshinUID:钟离',
    decay: 1,
    attachments: [],
  },
  {
    id: 202,
    kind: 'entity',
    ref: 'ent:ent-16',
    scope_key: 'group:114514',
    owner_user_id: '',
    title: '原神',
    summary: '本群对原神的环境镜像。',
    as_of: '',
    source: 'memory',
    handle: '',
    canon: 'world:GenshinUID:原神',
    decay: 1,
    attachments: [],
  },
  {
    id: 203,
    kind: 'entity',
    ref: 'ent:ent-17',
    scope_key: 'group:114514',
    owner_user_id: '',
    title: '提瓦特',
    summary: '本群对提瓦特的环境镜像。',
    as_of: '',
    source: 'memory',
    handle: '',
    canon: 'world:GenshinUID:提瓦特',
    decay: 1,
    attachments: [],
  },
];

const num = (url: URL, key: string, def: number) => Number(url.searchParams.get(key) ?? def);
const botOf = (url: URL) => url.searchParams.get('bot_id') ?? 'all';
const dateOf = (url: URL) => url.searchParams.get('date') ?? new Date().toISOString().split('T')[0];

// 路由表：find() 取首个命中，因此「更具体的路径」必须排在「通配 :id」之前。
const routes: Route[] = [
  // ── Tier 0 · 启动必备 ──
  { m: 'GET', re: /^\/api\/auth\/me$/, h: () => DEMO_USER },
  { m: 'GET', re: /^\/api\/auth\/admin\/exists$/, h: () => ({ is_admin_exist: true }) },
  { m: 'GET', re: /^\/api\/brand$/, h: () => generateBrandInfo() },
  { m: 'GET', re: /^\/api\/ai\/wizard\/status$/, h: () => generateAIWizardStatus() },
  { m: 'GET', re: /^\/api\/version$/, h: () => generateVersionInfo() },
  { m: 'GET', re: /^\/api\/version\/bots$/, h: () => generateActiveBots() },
  { m: 'GET', re: /^\/api\/version\/bots\/count$/, h: () => ({ count: 3 }) },
  {
    m: 'GET',
    re: /^\/api\/version\/bots\/names$/,
    h: () => ({ names: generateActiveBots().names }),
  },

  // ── Agent runtime (/ai-debug) ──
  {
    m: 'GET',
    re: /^\/api\/agent_kits\/slots$/,
    h: () => ({
      slots: [
        {
          name: 'memory',
          description: '检索 + 注入 + 记忆工具',
          default_kit_id: 'gscore.memory',
          exclusive: true,
          sealed: false,
          configured: ['gscore.memory'],
          occupants: ['gscore.memory'],
          healthy: true,
          candidates: [{ kit_id: 'gscore.memory', display_name: 'GsCore Memory', owns_tools: [] }],
        },
        {
          name: 'persona_identity',
          description: '身份锚（密封：不可关）',
          default_kit_id: 'gscore.identity',
          exclusive: true,
          sealed: true,
          configured: [],
          occupants: [],
          healthy: false,
          candidates: [],
        },
      ],
    }),
  },
  {
    m: 'GET',
    re: /^\/api\/agent_kits\/hooks$/,
    h: () => ({
      enabled: true,
      total_hooks: 1,
      points: [
        {
          id: 'H05',
          name: 'RETRIEVE_CONTEXT',
          anchor: 'handle_ai.handle_inbox_turn:retrieve',
          capabilities: ['set_context_block'],
          default_timeout_ms: 15000,
          wired: true,
          owners: ['gscore.memory.retrieve'],
        },
        {
          id: 'H14',
          name: 'ASSEMBLE_TOOLS',
          anchor: 'agent_run.tools:assemble',
          capabilities: ['ensure_tools/drop_tools'],
          default_timeout_ms: 2000,
          wired: true,
          owners: [],
        },
      ],
    }),
  },
  {
    m: 'GET',
    re: /^\/api\/relationship\/list$/,
    h: ({ url }) => {
      const bot = url.searchParams.get('bot_id') || '';
      const keyword = (url.searchParams.get('keyword') || '').trim();
      const offset = Number(url.searchParams.get('offset') || 0);
      const limit = Number(url.searchParams.get('limit') || 100);
      const now = Math.floor(Date.now() / 1000);
      const day = new Date().toISOString().slice(0, 10);
      const all = [
        {
          id: 1,
          user_id: '10001',
          user_name: '阿禾',
          bot_id: 'onebot',
          is_master: true,
          scored: true,
          score: 86,
          zone: 'close',
          zone_label: '亲近',
          line: '当前对话者是我的主人（最高权限）。关系温度：很熟。',
          last_delta: 1,
          last_reason: 'pos.meaningful',
          last_eval_at: now - 3600,
          daily_gain: 1,
          daily_loss: 0,
          daily_ymd: day,
          last_positive_interact_at: now - 7200,
          interaction_count: 20,
        },
        {
          id: 2,
          user_id: '10002',
          user_name: '路人',
          bot_id: 'onebot',
          is_master: false,
          scored: true,
          score: 12,
          zone: 'distant',
          zone_label: '陌生',
          line: '当前对话者：不太熟，公事公办。',
          last_delta: 0,
          last_reason: 'none.no_signal',
          last_eval_at: now - 86400,
          daily_gain: 0,
          daily_loss: 0,
          daily_ymd: day,
          last_positive_interact_at: now - 86400,
          interaction_count: 2,
        },
        {
          id: 3,
          user_id: '10003',
          user_name: '冷淡',
          bot_id: 'web',
          is_master: false,
          scored: true,
          score: -20,
          zone: 'cold',
          zone_label: '冷淡',
          line: '当前对话者：有点烦这个人，保持距离。',
          last_delta: -2,
          last_reason: 'neg.insult',
          last_eval_at: now - 1800,
          daily_gain: 0,
          daily_loss: 2,
          daily_ymd: day,
          last_positive_interact_at: 0,
          interaction_count: 6,
        },
      ];
      const filtered = all.filter((row) => {
        if (bot && row.bot_id !== bot) return false;
        if (!keyword) return true;
        return row.user_id.includes(keyword) || row.user_name.includes(keyword);
      });
      return {
        items: filtered.slice(offset, offset + limit),
        total: filtered.length,
        offset,
        limit,
      };
    },
  },
  {
    m: 'GET',
    re: /^\/api\/relationship\/view/,
    h: ({ url }) => {
      const userId = url.searchParams.get('user_id') || 'demo_user';
      if (userId === 'nobody') {
        return {
          user_id: userId,
          scored: false,
          zone: 'distant',
          zone_label: '不太熟',
          line: '不太熟，公事公办',
        };
      }
      return {
        user_id: userId,
        bot_id: url.searchParams.get('bot_id') || 'onebot',
        scored: true,
        score: 42,
        zone: 'acquaintance',
        zone_label: '认识',
        line: '认识这个人',
        last_delta: 1,
        last_reason: 'pos.first_meaningful',
        last_eval_at: Math.floor(Date.now() / 1000) - 3600,
        daily_gain: 1,
        daily_loss: 0,
        daily_ymd: new Date().toISOString().slice(0, 10),
        last_positive_interact_at: Math.floor(Date.now() / 1000) - 7200,
        interaction_count: 8,
      };
    },
  },
  {
    m: 'GET',
    re: /^\/api\/cognition\/articles$/,
    h: ({ url }) => {
      const handle = url.searchParams.get('handle') || '';
      const limit = Number(url.searchParams.get('limit') ?? 20000);
      const byHandle: Record<string, string> = {
        'kb_plugin:zhongli': '钟离，岩神摩拉克斯。持护盾与石化大招。本篇来自插件图鉴，只读。',
        'kb_kbdoc:zhongli-note': '传说任务笔记：客卿身份、契约与摩拉。Agent 补写，可更新。',
        'kb_plugin:genshin': '原神是提瓦特的开放世界游戏。树脂、活动与版本节奏见本手册。',
      };
      const text = byHandle[handle] || `演示正文（${handle || 'empty'}）`;
      return {
        handle,
        source: 'knowledge',
        mime: 'text/plain',
        text: text.slice(0, Number.isFinite(limit) ? limit : 20000),
        truncated: false,
        size_bytes: text.length,
      };
    },
  },
  {
    m: 'GET',
    re: /^\/api\/cognition\/nodes(?:\/(\d+))?$/,
    h: ({ url }) => {
      const detailId = url.pathname.match(/\/nodes\/(\d+)$/)?.[1];
      const nodes = DEMO_COGNITION_NODES;
      if (detailId) {
        return nodes.find((n) => n.id === Number(detailId)) ?? null;
      }
      const keyword = (url.searchParams.get('keyword') || '').trim().toLowerCase();
      const scopeKey = url.searchParams.get('scope_key') || '';
      const owner = url.searchParams.get('owner_user_id') || '';
      const limit = Number(url.searchParams.get('limit') ?? 20);
      const visible = nodes.filter((n) => {
        if (scopeKey) {
          if (n.scope_key !== '' && n.scope_key !== scopeKey) return false;
        } else if (n.scope_key !== '') {
          return false;
        }
        if (!owner && n.owner_user_id) return false;
        if (owner && n.owner_user_id && n.owner_user_id !== owner) return false;
        if (!keyword) return true;
        return (
          n.title.toLowerCase().includes(keyword) ||
          n.summary.toLowerCase().includes(keyword) ||
          n.ref.toLowerCase().includes(keyword)
        );
      });
      return { nodes: visible.slice(0, Number.isFinite(limit) ? limit : 20) };
    },
  },
  {
    m: 'POST',
    re: /^\/api\/cognition\/rebuild_mount$/,
    h: () => ({
      hubs: DEMO_COGNITION_NODES.filter((n) => n.ref.startsWith('world:')).length,
      attachments: DEMO_COGNITION_NODES.reduce((sum, n) => sum + (n.attachments?.length ?? 0), 0),
      linked_env: DEMO_COGNITION_NODES.filter((n) => n.canon).length,
      skipped_ambiguous: 0,
      skipped_unresolved: 1,
      last_error: '',
    }),
  },

  // ── Ops diagnostics (/ai-debug?tab=ops) ──
  {
    m: 'GET',
    re: /^\/api\/ops\/bots$/,
    h: () => ({
      count: 1,
      connected_count: 1,
      items: [{ ws_bot_id: 'ws-demo', bot_id: 'onebot', connected: true, has_ws: true }],
      ts: Date.now() / 1000,
    }),
  },
  {
    m: 'GET',
    re: /^\/api\/ops\/sessions$/,
    h: () => ({
      count: 1,
      idle_threshold: 1800,
      max_ai_history: 30,
      items: [
        {
          session_id: 'demo:group:1',
          persona_name: '早柚',
          history_length: 4,
          idle_seconds: 12,
        },
      ],
      ts: Date.now() / 1000,
    }),
  },
  {
    m: 'GET',
    re: /^\/api\/ops\/followup$/,
    h: () => ({
      window_seconds: 120,
      max_total_seconds: 600,
      active_count: 0,
      items: [],
      ts: Date.now() / 1000,
    }),
  },
  {
    m: 'GET',
    re: /^\/api\/ops\/multimodal$/,
    h: () => ({
      queue_size: 0,
      queue_max: 2000,
      queue_utilization: 0,
      worker_running: true,
      understand_concurrency: 2,
      rate_window_seconds: 300,
      rate_max_per_window: 12,
      tracked_scopes: 0,
      recent_url_scopes: 0,
      min_desc_len: 15,
      pinned_groups: 0,
    }),
  },
  { m: 'GET', re: /^\/api\/ops\/lifecycle$/, h: () => ({ report: null, ts: Date.now() / 1000 }) },
  {
    m: 'POST',
    re: /^\/api\/ops\/lifecycle\/run$/,
    h: () => ({ report: { ok: true, consolidated: 0, forgotten: 0 }, ts: Date.now() / 1000 }),
  },
  {
    m: 'POST',
    re: /^\/api\/ops\/intent$/,
    h: ({ body }) => ({
      text: (body as { text?: string })?.text,
      intent: '闲聊',
      conf: 0.9,
      reason: 'Demo',
    }),
  },
  {
    m: 'POST',
    re: /^\/api\/ops\/trigger-replay$/,
    h: () => ({
      outcome: 'would_enter_ai',
      trigger_type: 'mention',
      persona_name: '早柚',
      steps: [
        { step: 'enable_ai', pass: true, detail: true },
        { step: 'mention_mode', pass: true, detail: { should_respond: true } },
      ],
    }),
  },
  {
    m: 'POST',
    re: /^\/api\/ops\/output-preview$/,
    h: ({ body }) => {
      const text = String((body as { text?: string })?.text ?? '');
      return {
        firewall_enabled: true,
        ooc_hit: null,
        stages: { raw: text, final: text },
        final: text,
      };
    },
  },
  {
    m: 'GET',
    re: /^\/api\/ops\/tool-topology/,
    h: () => ({
      tool_packs: ['dynamic'],
      tool_names: [],
      core_pool: [{ name: 'search_knowledge', plugin: 'core' }],
      core_pool_size: 1,
      category_counts: { buildin: 5, self: 2 },
      ts: Date.now() / 1000,
    }),
  },
  {
    m: 'GET',
    re: /^\/api\/ops\/config-snapshot$/,
    h: () => ({
      version: 1,
      exported_at: Date.now() / 1000,
      ai_config: { enable: true },
      access: { black_list: [], white_list: [] },
    }),
  },
  {
    m: 'POST',
    re: /^\/api\/ops\/config-snapshot\/import$/,
    h: () => ({ applied: ['ai_config.enable'], skipped: [], applied_count: 1 }),
  },
  { m: 'GET', re: /^\/api\/ops\/access$/, h: () => ({ black_list: [], white_list: [] }) },
  {
    m: 'PUT',
    re: /^\/api\/ops\/access$/,
    h: ({ body }) => ({
      black_list: (body as { black_list?: string[] })?.black_list ?? [],
      white_list: (body as { white_list?: string[] })?.white_list ?? [],
    }),
  },
  {
    m: 'GET',
    re: /^\/api\/ops\/security-output$/,
    h: () => ({
      content_guard_enable: true,
      output_firewall_enable: true,
      render_long_markdown_as_image: true,
      follow_up_window: 90,
      follow_up_max_total: 600,
    }),
  },
  {
    m: 'PUT',
    re: /^\/api\/ops\/security-output$/,
    h: ({ body }) => (body as { values?: Record<string, unknown> })?.values ?? {},
  },
  {
    m: 'GET',
    re: /^\/api\/ops\/plugins-diagnostics$/,
    h: () => ({
      plugin_count: 2,
      module_cache_size: 10,
      active_bots: ['ws-demo'],
      items: [
        { name: 'GenshinUID', enabled: true, sv_count: 3, has_config: true, keys: ['enabled'] },
      ],
      ts: Date.now() / 1000,
    }),
  },
  {
    m: 'POST',
    re: /^\/api\/ai\/memory\/search$/,
    h: ({ body }) => {
      const q = String((body as { query?: string })?.query ?? '');
      return {
        episodes: q ? [{ id: 'ep-1', content: q, score: 0.9 }] : [],
        entities: [],
        edges: [],
      };
    },
  },

  // ── HTTP request traces（daily_counts 必须在 {id} 之前）──
  {
    m: 'GET',
    re: /^\/api\/http-traces\/daily_counts$/,
    h: () => {
      const days: Array<{ date: string; count: number }> = [];
      const now = new Date();
      for (let i = 59; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const date = mockLocalYmd(d);
        days.push({ date, count: i === 0 ? 2 : 0 });
      }
      return days;
    },
  },
  {
    m: 'GET',
    re: /^\/api\/http-traces$/,
    h: () => ({
      count: 2,
      page: 1,
      per_page: 100,
      rows: [
        {
          trace_id: '11111111-1111-4111-8111-111111111111',
          method: 'GET',
          path: '/api/version',
          query_redacted: '',
          client_ip: '127.0.0.1',
          user_id: '1',
          user_name: 'demo',
          start_time: Date.now() / 1000 - 12,
          duration_ms: 18,
          log_count: 0,
          error_count: 0,
          status_code: 200,
          status: 'completed',
        },
        {
          trace_id: '22222222-2222-4222-8222-222222222222',
          method: 'POST',
          path: '/api/plugins/reload',
          query_redacted: '',
          client_ip: '127.0.0.1',
          user_id: '1',
          user_name: 'demo',
          start_time: Date.now() / 1000 - 40,
          duration_ms: 240,
          log_count: 2,
          error_count: 0,
          status_code: 200,
          status: 'completed',
        },
      ],
    }),
  },
  {
    m: 'GET',
    re: /^\/api\/traces$/,
    h: () => ({
      count: 0,
      page: 1,
      per_page: 100,
      rows: [] as Array<{
        trace_id: string;
        command: string;
        user_id: string;
        group_id: string | null;
        start_time: number;
        duration_ms: number | null;
        log_count: number;
        status: string;
      }>,
    }),
  },
  {
    m: 'GET',
    re: /^\/api\/http-traces\/[^/]+$/,
    h: () => ({
      trace_id: '22222222-2222-4222-8222-222222222222',
      method: 'POST',
      path: '/api/plugins/reload',
      query_redacted: '',
      client_ip: '127.0.0.1',
      user_id: '1',
      user_name: 'demo',
      start_time: Date.now() / 1000 - 40,
      duration_ms: 240,
      log_count: 0,
      error_count: 0,
      status_code: 200,
      status: 'completed',
      client_request_id: null,
      content_length: 12,
      response_content_type: 'application/json',
      response_preview: '{"status":0,"msg":"ok"}',
      logs: [] as Array<{ timestamp: string; level: string; event: string; plugin: string }>,
    }),
  },

  // ── Tier 1 · 看板 ──
  { m: 'GET', re: /^\/api\/dashboard\/bots$/, h: () => generateDashboardBots() },
  { m: 'GET', re: /^\/api\/dashboard\/metrics$/, h: ({ url }) => generateKeyMetrics(botOf(url)) },
  {
    m: 'GET',
    re: /^\/api\/dashboard\/commands$/,
    h: ({ url }) => generateMonthlyCommandData(botOf(url)),
  },
  {
    m: 'GET',
    re: /^\/api\/dashboard\/users-groups$/,
    h: ({ url }) => generateMonthlyUserGroupData(botOf(url)),
  },
  {
    m: 'GET',
    re: /^\/api\/dashboard\/daily\/commands$/,
    h: ({ url }) => generateDailyCommandUsage(botOf(url), dateOf(url)),
  },
  {
    m: 'GET',
    re: /^\/api\/dashboard\/daily\/group-triggers$/,
    h: ({ url }) => generateDailyGroupCommandTriggers(botOf(url), dateOf(url)),
  },
  {
    m: 'GET',
    re: /^\/api\/dashboard\/daily\/personal-triggers$/,
    h: ({ url }) => generateDailyPersonalCommandTriggers(botOf(url), dateOf(url)),
  },
  {
    m: 'GET',
    re: /^\/api\/dashboard\/daily\/command-counts$/,
    h: ({ url }) => {
      const days = Math.min(
        366,
        Math.max(1, Number(new URL(url, 'http://x').searchParams.get('days') || 60)),
      );
      const today = new Date();
      const out: Array<{ date: string; count: number }> = [];
      for (let i = days - 1; i >= 0; i -= 1) {
        const d = new Date(today);
        d.setDate(d.getDate() - i);
        const date = mockLocalYmd(d);
        // 约一半日期有数据，便于测禁用
        const count = i % 3 === 0 ? 0 : Math.floor(Math.random() * 200) + 1;
        out.push({ date, count });
      }
      return out;
    },
  },

  // ── Tier 1 · 插件库 / 配置 ──
  { m: 'GET', re: /^\/api\/plugins\/list$/, h: () => generatePluginList() },
  {
    m: 'POST',
    re: /^\/api\/plugins\/refresh$/,
    h: () => {
      const total = generatePluginList().length;
      return {
        total,
        git_count: Math.max(0, total - 1),
        local_count: 1,
        disabled_count: 0,
        failed_count: 0,
      };
    },
  },
  {
    m: 'GET',
    re: /^\/api\/git-mirror\/info$/,
    h: () => ({
      current_mirror: '',
      current_mirror_mode: 'auto',
      available_mirrors: [
        { label: 'GitHub (默认)', value: '', type: 'default', channel: 'github' },
        {
          label: 'CNB 镜像',
          value: 'https://cnb.cool/gscore-mirror/',
          type: 'mirror',
          channel: 'cnb',
        },
        {
          label: 'GitCode 镜像',
          value: 'https://gitcode.com/gscore-mirror/',
          type: 'mirror',
          channel: 'gitcode',
        },
        {
          label: 'ghproxy 代理',
          value: 'https://ghproxy.mihomo.me/',
          type: 'proxy',
          channel: 'ghproxy',
        },
        { label: 'SSH 协议', value: 'ssh://', type: 'ssh', channel: 'ssh' },
      ],
      plugins: generatePluginList()
        .slice(0, 3)
        .map((p, idx) => ({
          name: p.id,
          path: `/demo/plugins/${p.id}`,
          remote_url:
            idx === 1
              ? `https://github.com/demo-fork/${p.id}.git`
              : idx === 2
                ? `https://cnb.cool/demo-org/${p.id}`
                : `https://github.com/Genshin-bots/${p.id}`,
          is_git_repo: true,
          mirror: idx === 2 ? 'native' : 'github',
          commit: p.commit || '',
          source_kind: idx === 1 ? 'fork' : idx === 2 ? 'third_party' : 'official',
          upstream_url:
            idx === 1
              ? `https://github.com/demo-fork/${p.id}`
              : idx === 2
                ? `https://cnb.cool/demo-org/${p.id}`
                : `https://github.com/Genshin-bots/${p.id}`,
          upstream_host: idx === 2 ? 'cnb.cool' : 'github.com',
          upstream_provider: idx === 2 ? 'cnb' : 'github',
          active_mirror_prefix: '',
          store_upstream_url: idx <= 1 ? `https://github.com/Genshin-bots/${p.id}` : null,
          supported_mirrors:
            idx === 0
              ? ['github', 'gitcode', 'cnb', 'ghproxy', 'ssh']
              : idx === 1
                ? ['github', 'ghproxy', 'ssh']
                : [],
          mirror_probes:
            idx === 0
              ? [
                  {
                    channel: 'cnb',
                    target_url: `https://cnb.cool/gscore-mirror/${p.id}`,
                    state: 'available',
                    checked_at: Date.now() / 1000,
                    expires_at: Date.now() / 1000 + 900,
                  },
                ]
              : [],
        })),
    }),
  },
  {
    m: 'POST',
    re: /^\/api\/git-mirror\/config$/,
    h: ({ body }) => {
      const payload = (body && typeof body === 'object' ? body : {}) as {
        mirror_prefix?: string;
        mirror_type?: string;
      };
      const prefix = String(payload.mirror_prefix ?? '').trim();
      const mode =
        payload.mirror_type === 'proxy' || payload.mirror_type === 'mirror'
          ? payload.mirror_type
          : 'auto';
      return { current_mirror: prefix, current_mirror_mode: mode };
    },
  },
  {
    m: 'POST',
    re: /^\/api\/git-mirror\/probe$/,
    h: () => ({ probes: {} }),
  },
  {
    m: 'POST',
    re: /^\/api\/git-mirror\/set-all$/,
    h: () => ({
      results: [],
      summary: {
        total: 0,
        success_count: 0,
        skipped_count: 0,
        fail_count: 0,
        config_updated: true,
      },
    }),
  },
  {
    m: 'POST',
    re: /^\/api\/git-mirror\/set-plugin\/([^/]+)$/,
    h: ({ url }) => ({
      name: decodeURIComponent(url.pathname.split('/').pop() || ''),
      success: true,
      status: 'switched',
      message: 'demo: switched',
    }),
  },
  {
    m: 'GET',
    re: /^\/api\/plugins\/recent$/,
    h: () => mockPluginPrefs,
  },
  {
    m: 'POST',
    re: /^\/api\/plugins\/recent$/,
    h: ({ body }) => {
      const payload = (body || {}) as { plugin?: string; edited?: boolean };
      const name = String(payload.plugin || '').trim();
      if (name) {
        mockPluginPrefs = {
          recent_plugins: [
            name,
            ...mockPluginPrefs.recent_plugins.filter((p) => p.toLowerCase() !== name.toLowerCase()),
          ].slice(0, 16),
          last_edited_plugin: payload.edited ? name : mockPluginPrefs.last_edited_plugin,
        };
      }
      return mockPluginPrefs;
    },
  },
  {
    m: 'GET',
    re: /^\/api\/plugins$/,
    h: () => generatePluginList().map((p) => generatePluginDetail(p.id)),
  },
  {
    m: 'GET',
    re: /^\/api\/plugins\/([^/]+)$/,
    h: ({ url }) => generatePluginDetail(decodeURIComponent(url.pathname.split('/').pop()!)),
  },

  // ── Tier 1 · 主题 ──
  { m: 'GET', re: /^\/api\/theme\/config$/, h: () => generateThemeConfig() },
  {
    m: 'GET',
    re: /^\/api\/theme\/presets$/,
    h: ({ url }) => {
      const limit = url.searchParams.get('limit');
      const offset = num(url, 'offset', 0);
      return generateThemePresets(limit === null ? undefined : Number(limit), offset);
    },
  },
  // 应用预设：返回 { name, config } → ThemesPage 调 applyThemeConfig 真正切换主题
  {
    m: 'POST',
    re: /^\/api\/theme\/presets\/apply$/,
    h: ({ body }) => applyThemePreset((body as { name?: string })?.name ?? ''),
  },
  {
    m: 'POST',
    re: /^\/api\/theme\/presets\/save$/,
    h: ({ body }) => {
      const n = (body as { name?: string })?.name ?? 'preset';
      return { name: n, filename: `${n}.json` };
    },
  },

  // ── Tier 1 · 插件数据库（DatabasePage）──
  // 注意顺序：更具体的 `/table/:name/data` 必须排在 `/table/:name` 之前。
  { m: 'GET', re: /^\/api\/database\/plugins$/, h: () => generateDatabasePlugins() },
  { m: 'GET', re: /^\/api\/database\/tables$/, h: () => [] },
  {
    m: 'GET',
    re: /^\/api\/database\/table\/([^/]+)\/data$/,
    h: ({ url }) =>
      generateTableData(
        decodeURIComponent(url.pathname.match(/\/table\/([^/]+)\/data$/)![1]),
        url.searchParams,
      ),
  },
  {
    m: 'GET',
    re: /^\/api\/database\/table\/([^/]+)\/export\.csv$/,
    h: ({ url }) => {
      const name = decodeURIComponent(url.pathname.match(/\/table\/([^/]+)\/export\.csv$/)![1]);
      const csv = generateTableCsv(name, url.searchParams);
      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${name}.csv"`,
        },
      });
    },
  },
  {
    m: 'POST',
    re: /^\/api\/database\/table\/([^/]+)\/import\.csv$/,
    h: () => ({ mode: 'merge', inserted: 1, updated: 0, deleted: 0, rows: 1 }),
  },
  {
    m: 'GET',
    re: /^\/api\/database\/table\/([^/]+)$/,
    h: ({ url }) => generateTableMetadata(decodeURIComponent(url.pathname.split('/').pop()!)),
  },
  {
    m: 'GET',
    re: /^\/api\/database\/([^/]+)\/tables$/,
    h: ({ url }) => {
      const id = decodeURIComponent(url.pathname.match(/\/database\/([^/]+)\/tables$/)![1]);
      return generateDatabasePlugins().find((p) => p.plugin_id === id) ?? null;
    },
  },

  // ── Tier 1 · AI 记忆图谱（/api/ai/memory/*）──
  { m: 'GET', re: /^\/api\/ai\/memory\/scopes$/, h: () => generateMemoryScopes() },
  { m: 'GET', re: /^\/api\/ai\/memory\/stats$/, h: () => generateMemoryStats() },
  { m: 'GET', re: /^\/api\/ai\/memory\/config$/, h: () => MEMORY_CONFIG },
  { m: 'GET', re: /^\/api\/ai\/memory\/hiergraph\/status$/, h: () => HIERGRAPH_STATUS },
  {
    m: 'GET',
    re: /^\/api\/ai\/memory\/episode_rechunk\/status$/,
    h: () => ({
      needed: false,
      qdrant_ready: true,
      running: false,
      stale_episodes: 0,
      stale_has_more: false,
      total_episodes: 120,
      processed_episodes: 120,
      repaired_episodes: 0,
      schema_version: 'role_v1',
      last_checked_at: new Date().toISOString(),
      last_finished_at: new Date().toISOString(),
      last_error: null,
    }),
  },
  {
    m: 'POST',
    re: /^\/api\/ai\/memory\/episode_rechunk\/start$/,
    h: () => ({
      needed: false,
      qdrant_ready: true,
      running: false,
      stale_episodes: 0,
      stale_has_more: false,
      total_episodes: 120,
      processed_episodes: 120,
      repaired_episodes: 0,
      schema_version: 'role_v1',
      last_checked_at: new Date().toISOString(),
      last_finished_at: new Date().toISOString(),
      last_error: null,
    }),
  },
  {
    m: 'GET',
    re: /^\/api\/ai\/memory\/entities$/,
    h: ({ url }) => generateMemoryEntities(num(url, 'page', 1), num(url, 'page_size', 200)),
  },
  {
    m: 'GET',
    re: /^\/api\/ai\/memory\/edges$/,
    h: ({ url }) => generateMemoryEdges(num(url, 'page', 1), num(url, 'page_size', 500)),
  },
  {
    m: 'GET',
    re: /^\/api\/ai\/memory\/categories$/,
    h: ({ url }) => generateMemoryCategories(num(url, 'page', 1), num(url, 'page_size', 200)),
  },
  {
    m: 'GET',
    re: /^\/api\/ai\/memory\/episodes$/,
    h: ({ url }) => generateMemoryEpisodes(num(url, 'page', 1), num(url, 'page_size', 20)),
  },
  {
    m: 'GET',
    re: /^\/api\/ai\/memory\/preferences$/,
    h: ({ url }) => generateMemoryPreferences(num(url, 'page', 1), num(url, 'page_size', 20)),
  },

  // ── Tier 1 · 智能表情包 ──
  { m: 'GET', re: /^\/api\/meme\/list$/, h: ({ url }) => generateMemeList(url.searchParams) },
  {
    m: 'GET',
    re: /^\/api\/meme-store\/asset\/cover\/([^/]+)$/,
    h: ({ url }) => {
      const storeId = pathSeg(url, 5);
      const pack = mockMemeStorePacks.find((item) => item.id === storeId);
      if (!pack) return new Response('not found', { status: 404 });
      return new Response(demoMemeCoverSvg(storeId, pack.name), {
        headers: { 'Content-Type': 'image/svg+xml' },
      });
    },
  },
  {
    m: 'GET',
    re: /^\/api\/meme-store\/list$/,
    h: ({ url }) => {
      const tab = url.searchParams.get('tab') ?? 'all';
      const series = url.searchParams.get('series');
      const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
      const limit = Math.max(1, Number(url.searchParams.get('limit') ?? 24) || 24);
      const offset = Math.max(0, Number(url.searchParams.get('offset') ?? 0) || 0);
      let filtered = mockMemeStorePacks;
      if (tab === 'installed') filtered = filtered.filter((pack) => pack.installed);
      if (tab === 'updates') filtered = filtered.filter((pack) => pack.hasUpdate);
      if (series) filtered = filtered.filter((pack) => pack.series === series);
      if (search) {
        filtered = filtered.filter(
          (pack) =>
            pack.name.toLowerCase().includes(search) ||
            pack.alias.some((a) => a.toLowerCase().includes(search)),
        );
      }
      const seriesCount = new Map<string, number>();
      const seriesRepresentative = new Map<string, (typeof mockMemeStorePacks)[number]>();
      for (const pack of mockMemeStorePacks) {
        if (!pack.series) continue;
        seriesCount.set(pack.series, (seriesCount.get(pack.series) ?? 0) + 1);
        if (!seriesRepresentative.has(pack.series)) seriesRepresentative.set(pack.series, pack);
      }
      return {
        packs: filtered.slice(offset, offset + limit),
        series_list: [...seriesCount.entries()]
          .sort(([leftName, leftCount], [rightName, rightCount]) => {
            if (leftCount !== rightCount) return rightCount - leftCount;
            return leftName.localeCompare(rightName);
          })
          .map(([name, count]) => {
            const cover = seriesRepresentative.get(name);
            return {
              name,
              count,
              cover_store_id: cover?.id,
              cover_commit: cover?.commit,
            };
          }),
        count: filtered.length,
        total_count: mockMemeStorePacks.length,
        counts: {
          all: mockMemeStorePacks.length,
          installed: mockMemeStorePacks.filter((pack) => pack.installed).length,
          updates: mockMemeStorePacks.filter((pack) => pack.hasUpdate).length,
        },
        limit,
        offset,
        has_more: offset + limit < filtered.length,
        repo: 'Genshin-bots/demo-meme-store',
      };
    },
  },
  { m: 'GET', re: /^\/api\/meme\/personas$/, h: () => generateMemePersonas() },
  { m: 'GET', re: /^\/api\/meme\/stats$/, h: () => generateMemeStats() },
  {
    m: 'GET',
    re: /^\/api\/meme\/packs$/,
    h: () =>
      mockMemePacks.map((pack) => ({
        ...pack,
        ...countDemoPackMembers(pack.pack_id),
      })),
  },
  {
    m: 'POST',
    re: /^\/api\/meme\/packs$/,
    h: ({ body }) => {
      const name = String((body as { name?: string } | null)?.name ?? '').trim();
      const created = {
        pack_id: `demo-pack-${Date.now()}`,
        name: name || '新表情包',
        member_count: 0,
        tagged_count: 0,
        bound_personas: [],
        is_repo_pack: false,
      };
      mockMemePacks.push(created);
      return { pack_id: created.pack_id, name: created.name };
    },
  },
  {
    m: 'PATCH',
    re: /^\/api\/meme\/packs\/([^/]+)$/,
    h: ({ url, body }) => {
      const packId = pathSeg(url, 4);
      const businessError = (msg: string) =>
        new Response(JSON.stringify({ status: 1, msg, data: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      const pack = mockMemePacks.find((p) => p.pack_id === packId);
      if (!pack) return businessError('表情包不存在');
      if (pack.is_repo_pack) return businessError('该表情包由仓库管理，不能改名');
      const name = String((body as { name?: string } | null)?.name ?? '').trim();
      if (!name || name.length > 64 || /[\\/:*?"<>|]/.test(name)) {
        return businessError('包名无效或已被占用');
      }
      if (mockMemePacks.some((p) => p.pack_id !== packId && p.name === name)) {
        return businessError('包名无效或已被占用');
      }
      pack.name = name;
      return { pack_id: pack.pack_id, name: pack.name };
    },
  },
  {
    m: 'GET',
    re: /^\/api\/meme\/packs\/([^/]+)\/members$/,
    h: ({ url }) => generateMemeList(url.searchParams, pathSeg(url, 4)),
  },
  {
    m: 'POST',
    re: /^\/api\/meme\/packs\/([^/]+)\/members$/,
    h: ({ url, body }) => {
      const packId = pathSeg(url, 4);
      const ids = Array.isArray((body as { meme_ids?: string[] } | null)?.meme_ids)
        ? (body as { meme_ids: string[] }).meme_ids
        : [];
      const res = batchUpdateDemoMemes({ meme_ids: ids, add_pack_id: packId });
      return { added: res.meme_ids };
    },
  },
  {
    m: 'DELETE',
    re: /^\/api\/meme\/packs\/([^/]+)\/members$/,
    h: ({ url, body }) => {
      const packId = pathSeg(url, 4);
      const ids = Array.isArray((body as { meme_ids?: string[] } | null)?.meme_ids)
        ? (body as { meme_ids: string[] }).meme_ids
        : [];
      const res = batchUpdateDemoMemes({ meme_ids: ids, remove_pack_id: packId });
      return { removed: res.meme_ids };
    },
  },
  {
    m: 'POST',
    re: /^\/api\/meme\/batch_retag_pending$/,
    h: ({ body }) => batchRetagDemoMemes(body),
  },
  {
    m: 'POST',
    re: /^\/api\/meme\/batch_update$/,
    h: ({ body }) => batchUpdateDemoMemes(body),
  },
  {
    m: 'POST',
    re: /^\/api\/meme\/batch_delete$/,
    h: ({ body }) => batchDeleteDemoMemes(body),
  },
  {
    m: 'DELETE',
    re: /^\/api\/meme\/([^/]+)\/?$/,
    h: ({ url }) => {
      const segs = url.pathname.split('/').filter(Boolean);
      return deleteDemoMeme(decodeURIComponent(segs[segs.length - 1] || ''));
    },
  },
  {
    m: 'POST',
    re: /^\/api\/meme\/([^/]+)\/retag$/,
    h: () => null,
  },
  {
    m: 'PUT',
    re: /^\/api\/meme\/([^/]+)\/?$/,
    h: ({ url, body }) => {
      const segs = url.pathname.split('/').filter(Boolean);
      const id = decodeURIComponent(segs[segs.length - 1] || '');
      return updateDemoMeme(id, body);
    },
  },
  // 单条详情（点击表情打开编辑抽屉）——必须放在上面具体路径之后，避免误吞 list/personas/stats。
  {
    m: 'GET',
    re: /^\/api\/meme\/([^/]+)\/?$/,
    h: ({ url }) => {
      const segs = url.pathname.split('/').filter(Boolean);
      const id = decodeURIComponent(segs[segs.length - 1] || '');
      return generateMemeDetail(id);
    },
  },

  // ── Tier 2 · 让 demo 必崩页面也可以打开 ──
  // /logs
  { m: 'GET', re: /^\/api\/logs$/, h: ({ url }) => generateLogEntries(url.searchParams) },
  { m: 'GET', re: /^\/api\/logs\/available-dates$/, h: () => generateLogDates() },
  { m: 'GET', re: /^\/api\/logs\/sources$/, h: () => generateLogSources() },
  { m: 'GET', re: /^\/api\/logs\/levels$/, h: () => generateLogLevels() },
  { m: 'GET', re: /^\/api\/logs\/stats$/, h: () => generateLogStats() },
  { m: 'GET', re: /^\/api\/logs\/config$/, h: () => generateLogConfig() },
  { m: 'PUT', re: /^\/api\/logs\/config$/, h: ({ body }) => applyLogConfig(body) },
  {
    m: 'GET',
    re: /^\/api\/logs\/error-reports$/,
    h: ({ url }) => generateErrorReports(url.searchParams),
  },
  {
    m: 'GET',
    re: /^\/api\/logs\/error-reports\/available-dates$/,
    h: () => generateErrorReportDates(),
  },
  {
    m: 'GET',
    re: /^\/api\/logs\/error-reports\/([^/]+)$/,
    h: ({ url }) => {
      const segs = url.pathname.split('/').filter(Boolean);
      const filename = decodeURIComponent(segs[segs.length - 1] || '');
      return generateErrorReportDetail(filename);
    },
  },

  // /persona-config
  { m: 'GET', re: /^\/api\/prompt-groups$/, h: () => generatePromptGroups() },
  {
    m: 'GET',
    re: /^\/api\/prompt-groups\/([^/]+)$/,
    h: ({ url }) => generatePromptGroupDetail(decodeURIComponent(url.pathname.split('/').pop()!)),
  },
  {
    m: 'PUT',
    re: /^\/api\/prompt-groups\/([^/]+)$/,
    h: ({ url, body }) =>
      applyPromptGroupSave(decodeURIComponent(url.pathname.split('/').pop()!), body),
  },
  {
    m: 'POST',
    re: /^\/api\/prompt-groups\/([^/]+)\/copy$/,
    h: ({ url, body }) => {
      const source = decodeURIComponent(url.pathname.split('/').slice(-2)[0] || '');
      const data = (body ?? {}) as { name?: string };
      return applyPromptGroupCreate({ name: data.name, copy_from: source });
    },
  },
  { m: 'POST', re: /^\/api\/prompt-groups$/, h: ({ body }) => applyPromptGroupCreate(body) },
  { m: 'GET', re: /^\/api\/persona\/list$/, h: () => generatePersonaList() },
  // 人格重置 / 备份 / 还原（必须在 /api/persona/{name} 详情之前）
  {
    m: 'GET',
    re: /^\/api\/persona-reset\/jobs\/[^/]+$/,
    h: ({ url }) => getPersonaMockJob(pathSeg(url, 4)),
  },
  {
    m: 'POST',
    re: /^\/api\/persona-reset\/jobs\/[^/]+\/resume$/,
    h: ({ url }) => resumePersonaMockJob(pathSeg(url, 4)),
  },
  {
    m: 'GET',
    re: /^\/api\/persona\/[^/]+\/reset\/preview$/,
    h: ({ url }) => generatePersonaResetPreview(pathSeg(url, 3)),
  },
  {
    m: 'GET',
    re: /^\/api\/persona\/[^/]+\/reset\/active$/,
    h: ({ url }) => getPersonaMockActiveJob(pathSeg(url, 3)),
  },
  {
    m: 'POST',
    re: /^\/api\/persona\/[^/]+\/reset$/,
    h: ({ url, body }) => startPersonaMockReset(pathSeg(url, 3), body),
  },
  {
    m: 'GET',
    re: /^\/api\/persona\/[^/]+\/backups$/,
    h: ({ url }) => listPersonaMockBackups(pathSeg(url, 3)),
  },
  {
    m: 'GET',
    re: /^\/api\/persona\/[^/]+\/backups\/[^/]+\/download$/,
    h: () =>
      new Response(new Blob(['demo backup'], { type: 'application/zip' }), {
        headers: { 'Content-Type': 'application/zip' },
      }),
  },
  {
    m: 'GET',
    re: /^\/api\/persona\/[^/]+\/backups\/[^/]+\/restore\/preview$/,
    h: ({ url }) => generatePersonaRestorePreview(pathSeg(url, 3), pathSeg(url, 5)),
  },
  {
    m: 'POST',
    re: /^\/api\/persona\/[^/]+\/backups\/[^/]+\/restore$/,
    h: ({ url, body }) => startPersonaMockRestore(pathSeg(url, 3), body),
  },
  {
    m: 'DELETE',
    re: /^\/api\/persona\/[^/]+\/backups\/[^/]+$/,
    h: ({ url }) => deletePersonaMockBackup(pathSeg(url, 3), pathSeg(url, 5)),
  },
  { m: 'GET', re: /^\/api\/persona\/config\/all$/, h: () => generatePersonaConfigAll() },
  {
    m: 'GET',
    re: /^\/api\/persona\/config\/placeholder-preview$/,
    h: () => generatePlaceholderPreview(),
  },
  { m: 'GET', re: /^\/api\/persona\/config\/global$/, h: () => generateGlobalPersonaConfig() },
  {
    m: 'GET',
    re: /^\/api\/persona\/([^/]+)\/config$/,
    h: ({ url }) => {
      const name = decodeURIComponent(url.pathname.match(/\/persona\/([^/]+)\/config$/)![1]);
      return generatePersonaConfig(name);
    },
  },
  {
    m: 'PUT',
    re: /^\/api\/persona\/([^/]+)\/config$/,
    h: ({ url, body }) => {
      const name = decodeURIComponent(url.pathname.match(/\/persona\/([^/]+)\/config$/)![1]);
      return applyPersonaConfigUpdate(name, body);
    },
  },
  {
    m: 'GET',
    re: /^\/api\/persona\/([^/]+)\/settings$/,
    h: ({ url }) => {
      const name = decodeURIComponent(url.pathname.match(/\/persona\/([^/]+)\/settings$/)![1]);
      return generatePersonaSettings(name);
    },
  },
  {
    m: 'PUT',
    re: /^\/api\/persona\/([^/]+)\/settings$/,
    h: ({ url, body }) => {
      const name = decodeURIComponent(url.pathname.match(/\/persona\/([^/]+)\/settings$/)![1]);
      return applyPersonaSettings(name, body);
    },
  },
  {
    m: 'POST',
    re: /^\/api\/persona\/([^/]+)\/copy$/,
    h: ({ url }) => {
      const name = decodeURIComponent(url.pathname.match(/\/persona\/([^/]+)\/copy$/)![1]);
      return applyPersonaCopy(name);
    },
  },
  {
    m: 'GET',
    re: /^\/api\/persona\/([^/]+)$/,
    h: ({ url }) => generatePersonaDetail(decodeURIComponent(url.pathname.split('/').pop()!)),
  },

  // MCP 配置（/ai-tools?tab=mcp，原 /mcp-config）
  { m: 'GET', re: /^\/api\/ai\/mcp\/list$/, h: () => generateMCPConfigList() },
  { m: 'GET', re: /^\/api\/ai\/mcp\/presets$/, h: () => generateMCPPresets() },
  { m: 'GET', re: /^\/api\/ai\/mcp-tools-config\/list$/, h: () => generateMCPToolsConfigList() },
  {
    m: 'GET',
    re: /^\/api\/ai\/mcp\/([^/]+)$/,
    h: ({ url }) =>
      generateMCPConfigDetail(decodeURIComponent(url.pathname.match(/\/mcp\/([^/]+)$/)![1])),
  },
  { m: 'GET', re: /^\/api\/ai\/mcp\/([^/]+)\/tools$/, h: () => ({ tools: [] }) },

  // /ai-tools
  {
    m: 'GET',
    re: /^\/api\/ai\/tools\/list/,
    h: () => ({
      tools: [
        {
          name: 'test_tool',
          description: '测试工具描述\n详细信息',
          plugin: 'core',
          category: 'self',
        },
      ],
      categories: ['self', 'buildin'],
      plugins: ['core'],
    }),
  },

  // /ai-statistics
  { m: 'GET', re: /^\/api\/ai\/statistics\/summary$/, h: () => generateAIStatisticsSummary() },
  { m: 'GET', re: /^\/api\/ai\/statistics\/token-by-model$/, h: () => generateTokenByModel() },
  { m: 'GET', re: /^\/api\/ai\/statistics\/token-by-type$/, h: () => generateTokenByType() },
  {
    m: 'GET',
    re: /^\/api\/ai\/statistics\/token-by-range$/,
    h: ({ url }) =>
      generateTokenByRange(
        url.searchParams.get('start_date') ?? undefined,
        url.searchParams.get('end_date') ?? undefined,
      ),
  },
  {
    m: 'GET',
    re: /^\/api\/ai\/statistics\/daily-token-counts$/,
    h: ({ url }) => {
      const days = Math.min(
        366,
        Math.max(1, Number(new URL(url, 'http://x').searchParams.get('days') || 60)),
      );
      const today = new Date();
      const out: Array<{
        date: string;
        input_tokens: number;
        output_tokens: number;
        total_tokens: number;
      }> = [];
      for (let i = days - 1; i >= 0; i -= 1) {
        const d = new Date(today);
        d.setDate(d.getDate() - i);
        const date = mockLocalYmd(d);
        const input_tokens = i % 4 === 0 ? 0 : Math.floor(Math.random() * 5_000_000) + 1000;
        const output_tokens = input_tokens === 0 ? 0 : Math.floor(input_tokens * 0.3);
        out.push({
          date,
          input_tokens,
          output_tokens,
          total_tokens: input_tokens + output_tokens,
        });
      }
      return out;
    },
  },
  { m: 'GET', re: /^\/api\/ai\/statistics\/active-users$/, h: () => generateActiveUsers() },
  {
    m: 'GET',
    re: /^\/api\/ai\/statistics\/trigger-distribution$/,
    h: () => generateTriggerDistribution(),
  },
  {
    m: 'GET',
    re: /^\/api\/ai\/statistics\/intent-distribution$/,
    h: () => generateIntentDistribution(),
  },
  { m: 'GET', re: /^\/api\/ai\/statistics\/errors$/, h: () => generateErrorStats() },
  { m: 'GET', re: /^\/api\/ai\/statistics\/heartbeat$/, h: () => generateHeartbeatStats() },
  { m: 'GET', re: /^\/api\/ai\/statistics\/rag$/, h: () => generateRAGStats() },
  { m: 'GET', re: /^\/api\/ai\/statistics\/rag\/documents$/, h: () => generateRagDocuments() },
  {
    m: 'GET',
    re: /^\/api\/ai\/statistics\/history$/,
    h: ({ url }) => {
      const days = Math.min(
        90,
        Math.max(1, Number(new URL(url, 'http://x').searchParams.get('days') || 7)),
      );
      return generateStatisticsHistory(days);
    },
  },
  { m: 'GET', re: /^\/api\/ai\/performance\/hourly$/, h: () => generatePerformanceHourly() },
  {
    m: 'GET',
    re: /^\/api\/ai\/performance\/hourly\/range$/,
    h: () => generatePerformanceHourlyRange(),
  },

  // /ai-budget
  { m: 'GET', re: /^\/api\/ai\/budget\/config$/, h: () => generateBudgetConfig() },
  {
    m: 'GET',
    re: /^\/api\/ai\/budget\/rules$/,
    h: ({ url }) => generateBudgetRules(url.searchParams),
  },
  { m: 'GET', re: /^\/api\/ai\/budget\/whitelist$/, h: () => generateBudgetWhitelist() },
  { m: 'GET', re: /^\/api\/ai\/budget\/overview$/, h: () => generateBudgetOverview() },

  // /backup
  { m: 'GET', re: /^\/api\/backup\/files$/, h: () => generateBackupFiles() },
  {
    m: 'GET',
    re: /^\/api\/backup\/file-tree$/,
    h: ({ url }) => generateBackupFileTree(url.searchParams),
  },
  { m: 'GET', re: /^\/api\/backup\/config$/, h: () => generateBackupConfig() },
  {
    m: 'POST',
    re: /^\/api\/backup\/config$/,
    h: ({ body }) => {
      const b = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
      if (Array.isArray(b.backup_dir)) return { backup_dir: b.backup_dir };
      const added = Array.isArray(b.backup_dir_added) ? (b.backup_dir_added as string[]) : [];
      const removed = new Set(
        Array.isArray(b.backup_dir_removed) ? (b.backup_dir_removed as string[]) : [],
      );
      const base = ['GsData.db', 'config.json', 'configs', 'plugins_configs'].filter(
        (p) => !removed.has(p),
      );
      for (const a of added) {
        if (!base.includes(a)) base.push(a);
      }
      return { backup_dir: base };
    },
  },
  { m: 'GET', re: /^\/api\/backup\/hints$/, h: () => generateBackupHints() },
  { m: 'POST', re: /^\/api\/backup\/restore\/preview$/, h: () => generateRestorePreview() },
  { m: 'POST', re: /^\/api\/backup\/restore\/preview-entries$/, h: () => generateRestorePreview() },
  { m: 'POST', re: /^\/api\/backup\/restore\/apply$/, h: () => generateRestoreResult() },
  {
    m: 'POST',
    re: /^\/api\/backup\/upload\/init$/,
    h: ({ body }) => {
      const declared =
        typeof body === 'object' && body !== null && 'size' in body
          ? Number((body as { size: number }).size)
          : 0;
      const uploadId = `demo-upload-${Date.now()}`;
      mockUploadDeclared.set(uploadId, declared);
      return { upload_id: uploadId, chunk_size: 8 * 1024 * 1024 };
    },
  },
  {
    m: 'PUT',
    re: /^\/api\/backup\/upload\/([^/]+)$/,
    h: ({ url }) => {
      const id = /^\/api\/backup\/upload\/([^/]+)$/.exec(url.pathname)?.[1] ?? '';
      const declared = mockUploadDeclared.get(id) ?? 0;
      const offset = Number(url.searchParams.get('offset') ?? 0);
      return { received: Math.min(offset + 8 * 1024 * 1024, declared) };
    },
  },
  {
    m: 'POST',
    re: /^\/api\/backup\/upload\/([^/]+)\/complete$/,
    h: () => ({ file_id: 'upload-demo-backup.zip' }),
  },

  // /ai-kanban
  { m: 'GET', re: /^\/api\/ai\/kanban\/board$/, h: () => generateKanbanBoard() },
  {
    m: 'GET',
    re: /^\/api\/ai\/kanban\/tasks\/([^/]+)$/,
    h: ({ url }) => generateKanbanTaskDetail(),
  },
  {
    m: 'GET',
    re: /^\/api\/ai\/outputs\/index-status$/,
    h: () => generateOutputsIndexStatus(),
  },
  {
    m: 'POST',
    re: /^\/api\/ai\/outputs\/index-reconcile$/,
    h: () => generateOutputsIndexStatus(),
  },
  {
    m: 'GET',
    re: /^\/api\/ai\/artifacts\/from-profiles$/,
    h: ({ url }) => generateArtifactFromProfiles(url.searchParams),
  },
  {
    m: 'GET',
    re: /^\/api\/ai\/artifacts$/,
    h: ({ url }) => generateAllArtifacts(url.searchParams),
  },
  {
    // 自主行动 feed：缺这个端点时 /ai-artifacts 自主行动页签拿不到 personas，
    // 下拉 .map 直接崩掉整页（demo 白屏）。
    m: 'GET',
    re: /^\/api\/autonomy\/feed$/,
    h: ({ url }) => generateAutonomyFeed(url.searchParams),
  },
  {
    m: 'GET',
    re: /^\/api\/ai\/kanban\/tasks\/([^/]+)\/workspace\/files$/,
    h: () => generateKanbanWorkspaceFiles(),
  },
  {
    m: 'GET',
    re: /^\/api\/ai\/capability-agents\/kanban-candidates$/,
    h: () => generateKanbanCandidates(),
  },

  // /ai-config (Provider/Embedding/Wizard)
  { m: 'GET', re: /^\/api\/provider_config\/providers$/, h: () => generateProviderList() },
  { m: 'GET', re: /^\/api\/provider_config\/presets$/, h: () => ({ presets: [] }) },
  {
    m: 'POST',
    re: /^\/api\/provider_config\/vertex\/models$/,
    h: () => ({ models: ['gemini-2.5-flash', 'gemini-2.5-pro'] }),
  },
  {
    m: 'GET',
    re: /^\/api\/provider_config\/task_config\/(high|low)$/,
    h: ({ url }) => generateTaskConfig(decodeURIComponent(url.pathname.split('/').pop()!)),
  },
  {
    m: 'GET',
    re: /^\/api\/provider_config\/all_configs$/,
    h: () => generateProviderConfigsSummary(),
  },
  {
    m: 'GET',
    re: /^\/api\/ai_task_models$/,
    h: () => {
      const high = 'anthropic++high-main';
      const low = 'anthropic++low-main';
      const kind = (
        id: string,
        title: string,
        group: string,
        level: 'high' | 'low',
        extra: {
          fast?: boolean;
          follows_caller?: boolean;
          stats?: string[];
          desc?: string;
          parent_id?: string | null;
          node_source?: 'builtin' | 'plugin' | 'user' | 'mcp' | null;
          plugin?: string | null;
        } = {},
      ) => ({
        id,
        title,
        desc: extra.desc ?? '',
        group,
        default_level: level,
        follows_caller: extra.follows_caller ?? false,
        fast: extra.fast ?? false,
        stats_keys: extra.stats ?? [id],
        override: null,
        effective: {
          primary: level === 'high' ? high : low,
          secondary: '',
          source: 'default',
          level,
          inherited_from: null,
        },
        parent_id: extra.parent_id ?? null,
        node_source: extra.node_source ?? null,
        plugin: extra.plugin ?? null,
      });
      const kinds = [
        kind('chat', '主对话', 'conversation', 'high', {
          stats: ['chat', 'http_chat', '命令补充'],
        }),
        kind('turn_router', '前置路由', 'conversation', 'low', {
          fast: true,
          stats: ['turnrouter'],
        }),
        kind('temp_assistant', '临时任务助手', 'conversation', 'high', {
          stats: ['coreaicontrolbtw'],
        }),
        kind('eval_judge', '评测裁判', 'conversation', 'low', { stats: ['evaljudge'] }),
        kind('subagent', '子 Agent', 'agent', 'high', { stats: ['autoplanner'] }),
        kind('capability_agent', '能力代理', 'agent', 'high', { stats: ['capabilityagent'] }),
        kind('capability_agent:render_agent', '视觉渲染', 'agent', 'high', {
          desc: '把事实包设计并渲染为竖屏信息图。',
          parent_id: 'capability_agent',
          node_source: 'builtin',
          plugin: 'core',
        }),
        kind('capability_agent:research_agent', '调研助手', 'agent', 'high', {
          desc: '外部信息收集、综合分析与资料汇总。',
          parent_id: 'capability_agent',
          node_source: 'builtin',
          plugin: 'core',
        }),
        kind('capability_agent:code_agent', '代码助手', 'agent', 'high', {
          desc: '沙盒内编写代码、运行脚本与生成报告文件。',
          parent_id: 'capability_agent',
          node_source: 'builtin',
          plugin: 'core',
        }),
        kind('capability_eval', '能力代理评估', 'agent', 'low', {
          stats: ['capabilityevaluator'],
        }),
        kind('scheduled_task', '定时任务', 'agent', 'high', { stats: ['scheduledtask_exec'] }),
        kind('autonomy', '自主行动', 'agent', 'high', { stats: ['autonomy'] }),
        kind('build_persona', '人格生成', 'agent', 'high', { stats: ['buildpersona'] }),
        kind('mcp_profile', 'MCP 画像生成', 'agent', 'high', { stats: ['mcpprofilegenerator'] }),
        kind('heartbeat_decision', '巡检决策', 'proactive', 'high', {
          stats: ['heartbeat_decision'],
        }),
        kind('heartbeat_output', '巡检发言', 'proactive', 'high', {
          stats: ['heartbeat_output', 'autonomy_output'],
        }),
        kind('memory_algebra', '记忆抽取', 'memory', 'low', {
          fast: true,
          stats: ['memalgebra'],
        }),
        kind('memory_window_router', '记忆话题归类', 'memory', 'low', {
          fast: true,
          stats: ['memwindowrouter'],
        }),
        kind('journal_compact', '日志压缩', 'memory', 'high'),
        kind('relationship_distill', '关系提炼', 'memory', 'high', { stats: ['dyadic_distill'] }),
        kind('image_understand', '图片理解', 'multimodal', 'high', {
          follows_caller: true,
          stats: ['imageunderstand'],
        }),
        kind('image_desc_summary', '图片描述精简', 'multimodal', 'low', {
          stats: ['imagedescsummary'],
        }),
        kind('meme_tagger', '表情包打标', 'multimodal', 'low', { stats: ['memetagger'] }),
      ];
      const edges: Record<string, string> = {};
      for (const k of kinds) {
        if (!k.parent_id && !k.follows_caller) {
          edges[k.id] = k.default_level === 'high' ? 'slot_high' : 'slot_low';
        }
      }
      return {
        groups: ['conversation', 'agent', 'proactive', 'memory', 'multimodal', 'plugin'],
        levels: {
          high: { primary: high, secondary: 'openai++high-backup' },
          low: { primary: low, secondary: 'gemini++low-backup' },
        },
        kinds,
        orphans: [],
        graph: {
          nodes: [
            {
              id: 'slot_high',
              primary: high,
              secondary: 'openai++high-backup',
              role: 'high',
              valid: true,
              pos: null,
            },
            {
              id: 'slot_low',
              primary: low,
              secondary: 'gemini++low-backup',
              role: 'low',
              valid: true,
              pos: null,
            },
          ],
          edges,
          split_subagents: [],
          task_positions: {},
        },
      };
    },
  },
  {
    m: 'PUT',
    re: /^\/api\/ai_task_models\/graph$/,
    h: ({ body }) => {
      const payload = (body ?? {}) as {
        nodes?: Array<{
          id: string;
          primary: string;
          secondary: string;
          role: string;
          pos: { x: number; y: number } | null;
        }>;
        edges?: Record<string, string>;
        split_subagents?: string[];
        task_positions?: Record<string, { x: number; y: number }>;
      };
      return {
        groups: ['conversation', 'agent', 'proactive', 'memory', 'multimodal', 'plugin'],
        levels: {
          high: { primary: payload.nodes?.[0]?.primary ?? '', secondary: '' },
          low: { primary: payload.nodes?.[1]?.primary ?? '', secondary: '' },
        },
        kinds: [],
        orphans: [],
        graph: {
          nodes: (payload.nodes ?? []).map((n) => ({ ...n, valid: true })),
          edges: payload.edges ?? {},
          split_subagents: payload.split_subagents ?? [],
          task_positions: payload.task_positions ?? {},
        },
      };
    },
  },
  {
    m: 'GET',
    re: /^\/api\/provider_config\/config\/([^/]+)\/options$/,
    h: ({ url }) => generateProviderOptions(),
  },
  {
    m: 'GET',
    re: /^\/api\/provider_config\/config\/([^/]+)\/[^/]+$/,
    h: ({ url }) =>
      generateProviderConfigDetail(decodeURIComponent(url.pathname.split('/').slice(-2, -1)[0])),
  },
  { m: 'GET', re: /^\/api\/embedding_config\/provider$/, h: () => generateEmbeddingProvider() },
  { m: 'GET', re: /^\/api\/embedding_config\/local$/, h: () => generateEmbeddingLocal() },
  { m: 'GET', re: /^\/api\/embedding_config\/openai$/, h: () => generateEmbeddingOpenAI() },
  { m: 'GET', re: /^\/api\/embedding_config\/summary$/, h: () => generateEmbeddingSummary() },

  // /batch-push（前端联调用 GET /api/BatchPush/targets 获取可选 bot/group/user；演示模式）
  {
    m: 'GET',
    re: /^\/api\/BatchPush\/targets(\?.*)?$/,
    h: (ctx) => generateBatchPushTargets(ctx.url.searchParams),
  },

  { m: 'GET', re: /^\/api\/live-chat\/bootstrap$/, h: () => ({ masters: [] }) },
  {
    m: 'GET',
    re: /^\/api\/live-chat\/state$/,
    h: () => ({
      identity: { userId: 'master', nickname: 'Master', avatar: '', botSelfId: 'webconsole_bot' },
      conversations: [],
      activeId: null,
    }),
  },
  // ── Core & Framework Config（/framework-config）────────────────────────────
  {
    m: 'GET',
    re: /^\/api\/ai\/mcp-server\/status$/,
    h: () => generateDemoMcpServerStatus(),
  },
  {
    m: 'GET',
    re: /^\/api\/core\/config\/options$/,
    h: () => generateSystemCoreConfigOptions(),
  },
  {
    m: 'GET',
    re: /^\/api\/core\/config$/,
    h: () => generateSystemCoreConfig(),
  },
  {
    m: 'POST',
    re: /^\/api\/core\/config$/,
    h: ({ body }) => applySystemCoreConfigSave(body),
  },
  {
    m: 'GET',
    re: /^\/api\/framework-config\/list$/,
    h: ({ url }) => generateCoreFrameworkConfigList(url.searchParams.get('prefix') ?? ''),
  },
  {
    m: 'GET',
    re: /^\/api\/framework-config\/([^/]+)$/,
    h: ({ url }) => {
      const seg = url.pathname.split('/').pop() ?? '';
      return generateCoreFrameworkConfigDetail(seg) ?? emptyFor(url.pathname);
    },
  },
  {
    m: 'POST',
    re: /^\/api\/framework-config\/([^/]+)$/,
    h: ({ url, body }) => {
      const seg = url.pathname.split('/').pop() ?? '';
      return applyCoreFrameworkConfigSave(seg, body);
    },
  },

  // ── GitHub 连接（插件商店 star 数 / Device Flow）──
  {
    m: 'GET',
    re: /^\/api\/github\/status$/,
    h: () =>
      mockGithub.connected
        ? { connected: true, login: 'demo-user', avatar_url: '', can_star: true }
        : { connected: false, login: '', avatar_url: '', can_star: false },
  },
  {
    m: 'POST',
    re: /^\/api\/github\/device\/start$/,
    h: () => {
      mockGithub.pollCount = 0;
      return {
        user_code: 'DEMO-1234',
        verification_uri: 'https://github.com/login/device',
        expires_in: 900,
        interval: 1,
      };
    },
  },
  {
    m: 'POST',
    re: /^\/api\/github\/device\/poll$/,
    h: () => {
      mockGithub.pollCount += 1;
      if (mockGithub.pollCount < 3) return { state: 'pending', interval: 1 };
      mockGithub.connected = true;
      return { state: 'connected', login: 'demo-user', avatar_url: '', can_star: true };
    },
  },
  {
    m: 'POST',
    re: /^\/api\/github\/disconnect$/,
    h: () => {
      mockGithub.connected = false;
      return {};
    },
  },
  {
    m: 'POST',
    re: /^\/api\/github\/stars$/,
    h: ({ body }) => mockGithubStars((body as { repos?: unknown } | null)?.repos),
  },
  {
    m: 'PUT',
    re: /^\/api\/github\/star\/[^/]+\/[^/]+$/,
    h: () => ({ starred: true }),
  },
  {
    m: 'DELETE',
    re: /^\/api\/github\/star\/[^/]+\/[^/]+$/,
    h: () => ({ starred: false }),
  },

  // /framework-config?tab=media (Image / Media Host Management & Registered Platforms)
  {
    m: 'GET',
    re: /^\/api\/framework-config\/platforms$/,
    h: () => [
      {
        bot_id: 'onebot',
        display_name: 'OneBot',
        plugin_name: 'GsCore',
        plugin_icon_url: null,
        description: '可选 link 或 base64',
        default_send_mode: 'base64',
        send_modes: ['link', 'base64', 'link_local', 'link_remote'],
        supports_markdown: false,
        supports_buttons: false,
        supports_template: false,
        builtin: true,
      },
      {
        bot_id: 'qqgroup',
        display_name: 'QQ Group',
        plugin_name: 'GsCore',
        plugin_icon_url: null,
        description: '可选 link 或 base64',
        default_send_mode: 'link',
        send_modes: ['link', 'base64', 'link_local', 'link_remote'],
        supports_markdown: true,
        supports_buttons: true,
        supports_template: true,
        builtin: true,
      },
    ],
  },
  { m: 'GET', re: /^\/api\/image-hosts\/overview$/, h: () => structuredClone(DEMO_IMAGE_HOSTS) },
  {
    m: 'PUT',
    re: /^\/api\/image-hosts\/policy$/,
    h: ({ body }) => {
      const patch = (body ?? {}) as Record<string, unknown>;
      if (typeof patch.enable_pic_srv === 'boolean') {
        DEMO_IMAGE_HOSTS.enable_pic_srv = patch.enable_pic_srv;
      }
      if (patch.routing && typeof patch.routing === 'object') {
        Object.assign(DEMO_IMAGE_HOSTS.routing, patch.routing);
      }
      if (patch.circuit_breaker && typeof patch.circuit_breaker === 'object') {
        Object.assign(DEMO_IMAGE_HOSTS.circuit_breaker, patch.circuit_breaker);
      }
      if (patch.cleanup && typeof patch.cleanup === 'object') {
        Object.assign(DEMO_IMAGE_HOSTS.cleanup, patch.cleanup);
      }
      if (patch.instances && typeof patch.instances === 'object') {
        const map = patch.instances as Record<
          string,
          { enabled: boolean; priority: number; weight: number; auto_delete?: boolean }
        >;
        for (const inst of DEMO_IMAGE_HOSTS.instances) {
          if (inst.instance_id in map) {
            inst.policy = { ...inst.policy, ...map[inst.instance_id] };
          }
        }
      }
      DEMO_IMAGE_HOSTS.policy_version += 1;
      return structuredClone(DEMO_IMAGE_HOSTS);
    },
  },
  {
    m: 'POST',
    re: /^\/api\/image-hosts\/instances$/,
    h: ({ body }) => {
      const req = (body ?? {}) as {
        driver_key?: string;
        label?: string;
        config?: Record<string, unknown>;
        policy?: { enabled: boolean; priority: number; weight: number; auto_delete?: boolean };
      };
      const drv =
        DEMO_IMAGE_HOSTS.drivers.find((d) => d.driver_key === req.driver_key) ??
        DEMO_IMAGE_HOSTS.drivers[0];
      const pid = `p_${Math.random().toString(16).slice(2, 10)}`;
      const cfg = structuredClone(drv.config_schema);
      for (const [k, v] of Object.entries(req.config ?? {})) {
        if (k in cfg) cfg[k].value = v;
      }
      const created = {
        instance_id: `${drv.driver_key}#${pid}`,
        driver_key: drv.driver_key,
        plugin_name: drv.plugin_name,
        driver_name: drv.name,
        driver_display_name: drv.display_name,
        builtin: drv.builtin,
        plugin_icon_url: drv.plugin_icon_url,
        icon: drv.icon,
        profile_id: pid,
        label: req.label?.trim() || `${drv.display_name} #2`,
        is_default: false,
        source_kind: 'custom_profile' as const,
        supports_multi_profile: drv.supports_multi_profile,
        configured: true,
        config_issue: '',
        capabilities: structuredClone(drv.capabilities),
        policy: {
          enabled: req.policy?.enabled ?? true,
          priority: req.policy?.priority ?? drv.default_priority,
          weight: req.policy?.weight ?? drv.default_weight,
          auto_delete: req.policy?.auto_delete ?? true,
        },
        runtime: {
          circuit_state: 'closed' as const,
          consecutive_failures: 0,
          total_requests: 0,
          total_successes: 0,
          total_failures: 0,
          success_rate: null,
          avg_latency_ms: null,
          cooldown_remaining_sec: 0,
          last_error: null,
        },
        config: cfg,
      };
      DEMO_IMAGE_HOSTS.instances.push(created);
      DEMO_IMAGE_HOSTS.policy_version += 1;
      return { instance: structuredClone(created), overview: structuredClone(DEMO_IMAGE_HOSTS) };
    },
  },
  {
    m: 'PUT',
    re: /^\/api\/image-hosts\/instances\/config$/,
    h: ({ body }) => {
      const req = (body ?? {}) as {
        instance_id?: string;
        label?: string;
        config?: Record<string, unknown>;
      };
      const inst = DEMO_IMAGE_HOSTS.instances.find((i) => i.instance_id === req.instance_id);
      if (inst) {
        if (req.label) inst.label = req.label;
        for (const [k, v] of Object.entries(req.config ?? {})) {
          if (k in inst.config) inst.config[k].value = v;
        }
        inst.configured = true;
        inst.config_issue = '';
        inst.runtime.circuit_state = 'closed';
        inst.runtime.cooldown_remaining_sec = 0;
      }
      DEMO_IMAGE_HOSTS.policy_version += 1;
      return {
        instance: inst ? structuredClone(inst) : null,
        overview: structuredClone(DEMO_IMAGE_HOSTS),
      };
    },
  },
  {
    m: 'POST',
    re: /^\/api\/image-hosts\/instances\/delete$/,
    h: ({ body }) => {
      const req = (body ?? {}) as { instance_id?: string };
      DEMO_IMAGE_HOSTS.instances = DEMO_IMAGE_HOSTS.instances.filter(
        (i) => i.instance_id !== req.instance_id,
      );
      DEMO_IMAGE_HOSTS.orphaned_instances = DEMO_IMAGE_HOSTS.orphaned_instances.filter(
        (i) => i.instance_id !== req.instance_id,
      );
      DEMO_IMAGE_HOSTS.policy_version += 1;
      return structuredClone(DEMO_IMAGE_HOSTS);
    },
  },
  {
    m: 'POST',
    re: /^\/api\/image-hosts\/instances\/test$/,
    h: ({ body }) => {
      const req = (body ?? {}) as { instance_id?: string };
      const inst =
        DEMO_IMAGE_HOSTS.instances.find((i) => i.instance_id === req.instance_id) ?? null;
      return {
        ok: true,
        latency_ms: 42,
        url: 'https://cdn.demo.invalid/gscore_health_check.png',
        deleted: true,
        error: null,
        instance: inst ? structuredClone(inst) : null,
      };
    },
  },
  {
    m: 'POST',
    re: /^\/api\/image-hosts\/instances\/circuit\/reset$/,
    h: ({ body }) => {
      const req = (body ?? {}) as { instance_id?: string; reset_all?: boolean };
      for (const inst of DEMO_IMAGE_HOSTS.instances) {
        if (req.reset_all || inst.instance_id === req.instance_id) {
          inst.runtime.circuit_state = 'closed';
          inst.runtime.consecutive_failures = 0;
          inst.runtime.cooldown_remaining_sec = 0;
        }
      }
      return structuredClone(DEMO_IMAGE_HOSTS);
    },
  },
];

const DEMO_S3_SCHEMA: Record<
  string,
  {
    type: string;
    title: string;
    desc: string;
    value: unknown;
    options?: string[];
    secret?: boolean;
  }
> = {
  provider: {
    type: 'GsStrConfig',
    title: '存储厂商预设',
    desc: 'auto 自动推断或指定厂商',
    value: 'r2',
    options: ['auto', 'r2', 'cos', 'oss', 'minio', 's3'],
  },
  endpoint: {
    type: 'GsStrConfig',
    title: 'Endpoint URL',
    desc: 'S3 兼容 API 终结点',
    value: 'https://demo.r2.cloudflarestorage.com',
  },
  bucket: { type: 'GsStrConfig', title: 'Bucket', desc: '存储桶名称', value: 'gscore-demo' },
  region: { type: 'GsStrConfig', title: 'Region', desc: '区域（留空自动）', value: '' },
  access_key: {
    type: 'GsStrConfig',
    title: 'Access Key',
    desc: 'Access Key ID',
    value: 'ak****demo',
    secret: true,
  },
  secret_key: {
    type: 'GsStrConfig',
    title: 'Secret Key',
    desc: 'Secret Access Key',
    value: 'sk****demo',
    secret: true,
  },
};

const DEMO_IMAGE_HOSTS = {
  enable_pic_srv: true,
  policy_version: 1,
  routing: {
    strategy: 'priority' as const,
    failover_enabled: true,
    max_attempts: 3,
    timeout_sec: 20,
    final_fallback: 'base64' as const,
  },
  circuit_breaker: { enabled: true, failure_threshold: 3, cooldown_sec: 60 },
  cleanup: { chat_delay_sec: 30, markdown_delay_sec: 86400 },
  drivers: [
    {
      driver_key: 'GsCore/s3',
      plugin_name: 'GsCore',
      name: 's3',
      display_name: 'S3 / R2 / COS / OSS / MinIO',
      description: '通用 S3 兼容对象存储，支持多账户独立容灾与自动清理',
      builtin: true,
      icon: 's3',
      plugin_icon_url: null,
      supports_multi_profile: true,
      default_priority: 10,
      default_weight: 50,
      capabilities: {
        kind: 'remote' as const,
        supported_media_kinds: ['image', 'video', 'audio', 'file'] as const,
        supports_delete: true,
        supports_auto_delete: true,
        max_file_bytes: null,
      },
      config_schema: structuredClone(DEMO_S3_SCHEMA),
    },
    {
      driver_key: 'GsCore/local',
      plugin_name: 'GsCore',
      name: 'local',
      display_name: '内置本地服务 (PicSrv)',
      description: '由 GsCore 本机临时托管图片、视频与文件',
      builtin: true,
      icon: 'local',
      plugin_icon_url: null,
      supports_multi_profile: false,
      default_priority: 100,
      default_weight: 10,
      capabilities: {
        kind: 'local' as const,
        supported_media_kinds: ['image', 'video', 'audio', 'file'] as const,
        supports_delete: true,
        supports_auto_delete: true,
        max_file_bytes: null,
      },
      config_schema: {},
    },
  ],
  instances: [
    {
      instance_id: 'GsCore/s3#default',
      driver_key: 'GsCore/s3',
      plugin_name: 'GsCore',
      driver_name: 's3',
      driver_display_name: 'S3 / R2 / COS / OSS / MinIO',
      builtin: true,
      plugin_icon_url: null,
      icon: 's3',
      profile_id: 'default',
      label: '默认 S3 / R2 账户',
      is_default: true,
      source_kind: 'plugin_config' as const,
      supports_multi_profile: true,
      configured: true,
      config_issue: '',
      capabilities: {
        kind: 'remote' as const,
        supported_media_kinds: ['image', 'video', 'audio', 'file'] as const,
        supports_delete: true,
        supports_auto_delete: true,
        max_file_bytes: null,
      },
      policy: { enabled: true, priority: 10, weight: 50, auto_delete: true },
      runtime: {
        circuit_state: 'closed' as const,
        consecutive_failures: 0,
        total_requests: 128,
        total_successes: 127,
        total_failures: 1,
        success_rate: 0.9922,
        avg_latency_ms: 86,
        cooldown_remaining_sec: 0,
        last_error: null,
      },
      config: structuredClone(DEMO_S3_SCHEMA),
    },
    {
      instance_id: 'GsCore/local#default',
      driver_key: 'GsCore/local',
      plugin_name: 'GsCore',
      driver_name: 'local',
      driver_display_name: '内置本地服务 (PicSrv)',
      builtin: true,
      plugin_icon_url: null,
      icon: 'local',
      profile_id: 'default',
      label: '内置本地托管',
      is_default: true,
      source_kind: 'plugin_config' as const,
      supports_multi_profile: false,
      configured: true,
      config_issue: '',
      capabilities: {
        kind: 'local' as const,
        supported_media_kinds: ['image', 'video', 'audio', 'file'] as const,
        supports_delete: true,
        supports_auto_delete: true,
        max_file_bytes: null,
      },
      policy: { enabled: false, priority: 100, weight: 10, auto_delete: true },
      runtime: {
        circuit_state: 'closed' as const,
        consecutive_failures: 0,
        total_requests: 0,
        total_successes: 0,
        total_failures: 0,
        success_rate: null,
        avg_latency_ms: null,
        cooldown_remaining_sec: 0,
        last_error: null,
      },
      config: {
        PicSrv: {
          type: 'GsStrConfig',
          title: '本地服务地址',
          desc: '外部访问 URL',
          value: 'http://127.0.0.1:8765',
        },
      },
    },
  ],
  orphaned_instances: [] as Array<{
    instance_id: string;
    policy: { enabled: boolean; priority: number; weight: number; auto_delete?: boolean };
  }>,
};

const MEMORY_CONFIG = {
  observer_enabled: true,
  observer_blacklist: [],
  ingestion_enabled: true,
  batch_interval_seconds: 7200,
  batch_max_size: 80,
  idle_flush_seconds: 180,
  llm_semaphore_limit: 3,
  enable_retrieval: true,
  enable_user_global_memory: true,
  enable_heartbeat_memory: true,
  retrieval_top_k: 15,
  memory_inject_max_chars: 8000,
  memory_inject_wide_chars: 48000,
  session_gap_seconds: 1800,
  fact_max_inject: 12,
  dedup_similarity_threshold: 0.92,
  enable_preference_memory: true,
  preference_max_inject: 12,
};

const HIERGRAPH_STATUS = {
  scope_key: 'group:114514',
  initialized: true,
  max_layer: 2,
  last_rebuild_at: new Date(Date.now() - 3600_000).toISOString(),
  entity_count_at_last_rebuild: 24,
  current_entity_count: 24,
  group_summary_cache: '这是一个活跃的原神交流群，常聊角色培养、抽卡与深渊。',
  group_summary_updated_at: new Date(Date.now() - 1800_000).toISOString(),
};

/** 兜底空值：按路径末段词形猜测「集合 → []」还是「对象 → 空分页对象」。 */
function emptyFor(pathname: string): unknown {
  const seg = pathname.split('/').filter(Boolean).pop() ?? '';
  if (
    /(s|list|history|logs|records|items|scopes|presets|categories|entities|edges|episodes|jobs|tasks)$/i.test(
      seg,
    )
  ) {
    return [];
  }
  // 「万能空对象」：同时覆盖常见分页 / 集合字段名，尽量让未精细 Mock 的页面读到空态
  // （`.items` / `.records` / `.rows` / `.results` / `.list` 都拿到 []）而非崩溃。
  return {
    items: [],
    records: [],
    rows: [],
    data: [],
    results: [],
    list: [],
    total: 0,
    count: 0,
    page: 1,
    page_size: 20,
  };
}

function safeJson(body: BodyInit | null | undefined): unknown {
  if (typeof body !== 'string') return undefined;
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Mock 版 fetch：拦 `/api/*`，其余透传。 */
async function mockFetch(
  originalFetch: typeof fetch,
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const rawUrl =
    typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
  const url = new URL(rawUrl, location.origin);

  // 非 API 请求（静态资源 / version.json 等）原样放行。
  if (!url.pathname.startsWith('/api/')) {
    return originalFetch(input as RequestInfo, init);
  }

  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  const route = routes.find((r) => r.m === method && r.re.test(url.pathname));

  let payload: { status: number; msg: string; data: unknown };
  if (route) {
    const data = route.h({ url, method, body: safeJson(init?.body) });
    if (data instanceof Response) {
      await delay(120 + Math.floor(Math.random() * 180));
      return data;
    }
    payload = { status: 0, msg: 'ok', data };
  } else if (method === 'GET') {
    payload = { status: 0, msg: 'demo: not mocked', data: emptyFor(url.pathname) };
  } else {
    // 写操作（POST/PUT/DELETE/PATCH）：演示模式一律返回成功封套（改动不持久化）。
    payload = { status: 0, msg: 'demo: 演示模式，修改不会保存', data: safeJson(init?.body) ?? {} };
  }

  await delay(120 + Math.floor(Math.random() * 180)); // 模拟网络延迟，让骨架屏/loading 自然过渡
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

let installed = false;

/** 安装 Mock：覆写 window.fetch。重复调用幂等。 */
export function installMockServer(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) =>
    mockFetch(originalFetch, input, init);
  // eslint-disable-next-line no-console
  console.info('[demo] Mock Server 已启用：所有 /api/* 请求由本地假数据接管。');
}
