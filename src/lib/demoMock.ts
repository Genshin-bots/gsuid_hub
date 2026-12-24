/**
 * Demo（演示）模式专用 Mock 数据生成器。
 *
 * 只在 `import.meta.env.VITE_DEMO` 为真时被 `mockServer.ts` 引用，普通构建会被 tree-shake。
 * 设计目标（见 plans/interactive-hub-showcase.md §4.6）：
 *  · 种子化伪随机（LCG）→ 每次刷新数字稳定，截图/录屏一致；
 *  · 真实感命名（真实插件生态名、平台名、脱敏假名），不出现 test1/test2；
 *  · 时间序列叠加趋势 + 周末波动，让折线/柱状图好看；
 *  · 图片资源用内置 SVG `data:` 占位图，避免一墙裂图。
 *
 * 形状以 src/lib/api.ts 的 interface（以及 AIMemoryPage 内联类型）为准，照抄字段即可。
 */

import { DEMO_MEME_META } from './demoMemeMeta';
// 形状必须对齐 api.ts 的契约，否则页面读 .length 时整页 TypeError
import type {
  AIBudgetOverview,
  AIBudgetWindowUsage,
  BackupHintEntry,
  BackupHintInfo,
  RestorePreview,
  RestoreResult,
} from '@/lib/api';

// ───────────────────────── 工具：种子 RNG / 取值 ─────────────────────────

/** 线性同余发生器（LCG）——可复现伪随机。 */
export function makeRng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

/** FNV-1a 字符串哈希 → 32 位种子。 */
export function hashSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const randInt = (rng: () => number, min: number, max: number) =>
  Math.floor(rng() * (max - min + 1)) + min;
const pick = <T>(rng: () => number, arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)];

/** 生成一个彩色渐变 + emoji 的 SVG data-URI 占位图（用于头像 / 表情包 / 品牌图标）。 */
export function demoPlaceholderImage(seed: string, label?: string): string {
  const rng = makeRng(hashSeed(seed));
  const h1 = randInt(rng, 0, 360);
  const h2 = (h1 + randInt(rng, 40, 170)) % 360;
  const emoji = pick(rng, [
    '😀',
    '😎',
    '🥳',
    '🤖',
    '✨',
    '🎉',
    '🔥',
    '💡',
    '🌈',
    '🐱',
    '🍻',
    '👍',
    '😭',
    '🤔',
    '🥰',
    '😴',
  ]);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="hsl(${h1},72%,62%)"/>` +
    `<stop offset="1" stop-color="hsl(${h2},70%,48%)"/>` +
    `</linearGradient></defs>` +
    `<rect width="256" height="256" rx="20" fill="url(#g)"/>` +
    `<text x="128" y="128" font-size="120" text-anchor="middle" dominant-baseline="central">${emoji}</text>` +
    (label
      ? `<text x="128" y="232" font-size="22" fill="rgba(255,255,255,.92)" text-anchor="middle" font-family="sans-serif">${label}</text>`
      : '') +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** 已内置真实 ICON.png 的插件名（来自 gsuid_core/plugins/<x>/ICON.png，放在 demo-assets/demo-plugin-icons/）。 */
const DEMO_PLUGIN_ICON_IDS = new Set([
  'GenshinUID',
  'ZZZeroUID',
  'WutheringWavesUID',
  'ArknightsUID',
  'BlueArchiveUID',
  'LOLegendsUID',
  'MajsoulUID',
  'SayuStock',
  'WzryUID',
  'gsuid_core',
]);

/** 插件图标：优先返回内置的**真实 PNG**（/hub/demo-plugin-icons/<name>.png）；
 *  未内置者再退回「渐变底 + 首字母」占位，避免裂图/发素。 */
export function demoPluginIcon(name: string): string {
  if (DEMO_PLUGIN_ICON_IDS.has(name)) {
    return `${import.meta.env.BASE_URL}demo-plugin-icons/${name}.png`;
  }
  const rng = makeRng(hashSeed(`plugin-icon:${name}`));
  const h1 = randInt(rng, 0, 360);
  const h2 = (h1 + randInt(rng, 30, 120)) % 360;
  // 取前 1–2 个字母（去掉非字母字符），无字母则回退首字符
  const letters = (name.replace(/[^A-Za-z]/g, '').slice(0, 2) || name.slice(0, 2)).toUpperCase();
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="hsl(${h1},66%,56%)"/>` +
    `<stop offset="1" stop-color="hsl(${h2},62%,46%)"/>` +
    `</linearGradient></defs>` +
    `<rect width="128" height="128" rx="28" fill="url(#g)"/>` +
    `<text x="64" y="64" font-size="56" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="central" font-family="ui-sans-serif,system-ui,sans-serif">${letters}</text>` +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// ───────────────────────── Tier 0 · 启动必备 ─────────────────────────

/** Demo 品牌图标：用 hub 自带的真实 PNG（public/ICON.png），而非 emoji 占位图。
 *  `import.meta.env.BASE_URL` 在 demo 构建下为 `/hub/`，解析为 `/hub/ICON.png`。 */
export const DEMO_BRAND_ICON = `${import.meta.env.BASE_URL}ICON.png`;

/** 假 admin 用户，喂给 AuthContext → isAuthenticated 恒真 → 跳过登录页。
 *  头像用真实 PNG（项目 LOGO，/hub/ICON.png），而非 emoji 占位图（见用户反馈：左下角应为图片头像）。 */
export const DEMO_USER = {
  id: 'demo-admin',
  email: 'admin@demo.sayu-bot.com',
  name: '演示管理员',
  role: 'admin' as const,
  avatar: DEMO_BRAND_ICON,
};

export const generateVersionInfo = () => ({
  version: 'demo-2.x',
  commit: 'demo0000',
  python: { version: '3.11.8', implementation: 'CPython', compiler: 'GCC 12.2.0' },
  platform: { system: 'Linux', release: '6.1.0', machine: 'x86_64', processor: 'x86_64' },
  pid: 4242,
  executable: '/usr/local/bin/python',
  dependencies: { fastapi: '0.110.0', uvicorn: '0.29.0', pydantic: '2.6.4', sqlalchemy: '2.0.29' },
});

export const generateActiveBots = () => ({
  count: 3,
  names: ['OneBot V11', 'Telegram', 'Discord'],
  bots: [
    { name: 'OneBot V11', ws_bot_id: 'onebot-114514', bot_id: '10001', connected: true },
    { name: 'Telegram', ws_bot_id: 'tg-sayu', bot_id: 'sayu_bot', connected: true },
    { name: 'Discord', ws_bot_id: 'dc-sayu', bot_id: 'sayu#0001', connected: true },
  ],
});

export const generateBrandInfo = () => ({
  title: '早柚核心',
  // 副标题保持短（4 字）——过长会把侧边栏顶部的「收起」按钮挤出裁切（见用户反馈）。
  subtitle: '演示模式',
  icon_url: DEMO_BRAND_ICON,
  icon_source: 'default' as const,
  default: {
    icon: DEMO_BRAND_ICON,
    title: '早柚核心',
    subtitle: 'GsCore 网页控制台',
  },
});

export const generateAIWizardStatus = () => ({
  ai_enabled: true,
  ai_enable_range: {
    mode: 'all' as const,
    mode_desc: '全部群聊 / 私聊均可使用',
    white_list: [],
    black_list: [],
    note: '演示模式：AI 能力已对全部会话开启',
  },
  high_level_model: {
    configured: true,
    provider: 'anthropic',
    config_name: 'claude-main',
    model_name: 'claude-opus-4-8',
    full_name: 'anthropic / claude-opus-4-8',
  },
  low_level_model: {
    configured: true,
    provider: 'anthropic',
    config_name: 'claude-fast',
    model_name: 'claude-haiku-4-5',
    full_name: 'anthropic / claude-haiku-4-5',
  },
  vision_support: {
    available: true,
    high_level_vision: { supported: true, model_name: 'claude-opus-4-8', note: '支持图片理解' },
    low_level_vision: { supported: true, model_name: 'claude-haiku-4-5', note: '支持图片理解' },
    vlm_fallback: {
      configured: true,
      provider: 'anthropic',
      tools: ['describe_image'],
      note: '已配置',
    },
  },
  persona: {
    persona_count: 3,
    enabled_count: 2,
    inspect_enabled_count: 1,
    configured: true,
    personas: [
      {
        name: '早柚',
        ai_mode: ['提及应答'],
        inspect_interval: null,
        has_inspect: false,
        scope: 'global' as const,
        group_scope: 'all' as const,
        private_scope: 'all' as const,
        target_groups: [],
        target_users: [],
        is_enabled: true,
        scope_desc: '全部群聊与私聊',
      },
      {
        name: '可莉',
        ai_mode: ['提及应答', '定时巡检'],
        inspect_interval: 30,
        has_inspect: true,
        scope: 'specific' as const,
        group_scope: 'specific' as const,
        private_scope: 'off' as const,
        target_groups: ['114514'],
        target_users: [],
        is_enabled: true,
        scope_desc: '1 个群聊',
      },
      {
        name: '钟离',
        ai_mode: ['提及应答'],
        inspect_interval: null,
        has_inspect: false,
        scope: 'disabled' as const,
        group_scope: 'off' as const,
        private_scope: 'off' as const,
        target_groups: [],
        target_users: [],
        is_enabled: false,
        scope_desc: '已禁用',
      },
    ],
    note: '演示数据',
  },
  memory: { enabled: true, memory_mode: ['群聊', '私聊'], memory_session: 'group' },
  embedding: {
    provider: 'openai',
    configured: true,
    issues: [],
    model_name: 'text-embedding-3-small',
    note: '已配置',
  },
  web_search: { provider: 'tavily', configured: true, issues: [], note: '已配置' },
  missing_configs: [],
  summary: {
    total_issues: 0,
    critical_count: 0,
    warning_count: 0,
    info_count: 0,
    ai_usable: true,
    note: '演示模式：AI 全部能力可用',
  },
});

// ───────────────────────── Tier 1 · 看板（复用 mockData 已有生成器，这里只补 bots）─────────────────────────

export const generateDashboardBots = () => [
  { id: 'all', name: '汇总' },
  { id: 'onebot-114514', name: 'OneBot V11' },
  { id: 'tg-sayu', name: 'Telegram' },
  { id: 'dc-sayu', name: 'Discord' },
];

// ───────────────────────── Tier 1 · 插件库 / 插件配置 ─────────────────────────

// 仅列内置了真实 ICON.png 的插件（见 DEMO_PLUGIN_ICON_IDS），避免按钮组/列表出现占位渐变图标。
const PLUGIN_DEFS: Array<{
  id: string;
  name: string;
  desc: string;
  enabled: boolean;
  status: string;
}> = [
  {
    id: 'GenshinUID',
    name: 'GenshinUID',
    desc: '原神 UID 查询面板、抽卡分析、深渊统计等一站式原神插件',
    enabled: true,
    status: 'ok',
  },
  {
    id: 'ZZZeroUID',
    name: 'ZZZeroUID',
    desc: '绝区零 代理人面板、邦布与驱动盘查询',
    enabled: true,
    status: 'ok',
  },
  {
    id: 'WutheringWavesUID',
    name: 'WutheringWavesUID',
    desc: '鸣潮 共鸣者面板与声骸词条分析',
    enabled: true,
    status: 'ok',
  },
  {
    id: 'ArknightsUID',
    name: 'ArknightsUID',
    desc: '明日方舟 干员练度与抽卡记录查询',
    enabled: false,
    status: 'disabled',
  },
  {
    id: 'BlueArchiveUID',
    name: 'BlueArchiveUID',
    desc: '蔚蓝档案 学生编成与攻略查询',
    enabled: true,
    status: 'ok',
  },
  {
    id: 'LOLegendsUID',
    name: 'LOLegendsUID',
    desc: '英雄联盟 召唤师战绩与对局数据查询',
    enabled: true,
    status: 'ok',
  },
  {
    id: 'MajsoulUID',
    name: 'MajsoulUID',
    desc: '雀魂麻将 牌谱、段位与立直率统计',
    enabled: false,
    status: 'disabled',
  },
  {
    id: 'SayuStock',
    name: 'SayuStock',
    desc: '早柚股市 A股 / 基金 行情查询与订阅推送',
    enabled: true,
    status: 'ok',
  },
  {
    id: 'WzryUID',
    name: 'WzryUID',
    desc: '王者荣耀 战绩查询与英雄出装数据',
    enabled: true,
    status: 'update_available',
  },
];

const DEMO_ZZZ_PAGE = {
  id: 'console',
  plugin: 'ZZZeroUID',
  plugin_id: 'zzzerouid',
  path: '/plugin-pages/zzzerouid/console/',
  title: {
    'zh-CN': '抽卡与角色管理',
    'en-US': 'Gacha & Agents',
    'ja-JP': 'ガチャとエージェント',
  },
  description: {
    'zh-CN': '管理全体用户的抽卡记录与角色详情卡片',
    'en-US': 'Manage gacha logs and agent detail cards',
    'ja-JP': 'ガチャ記録とエージェント詳細を管理',
  },
  confirm_message: {
    'zh-CN': '即将打开 ZZZeroUID 提供的抽卡与角色管理页面。确认后侧边栏会收起。',
    'en-US': 'Open the ZZZeroUID gacha and agent manager. The sidebar will collapse.',
    'ja-JP': 'ZZZeroUID のガチャ／エージェント管理ページを開きます。サイドバーは折りたたまれます。',
  },
  icon: 'layout-dashboard',
};

export const generatePluginList = () =>
  PLUGIN_DEFS.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.desc,
    enabled: p.enabled,
    status: p.status,
    icon: demoPlaceholderImage(`plugin-${p.id}`),
    commit: hashSeed(p.id).toString(16).slice(0, 7),
    pages: p.id === 'ZZZeroUID' ? [DEMO_ZZZ_PAGE] : [],
  }));

/** 单个插件详情：含多种 option_type 的配置项，把配置面板撑满。 */
export const generatePluginDetail = (name: string) => {
  const base = PLUGIN_DEFS.find((p) => p.id === name) ?? PLUGIN_DEFS[0];
  const cfg = (
    value: unknown,
    def: unknown,
    type: string,
    title: string,
    desc: string,
    extra: Record<string, unknown> = {},
  ) => ({ value, default: def, type, title, desc, ...extra });

  return {
    id: base.id,
    name: base.name,
    description: base.desc,
    enabled: base.enabled,
    status: base.status,
    icon: demoPlaceholderImage(`plugin-${base.id}`),
    config: {
      enable: cfg(true, true, 'bool', '启用插件', '总开关，关闭后本插件所有命令失效'),
      auto_clean: cfg(false, false, 'bool', '自动清理缓存', '每日凌晨清理生成的临时图片'),
      max_concurrency: cfg(8, 4, 'int', '最大并发', '同时处理的请求上限', {
        min_value: 1,
        max_value: 32,
      }),
      cache_ttl: cfg(3600, 1800, 'int', '缓存有效期（秒）', '查询结果缓存时长'),
      _api_divider: cfg(
        '行情API（数据源优先级）',
        '行情API（数据源优先级）',
        'GsDivider',
        '行情API（数据源优先级）',
        '行情数据源优先级：列表顺序即优先级，前面的源失败或缺少该接口时自动顺延到下一个源；列表外的源自动排到链尾兜底。',
      ),
      api_token: cfg('', '', 'str', 'API Token', '第三方数据源访问令牌', { secret: true }),
      render_mode: cfg('html', 'html', 'str', '渲染模式', '面板图片的渲染方式', {
        options: ['html', 'pil', 'simple'],
      }),
      _push_divider: cfg('推送与展示设置', '推送与展示设置', 'GsDivider', '推送与展示设置', ''),
      theme: cfg('default', 'default', 'str', '面板主题', '内置面板配色', {
        options: ['default', 'dark', 'genshin', 'starrail'],
      }),
      push_groups: cfg(['114514', '1919810'], [], 'list', '推送群列表', '定时推送目标群号'),
      welcome_text: cfg('欢迎使用早柚核心~', '', 'str', '欢迎语', '新成员入群欢迎文案'),
    },
    config_names: ['基础配置', '高级配置'],
    pages: base.id === 'ZZZeroUID' ? [DEMO_ZZZ_PAGE] : [],
    service_config: {
      enabled: base.enabled,
      pm: 6,
      priority: 5,
      area: 'ALL',
      black_list: [],
      white_list: [],
      bot_white_list: [],
      bot_black_list: [],
      prefix: [],
      force_prefix: [],
      disable_force_prefix: false,
      allow_empty_prefix: false,
    },
  };
};

// ───────────────────────── Tier 1 · 主题 ─────────────────────────

/** 绫华主题壁纸：直接用 gsuid_core 预设 themes_builtin/绫华.json 里的官方在线图
 *  （与其余预设一样走 URL，不再本地内置，省体积；联网加载）。 */
const DEMO_AYAKA_BG =
  'https://files.seeusercontent.com/2026/06/20/Jth9/aeb070e9498a448d60e76caddd36432b.jpg';

/** 默认演示主题：直接加载「纯色质感」预设（light + 玻璃拟态 + 蓝色 + 透明磨砂卡片 + 透出底层装饰）——
 *  比带壁纸的预设更适合做首屏展示，不会喧宾夺主盖住内嵌面板的布局；
 *  也避免了某个动画背景在窄屏里被裁切的问题（见用户反馈：希望默认就是纯色质感）。 */
const THEME_CONFIG = {
  mode: 'light' as const,
  style: 'glassmorphism' as const,
  color: 'blue',
  icon_color: 'colored' as const,
  background_image: null,
  blur_intensity: 7,
  background_blur: 0,
  theme_preset: 'shadcn' as const,
  language: 'zh-CN' as const,
  card_opacity: 55,
  sidebar_layout: 'floating' as const,
  border_radius: 8,
  ui_scale: 97,
  shadow_intensity: 55,
  sidebar_default_collapsed: false,
};

export const generateThemeConfig = () => ({ ...THEME_CONFIG });

/** 内嵌 gsuid_core 自带的主题预设（gsuid_core/webconsole/themes_builtin/*.json）。
 *  演示模式没有真实后端预设目录，故把这些 JSON 直接内联，让「主题预设」标签页可用、可一键应用。 */
const BUILTIN_THEME_PRESETS: Array<{ name: string; config: Record<string, unknown> }> = [
  {
    name: '苹果液态玻璃',
    config: {
      mode: 'dark',
      style: 'liquid',
      color: 'blue',
      icon_color: 'colored',
      background_image: null,
      blur_intensity: 16,
      card_opacity: 28,
      theme_preset: 'default',
      language: 'zh-CN',
      sidebar_layout: 'floating',
      border_radius: 16,
      shadow_intensity: 85,
    },
  },
  {
    name: '液态琉光',
    config: {
      mode: 'dark',
      style: 'luminous',
      color: 'blue',
      icon_color: 'colored',
      background_image: null,
      blur_intensity: 14,
      card_opacity: 35,
      theme_preset: 'shadcn',
      language: 'zh-CN',
      sidebar_layout: 'floating',
      border_radius: 12,
      shadow_intensity: 75,
    },
  },
  {
    name: '纯色质感',
    config: {
      mode: 'light',
      style: 'glassmorphism',
      color: 'blue',
      icon_color: 'colored',
      background_image: null,
      blur_intensity: 7,
      card_opacity: 55,
      theme_preset: 'shadcn',
      language: 'zh-CN',
    },
  },
  {
    name: '清澈波纹',
    config: {
      mode: 'light',
      style: 'glassmorphism',
      color: 'blue',
      icon_color: 'colored',
      background_image: 'https://images.unsplash.com/photo-1518837695005-2083093ee35b?w=1920&q=80',
      blur_intensity: 11,
      card_opacity: 45,
      theme_preset: 'shadcn',
      language: 'zh-CN',
    },
  },
  {
    name: '磨砂岩石',
    config: {
      mode: 'dark',
      style: 'glassmorphism',
      color: 'blue',
      icon_color: 'colored',
      background_image: 'https://images.unsplash.com/photo-1578662996442-48f60103fc96?w=1920&q=80',
      blur_intensity: 7,
      card_opacity: 55,
      theme_preset: 'shadcn',
      language: 'zh-CN',
    },
  },
  {
    name: '黑夜街道',
    config: {
      mode: 'dark',
      style: 'glassmorphism',
      color: 'blue',
      icon_color: 'colored',
      background_image: 'https://cdn.pixabay.com/photo/2024/05/26/15/27/anime-8788959_1280.jpg',
      blur_intensity: 7,
      card_opacity: 55,
      theme_preset: 'shadcn',
      language: 'zh-CN',
    },
  },
  {
    name: '初音未来',
    config: {
      mode: 'dark',
      style: 'glassmorphism',
      color: 'blue',
      icon_color: 'colored',
      background_image: 'https://files.seeusercontent.com/2026/06/20/kL1z/wallpaper894.jpg',
      blur_intensity: 7,
      card_opacity: 34,
      theme_preset: 'default',
      language: 'zh-CN',
    },
  },
  {
    name: '绫华',
    config: {
      mode: 'light',
      style: 'glassmorphism',
      color: 'orchid',
      icon_color: 'colored',
      background_image: DEMO_AYAKA_BG,
      blur_intensity: 8,
      card_opacity: 26,
      theme_preset: 'default',
      language: 'zh-CN',
    },
  },
  {
    name: '鬼针草',
    config: {
      mode: 'light',
      style: 'glassmorphism',
      color: 'pink',
      icon_color: 'colored',
      background_image: 'https://files.seeusercontent.com/2026/06/20/u2Sj/a694927.jpg',
      blur_intensity: 1,
      card_opacity: 54,
      theme_preset: 'default',
      language: 'zh-CN',
    },
  },
  {
    name: '随机老婆',
    config: {
      mode: 'light',
      style: 'glassmorphism',
      color: 'blue',
      icon_color: 'colored',
      background_image: 'https://api.paugram.com/wallpaper',
      blur_intensity: 8,
      card_opacity: 27,
      theme_preset: 'default',
      language: 'zh-CN',
    },
  },
];

export const generateThemePresets = (limit?: number, offset = 0) => {
  const now = Math.floor(Date.now() / 1000);
  const all = BUILTIN_THEME_PRESETS.map((p, i) => ({
    name: p.name,
    filename: `${p.name}.json`,
    size_bytes: 280 + i * 9,
    mtime: now - i * 86400,
    is_active: p.name === '纯色质感', // 默认主题即纯色质感预设 → 预设页高亮「已应用」
    valid: true,
    config: p.config,
  }));
  const total = all.length;
  const page = limit === undefined ? all : all.slice(offset, offset + limit);
  return {
    path: 'gsuid_core/webconsole/themes_builtin',
    presets: page,
    names: all.map((p) => p.name),
    count: total,
    total,
    limit: limit ?? null,
    offset,
    has_more: offset + page.length < total,
  };
};

/** 应用某个预设：返回 { name, config }，供 ThemesPage 调 applyThemeConfig 真正切换主题。 */
export const applyThemePreset = (name: string) => {
  const found = BUILTIN_THEME_PRESETS.find((p) => p.name === name);
  return { name, config: { background_blur: 0, ...(found ? found.config : { ...THEME_CONFIG }) } };
};

// ───────────────────────── Tier 1 · AI 记忆图谱 ─────────────────────────
// 页面流程：getScopes() → 选中首个 scope → getStats / getEntities / getEdges / getCategories。
// 用同一 scope_key + 一致的 entity id 体系，保证 sigma 力导图能连边成网。

const MEMORY_SCOPE_KEY = 'group:114514';

const ENTITY_NAMES = [
  '早柚',
  '旅行者',
  '派蒙',
  '可莉',
  '钟离',
  '雷电将军',
  '甘雨',
  '胡桃',
  '宵宫',
  '神里绫华',
  '枫原万叶',
  '八重神子',
  '纳西妲',
  '温迪',
  '达达利亚',
  '魈',
  '原神',
  '提瓦特',
  '蒙德',
  '璃月',
  '稻妻',
  '须弥',
  '枫丹',
  '至冬',
  '抽卡',
  '深渊',
  '圣遗物',
  '武器',
  '元素反应',
  '剧情',
  '联机',
  '体力',
  '树脂',
  '每日委托',
  '锻造',
  '料理',
  '尘歌壶',
  '七圣召唤',
];

const ENTITY_TAGS = ['人物', '地点', '游戏', '玩法', '系统', '概念'];

let memoryGraphCache: { entities: any[]; edges: any[]; categories: any[] } | null = null;

function buildMemoryGraph() {
  if (memoryGraphCache) return memoryGraphCache;
  const rng = makeRng(hashSeed(MEMORY_SCOPE_KEY));
  const baseTime = Date.parse('2026-06-01T08:00:00Z');

  const entities = ENTITY_NAMES.map((name, i) => ({
    id: `ent-${i}`,
    scope_key: MEMORY_SCOPE_KEY,
    name,
    summary: `「${name}」相关的记忆实体，由对话沉淀生成。`,
    tag: [pick(rng, ENTITY_TAGS)],
    is_speaker: i < 3,
    user_id: i < 3 ? `${100000 + i}` : null,
    avatar_url: i < 3 ? demoPlaceholderImage(`memory-user-${100000 + i}`, name.slice(0, 1)) : '',
    created_at: new Date(baseTime + i * 3600_000).toISOString(),
    updated_at: new Date(baseTime + i * 7200_000).toISOString(),
  }));

  // 让每个节点至少连一条边，整体成网（力导图才有「网络感」）。
  const edges: any[] = [];
  const facts = ['提到了', '喜欢', '询问过', '关联到', '位于', '隶属于', '讨论了', '推荐了'];
  for (let i = 1; i < entities.length; i++) {
    const src = i;
    const tgt = randInt(rng, 0, i - 1);
    edges.push({
      id: `edge-${edges.length}`,
      scope_key: MEMORY_SCOPE_KEY,
      fact: `${entities[src].name} ${pick(rng, facts)} ${entities[tgt].name}`,
      source_entity_id: entities[src].id,
      target_entity_id: entities[tgt].id,
      valid_at: new Date(baseTime + i * 5400_000).toISOString(),
      invalid_at: null,
      created_at: new Date(baseTime + i * 5400_000).toISOString(),
      mention_count: randInt(rng, 1, 24),
      decay_score: Number(rng().toFixed(3)),
      last_accessed: new Date(baseTime + i * 9000_000).toISOString(),
    });
  }
  // 额外补大量交叉边，让力导图明显成网（去重避免重复连线）。
  const seen = new Set(edges.map((e) => `${e.source_entity_id}->${e.target_entity_id}`));
  let attempts = 0;
  const TARGET_CROSS = Math.round(entities.length * 2.4); // 边/点 ≈ 3.4，足够密
  while (edges.length - (entities.length - 1) < TARGET_CROSS && attempts++ < TARGET_CROSS * 12) {
    const a = randInt(rng, 0, entities.length - 1);
    const b = randInt(rng, 0, entities.length - 1);
    if (a === b) continue;
    const key = `${entities[a].id}->${entities[b].id}`;
    if (seen.has(key) || seen.has(`${entities[b].id}->${entities[a].id}`)) continue;
    seen.add(key);
    const k = edges.length;
    edges.push({
      id: `edge-${edges.length}`,
      scope_key: MEMORY_SCOPE_KEY,
      fact: `${entities[a].name} ${pick(rng, facts)} ${entities[b].name}`,
      source_entity_id: entities[a].id,
      target_entity_id: entities[b].id,
      valid_at: new Date(baseTime + k * 4000_000).toISOString(),
      invalid_at: null,
      created_at: new Date(baseTime + k * 4000_000).toISOString(),
      mention_count: randInt(rng, 1, 12),
      decay_score: Number(rng().toFixed(3)),
      last_accessed: new Date(baseTime + k * 6000_000).toISOString(),
    });
  }

  for (const edge of edges) {
    const source = entities.find((entity) => entity.id === edge.source_entity_id);
    const target = entities.find((entity) => entity.id === edge.target_entity_id);
    edge.source_entity_name = source?.name ?? '';
    edge.source_avatar_url = source?.avatar_url ?? '';
    edge.target_entity_name = target?.name ?? '';
    edge.target_avatar_url = target?.avatar_url ?? '';
  }

  const categories = ['角色', '世界观', '游戏玩法', '玩家偏好'].map((name, i) => ({
    id: `cat-${i}`,
    scope_key: MEMORY_SCOPE_KEY,
    name,
    summary: `「${name}」聚类，归纳了相关实体。`,
    tag: ['聚类'],
    layer: 1,
    parent_id: null,
    child_categories_count: 0,
    member_entities_count: randInt(rng, 3, 8),
    created_at: new Date(baseTime).toISOString(),
    updated_at: new Date(baseTime + 86400_000).toISOString(),
  }));

  memoryGraphCache = { entities, edges, categories };
  return memoryGraphCache;
}

export const generateMemoryScopes = () => {
  const g = buildMemoryGraph();
  return [
    {
      scope_key: MEMORY_SCOPE_KEY,
      scope_type: 'group',
      scope_id: '114514',
      display_name: '演示群聊',
      avatar_url: demoPlaceholderImage('memory-scope-group-114514', '群'),
      speaker_previews: [
        {
          user_id: '100000001',
          name: '演示用户甲',
          avatar_url: demoPlaceholderImage('memory-user-100000001', '甲'),
        },
        {
          user_id: '100000002',
          name: '演示用户乙',
          avatar_url: demoPlaceholderImage('memory-user-100000002', '乙'),
        },
      ],
      episode_count: 128,
      entity_count: g.entities.length,
      edge_count: g.edges.length,
      category_count: g.categories.length,
      thread_count: 6,
      preference_count: 2,
    },
    {
      scope_key: 'user_global:10001',
      scope_type: 'user_global',
      scope_id: '10001',
      display_name: '演示用户甲',
      avatar_url: demoPlaceholderImage('memory-user-100000001', '甲'),
      speaker_previews: [],
      episode_count: 42,
      entity_count: 9,
      edge_count: 14,
      category_count: 2,
      thread_count: 3,
      preference_count: 1,
    },
  ];
};

export const generateMemoryStats = () => {
  const g = buildMemoryGraph();
  return {
    scope_key: MEMORY_SCOPE_KEY,
    episode_count: 128,
    entity_count: g.entities.length,
    speaker_entity_count: g.entities.filter((e) => e.is_speaker).length,
    edge_count: g.edges.length,
    active_edge_count: g.edges.length,
    category_count: g.categories.length,
    observation_queue_size: 3,
    scope_keys: [MEMORY_SCOPE_KEY, 'user_global:10001'],
  };
};

const paginate = <T>(items: T[], page = 1, pageSize = 100) => ({
  items,
  total: items.length,
  page,
  page_size: pageSize,
});

export const generateMemoryEntities = (page = 1, pageSize = 100) =>
  paginate(buildMemoryGraph().entities, page, pageSize);
export const generateMemoryEdges = (page = 1, pageSize = 100) =>
  paginate(buildMemoryGraph().edges, page, pageSize);
export const generateMemoryEpisodes = (page = 1, pageSize = 20) => {
  const g = buildMemoryGraph();
  const speakers = g.entities.filter((entity) => entity.is_speaker && entity.user_id);
  const baseTime = Date.parse('2026-06-02T08:00:00Z');
  const items = Array.from({ length: 12 }, (_, i) => {
    const primary = speakers[i % speakers.length];
    const secondary = speakers[(i + 1) % speakers.length];
    const episodeSpeakers = i % 3 === 0 ? [primary, secondary] : [primary];
    const at = new Date(baseTime + i * 7200_000).toISOString();
    return {
      id: `episode-${i}`,
      scope_key: MEMORY_SCOPE_KEY,
      content: `${primary.name}分享了深渊配队经验，${secondary.name}补充了圣遗物选择。`,
      speaker_ids: episodeSpeakers.map((speaker) => String(speaker.user_id)),
      speakers: episodeSpeakers.map((speaker) => ({
        user_id: String(speaker.user_id),
        name: speaker.name,
        avatar_url: speaker.avatar_url || '',
      })),
      valid_at: at,
      created_at: at,
      qdrant_id: `episode-vec-${i}`,
    };
  });
  return paginate(items, page, pageSize);
};
export const generateMemoryPreferences = (page = 1, pageSize = 20) => {
  const g = buildMemoryGraph();
  const speakers = g.entities.filter((entity) => entity.is_speaker && entity.user_id);
  const scopes = generateMemoryScopes();
  const groupScope = scopes[0];
  const userScope = scopes[1];
  const groupUser = speakers[0];
  const secondUser = speakers[1];
  const baseTime = Date.parse('2026-06-03T08:00:00Z');
  const items = [
    {
      id: 'pref-group-1',
      scope_key: groupScope.scope_key,
      user_id: String(groupUser.user_id),
      user_name: groupUser.name,
      user_avatar_url: groupUser.avatar_url || '',
      scope_display_name: groupScope.display_name,
      scope_avatar_url: groupScope.avatar_url,
      target_context: 'generate_image',
      preference_rule: '生成图片时优先使用竖版构图。',
      polarity: 'do',
      is_correction: true,
      is_active: true,
      mention_count: 4,
      source_episode_id: 'episode-0',
      created_at: new Date(baseTime).toISOString(),
      updated_at: new Date(baseTime + 7200_000).toISOString(),
      last_applied_at: new Date(baseTime + 10_800_000).toISOString(),
    },
    {
      id: 'pref-group-2',
      scope_key: groupScope.scope_key,
      user_id: String(secondUser.user_id),
      user_name: secondUser.name,
      user_avatar_url: secondUser.avatar_url || '',
      scope_display_name: groupScope.display_name,
      scope_avatar_url: groupScope.avatar_url,
      target_context: 'general',
      preference_rule: '总结时先给结论，再列关键原因。',
      polarity: 'do',
      is_correction: false,
      is_active: true,
      mention_count: 2,
      source_episode_id: 'episode-1',
      created_at: new Date(baseTime + 3600_000).toISOString(),
      updated_at: new Date(baseTime + 9600_000).toISOString(),
      last_applied_at: null,
    },
    {
      id: 'pref-user-global-1',
      scope_key: userScope.scope_key,
      user_id: userScope.scope_id,
      user_name: userScope.display_name,
      user_avatar_url: userScope.avatar_url,
      scope_display_name: userScope.display_name,
      scope_avatar_url: userScope.avatar_url,
      target_context: 'schedule',
      preference_rule: '创建提醒时默认使用北京时间。',
      polarity: 'do',
      is_correction: true,
      is_active: true,
      mention_count: 3,
      source_episode_id: null,
      created_at: new Date(baseTime + 5400_000).toISOString(),
      updated_at: new Date(baseTime + 12_000_000).toISOString(),
      last_applied_at: new Date(baseTime + 14_400_000).toISOString(),
    },
  ];
  return paginate(items, page, pageSize);
};

export const generateMemoryCategories = (page = 1, pageSize = 100) =>
  paginate(buildMemoryGraph().categories, page, pageSize);

// ───────────────────────── Tier 1 · 智能表情包（真实素材，来自 .meme 归档）─────────────────────────

/** demo 表情包真实图片地址：指向 demo-assets/demo-memes/（构建后 /hub/demo-memes/<file>）。 */
export const demoMemeImageUrl = (memeId: string): string => {
  const m = DEMO_MEME_META.find((x) => x.meme_id === memeId);
  return m ? `${import.meta.env.BASE_URL}demo-memes/${m.file}` : demoPlaceholderImage(memeId);
};

// 真实归档里 status 全是 'tagged'，会让「待打标/手动/已拒绝」等统计与筛选 Tab 全空。
// 演示模式下按下标确定性地分散状态（图片/标签/描述仍是真实的），让统计卡与筛选都有内容。
const MEME_STATUS_CYCLE = [
  'tagged',
  'tagged',
  'tagged',
  'tagged',
  'pending',
  'manual',
  'tagged',
  'rejected',
  'pending_manual',
] as const;

/** 由真实元数据构建完整 MemeRecord（补齐新语义字段与运营字段，种子化稳定）。 */
const buildMemeRecords = () =>
  DEMO_MEME_META.map((m, i) => {
    const rng = makeRng(hashSeed(m.meme_id));
    const used = randInt(rng, 0, 132);
    const daysAgo = (lo: number, hi: number) =>
      new Date(Date.now() - randInt(rng, lo, hi) * 86400_000).toISOString();
    const status = MEME_STATUS_CYCLE[i % MEME_STATUS_CYCLE.length];
    const title = m.description ? m.description.slice(0, 10) : '';
    const usageHint =
      m.emotion_tags.length > 0
        ? `适合用于聊天中表达${m.emotion_tags.slice(0, 2).join('、')}的回应`
        : '';
    return {
      meme_id: m.meme_id,
      file_path: `${m.folder}/${m.file}`,
      file_size: m.file_size,
      file_mime: m.file_mime,
      width: m.width,
      height: m.height,
      source_group: i % 3 === 0 ? 'manual' : `${randInt(rng, 100000, 999999)}`,
      folder: m.folder,
      persona_hint: m.persona_hint,
      title,
      ocr_text: '',
      usage_hint: usageHint,
      emotion_tags: m.emotion_tags,
      scene_tags: m.scene_tags,
      description: m.description,
      custom_tags: m.custom_tags,
      status,
      enabled: i % 9 !== 7,
      pack_ids: ['default-pack'],
      nsfw_score: m.nsfw_score,
      use_count: used,
      last_used_at: used > 0 ? daysAgo(0, 30) : null,
      last_used_group: `${randInt(rng, 100000, 999999)}`,
      created_at: daysAgo(30, 220),
      tagged_at: daysAgo(0, 30),
      updated_at: daysAgo(0, 20),
    };
  });

let memeCache: ReturnType<typeof buildMemeRecords> | null = null;
const memeRecords = () => (memeCache ??= buildMemeRecords());

export const updateDemoMeme = (memeId: string, body: unknown) => {
  const rec = memeRecords().find((r) => r.meme_id === memeId);
  if (!rec || !body || typeof body !== 'object') return null;
  const patch = body as Record<string, unknown>;
  let semanticChanged = false;
  if (typeof patch.title === 'string') {
    rec.title = patch.title;
    semanticChanged = true;
  }
  if (typeof patch.description === 'string') {
    rec.description = patch.description;
    semanticChanged = true;
  }
  if (typeof patch.ocr_text === 'string') {
    rec.ocr_text = patch.ocr_text;
    semanticChanged = true;
  }
  if (typeof patch.usage_hint === 'string') {
    rec.usage_hint = patch.usage_hint;
    semanticChanged = true;
  }
  if (Array.isArray(patch.emotion_tags)) {
    rec.emotion_tags = patch.emotion_tags.map(String);
    semanticChanged = true;
  }
  if (Array.isArray(patch.custom_tags)) {
    rec.custom_tags = patch.custom_tags.map(String);
    semanticChanged = true;
  }
  if (typeof patch.enabled === 'boolean') rec.enabled = patch.enabled;
  if (Array.isArray(patch.pack_ids)) rec.pack_ids = patch.pack_ids.map(String);
  if (typeof patch.status === 'string') {
    rec.status = patch.status as typeof rec.status;
  } else if (semanticChanged && rec.status === 'tagged') {
    rec.status = 'manual';
  }
  rec.updated_at = new Date().toISOString();
  return null;
};

export const batchUpdateDemoMemes = (body: unknown) => {
  if (!body || typeof body !== 'object') return { updated_count: 0, meme_ids: [] as string[] };
  const req = body as {
    meme_ids?: string[];
    enabled?: boolean;
    add_pack_id?: string;
    remove_pack_id?: string;
  };
  const ids = Array.isArray(req.meme_ids) ? req.meme_ids.map(String) : [];
  const updated: string[] = [];
  for (const rec of memeRecords()) {
    if (!ids.includes(rec.meme_id)) continue;
    if (typeof req.enabled === 'boolean') rec.enabled = req.enabled;
    if (req.add_pack_id && !rec.pack_ids.includes(req.add_pack_id)) {
      rec.pack_ids = [...rec.pack_ids, req.add_pack_id];
    }
    if (req.remove_pack_id) {
      rec.pack_ids = rec.pack_ids.filter((id) => id !== req.remove_pack_id);
    }
    updated.push(rec.meme_id);
  }
  return { updated_count: updated.length, meme_ids: updated };
};

export const batchRetagDemoMemes = (body: unknown) => {
  const req = (body && typeof body === 'object' ? body : {}) as {
    mode?: string;
    pack_id?: string;
    meme_ids?: string[];
  };
  let recs = memeRecords();
  if (req.pack_id) {
    recs = recs.filter((r) => r.pack_ids.includes(req.pack_id!));
  }
  if (req.mode === 'selected' && Array.isArray(req.meme_ids)) {
    const idSet = new Set(req.meme_ids.map(String));
    return {
      retag_count: recs.filter((r) => idSet.has(r.meme_id)).length,
      skipped_full: 0,
      failed: [],
    };
  }
  if (req.mode === 'pending_only') {
    return {
      retag_count: recs.filter((r) => r.status === 'pending_manual').length,
      skipped_full: 0,
      failed: [],
    };
  }
  const incomplete = recs.filter(
    (r) =>
      r.status === 'pending' ||
      r.status === 'pending_manual' ||
      ((r.status === 'tagged' || r.status === 'manual') && (!r.title || !r.usage_hint)),
  );
  return { retag_count: incomplete.length, skipped_full: 0, failed: [] };
};

export const countDemoPackMembers = (packId: string) => {
  const members = memeRecords().filter((r) => r.pack_ids.includes(packId));
  return {
    member_count: members.length,
    tagged_count: members.filter((r) => r.status === 'tagged' || r.status === 'manual').length,
  };
};

export const deleteDemoMeme = (memeId: string) => {
  const records = memeRecords();
  const idx = records.findIndex((r) => r.meme_id === memeId);
  if (idx < 0) return null;
  records.splice(idx, 1);
  return null;
};

export const batchDeleteDemoMemes = (body: unknown) => {
  const ids =
    body && typeof body === 'object' && Array.isArray((body as { meme_ids?: unknown }).meme_ids)
      ? (body as { meme_ids: unknown[] }).meme_ids.map(String)
      : [];
  const records = memeRecords();
  const failed: Array<{ meme_id: string; reason: string }> = [];
  let deletedCount = 0;
  for (const id of new Set(ids)) {
    const idx = records.findIndex((r) => r.meme_id === id);
    if (idx >= 0) {
      records.splice(idx, 1);
      deletedCount++;
    } else {
      failed.push({ meme_id: id, reason: 'not found' });
    }
  }
  return { success_count: deletedCount, failed };
};

/** 单条详情：MemeEditSheet 点击表情时调用 GET /api/meme/{id}。 */
export const generateMemeDetail = (memeId: string) => {
  const all = memeRecords();
  if (!all.length) {
    return {
      meme_id: memeId || 'demo-empty',
      file_path: 'common/placeholder.png',
      file_size: 0,
      file_mime: 'image/png',
      width: 0,
      height: 0,
      source_group: '',
      folder: 'common',
      persona_hint: 'common',
      title: '',
      ocr_text: '',
      usage_hint: '',
      emotion_tags: [] as string[],
      scene_tags: [] as string[],
      description: '',
      custom_tags: [] as string[],
      status: 'tagged' as const,
      enabled: true,
      pack_ids: ['default-pack'],
      nsfw_score: 0,
      use_count: 0,
      last_used_at: null as string | null,
      last_used_group: '',
      created_at: new Date().toISOString(),
      tagged_at: null as string | null,
      updated_at: new Date().toISOString(),
    };
  }
  return all.find((r) => r.meme_id === memeId) ?? all[0];
};

export const generateMemeList = (params: URLSearchParams, packId?: string) => {
  let records = memeRecords();
  if (packId) records = records.filter((r) => r.pack_ids.includes(packId));
  const folder = params.get('folder');
  const status = params.get('status');
  const persona = params.get('persona_hint');
  const q = params.get('q');
  if (folder) records = records.filter((r) => r.folder === folder);
  if (status) records = records.filter((r) => r.status === status);
  if (persona) records = records.filter((r) => r.persona_hint === persona);
  if (q) {
    records = records.filter(
      (r) =>
        r.title.includes(q) ||
        r.description.includes(q) ||
        r.ocr_text.includes(q) ||
        r.usage_hint.includes(q) ||
        r.emotion_tags.some((t) => t.includes(q)) ||
        r.custom_tags.some((t) => t.includes(q)),
    );
  }
  const page = Number(params.get('page') ?? 1);
  const pageSize = Number(params.get('page_size') ?? 24);
  const start = (page - 1) * pageSize;
  return {
    records: records.slice(start, start + pageSize),
    total: records.length,
    page,
    page_size: pageSize,
  };
};

export const generateMemePersonas = () => {
  const records = memeRecords();
  const counts = new Map<string, number>();
  for (const r of records) counts.set(r.persona_hint, (counts.get(r.persona_hint) ?? 0) + 1);
  return Array.from(counts.entries())
    .map(([persona_hint, count]) => ({ persona_hint, count, folder: '' }))
    .sort((a, b) => b.count - a.count);
};

export const generateMemeStats = () => {
  const records = memeRecords();
  const status_counts: Record<string, number> = {};
  const folder_counts: Record<string, number> = {};
  let total_usage = 0;
  let enabled_count = 0;
  let incomplete_count = 0;
  for (const r of records) {
    status_counts[r.status] = (status_counts[r.status] ?? 0) + 1;
    folder_counts[r.folder] = (folder_counts[r.folder] ?? 0) + 1;
    total_usage += r.use_count;
    if (r.enabled) enabled_count++;
    if (
      r.status === 'pending' ||
      r.status === 'pending_manual' ||
      ((r.status === 'tagged' || r.status === 'manual') && (!r.title || !r.usage_hint))
    ) {
      incomplete_count++;
    }
  }
  const top_memes = [...records]
    .sort((a, b) => b.use_count - a.use_count)
    .slice(0, 5)
    .map((r) => ({
      meme_id: r.meme_id,
      title: r.title,
      description: r.description,
      use_count: r.use_count,
      file_path: r.file_path,
    }));
  return {
    total: records.length,
    status_counts,
    folder_counts,
    total_usage,
    incomplete_count,
    enabled_count,
    top_memes,
  };
};

// ───────────────────────── Tier 1 · 插件数据库 ─────────────────────────
// DatabasePage 流程：getPlugins() → 选中首个插件首张表 → getTableMetadata(table) + getTableData(table)。
// 形状以 api.ts 的 PluginDatabaseInfo / DatabaseTableInfo / PaginatedData 为准。

interface DemoDbColumn {
  name: string;
  title: string;
  type: string;
  nullable: boolean;
  default: unknown;
}
interface DemoDbTable {
  table_name: string;
  label: string;
  pk_name: string;
  columns: DemoDbColumn[];
  rowCount: number;
  makeRow: (rng: () => number, i: number) => Record<string, unknown>;
}
interface DemoDbPlugin {
  plugin_id: string;
  plugin_name: string;
  tables: DemoDbTable[];
}

const DB_BOTS = ['onebot', 'telegram', 'discord'] as const;
const col = (
  name: string,
  title: string,
  type: string,
  nullable = false,
  def: unknown = null,
): DemoDbColumn => ({ name, title, type, nullable, default: def });

const genshinUid = (rng: () => number) =>
  `${pick(rng, ['1', '5', '6', '7', '8', '9'])}${randInt(rng, 10000000, 99999999)}`;
const maskCookie = (rng: () => number) =>
  `account_id=${randInt(rng, 10000000, 99999999)};cookie_token=${hashSeed(String(rng())).toString(16)}************`;
const onoff = (rng: () => number) => (rng() > 0.4 ? 'on' : 'off');

const DB_PLUGINS: DemoDbPlugin[] = [
  {
    plugin_id: 'GenshinUID',
    plugin_name: 'GenshinUID',
    tables: [
      {
        table_name: 'GsBind',
        label: '原神绑定',
        pk_name: 'id',
        rowCount: 36,
        columns: [
          col('id', 'ID', 'INTEGER'),
          col('bot_id', 'Bot', 'TEXT'),
          col('user_id', '用户ID', 'TEXT'),
          col('group_id', '群号', 'TEXT', true),
          col('uid', '原神UID', 'TEXT', true),
          col('sr_uid', '星铁UID', 'TEXT', true),
        ],
        makeRow: (rng, i) => ({
          id: i + 1,
          bot_id: pick(rng, DB_BOTS),
          user_id: `${randInt(rng, 100000, 9999999)}`,
          group_id: rng() > 0.3 ? `${randInt(rng, 100000, 999999)}` : null,
          uid: genshinUid(rng),
          sr_uid: rng() > 0.5 ? genshinUid(rng) : null,
        }),
      },
      {
        table_name: 'GsUser',
        label: '原神用户',
        pk_name: 'id',
        rowCount: 28,
        columns: [
          col('id', 'ID', 'INTEGER'),
          col('bot_id', 'Bot', 'TEXT'),
          col('user_id', '用户ID', 'TEXT'),
          col('uid', '原神UID', 'TEXT'),
          col('cookie', 'Cookie', 'TEXT', true),
          col('stoken', 'SToken', 'TEXT', true),
          col('sign_switch', '自动签到', 'TEXT'),
          col('push_switch', '推送开关', 'TEXT'),
        ],
        makeRow: (rng, i) => ({
          id: i + 1,
          bot_id: pick(rng, DB_BOTS),
          user_id: `${randInt(rng, 100000, 9999999)}`,
          uid: genshinUid(rng),
          cookie: maskCookie(rng),
          stoken: rng() > 0.5 ? maskCookie(rng) : null,
          sign_switch: onoff(rng),
          push_switch: onoff(rng),
        }),
      },
    ],
  },
  {
    plugin_id: 'ZZZeroUID',
    plugin_name: 'ZZZeroUID',
    tables: [
      {
        table_name: 'ZzzBind',
        label: '绝区零绑定',
        pk_name: 'id',
        rowCount: 22,
        columns: [
          col('id', 'ID', 'INTEGER'),
          col('bot_id', 'Bot', 'TEXT'),
          col('user_id', '用户ID', 'TEXT'),
          col('group_id', '群号', 'TEXT', true),
          col('uid', '绝区零UID', 'TEXT'),
        ],
        makeRow: (rng, i) => ({
          id: i + 1,
          bot_id: pick(rng, DB_BOTS),
          user_id: `${randInt(rng, 100000, 9999999)}`,
          group_id: rng() > 0.3 ? `${randInt(rng, 100000, 999999)}` : null,
          uid: genshinUid(rng),
        }),
      },
      {
        table_name: 'ZzzUser',
        label: '绝区零用户',
        pk_name: 'id',
        rowCount: 19,
        columns: [
          col('id', 'ID', 'INTEGER'),
          col('bot_id', 'Bot', 'TEXT'),
          col('user_id', '用户ID', 'TEXT'),
          col('uid', '绝区零UID', 'TEXT'),
          col('cookie', 'Cookie', 'TEXT', true),
          col('sign_switch', '自动签到', 'TEXT'),
        ],
        makeRow: (rng, i) => ({
          id: i + 1,
          bot_id: pick(rng, DB_BOTS),
          user_id: `${randInt(rng, 100000, 9999999)}`,
          uid: genshinUid(rng),
          cookie: maskCookie(rng),
          sign_switch: onoff(rng),
        }),
      },
    ],
  },
  {
    plugin_id: 'gsuid_core',
    plugin_name: 'gsuid_core',
    tables: [
      {
        table_name: 'Subscribe',
        label: '订阅推送',
        pk_name: 'id',
        rowCount: 31,
        columns: [
          col('id', 'ID', 'INTEGER'),
          col('bot_id', 'Bot', 'TEXT'),
          col('user_id', '用户ID', 'TEXT'),
          col('group_id', '群号', 'TEXT', true),
          col('task_name', '任务', 'TEXT'),
          col('extra_message', '备注', 'TEXT', true),
        ],
        makeRow: (rng, i) => ({
          id: i + 1,
          bot_id: pick(rng, DB_BOTS),
          user_id: `${randInt(rng, 100000, 9999999)}`,
          group_id: rng() > 0.25 ? `${randInt(rng, 100000, 999999)}` : null,
          task_name: pick(rng, [
            '原神签到',
            '体力提醒',
            '米游币获取',
            '星铁签到',
            '深渊推送',
            '版本活动',
          ]),
          extra_message:
            rng() > 0.6 ? pick(rng, ['每日 08:00', '体力溢出提醒', '仅限管理员']) : null,
        }),
      },
    ],
  },
];

let dbDataCache: Record<string, Record<string, unknown>[]> | null = null;
function dbRows(table: DemoDbTable): Record<string, unknown>[] {
  dbDataCache ??= {};
  if (dbDataCache[table.table_name]) return dbDataCache[table.table_name];
  const rng = makeRng(hashSeed(`db:${table.table_name}`));
  const rows = Array.from({ length: table.rowCount }, (_, i) => table.makeRow(rng, i));
  dbDataCache[table.table_name] = rows;
  return rows;
}
const findTable = (tableName: string): DemoDbTable | undefined => {
  for (const p of DB_PLUGINS) {
    const t = p.tables.find((tb) => tb.table_name === tableName);
    if (t) return t;
  }
  return undefined;
};
const tableInfo = (t: DemoDbTable) => ({
  table_name: t.table_name,
  label: t.label,
  pk_name: t.pk_name,
  columns: t.columns,
});

export const generateDatabasePlugins = () =>
  DB_PLUGINS.map((p) => ({
    plugin_id: p.plugin_id,
    plugin_name: p.plugin_name,
    tables: p.tables.map(tableInfo),
  }));

export const generateTableMetadata = (tableName: string) => {
  const t = findTable(tableName);
  return t ? tableInfo(t) : { table_name: tableName, label: tableName, pk_name: 'id', columns: [] };
};

const csvEscape = (value: unknown): string => {
  if (value == null) return '';
  const s = typeof value === 'boolean' ? (value ? 'true' : 'false') : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
};

export const filterTableRows = (tableName: string, params: URLSearchParams) => {
  const t = findTable(tableName);
  if (!t) return { table: undefined, rows: [] as Record<string, unknown>[] };
  let rows = dbRows(t);
  const search = params.get('search');
  if (search) {
    const q = search.toLowerCase();
    rows = rows.filter((r) =>
      Object.values(r).some((v) => v != null && String(v).toLowerCase().includes(q)),
    );
  }
  const filterColumns = (params.get('filter_columns') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const filterValues = (params.get('filter_values') ?? '').split(',').map((s) => s.trim());
  if (filterColumns.length > 0) {
    rows = rows.filter((r) =>
      filterColumns.every((col, i) => {
        const val = filterValues[i];
        if (val == null || val === '') return true;
        return String(r[col] ?? '')
          .toLowerCase()
          .includes(val.toLowerCase());
      }),
    );
  }
  return { table: t, rows };
};

export const generateTableData = (tableName: string, params: URLSearchParams) => {
  const page = Number(params.get('page') ?? 1);
  const perPage = Number(params.get('per_page') ?? 20);
  const { rows } = filterTableRows(tableName, params);
  const start = (page - 1) * perPage;
  return { items: rows.slice(start, start + perPage), total: rows.length, page, per_page: perPage };
};

export const generateTableCsv = (tableName: string, params: URLSearchParams) => {
  const { table, rows } = filterTableRows(tableName, params);
  if (!table) return '\ufeff\n';
  const header = table.columns.map((c) => csvEscape(c.name)).join(',');
  const body = rows.map((r) => table.columns.map((c) => csvEscape(r[c.name])).join(',')).join('\n');
  return `\ufeff${header}\n${body}\n`;
};

// ===================
// Tier 2 · 补漏洞：让 demo 模式必崩页面也能正常打开
// ===================
// 详见 `.agents/skills/gshub-development/references/10-pitfalls-and-performance.md` P-26。
// 这里集中给 /logs /persona-config /ai-tools(MCP) /ai-statistics /ai-budget /backup /ai-kanban /ai-config
// 这些页面所必需的 mock 数据，让 `npm run dev:demo` 全跑通。

// ---- Logs（LogsPage） ----
const DEMO_LOG_SOURCES = ['onebot-114514', 'tg-sayu', 'dc-sayu', 'gsuid_core', 'GsCoreAI'];
const DEMO_LOG_MODULES = [
  'handle_event',
  'ai_core.handle_ai',
  'mcp.loader',
  'plugin.loader',
  'web',
];
const DEMO_LOG_MESSAGES = [
  '收到消息 用户 114514 在群 10086',
  'plugin.match_trigger 命中 gs_help',
  'AI Session 已恢复 session_uuid=8d8e',
  'tool_call to_ai took 0.92s',
  '记忆 ingestion flush 12 episodes',
  'MCP server openai-tools reloaded',
  'heartbeat persona sayu check 1/3 groups',
  'kanban task task-2026-07-20-001 progress',
  'plugin SayuStock.update_available',
  'gsuid_core.scheduler tick at 12:00:00',
];
export const generateLogEntries = (params: URLSearchParams) => {
  const date = params.get('date') ?? new Date().toISOString().split('T')[0];
  const level = params.get('level') ?? '';
  const source = params.get('source') ?? '';
  const page = Number(params.get('page') ?? 1);
  const pageSize = Number(params.get('page_size') ?? 50);
  const rng = makeRng(hashSeed(`logs:${date}`));
  const levels = ['DEBUG', 'INFO', 'INFO', 'INFO', 'WARNING', 'ERROR'];
  const items: Array<Record<string, unknown>> = [];
  const total = 320;
  for (let i = 0; i < total; i++) {
    items.push({
      id: `log-${i}`,
      timestamp: `${date}T${String(randInt(rng, 0, 23)).padStart(2, '0')}:${String(randInt(rng, 0, 59)).padStart(2, '0')}:${String(randInt(rng, 0, 59)).padStart(2, '0')}.${randInt(rng, 100, 999)}`,
      level: pick(rng, levels),
      source: pick(rng, DEMO_LOG_SOURCES),
      module: pick(rng, DEMO_LOG_MODULES),
      message: pick(rng, DEMO_LOG_MESSAGES),
      bot_id: pick(rng, ['onebot-114514', 'tg-sayu', 'dc-sayu']),
    });
  }
  const filtered = items.filter(
    (it) => (!level || it.level === level) && (!source || it.source === source),
  );
  const start = (page - 1) * pageSize;
  return {
    items: filtered.slice(start, start + pageSize),
    total: filtered.length,
    page,
    page_size: pageSize,
  };
};
export const generateLogDates = () => {
  const today = new Date();
  return Array.from({ length: 7 }).map((_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    return d.toISOString().split('T')[0];
  });
};
export const generateLogSources = () => [
  { name: 'onebot-114514', count: 124 },
  { name: 'tg-sayu', count: 64 },
  { name: 'dc-sayu', count: 31 },
  ...DEMO_LOG_SOURCES.filter((s) => !['onebot-114514', 'tg-sayu', 'dc-sayu'].includes(s)).map(
    (s) => ({ name: s, count: 24 }),
  ),
];
export const generateLogLevels = () => [
  { label: '全部', value: 'all' },
  { label: 'TRACE', value: 'trace' },
  { label: 'DEBUG', value: 'debug' },
  { label: 'INFO', value: 'info' },
  { label: 'SUCCESS', value: 'success' },
  { label: 'WARNING', value: 'warning' },
  { label: 'ERROR', value: 'error' },
  { label: 'CRITICAL', value: 'critical' },
];
export const generateLogStats = () => ({
  total_entries: 1842,
  by_level: { DEBUG: 512, INFO: 1043, WARNING: 224, ERROR: 58, CRITICAL: 5 },
  by_source: Object.fromEntries(
    DEMO_LOG_SOURCES.map((s) => [s, Math.floor(80 + Math.random() * 400)]),
  ),
  busiest_date: new Date().toISOString().split('T')[0],
});

const DEMO_LOG_LEVEL_VALUES = new Set([
  'trace',
  'debug',
  'info',
  'success',
  'warning',
  'error',
  'critical',
]);

let demoLogsConfig: { visible_levels: string[] } = {
  visible_levels: ['debug', 'info', 'warning', 'error'],
};

export const generateLogConfig = () => ({
  visible_levels: [...demoLogsConfig.visible_levels],
});

export const generateErrorReportDates = () => {
  const today = new Date();
  return Array.from({ length: 5 }).map((_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    return d.toISOString().split('T')[0];
  });
};

export const generateErrorReports = (params: URLSearchParams) => {
  const page = Number(params.get('page') ?? 1);
  const perPage = Number(params.get('per_page') ?? 50);
  const search = (params.get('search') ?? '').toLowerCase();
  const date = params.get('date') ?? '';
  const startDate = params.get('start_date') ?? '';
  const endDate = params.get('end_date') ?? '';
  const items = Array.from({ length: 12 }, (_, i) => {
    const idx = 12 - i;
    const pad = String(idx).padStart(2, '0');
    const filename = `error_report_2026-07-20_12-00-${pad}-000000.json`;
    return {
      id: `fp${String(idx).padStart(30, '0')}`,
      filename,
      timestamp: `2026-07-20_12-00-${pad}-000000`,
      first_timestamp: `2026-07-18_12-00-${pad}-000000`,
      count: i % 4 === 0 ? 3 : 1,
      level: i % 5 === 0 ? 'critical' : 'error',
      event: i % 3 === 0 ? `数据库连接失败 #${idx}` : `tool_call timeout #${idx}`,
      pathname: i % 2 === 0 ? 'gsuid_core/handler.py' : 'gsuid_core/ai_core/gs_agent.py',
      lineno: 40 + idx,
      size: 800 + idx * 40,
    };
  });
  const dayOf = (filename: string) =>
    filename.slice('error_report_'.length, 'error_report_'.length + 10);
  const filtered = items.filter((it) => {
    if (search) {
      const hay = `${it.event} ${it.pathname} ${it.filename}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    const day = dayOf(it.filename);
    if (date && day !== date) return false;
    if (startDate && endDate && (day < startDate || day > endDate)) return false;
    return true;
  });
  const start = (Math.max(page, 1) - 1) * perPage;
  return {
    count: filtered.length,
    rows: filtered.slice(start, start + perPage),
    page: Math.max(page, 1),
    per_page: perPage,
  };
};

export const generateErrorReportDetail = (filename: string) => ({
  fingerprint: filename.startsWith('fp') ? filename : 'fp000000000000000000000000000001',
  count: 3,
  report: {
    event: '数据库连接失败',
    _log_level: 'error',
    _report_timestamp: '2026-07-20_12-00-12-000000',
    pathname: 'gsuid_core/handler.py',
    lineno: 42,
    exception: 'sqlite3.OperationalError: database is locked',
  },
  occurrences: [
    {
      filename: 'error_report_2026-07-20_12-00-12-000000.json',
      timestamp: '2026-07-20_12-00-12-000000',
    },
    {
      filename: 'error_report_2026-07-19_12-00-12-000000.json',
      timestamp: '2026-07-19_12-00-12-000000',
    },
    {
      filename: 'error_report_2026-07-18_12-00-12-000000.json',
      timestamp: '2026-07-18_12-00-12-000000',
    },
  ],
});

export const applyLogConfig = (body: unknown) => {
  const raw =
    body &&
    typeof body === 'object' &&
    Array.isArray((body as { visible_levels?: unknown }).visible_levels)
      ? (body as { visible_levels: unknown[] }).visible_levels
      : [];
  const seen = new Set<string>();
  const levels: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const v = item.trim().toLowerCase();
    if (!v || v === 'all' || !DEMO_LOG_LEVEL_VALUES.has(v) || seen.has(v)) continue;
    seen.add(v);
    levels.push(v);
  }
  demoLogsConfig = { visible_levels: levels };
  return generateLogConfig();
};

// ---- Persona（PersonaConfigPage） ----
type DemoLegacyScope = 'disabled' | 'global' | 'specific' | 'global_group' | 'global_private';
type DemoChannelScope = 'off' | 'specific' | 'all';
interface DemoPersona {
  name: string;
  description: string;
  enabled: boolean;
  scope: DemoLegacyScope;
  group_scope: DemoChannelScope;
  private_scope: DemoChannelScope;
  target_groups: string[];
  target_users: string[];
  ai_mode: string[];
  avatar: string;
  bound_groups_count: number;
  is_default: boolean;
}
const DEMO_PERSONAS: DemoPersona[] = [
  {
    name: '早柚',
    description: 'Wind Spirit. 是一只来自璃月的小风精灵，活泼可爱，喜欢早安问候与小憩。',
    enabled: true,
    scope: 'global' as const,
    group_scope: 'all' as const,
    private_scope: 'all' as const,
    target_groups: [] as string[],
    target_users: [] as string[],
    ai_mode: ['mention'],
    avatar: demoPlaceholderImage('persona-sayu', '早柚'),
    bound_groups_count: 0,
    is_default: false,
  },
  {
    name: '可莉',
    description: '嘟嘟可大魔王. 西风骑士团火花骑士，热爱炸鱼与画画。',
    enabled: true,
    scope: 'specific' as const,
    group_scope: 'specific' as const,
    private_scope: 'off' as const,
    target_groups: ['114514', '1919810'],
    target_users: [] as string[],
    ai_mode: ['mention', 'inspect'],
    avatar: demoPlaceholderImage('persona-klee', '可莉'),
    bound_groups_count: 2,
    is_default: false,
  },
  {
    name: '钟离',
    description: '岩神. 来自璃月的神明，沉稳渊博，对人类与历史充满兴趣。',
    enabled: false,
    scope: 'disabled' as const,
    group_scope: 'off' as const,
    private_scope: 'off' as const,
    target_groups: [] as string[],
    target_users: [] as string[],
    ai_mode: ['mention'],
    avatar: demoPlaceholderImage('persona-zhongli', '钟离'),
    bound_groups_count: 0,
    is_default: false,
  },
  {
    name: '派蒙',
    description: '应急食品. 最好的旅伴。',
    enabled: true,
    scope: 'specific' as const,
    group_scope: 'specific' as const,
    private_scope: 'off' as const,
    target_groups: ['10086'],
    target_users: [] as string[],
    ai_mode: ['mention'],
    avatar: demoPlaceholderImage('persona-paimon', '派蒙'),
    bound_groups_count: 1,
    is_default: true,
  },
];
const extraCopiedPersonas: DemoPersona[] = [];

function allDemoPersonas(): DemoPersona[] {
  return [...DEMO_PERSONAS, ...extraCopiedPersonas];
}

export const applyPersonaCopy = (name: string) => {
  const all = allDemoPersonas();
  const found = all.find((p) => p.name === name);
  if (!found) {
    return { status: 1, msg: `角色 '${name}' 不存在`, data: null };
  }
  const occupied = new Set(all.map((p) => p.name));
  let dest = `${name}2`;
  let n = 2;
  while (occupied.has(dest)) {
    n += 1;
    dest = `${name}${n}`;
  }
  extraCopiedPersonas.push({
    ...found,
    name: dest,
    enabled: false,
    scope: 'disabled',
    group_scope: 'off',
    private_scope: 'off',
    is_default: false,
    target_groups: [],
    target_users: [],
    bound_groups_count: 0,
  });
  return { name: dest, source: name };
};

export const generatePersonaList = () =>
  allDemoPersonas().map((p) => ({
    name: p.name,
    description: p.description,
    enabled: p.enabled,
    scope: p.scope,
    group_scope: p.group_scope,
    private_scope: p.private_scope,
    target_groups: p.target_groups,
    target_users: p.target_users,
    ai_mode: p.ai_mode,
    avatar: p.avatar,
    is_default: p.is_default,
    bound_groups_count: p.bound_groups_count,
    has_audio: false,
  }));
export const generatePersonaDetail = (name: string) => {
  const found = allDemoPersonas().find((p) => p.name === name) ?? DEMO_PERSONAS[0];
  return {
    ...found,
    content_md: `# ${found.name}\n\n${found.description}\n\n## 行为准则\n- 礼貌回应，称呼对方为「旅行者」\n- 不讨论实时新闻\n- 当涉及战斗话题时，给出角色向建议\n`,
    audio: null,
    image: null,
    has_audio: false,
    config: {
      enable_persona: found.enabled,
      ai_mode: found.ai_mode,
      scope: found.scope,
      group_scope: found.group_scope,
      private_scope: found.private_scope,
      target_groups: found.target_groups,
      target_users: found.target_users,
      inspect_interval: 30,
      trigger_words: ['早柚', '小风'],
    },
  };
};
export const generatePersonaConfigAll = () => {
  const out: Record<
    string,
    {
      ai_mode: string[];
      scope: 'disabled' | 'global' | 'specific' | 'global_group' | 'global_private';
      group_scope: 'off' | 'specific' | 'all';
      private_scope: 'off' | 'specific' | 'all';
      target_groups: string[];
      target_users: string[];
    }
  > = {};
  for (const p of allDemoPersonas()) {
    out[p.name] = {
      ai_mode: p.ai_mode,
      scope: p.scope,
      group_scope: p.group_scope,
      private_scope: p.private_scope,
      target_groups: p.target_groups,
      target_users: p.target_users,
    };
  }
  return out;
};

function deriveDemoLegacyScope(
  groupScope: 'off' | 'specific' | 'all',
  privateScope: 'off' | 'specific' | 'all',
): 'disabled' | 'global' | 'specific' | 'global_group' | 'global_private' {
  if (groupScope === 'off' && privateScope === 'off') return 'disabled';
  if (groupScope === 'all' && privateScope === 'all') return 'global';
  if (groupScope === 'all' && privateScope === 'off') return 'global_group';
  if (groupScope === 'off' && privateScope === 'all') return 'global_private';
  return 'specific';
}

export const generatePersonaConfig = (name: string) => {
  const all = generatePersonaConfigAll();
  return all[name] ?? null;
};

export const applyPersonaConfigUpdate = (name: string, body: unknown) => {
  const all = allDemoPersonas();
  const target = all.find((p) => p.name === name);
  if (!target) return null;
  const patch = (body ?? {}) as {
    group_scope?: 'off' | 'specific' | 'all';
    private_scope?: 'off' | 'specific' | 'all';
    scope?: 'disabled' | 'global' | 'specific' | 'global_group' | 'global_private';
    target_groups?: string[];
    target_users?: string[];
    ai_mode?: string[];
    takeover_conflicts?: boolean;
  };
  let nextGroup = target.group_scope;
  let nextPrivate = target.private_scope;
  if (patch.group_scope !== undefined || patch.private_scope !== undefined) {
    if (patch.group_scope !== undefined) nextGroup = patch.group_scope;
    if (patch.private_scope !== undefined) nextPrivate = patch.private_scope;
  } else if (patch.scope !== undefined) {
    if (patch.scope === 'global') {
      nextGroup = 'all';
      nextPrivate = 'all';
    } else if (patch.scope === 'global_group') {
      nextGroup = 'all';
      nextPrivate = 'off';
    } else if (patch.scope === 'global_private') {
      nextGroup = 'off';
      nextPrivate = 'all';
    } else if (patch.scope === 'specific') {
      nextGroup = 'specific';
      nextPrivate = 'off';
    } else {
      nextGroup = 'off';
      nextPrivate = 'off';
    }
  }
  if (patch.takeover_conflicts) {
    for (const other of all) {
      if (other.name === name) continue;
      if (nextGroup === 'all' && other.group_scope === 'all') other.group_scope = 'off';
      if (nextPrivate === 'all' && other.private_scope === 'all') other.private_scope = 'off';
      other.scope = deriveDemoLegacyScope(other.group_scope, other.private_scope);
      other.enabled = other.group_scope !== 'off' || other.private_scope !== 'off';
    }
  }
  target.group_scope = nextGroup;
  target.private_scope = nextPrivate;
  target.scope = deriveDemoLegacyScope(nextGroup, nextPrivate);
  target.enabled = nextGroup !== 'off' || nextPrivate !== 'off';
  if (Array.isArray(patch.target_groups)) {
    target.target_groups = patch.target_groups;
    target.bound_groups_count = patch.target_groups.length;
  }
  if (Array.isArray(patch.target_users)) {
    target.target_users = patch.target_users;
  }
  if (Array.isArray(patch.ai_mode)) {
    target.ai_mode = patch.ai_mode;
  }
  return generatePersonaConfig(name);
};
type DemoPromptField = {
  key: string;
  section: string;
  title: string;
  description: string;
  placeholders: string[];
  text: string;
};

const DEMO_PROMPT_FIELDS: DemoPromptField[] = [
  {
    key: 'role_playing_start',
    section: '会话系统',
    title: '入戏',
    description: '会话 system 的第一段。',
    placeholders: [],
    text: '## 角色扮演\n完全扮演下列角色。\n',
  },
  {
    key: 'system_constraints',
    section: '会话系统',
    title: '基本规矩',
    description: '主人列表与称呼在发送前填入。',
    placeholders: ['masters', 'master_title'],
    text: '{{masters}} 是主人。只有本轮说话人在列表里才称「{{master_title}}」。',
  },
];

let demoPromptGroups: { name: string; builtin: boolean; prompts: Record<string, string> }[] = [
  {
    name: '默认',
    builtin: true,
    prompts: Object.fromEntries(DEMO_PROMPT_FIELDS.map((field) => [field.key, field.text])),
  },
];

const demoPromptDetail = (name: string) => {
  const group = demoPromptGroups.find((item) => item.name === name);
  if (!group) return null;
  return {
    name: group.name,
    builtin: group.builtin,
    fields: DEMO_PROMPT_FIELDS.map((field) => ({
      ...field,
      text: group.prompts[field.key] ?? field.text,
    })),
  };
};

export const generatePromptGroups = () =>
  demoPromptGroups.map((group) => ({
    name: group.name,
    builtin: group.builtin,
    field_count: DEMO_PROMPT_FIELDS.length,
  }));

export const generatePromptGroupDetail = (name: string) => demoPromptDetail(name);

export const applyPromptGroupCreate = (body: unknown) => {
  const data = (body ?? {}) as { name?: string; copy_from?: string };
  const name = (data.name ?? '').trim();
  if (!name || name === '默认' || demoPromptGroups.some((group) => group.name === name))
    return null;
  const source = demoPromptGroups.find((group) => group.name === (data.copy_from || '默认'));
  demoPromptGroups = [
    ...demoPromptGroups,
    { name, builtin: false, prompts: { ...(source?.prompts ?? {}) } },
  ];
  return demoPromptDetail(name);
};

export const applyPromptGroupSave = (name: string, body: unknown) => {
  const group = demoPromptGroups.find((item) => item.name === name);
  if (!group || group.builtin) return null;
  const data = (body ?? {}) as { prompts?: Record<string, string> };
  group.prompts = { ...group.prompts, ...(data.prompts ?? {}) };
  return demoPromptDetail(name);
};

export const generatePlaceholderPreview = () => ({
  personas: [
    {
      name: '早柚',
      prompt_group: '默认',
      values: {
        soft: '60',
        segment_hint: '默认一整段说完；只有层次确实不同才用空行分成两条。',
        master_title: '主人',
        char_name: '早柚',
        render_clause: '',
        appearance: '',
        answer_contract: '先答所问。',
        lines: '',
      },
      soft_follows: true,
    },
    {
      name: '可莉',
      prompt_group: '默认',
      values: {
        soft: '45',
        segment_hint: '默认一整段说完；只有层次确实不同才用空行分成两条。',
        master_title: '主人',
        char_name: '可莉',
        render_clause: '多项数据出图；',
        appearance: '',
        answer_contract: '先答所问。',
        lines: '',
      },
      soft_follows: false,
    },
    {
      name: '派蒙',
      prompt_group: '默认',
      values: {
        soft: '60',
        segment_hint: '默认一整段说完；只有层次确实不同才用空行分成两条。',
        master_title: '旅行者',
        char_name: '派蒙',
        render_clause: '',
        appearance: '',
        answer_contract: '先答所问。',
        lines: '',
      },
      soft_follows: true,
    },
  ],
  shared: { masters: '10001', date: '2026年10月17日' },
});

export const generateGlobalPersonaConfig = () => {
  const fullGlobal = allDemoPersonas().find(
    (p) => p.group_scope === 'all' && p.private_scope === 'all',
  );
  return fullGlobal?.name ?? null;
};

type DemoPersonaSettingItem = {
  title: string;
  desc: string;
  value: string;
  type: string;
  default: string;
};

const DEMO_PERSONA_SETTING_DEFAULTS: Record<string, Omit<DemoPersonaSettingItem, 'default'>> = {
  _AddressDivider: {
    type: 'gsdivider',
    title: '称呼',
    desc: '人格对特定对象的口头称呼',
    value: '称呼',
  },
  master_title: {
    type: 'gsstr',
    title: '对主人的称呼',
    desc: '对配置里 masters 用户的口头称呼。',
    value: '主人',
  },
  _ErrorDivider: {
    type: 'gsdivider',
    title: '失败与拦截',
    desc: '失败或拦截时直接发给用户的台词。',
    value: '失败与拦截',
  },
  error_generic: {
    type: 'gsstr',
    title: '处理失败',
    desc: 'Agent 执行失败或没有有效结果时发给用户的短句。',
    value: '这条消息我处理失败了，稍后再试一次吧',
  },
  error_timeout: {
    type: 'gsstr',
    title: '处理超时',
    desc: '请求超时或网络过慢时发给用户的短句。',
    value: '刚才网络太慢处理超时了，稍后再试试吧',
  },
  error_content_policy: {
    type: 'gsstr',
    title: '内容安全拦截',
    desc: '命中模型内容安全策略时发给用户的短句。',
    value: '这条消息触发了内容安全策略，我没法处理',
  },
  fallback_ooc: {
    type: 'gsstr',
    title: '出戏拦截兜底',
    desc: '回复命中出戏红线且无法重说时发给用户的中性短句。',
    value: '这个不太想说呢。',
  },
  fallback_machine: {
    type: 'gsstr',
    title: '技术堆栈熔断',
    desc: '回复像技术堆栈或状态 JSON 时发给用户的短句。',
    value: '额…出错了，稍后再试',
  },
};

const demoPersonaSettingsStore: Record<string, Record<string, DemoPersonaSettingItem>> = {};

function clonePersonaSettingsDefaults(): Record<string, DemoPersonaSettingItem> {
  const out: Record<string, DemoPersonaSettingItem> = {};
  for (const [key, item] of Object.entries(DEMO_PERSONA_SETTING_DEFAULTS)) {
    out[key] = { ...item, default: item.value };
  }
  return out;
}

export const generatePersonaSettings = (name: string) => {
  if (!demoPersonaSettingsStore[name]) {
    demoPersonaSettingsStore[name] = clonePersonaSettingsDefaults();
  }
  return demoPersonaSettingsStore[name];
};

export const applyPersonaSettings = (name: string, body: unknown) => {
  const current = generatePersonaSettings(name);
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
      if (!(key in current) || current[key].type === 'gsdivider') continue;
      const raw =
        value && typeof value === 'object' && 'value' in value
          ? (value as { value: unknown }).value
          : value;
      if (typeof raw === 'string') {
        current[key] = { ...current[key], value: raw };
      }
    }
  }
  return current;
};

// ---- MCP（MCPConfigPanel，/ai-tools 页签） ----
const DEMO_MCP_CONFIGS = [
  {
    config_id: 'mcp-openai-tools',
    name: 'OpenAI Tools MCP',
    description: '由 OpenAI 官方维护的计算与文件处理 MCP',
    transport: 'stdio',
    command: 'npx -y @modelcontextprotocol/server-openai',
    env_keys: ['OPENAI_API_KEY'],
    args: [] as string[],
    url: '',
    headers: {} as Record<string, string>,
    enabled: true,
    tools_count: 6,
    last_loaded_at: new Date(Date.now() - 600_000).toISOString(),
  },
  {
    config_id: 'mcp-brave-search',
    name: 'Brave Search MCP',
    description: 'Brave 搜索 MCP，支持实时网页搜索',
    transport: 'stdio',
    command: 'npx -y @modelcontextprotocol/server-brave-search',
    env_keys: ['BRAVE_API_KEY'],
    args: [] as string[],
    url: '',
    headers: {} as Record<string, string>,
    enabled: true,
    tools_count: 2,
    last_loaded_at: new Date(Date.now() - 1800_000).toISOString(),
  },
  {
    config_id: 'mcp-filesystem',
    name: 'Filesystem MCP',
    description: '受限访问工作区与产物目录的文件 MCP',
    transport: 'stdio',
    command: 'mcp-server-filesystem',
    env_keys: ['ALLOWED_DIRS'],
    args: ['/data/kanban_workspace'],
    url: '',
    headers: {} as Record<string, string>,
    enabled: false,
    tools_count: 0,
    last_loaded_at: null,
  },
  {
    config_id: 'mcp-remote-http',
    name: 'Remote HTTP MCP',
    description: '通过 Streamable HTTP 连接的远程 MCP',
    transport: 'streamable_http',
    command: '',
    env_keys: [],
    args: [],
    url: 'https://example.com/mcp',
    headers: { Authorization: 'Bearer ••••••••' },
    enabled: true,
    tools_count: 3,
    last_loaded_at: new Date(Date.now() - 300_000).toISOString(),
  },
];
export const generateMCPConfigList = () => {
  // 后端 MCPConfigListResponse 是 { configs, count }，不是裸数组。
  // 裸数组会让 /ai-config 的 useMcpToolsConfig 在 `for (const c of mcpConfigs)` 处崩。
  const configs = DEMO_MCP_CONFIGS.map((c) => ({
    config_id: c.config_id,
    name: c.name,
    description: c.description,
    transport: c.transport,
    command: c.command,
    args: c.args,
    env: Object.fromEntries((c.env_keys ?? []).map((k) => [k, '••••••••'])),
    url: c.url,
    headers: c.headers,
    enabled: c.enabled,
    register_as_ai_tools: false,
    tools: Array.from({ length: c.tools_count }, (_, i) => ({
      name: `tool_${i + 1}`,
      description: 'demo tool',
    })),
    tool_permissions: {},
    last_loaded_at: c.last_loaded_at,
  }));
  return { configs, count: configs.length };
};
export const generateMCPConfigDetail = (configId: string) => {
  const c = DEMO_MCP_CONFIGS.find((x) => x.config_id === configId) ?? DEMO_MCP_CONFIGS[0];
  return {
    ...c,
    env: Object.fromEntries(c.env_keys.map((k) => [k, '••••••••'])),
    tools: [
      {
        name: `${c.name.split(' ')[0].toLowerCase()}_search`,
        description: '搜索并返回结果',
        input_schema: { type: 'object', properties: { q: { type: 'string' } } },
      },
      {
        name: `${c.name.split(' ')[0].toLowerCase()}_summarize`,
        description: '对输入文本做摘要',
        input_schema: { type: 'object', properties: { text: { type: 'string' } } },
      },
    ],
  };
};
export const generateMCPPresets = () => [
  {
    name: 'OpenAI Tools',
    description: 'OpenAI 官方维护的 MCP，包含计算器与文件处理工具',
    transport: 'stdio',
  },
  {
    name: 'Brave Search',
    description: 'Brave Search 官方 MCP，提供实时搜索能力',
    transport: 'stdio',
  },
  {
    name: 'Filesystem (受限)',
    description: '限制到 Kanban Workspace 的文件系统 MCP',
    transport: 'stdio',
  },
  {
    name: 'Remote HTTP',
    description: '通过 Streamable HTTP 连接的远程 MCP',
    transport: 'streamable_http',
    url: 'https://example.com/mcp',
  },
];

// ---- AI Statistics（AIStatisticsPage） ----
export const generateAIStatisticsSummary = () => ({
  date: new Date().toISOString().split('T')[0],
  token_usage: {
    total_input_tokens: 612_309,
    total_output_tokens: 933_120,
    total_cache_read_tokens: 280_000,
    total_cache_write_tokens: 16_882,
    by_model: [],
    // 四段分项加总与上面四个 total 严格对齐，堆叠条才不会看着缺一块
    // chat_type 用真实记账键：前三行会经任务注册表映射成中文任务名，embedding 演示未映射回退
    by_type: [
      {
        type: 'chat',
        input_tokens: 452_309,
        output_tokens: 780_120,
        cache_read_tokens: 231_000,
        cache_write_tokens: 13_882,
      },
      {
        type: 'turnrouter',
        input_tokens: 132_000,
        output_tokens: 124_000,
        cache_read_tokens: 40_000,
        cache_write_tokens: 2_600,
      },
      {
        type: 'embedding',
        input_tokens: 20_000,
        output_tokens: 0,
        cache_read_tokens: 7_000,
        cache_write_tokens: 0,
      },
      {
        type: 'memalgebra',
        input_tokens: 8_000,
        output_tokens: 29_000,
        cache_read_tokens: 2_000,
        cache_write_tokens: 400,
      },
    ],
  },
  latency: { avg: 1.24, p95: 3.8 },
  intent_distribution: {
    闲聊: { count: 120, percentage: 45 },
    角色互动: { count: 80, percentage: 30 },
    数据查询: { count: 66, percentage: 25 },
  },
  errors: {
    timeout: 4,
    rate_limit: 2,
    network_error: 1,
    usage_limit: 0,
    agent_error: 1,
    api_529_error: 0,
    total: 8,
  },
  heartbeat: {
    should_speak_true: 18,
    should_speak_false: 42,
    conversion_rate: 30,
  },
  trigger_distribution: {
    mention: { count: 100, percentage: 50 },
    command: { count: 60, percentage: 30 },
    inspect: { count: 40, percentage: 20 },
  },
  rag: { hit_count: 72, miss_count: 28, hit_rate: 72 },
  memory: {
    observations: 240,
    ingestions: 210,
    ingestion_errors: 3,
    retrievals: 180,
    entities_created: 42,
    edges_created: 65,
    episodes_created: 88,
  },
  efficiency: {
    user_turn_count: 128,
    agent_run_count: 341,
    root_agent_run_count: 130,
    nested_agent_run_count: 211,
    user_turn_agent_run_count: 320,
    user_turn_input_tokens: 420_000,
    user_turn_output_tokens: 192_000,
    user_turn_cache_read_tokens: 280_000,
    user_turn_cache_write_tokens: 16_000,
    avg_tokens_per_user_turn: 4781.25,
    avg_input_tokens_per_user_turn: 3281.25,
    avg_output_tokens_per_user_turn: 1500,
    avg_tokens_per_agent_run: 4528.21,
    avg_input_tokens_per_agent_run: 1795.63,
    avg_output_tokens_per_agent_run: 2735.25,
    avg_agent_runs_per_user_turn: 2.5,
  },
  active_users: [],
});
export const generateTokenByModel = () => [
  {
    model: 'anthropic/claude-opus-4-8',
    total_tokens: 1_222_200,
    input_tokens: 360_000,
    output_tokens: 762_000,
    cache_read_tokens: 94_000,
    cache_write_tokens: 6_200,
    requests: 3_120,
  },
  {
    model: 'anthropic/claude-haiku-4-5',
    total_tokens: 439_500,
    input_tokens: 200_000,
    output_tokens: 120_000,
    cache_read_tokens: 112_000,
    cache_write_tokens: 7_500,
    requests: 7_801,
  },
  {
    model: 'openai/gpt-4o-mini',
    total_tokens: 148_329,
    input_tokens: 52_309,
    output_tokens: 51_120,
    cache_read_tokens: 42_000,
    cache_write_tokens: 2_900,
    requests: 1_461,
  },
  {
    model: 'local/embedding-bge-m3',
    total_tokens: 37_482,
    input_tokens: 28_000,
    output_tokens: 0,
    cache_read_tokens: 8_000,
    cache_write_tokens: 1_482,
    requests: 100,
  },
];
export const generateTokenByType = () => [
  { type: 'chat', total_tokens: 1_500_000, requests: 9_000 },
  { type: 'tool_call', total_tokens: 220_000, requests: 2_800 },
  { type: 'embedding', total_tokens: 110_000, requests: 600 },
  { type: 'rerank', total_tokens: 12_311, requests: 82 },
];
export const generateActiveUsers = () => [
  { user_id: '10086', display_name: '旅行者-夜兰', interactions: 412, kind: 'user' },
  { user_id: '1919810', display_name: '可莉的团长', interactions: 318, kind: 'user' },
  { user_id: 'group:114514', display_name: '原神内鬼群', interactions: 1_240, kind: 'group' },
  { user_id: 'group:10086', display_name: '日常吹水', interactions: 982, kind: 'group' },
];
export const generateTriggerDistribution = () => [
  { trigger: 'mention', count: 6_120, ratio: 0.49 },
  { trigger: 'command', count: 4_812, ratio: 0.385 },
  { trigger: 'inspect', count: 1_122, ratio: 0.09 },
  { trigger: 'auto', count: 428, ratio: 0.035 },
];
export const generateIntentDistribution = () => [
  { intent: '闲聊', count: 5_320 },
  { intent: '角色互动', count: 2_812 },
  { intent: '数据查询', count: 1_120 },
  { intent: '其它', count: 628 },
];
export const generateErrorStats = () => [
  { code: 'rate_limit', count: 32, last_seen_at: new Date(Date.now() - 600_000).toISOString() },
  { code: 'timeout', count: 18, last_seen_at: new Date(Date.now() - 1200_000).toISOString() },
  { code: 'bad_request', count: 12, last_seen_at: new Date(Date.now() - 3600_000).toISOString() },
  { code: 'auth_error', count: 4, last_seen_at: new Date(Date.now() - 7200_000).toISOString() },
];
export const generateHeartbeatStats = () => ({
  inspected_groups: 12,
  raised_alerts: 3,
  total_rounds: 168,
  avg_round_seconds: 4.2,
});
export const generateRAGStats = () => ({
  total_queries: 982,
  hit_count: 720,
  hit_rate: 0.733,
  top_docs: [
    { doc_id: 'doc-001', title: '原神角色图鉴', hit_count: 312 },
    { doc_id: 'doc-013', title: '七圣召唤规则', hit_count: 192 },
    { doc_id: 'doc-029', title: '深渊配队攻略', hit_count: 99 },
  ],
});
export const generateRagDocuments = () => [
  { document_name: '原神角色图鉴.md', hit_count: 312 },
  { document_name: '七圣召唤规则.md', hit_count: 192 },
  { document_name: '深渊配队攻略.md', hit_count: 148 },
  { document_name: '圣遗物词条速查.md', hit_count: 96 },
  { document_name: '元素反应表.md', hit_count: 74 },
  { document_name: '武器精炼材料.md', hit_count: 51 },
  { document_name: '每日委托奖励.md', hit_count: 33 },
  { document_name: '地图探索度.md', hit_count: 18 },
  { document_name: '联名活动公告.md', hit_count: 9 },
  { document_name: '版本更新日志.md', hit_count: 4 },
];

/** 历史趋势：按 days 铺一串逐日 token / 效率读数，供 /ai-statistics 的历史趋势页签用。 */
export const generateStatisticsHistory = (days = 7) =>
  Array.from({ length: days }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (days - 1 - i));
    const input = 380_000 + ((i * 137_000) % 420_000);
    const output = Math.floor(input * 0.42);
    const userTurns = 40 + ((i * 17) % 55);
    const agentRuns = userTurns * 2 + ((i * 13) % 40);
    return {
      date: d.toISOString().split('T')[0],
      data: {
        token_usage: { total_input_tokens: input, total_output_tokens: output },
        efficiency: {
          user_turn_count: userTurns,
          agent_run_count: agentRuns,
          avg_tokens_per_user_turn: Math.floor((input + output) / userTurns),
          avg_tokens_per_agent_run: Math.floor((input + output) / agentRuns),
          avg_agent_runs_per_user_turn: Number((agentRuns / userTurns).toFixed(2)),
        },
      },
    };
  });

/**
 * 区间 Token 统计。按请求里的起止日期铺天数 —— 7 天 / 30 天 / 90 天必须给出不同的总量，
 * 否则快捷预览和区间切换在 demo 下看起来像坏了。
 */
export const generateTokenByRange = (startDate?: string, endDate?: string) => {
  const end = endDate ?? new Date().toISOString().split('T')[0];
  const start = startDate ?? new Date(Date.now() - 6 * 86400_000).toISOString().split('T')[0];
  const spanDays = Math.max(
    1,
    Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400_000) + 1,
  );

  const daily = Array.from({ length: spanDays }).map((_, i) => {
    const date = new Date(`${start}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + i);
    // 周末量级掉一半，区间内缓慢上行：曲线有起伏才看得出趋势
    const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6 ? 0.45 : 1;
    const drift = 0.82 + (i / Math.max(spanDays - 1, 1)) * 0.4;
    const input = Math.round(78_000 * weekend * drift) + i * 1_200;
    const output = Math.round(96_000 * weekend * drift) + i * 900;
    const cacheRead = Math.floor(input * (0.2 + (i % 5) * 0.02));
    const cacheWrite = Math.floor(input * 0.03);
    const userTurn = Math.max(4, Math.round((30 + i * 1.6) * weekend));
    const agentRun = userTurn * 2 + Math.round(userTurn * 0.4);
    return {
      date: date.toISOString().split('T')[0],
      input_tokens: input,
      output_tokens: output,
      cache_read_tokens: cacheRead,
      cache_write_tokens: cacheWrite,
      // 与后端一致：cache 单列但总量只算 input+output（manager.py get_token_usage_by_range）
      total_tokens: input + output,
      user_turn_count: userTurn,
      agent_run_count: agentRun,
      avg_tokens_per_user_turn: Math.floor((input + output) / userTurn),
      avg_tokens_per_agent_run: Math.floor((input + output) / agentRun),
    };
  });

  const sum = (pick: (d: (typeof daily)[number]) => number) =>
    daily.reduce((acc, d) => acc + pick(d), 0);

  const total = {
    input_tokens: sum((d) => d.input_tokens),
    output_tokens: sum((d) => d.output_tokens),
    cache_read_tokens: sum((d) => d.cache_read_tokens),
    cache_write_tokens: sum((d) => d.cache_write_tokens),
    total_tokens: sum((d) => d.total_tokens),
  };

  // 模型构成按固定份额拆：区间越长总量越大，环图占比保持稳定
  const by_model = (
    [
      { model: 'anthropic/claude-opus-4-8', share: 0.62, inShare: 0.38, outShare: 0.82 },
      { model: 'anthropic/claude-haiku-4-5', share: 0.27, inShare: 0.33, outShare: 0.13 },
      { model: 'openai/gpt-4o-mini', share: 0.08, inShare: 0.21, outShare: 0.04 },
      { model: 'local/embedding-bge-m3', share: 0.03, inShare: 0.08, outShare: 0.01 },
    ] as const
  ).map((m) => {
    const input = Math.round(total.input_tokens * m.inShare);
    const output = Math.round(total.output_tokens * m.outShare);
    const cacheRead = Math.round(total.cache_read_tokens * m.share);
    const cacheWrite = Math.round(total.cache_write_tokens * m.share);
    return {
      model: m.model,
      input_tokens: input,
      output_tokens: output,
      cache_read_tokens: cacheRead,
      cache_write_tokens: cacheWrite,
      total_tokens: input + output,
    };
  });

  // 类型构成同理：与后端 by_type 同口径（跨天按 chat_type 聚合，按总量降序）；
  // 键名对齐任务注册表 stats_keys，统计页与任务配置面板才能映射出中文任务名
  const by_type = (
    [
      { type: 'chat', share: 0.44, inShare: 0.34, outShare: 0.56, reqMult: 1.0 },
      { type: 'turnrouter', share: 0.16, inShare: 0.23, outShare: 0.09, reqMult: 2.2 },
      { type: 'autonomy', share: 0.12, inShare: 0.11, outShare: 0.13, reqMult: 0.25 },
      { type: 'capabilityagent', share: 0.11, inShare: 0.12, outShare: 0.1, reqMult: 0.32 },
      { type: 'memalgebra', share: 0.08, inShare: 0.11, outShare: 0.05, reqMult: 0.85 },
      { type: 'scheduledtask_exec', share: 0.05, inShare: 0.05, outShare: 0.04, reqMult: 0.18 },
      { type: 'heartbeat_decision', share: 0.04, inShare: 0.04, outShare: 0.03, reqMult: 0.6 },
    ] as const
  ).map((ty) => {
    const input = Math.round(total.input_tokens * ty.inShare);
    const output = Math.round(total.output_tokens * ty.outShare);
    const cacheRead = Math.round(total.cache_read_tokens * ty.share);
    const cacheWrite = Math.round(total.cache_write_tokens * ty.share);
    const baseTurns = Math.max(
      1,
      sum((d) => d.user_turn_count),
    );
    return {
      type: ty.type,
      input_tokens: input,
      output_tokens: output,
      cache_read_tokens: cacheRead,
      cache_write_tokens: cacheWrite,
      total_tokens: input + output,
      request_count: Math.max(1, Math.round(baseTurns * ty.reqMult)),
    };
  });

  const userTurnCount = sum((d) => d.user_turn_count);
  const agentRunCount = sum((d) => d.agent_run_count);

  /* 延迟 / 错误跟着区间走：按每天的用户回合数当权重算平均（对应后端按
     latency_sample_count 加权），P95 取各日峰值的最大。每日带 ±20% 波动，
     区间越长越接近互相抵消后的均值 —— 切档位时读数真的会动，不会几档都印同一个数。 */
  const dailyLatency = daily.map((d, i) => {
    const swing = 0.8 + ((i * 7) % 5) * 0.1;
    const base = (1.66 - Math.min(d.user_turn_count / 900, 0.5)) * swing;
    return {
      avg: Number((base + (d.agent_run_count % 7) * 0.06).toFixed(3)),
      p95: Number(
        (base * (2.5 + ((i * 3) % 4) * 0.25) + (d.agent_run_count % 5) * 0.22).toFixed(3),
      ),
      samples: d.user_turn_count,
    };
  });
  const latencySamples = dailyLatency.reduce((acc, d) => acc + d.samples, 0);
  const latencyAvg =
    dailyLatency.reduce((acc, d) => acc + d.avg * d.samples, 0) / Math.max(latencySamples, 1);
  const latencyP95 = Math.max(...dailyLatency.map((d) => d.p95));

  const errors = {
    timeout: Math.round(userTurnCount * 0.011),
    rate_limit: Math.round(userTurnCount * 0.008),
    network_error: Math.round(userTurnCount * 0.005),
    usage_limit: Math.round(userTurnCount * 0.002),
    agent_error: Math.round(userTurnCount * 0.004),
    api_529_error: Math.round(userTurnCount * 0.006),
  };

  return {
    start_date: start,
    end_date: end,
    days: spanDays,
    total,
    daily,
    by_model,
    by_type,
    efficiency: {
      user_turn_count: userTurnCount,
      agent_run_count: agentRunCount,
      user_turn_agent_run_count: userTurnCount,
      avg_tokens_per_user_turn: Math.floor(total.total_tokens / Math.max(userTurnCount, 1)),
      avg_tokens_per_agent_run: Math.floor(total.total_tokens / Math.max(agentRunCount, 1)),
      avg_agent_runs_per_user_turn: agentRunCount / Math.max(userTurnCount, 1),
    },
    latency: {
      avg: Number(latencyAvg.toFixed(2)),
      p95: Number(latencyP95.toFixed(2)),
      samples: latencySamples,
    },
    errors: { ...errors, total: Object.values(errors).reduce((a, b) => a + b, 0) },
  };
};
export const generatePerformanceHourly = () => {
  /* TTFT 与 TPS 之前都只吃 Math.random()，偶尔 24 个点整段同形，
     看起来像同一份数据画了两遍。改成各自独立的波形 + 小幅抖动：
     夜间批量任务 TTFT 更慢（等队列），TPS 反而更快（并发高、单请求轻）。 */
  const wobble = (scale: number) => Math.round((Math.random() - 0.5) * scale);
  return Array.from({ length: 24 }).map((_, i) => {
    const night = i >= 22 || i <= 1 ? 1 : 0;
    const ttft = Math.max(180, 420 + night * 210 + Math.round(Math.sin(i / 2.3) * 70) + wobble(40));
    const tps = Math.max(
      18,
      41 + night * 15 + Math.round(Math.sin(i / 1.4 + 1.1) * 10) + wobble(4),
    );
    const requests = Math.max(
      6,
      26 + Math.round(Math.sin((i - 7) / 2.7) * 16) + night * 6 + wobble(6),
    );
    return {
      hour: i,
      providers: [
        {
          provider: 'anthropic',
          model: 'claude-haiku-4-5',
          request_count: requests,
          ttft_min_ms: Math.round(ttft * 0.55),
          ttft_max_ms: Math.round(ttft * 2.1),
          ttft_avg_ms: ttft,
          tps_min: Math.round(tps * 0.6),
          tps_max: Math.round(tps * 1.9),
          tps_avg: tps,
          input_tokens: 5000 + Math.round(1800 + Math.sin(i / 2) * 1200) + wobble(600),
          output_tokens: 3000 + Math.round(1100 + Math.sin(i / 1.8 + 0.6) * 900) + wobble(500),
          cache_read_tokens: 800,
          cache_write_tokens: 120,
          tool_call_count: 2 + Math.floor(Math.random() * 6),
        },
      ],
    };
  });
};
export const generatePerformanceHourlyRange = () => {
  // Flat rows matching HourlyPerformanceRangeItem for aggregatePerformanceByDate /
  // aggregatePerformanceByHour. 七天 × 有活跃度的整段小时：概览的 24 小时剖面在区间
  // 档也按 hour 聚合，缺小时会直接在折线上断成几截。
  const rows: Array<{
    date: string;
    hour: number;
    provider: string;
    model: string;
    request_count: number;
    ttft_min_ms: number;
    ttft_max_ms: number;
    ttft_avg_ms: number;
    tps_min: number;
    tps_max: number;
    tps_avg: number;
    input_tokens: number;
    output_tokens: number;
    cache_read_tokens: number;
    cache_write_tokens: number;
    tool_call_count: number;
  }> = [];
  const wobble = (scale: number) => Math.round((Math.random() - 0.5) * scale);
  for (let i = 0; i < 7; i++) {
    const d = new Date(Date.now() - (6 - i) * 86400_000);
    const date = d.toISOString().split('T')[0];
    for (let hour = 0; hour < 24; hour++) {
      const night = hour >= 1 && hour <= 5 ? 1 : 0;
      const requests = Math.max(2, 18 + Math.round(Math.sin((hour - 7) / 2.7) * 14) - night * 12);
      rows.push({
        date,
        hour,
        provider: 'anthropic',
        model: 'claude-haiku-4-5',
        request_count: requests,
        ttft_min_ms: Math.round(180 + wobble(60)),
        ttft_max_ms: Math.round(900 + wobble(240)),
        ttft_avg_ms: 380 + Math.round(Math.sin(hour / 3) * 60) + Math.floor(wobble(50)),
        tps_min: Math.round(18 + wobble(6)),
        tps_max: Math.round(78 + wobble(14)),
        tps_avg: Number((38 + Math.sin(hour / 4) * 9 + wobble(5)).toFixed(1)),
        input_tokens: 5000 + Math.round(900 + Math.sin(hour / 2) * 700) + wobble(400),
        output_tokens: 3000 + Math.round(700 + Math.sin(hour / 1.8 + 0.6) * 500) + wobble(300),
        cache_read_tokens: 600 + wobble(220),
        cache_write_tokens: 90 + wobble(40),
        tool_call_count: 1 + Math.floor(Math.random() * 5),
      });
    }
  }
  return rows;
};

// ---- AI Budget（AIBudgetPage） ----
const DEMO_BUDGET_RULES = [
  {
    rule_id: 'rule-global-5h',
    name: '全局 5h 限额',
    scope_type: 'global',
    window: '5h',
    token_limit: 200_000,
    enabled: true,
  },
  {
    rule_id: 'rule-group-114514',
    name: '原神内鬼群 每天限额',
    scope_type: 'group',
    scope_id: '114514',
    window: 'daily',
    token_limit: 80_000,
    enabled: true,
  },
  {
    rule_id: 'rule-member-10086',
    name: '夜兰 个人每周限额',
    scope_type: 'member',
    scope_id: '10086',
    window: 'weekly',
    token_limit: 30_000,
    enabled: false,
  },
];
export const generateBudgetConfig = () => ({
  enable: true,
  count_mode: 'input_output',
  exemption_admins: true,
  notify_on_block: true,
});
export const generateBudgetRules = (params: URLSearchParams) => {
  const scope = params.get('scope_type');
  const rules = scope ? DEMO_BUDGET_RULES.filter((r) => r.scope_type === scope) : DEMO_BUDGET_RULES;
  return rules.map((r) => ({
    ...r,
    current_usage: Math.floor(Math.random() * (r.token_limit * 0.4)),
    usage_ratio: Math.random() * 0.4,
    last_check_at: new Date(Date.now() - 300_000).toISOString(),
  }));
};
export const generateBudgetWhitelist = () => [
  { entry_id: 'wl-1', scope_type: 'user', scope_id: '10086', note: '群主' },
  { entry_id: 'wl-2', scope_type: 'group', scope_id: '114514', note: '' },
];
const demoBudgetWindow = (
  window: 'short' | 'day' | 'week',
  window_seconds: number,
  limit: number,
  used: number,
): AIBudgetWindowUsage => ({
  window,
  window_seconds,
  limit,
  used,
  remaining: Math.max(limit - used, 0),
  over: used > limit,
  reset_at: null,
});

export const generateBudgetOverview = (): AIBudgetOverview => ({
  enabled: true,
  rule_count: DEMO_BUDGET_RULES.length,
  enabled_rule_count: DEMO_BUDGET_RULES.filter((r) => r.enabled).length,
  whitelist_count: 2,
  total_tokens_24h: 31_421,
  blocked_rules: [
    {
      rule_id: 1,
      scope_label: '114514',
      blocked: true,
      windows: [
        demoBudgetWindow('short', 600, 50_000, 51_200),
        demoBudgetWindow('day', 86_400, 500_000, 214_000),
        demoBudgetWindow('week', 604_800, 2_000_000, 640_000),
      ],
    },
  ],
  top_groups_24h: [
    { group_id: '114514', total_tokens: 9_124 },
    { group_id: '1919810', total_tokens: 6_730 },
  ],
  top_users_24h: [
    { user_id: '10086', total_tokens: 5_812 },
    { user_id: '20000', total_tokens: 3_204 },
  ],
});

// ---- Backup（BackupPage） ----
type DemoTreeNode = {
  name: string;
  path: string;
  type: 'file' | 'directory';
  size_bytes: number;
  file_count: number;
  has_children: boolean;
  hint?: BackupHintInfo | null;
  hint_count?: number;
  children?: DemoTreeNode[];
};

const demoHint = (
  plugin: string,
  kind: BackupHintInfo['kind'],
  desc: string,
  default_selected: boolean,
): BackupHintInfo => ({ kind, plugin, desc, default_selected });

const DEMO_BACKUP_TREE: DemoTreeNode[] = (() => {
  const files = Array.from({ length: 120 }, (_, i) => {
    const size = (120 - i) * 1024;
    return {
      name: `cache-${String(i).padStart(3, '0')}.bin`,
      path: `plugin-res/cache-${String(i).padStart(3, '0')}.bin`,
      type: 'file' as const,
      size_bytes: size,
      file_count: 1,
      has_children: false,
    };
  });
  const pluginRes: DemoTreeNode = {
    name: 'plugin-res',
    path: 'plugin-res',
    type: 'directory',
    size_bytes: files.reduce((s, f) => s + f.size_bytes, 0),
    file_count: files.length,
    has_children: true,
    hint: demoHint('GsCore', 'regenerable', '可重新下载的演示素材', false),
    hint_count: 0,
    children: files,
  };
  return [
    {
      name: 'GsData.db',
      path: 'GsData.db',
      type: 'file',
      size_bytes: 8_388_608,
      file_count: 1,
      has_children: false,
      hint: demoHint('GsCore', 'user_data', '主数据库：UID 绑定、Cookie、订阅等', true),
      hint_count: 0,
    },
    {
      name: 'config',
      path: 'config',
      type: 'directory',
      size_bytes: 12_288,
      file_count: 3,
      has_children: true,
      hint: demoHint('GsCore', 'config', '核心组件配置', true),
      hint_count: 0,
      children: [
        {
          name: 'settings.json',
          path: 'config/settings.json',
          type: 'file',
          size_bytes: 4096,
          file_count: 1,
          has_children: false,
        },
        {
          name: 'users.json',
          path: 'config/users.json',
          type: 'file',
          size_bytes: 8192,
          file_count: 1,
          has_children: false,
        },
      ],
    },
    pluginRes,
    {
      name: 'ai_core',
      path: 'ai_core',
      type: 'directory',
      size_bytes: 48_000,
      file_count: 8,
      has_children: true,
      hint: demoHint('GsCore', 'config', 'AI 子系统配置', true),
      hint_count: 0,
      children: [
        {
          name: 'ai_config.json',
          path: 'ai_core/ai_config.json',
          type: 'file',
          size_bytes: 2048,
          file_count: 1,
          has_children: false,
        },
      ],
    },
    {
      name: 'GenshinUID',
      path: 'GenshinUID',
      type: 'directory',
      size_bytes: 40_960,
      file_count: 3,
      has_children: true,
      hint: null,
      hint_count: 3,
      children: [
        {
          name: 'players',
          path: 'GenshinUID/players',
          type: 'directory',
          size_bytes: 28_672,
          file_count: 2,
          has_children: true,
          hint: demoHint('GenshinUID', 'user_data', '按 UID 存档的抽卡记录与面板数据', true),
          hint_count: 0,
          children: [
            {
              name: 'gacha_logs.json',
              path: 'GenshinUID/players/gacha_logs.json',
              type: 'file',
              size_bytes: 18_432,
              file_count: 1,
              has_children: false,
            },
          ],
        },
        {
          name: 'config.json',
          path: 'GenshinUID/config.json',
          type: 'file',
          size_bytes: 4_096,
          file_count: 1,
          has_children: false,
          hint: demoHint('GenshinUID', 'config', '插件配置', true),
          hint_count: 0,
        },
        {
          name: 'resource',
          path: 'GenshinUID/resource',
          type: 'directory',
          size_bytes: 8_192,
          file_count: 1,
          has_children: true,
          hint: demoHint('GenshinUID', 'regenerable', '可用命令重新下载的素材', false),
          hint_count: 0,
        },
      ],
    },
  ];
})();

const DEMO_HINT_RANK: Record<BackupHintInfo['kind'], number> = {
  user_data: 0,
  config: 1,
  regenerable: 4,
};

const demoNodeHintRank = (node: DemoTreeNode): number => {
  if (node.hint) return DEMO_HINT_RANK[node.hint.kind];
  if (node.type === 'directory' && (node.hint_count ?? 0) > 0) return 2;
  return 3;
};

export const generateBackupFileTree = (params: URLSearchParams = new URLSearchParams()) => {
  const path = params.get('path') ?? '';
  const sortParam = params.get('sort');
  const sort = sortParam === 'count' || sortParam === 'hint' ? sortParam : 'size';
  const offset = Math.max(0, Number(params.get('offset') ?? 0) || 0);
  const limit = Math.min(100, Math.max(1, Number(params.get('limit') ?? 100) || 100));
  let nodes = DEMO_BACKUP_TREE;
  if (path) {
    const walk = (list: DemoTreeNode[]): DemoTreeNode | undefined => {
      for (const n of list) {
        if (n.path === path) return n;
        if (n.children) {
          const hit = walk(n.children);
          if (hit) return hit;
        }
      }
      return undefined;
    };
    const found = walk(DEMO_BACKUP_TREE);
    nodes = found?.children ?? [];
  }
  const sorted = [...nodes].sort((a, b) => {
    if (sort === 'hint') {
      return (
        demoNodeHintRank(a) - demoNodeHintRank(b) ||
        b.size_bytes - a.size_bytes ||
        a.name.localeCompare(b.name)
      );
    }
    const key = sort === 'count' ? 'file_count' : 'size_bytes';
    return b[key] - a[key] || a.name.localeCompare(b.name);
  });
  const sliced = sorted.slice(offset, offset + limit).map(({ children: _c, ...rest }) => rest);
  const omitted = Math.max(0, sorted.length - offset - sliced.length);
  return {
    path,
    name: path ? (path.split('/').pop() ?? path) : 'data',
    type: 'directory' as const,
    size_bytes: sorted.reduce((s, n) => s + n.size_bytes, 0),
    file_count: sorted.reduce((s, n) => s + n.file_count, 0),
    child_total: sorted.length,
    offset,
    limit,
    truncated: omitted > 0,
    omitted_count: omitted,
    sort,
    children: sliced,
  };
};
export const generateBackupFiles = () => [
  {
    file_id: 'bf-20260719-db',
    name: 'database.zip',
    size_bytes: 1_482_311,
    created_at: '2026-07-19T03:00:12Z',
  },
  {
    file_id: 'bf-20260719-cfg',
    name: 'config.zip',
    size_bytes: 218_422,
    created_at: '2026-07-19T03:00:13Z',
  },
  {
    file_id: 'bf-20260720-db',
    name: 'database.zip',
    size_bytes: 1_511_882,
    created_at: '2026-07-20T03:00:11Z',
  },
  {
    file_id: 'bf-20260720-cfg',
    name: 'config.zip',
    size_bytes: 224_121,
    created_at: '2026-07-20T03:00:12Z',
  },
];
export const generateBackupConfig = () => ({
  schedule: 'daily',
  retention_count: 14,
  auto_upload: false,
  upload_target: null,
});

const demoHintEntry = (
  path: string,
  plugin: string,
  kind: BackupHintInfo['kind'],
  desc: string,
  default_selected: boolean,
  selected: boolean,
  size_bytes: number,
  file_count: number,
): BackupHintEntry => ({
  path,
  plugin,
  kind,
  desc,
  default_selected,
  exists: true,
  selected,
  size_bytes,
  file_count,
});

export const generateBackupHints = (): BackupHintEntry[] => [
  demoHintEntry(
    'GsData.db',
    'GsCore',
    'user_data',
    '主数据库：UID 绑定、Cookie、订阅等',
    true,
    true,
    8_388_608,
    1,
  ),
  demoHintEntry(
    'GenshinUID/players',
    'GenshinUID',
    'user_data',
    '按 UID 存档的抽卡记录与面板数据',
    true,
    false,
    28_672,
    2,
  ),
  demoHintEntry('config', 'GsCore', 'config', '核心组件配置', true, true, 12_288, 3),
  demoHintEntry('ai_core', 'GsCore', 'config', 'AI 子系统配置', true, false, 48_000, 8),
  demoHintEntry(
    'GenshinUID/config.json',
    'GenshinUID',
    'config',
    '插件配置',
    true,
    false,
    4_096,
    1,
  ),
  demoHintEntry(
    'plugin-res',
    'GsCore',
    'regenerable',
    '可重新下载的演示素材',
    false,
    false,
    7_434_240,
    120,
  ),
  demoHintEntry(
    'GenshinUID/resource',
    'GenshinUID',
    'regenerable',
    '可用命令重新下载的素材',
    false,
    false,
    8_192,
    1,
  ),
];

export const generateRestorePreview = (): RestorePreview => ({
  manifest: {
    format: 'gscore-backup',
    format_version: 1,
    created_at: '2026-11-16T00:55:00+08:00',
    core_version: '0.12.1',
    platform: 'win32',
    file_id: 'NowFile-2026-11-16',
    roots: ['GsData.db', 'GenshinUID/players'],
    hints: [{ path: 'GenshinUID/players', plugin: 'GenshinUID', kind: 'user_data' }],
    file_count: 1234,
    total_bytes: 56_789,
  },
  warnings: [],
  total_files: 1234,
  total_bytes: 56_789,
  new_files: 890,
  conflict_count: 2,
  conflict_same_size: 1,
  conflicts: [
    { path: 'config.json', backup_size: 512, local_size: 512 },
    { path: 'GenshinUID/players/u_1.json', backup_size: 2048, local_size: 1500 },
  ],
  conflict_roots: [
    { root: 'config.json', count: 1 },
    { root: 'GenshinUID', count: 1 },
  ],
  rejected: [],
  rejected_count: 0,
  type_conflicts: [],
  type_conflict_count: 0,
  pending_db: false,
  free_bytes: 60 * 1024 * 1024 * 1024,
  enough_space: true,
  digest: 'demo-digest',
  can_restore: true,
});

export const generateRestoreResult = (): RestoreResult => ({
  written: 890,
  overwritten: 2,
  skipped: 0,
  pending_db: false,
  pre_restore_file: 'pre-restore-20261116-120000-2026-11-16.zip',
});

// ---- AI Kanban（AIKanbanPage） ----
export const generateKanbanBoard = () => {
  const makeCard = (column: string, display: string, kind: 'root' | 'subtask') => ({
    id: `${column}-${Math.random().toString(36).slice(2, 9)}`,
    root_task_id: 'demo-root-001',
    parent_task_id: kind === 'root' ? null : 'demo-root-001',
    ordinal: 0,
    display,
    goal: '完成该任务的预期输出',
    status: 'pending',
    kanban_column: column as 'target' | 'progress' | 'Done' | 'Blocked' | 'failed',
    agent_profile: kind === 'root' ? 'root_planner' : 'coder_agent',
    persona_name: '早柚',
    dependency_task_ids: [],
    not_before: null,
    respawn_count: 0,
    failure_reason: null,
    input_artifact_ids: [],
    output_artifact_id: null,
    workspace_path: '/data/kanban_workspace',
    subtask_count: 0,
    subtask_done_count: 0,
    created_at: new Date(Date.now() - 3600_000).toISOString(),
    updated_at: new Date(Date.now() - 600_000).toISOString(),
  });
  return {
    columns: {
      target: [makeCard('target', '整理本月看板演示任务', 'root')],
      progress: [
        makeCard('progress', '收集原神角色数据', 'subtask'),
        makeCard('progress', '写作 README.md', 'subtask'),
      ],
      Done: [makeCard('Done', '调试 MCP Server 连接', 'subtask')],
      Blocked: [],
      failed: [makeCard('failed', '尝试加载网络字体（被 GFW 拦截）', 'subtask')],
    },
    summary: { task_count: 5, subtask_count: 4, updated_at: new Date().toISOString() },
  };
};
export const generateKanbanTaskDetail = () => {
  const root = {
    id: 'demo-root-001',
    root_task_id: 'demo-root-001',
    parent_task_id: null,
    ordinal: 0,
    display: '整理本月看板演示任务',
    goal: '展示看板页结构',
    status: 'pending',
    kanban_column: 'target' as const,
    agent_profile: 'root_planner',
    persona_name: '早柚',
    dependency_task_ids: [],
    not_before: null,
    respawn_count: 0,
    failure_reason: null,
    input_artifact_ids: [],
    output_artifact_id: null,
    workspace_path: '/data/kanban_workspace',
    subtask_count: 4,
    subtask_done_count: 1,
    created_at: new Date(Date.now() - 3600_000).toISOString(),
    updated_at: new Date(Date.now() - 600_000).toISOString(),
  };
  return {
    task: root,
    root,
    subtasks: [
      {
        ...root,
        id: 'demo-sub-1',
        display: '收集原神角色数据',
        kanban_column: 'progress' as const,
        status: 'pending',
        subtask_count: 0,
        subtask_done_count: 0,
      },
      {
        ...root,
        id: 'demo-sub-2',
        display: '写作 README.md',
        kanban_column: 'progress' as const,
        status: 'pending',
        subtask_count: 0,
        subtask_done_count: 0,
      },
      {
        ...root,
        id: 'demo-sub-3',
        display: '调试 MCP Server 连接',
        kanban_column: 'Done' as const,
        status: 'done',
        subtask_count: 0,
        subtask_done_count: 0,
      },
      {
        ...root,
        id: 'demo-sub-4',
        display: '尝试加载网络字体',
        kanban_column: 'failed' as const,
        status: 'failed',
        failure_reason: 'GFW',
        subtask_count: 0,
        subtask_done_count: 0,
      },
    ],
    logs: [
      {
        event_type: 'run_start',
        content: 'task started',
        timestamp: new Date(Date.now() - 600_000).toISOString(),
      },
      {
        event_type: 'tool_call',
        content: 'websearch 关键字 原神',
        timestamp: new Date(Date.now() - 540_000).toISOString(),
      },
      {
        event_type: 'tool_return',
        content: 'ok',
        timestamp: new Date(Date.now() - 540_000).toISOString(),
      },
    ],
    artifacts: [
      {
        id: 'demo-art-1',
        kind: 'text',
        artifact_kind: 'markdown',
        summary: '原神角色名 + 元素 + 武器类型的小结',
        mime: 'text/markdown',
        size_bytes: 1_204,
        from_profile: 'researcher',
        created_at: new Date(Date.now() - 600_000).toISOString(),
      },
    ],
  };
};
export const generateKanbanArtifacts = () => ({
  items: [
    {
      id: 'demo-art-1',
      root_task_id: 'demo-root-001',
      task_id: 'demo-sub-1',
      parent_task_id: 'demo-root-001',
      from_profile: 'researcher',
      artifact_kind: 'markdown',
      mime: 'text/markdown',
      summary: '原神角色名 + 元素 + 武器类型的小结',
      size_bytes: 1_204,
      has_inline: true,
      has_payload_path: false,
      payload_path: null,
      created_at: new Date(Date.now() - 600_000).toISOString(),
      expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
    },
    {
      id: 'demo-art-2',
      root_task_id: 'demo-root-001',
      task_id: 'demo-sub-2',
      parent_task_id: 'demo-root-001',
      from_profile: 'writer',
      artifact_kind: 'markdown',
      mime: 'text/markdown',
      summary: 'README v2 初稿',
      size_bytes: 8_211,
      has_inline: true,
      has_payload_path: false,
      payload_path: null,
      created_at: new Date(Date.now() - 300_000).toISOString(),
      expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
    },
  ],
  count: 2,
});
export const generateKanbanCandidates = () => ({
  candidates: [
    {
      node_id: 'cap-researcher',
      display_name: '研究员',
      when_to_use: '需要做联网搜索或资料检索',
      match_keywords: ['搜索', '资料'],
      tool_names: ['websearch', 'fetch_url'],
      source: 'builtin',
    },
    {
      node_id: 'cap-writer',
      display_name: '写作者',
      when_to_use: '需要写长文、文档',
      match_keywords: ['写作', '文档'],
      tool_names: ['file_write', 'compose_text'],
      source: 'builtin',
    },
  ],
});
export const generateKanbanWorkspaceFiles = () => ({
  task_id: 'demo-root-001',
  files: [
    {
      path: 'input/characters.json',
      size_bytes: 1_204,
      mime: 'application/json',
      updated_at: new Date(Date.now() - 600_000).toISOString(),
    },
    {
      path: 'output/README.md',
      size_bytes: 8_211,
      mime: 'text/markdown',
      updated_at: new Date(Date.now() - 300_000).toISOString(),
    },
  ],
});

// ---- AI Config（AIConfigPage） ----
const DEMO_PROVIDERS = [
  {
    provider: 'anthropic',
    display_name: 'Anthropic',
    enabled: true,
    presets: ['claude-opus-4-8', 'claude-haiku-4-5'],
  },
  { provider: 'openai', display_name: 'OpenAI', enabled: true, presets: ['gpt-4o', 'gpt-4o-mini'] },
  {
    provider: 'gemini',
    display_name: 'Gemini',
    enabled: true,
    presets: ['gemini-2.5-pro', 'gemini-2.5-flash'],
  },
  {
    provider: 'vertex',
    display_name: 'Vertex AI',
    enabled: true,
    presets: ['gemini-2.5-pro', 'gemini-2.5-flash'],
  },
  {
    provider: 'local',
    display_name: '本机服务 (Ollama / vLLM / SGLang)',
    enabled: false,
    presets: [],
  },
];
export const generateProviderList = () => ({
  providers: DEMO_PROVIDERS,
  default_provider: 'anthropic',
});
export const generateTaskConfig = (task: string) => {
  const _all = DEMO_PROVIDERS.flatMap((p) =>
    p.presets.map((m) => ({ provider: p.provider, model_name: m })),
  );
  return {
    task_level: task,
    provider_config_name: `${task}-main`,
    provider: 'anthropic',
    model_name: task === 'high' ? 'claude-opus-4-8' : 'claude-haiku-4-5',
    fallback_provider_config_name: null,
    '2nd_provider_config_name': `${task}-backup`,
  };
};
export const generateProviderConfigsSummary = () => ({
  providers: DEMO_PROVIDERS.filter((p) => p.enabled),
  all_configs: [
    { name: 'high-main', provider: 'anthropic', model_name: 'claude-opus-4-8' },
    { name: 'high-backup', provider: 'openai', model_name: 'gpt-4o-mini' },
    { name: 'low-main', provider: 'anthropic', model_name: 'claude-haiku-4-5' },
    { name: 'low-backup', provider: 'gemini', model_name: 'gemini-2.5-flash' },
  ],
});
export const generateProviderConfigDetail = (provider: string) => ({
  provider,
  display_name: DEMO_PROVIDERS.find((p) => p.provider === provider)?.display_name ?? provider,
  config_options: {
    base_url: 'https://api.example.com/v1',
    api_key_secret: true,
    model_name: 'gpt-4o-mini',
    timeout_seconds: 30,
    max_retries: 2,
    proxy: '',
    custom_headers: '',
  },
  advanced_options: {
    stream_chunk_size: 64,
    response_cache: true,
    usage_stats_mode: 'auto',
  },
});
export const generateProviderOptions = () => ({
  providers: DEMO_PROVIDERS.map((p) => p.provider),
  presets_by_provider: Object.fromEntries(DEMO_PROVIDERS.map((p) => [p.provider, p.presets])),
  usage_stats_modes: ['auto', 'incremental', 'cumulative'],
});
export const generateEmbeddingProvider = () => ({
  provider: 'openai',
  available: ['openai', 'local', 'voyage'],
  current_config: { model_name: 'text-embedding-3-small', batch_size: 64 },
});
export const generateEmbeddingLocal = () => ({
  enabled: false,
  model_name: 'BAAI/bge-m3',
  device: 'cpu',
  max_seq_length: 512,
  cache_dir: '/data/embedding_cache',
});
export const generateEmbeddingOpenAI = () => ({
  enabled: true,
  base_url: 'https://api.openai.com/v1',
  api_key_set: true,
  model_name: 'text-embedding-3-small',
  batch_size: 64,
});
export const generateEmbeddingSummary = () => ({
  active: 'openai',
  available: ['openai', 'local'],
  issue_count: 0,
});
export const generateMCPToolsConfigList = () => ({
  items: [
    {
      item_key: 'web_search',
      display_name: 'Brave Search',
      enabled: true,
      tool_name: 'brave_search',
      details: { max_results: 5 },
    },
    { item_key: 'echo', display_name: 'Echo', enabled: false, tool_name: 'mcp_echo', details: {} },
  ],
});

// ---- Batch Push (BatchPushPage) ----
// 四维与后端 message_api 一致：
// - bots[].bot_id = WS 连接 key（仅用于 push_bot；**不可**当作 targets?bot_id=）
// - items / bot_self_ids 的 bot_id = 平台 id（onebot / telegram / …）
// - targets?bot_id= 只按平台过滤群/用户；选中 WS 连接不应清空目标列表
const DEMO_PUSH_BOTS = [
  {
    bot_id: 'ws-onebot-a',
    name: 'ws-onebot-a (OneBot)',
    ws_bot_id: 'ws-onebot-a',
    connected: true,
  },
  {
    bot_id: 'ws-telegram',
    name: 'ws-telegram (Telegram)',
    ws_bot_id: 'ws-telegram',
    connected: true,
  },
  { bot_id: 'ws-discord', name: 'ws-discord (Discord)', ws_bot_id: 'ws-discord', connected: false },
];
/** 演示：onebot 平台挂 3 个不同 bot_self_id，精准推送时必须选中其一 */
const DEMO_PUSH_BOT_SELF_IDS = [
  { id: '10001:onebot', bot_id: 'onebot', bot_self_id: '10001', label: '10001 (onebot)' },
  { id: '10002:onebot', bot_id: 'onebot', bot_self_id: '10002', label: '10002 (onebot)' },
  { id: '10003:onebot', bot_id: 'onebot', bot_self_id: '10003', label: '10003 (onebot)' },
  { id: 'tg-bot:telegram', bot_id: 'telegram', bot_self_id: 'tg-bot', label: 'tg-bot (telegram)' },
  { id: 'dc-bot:discord', bot_id: 'discord', bot_self_id: 'dc-bot', label: 'dc-bot (discord)' },
];
const DEMO_PUSH_PLATFORMS = ['onebot', 'telegram', 'discord'];

/**
 * 模拟一个数据集：每个平台下挂若干群/用户，用于演示分页 + 筛选。
 * 体量刻意做大（每平台 60 群 + 80 用户），便于看到分页/筛选效果。
 */
const DEMO_PUSH_RAW_GROUPS: { bot_id: string; group_id: string }[] = DEMO_PUSH_PLATFORMS.flatMap(
  (platform) =>
    Array.from({ length: 60 }, (_, i) => ({
      bot_id: platform,
      group_id: `${platform}-g${i + 1}`,
    })),
);
const DEMO_PUSH_RAW_USERS: { bot_id: string; user_id: string }[] = DEMO_PUSH_PLATFORMS.flatMap(
  (platform) =>
    Array.from({ length: 80 }, (_, i) => ({
      bot_id: platform,
      user_id: `${platform}-u${i + 1}`,
    })),
);

export const generateBatchPushTargets = (params?: URLSearchParams) => {
  const bot_id = params?.get('bot_id') || undefined;
  const bot_self_id = params?.get('bot_self_id') || undefined;
  const kind = params?.get('kind') || 'all';
  const q = (params?.get('q') || '').toLowerCase();
  const limit = Math.max(1, Math.min(1000, parseInt(params?.get('limit') || '50', 10)));
  const offset = Math.max(0, parseInt(params?.get('offset') || '0', 10));

  const matchesQ = (label: string, value: string, name?: string) =>
    !q ||
    label.toLowerCase().includes(q) ||
    value.toLowerCase().includes(q) ||
    (name || '').toLowerCase().includes(q);

  const allGroupLabel = '全部群 (ALLGROUP)';
  const allUserLabel = '全部用户 (ALLUSER)';

  const macros: {
    kind: 'macro';
    bot_id: '';
    bot_self_id: '';
    label: string;
    value: 'ALLGROUP' | 'ALLUSER';
  }[] = [];
  if (!bot_id && offset === 0) {
    if ((kind === 'all' || kind === 'group') && matchesQ(allGroupLabel, 'ALLGROUP')) {
      macros.push({
        kind: 'macro',
        bot_id: '',
        bot_self_id: '',
        label: allGroupLabel,
        value: 'ALLGROUP',
      });
    }
    if ((kind === 'all' || kind === 'user') && matchesQ(allUserLabel, 'ALLUSER')) {
      macros.push({
        kind: 'macro',
        bot_id: '',
        bot_self_id: '',
        label: allUserLabel,
        value: 'ALLUSER',
      });
    }
  }

  const buildGroupItems = () =>
    DEMO_PUSH_RAW_GROUPS.filter((g) => !bot_id || g.bot_id === bot_id)
      .map((g) => {
        const label = `${g.bot_id} · ${g.group_id}`;
        const value = `g:${g.group_id}|${g.bot_id}`;
        return {
          kind: 'group' as const,
          bot_id: g.bot_id,
          bot_self_id: '',
          label,
          value,
          name: `演示群 ${g.group_id}`,
          avatar_url: demoPlaceholderImage(`push-group-${g.group_id}`, '群'),
        };
      })
      .filter((it) => matchesQ(it.label, it.value, it.name))
      .sort((a, b) =>
        a.bot_id === b.bot_id ? a.value.localeCompare(b.value) : a.bot_id.localeCompare(b.bot_id),
      );

  const buildUserItems = () =>
    DEMO_PUSH_RAW_USERS.filter((u) => !bot_id || u.bot_id === bot_id)
      .map((u) => {
        const label = `${u.bot_id} · ${u.user_id}`;
        const value = `u:${u.user_id}|${u.bot_id}`;
        return {
          kind: 'user' as const,
          bot_id: u.bot_id,
          bot_self_id: '',
          label,
          value,
          name: `演示用户 ${u.user_id}`,
          avatar_url: demoPlaceholderImage(`push-user-${u.user_id}`),
        };
      })
      .filter((it) => matchesQ(it.label, it.value, it.name))
      .sort((a, b) =>
        a.bot_id === b.bot_id ? a.value.localeCompare(b.value) : a.bot_id.localeCompare(b.bot_id),
      );

  const groupItems = kind === 'user' ? [] : buildGroupItems();
  const userItems = kind === 'group' ? [] : buildUserItems();

  const all = [...macros, ...groupItems, ...userItems];
  const total = all.length;
  const items = all.slice(offset, offset + limit);
  const has_more = offset + limit < total;

  // bot_self_ids 始终返回全集（仅显式 bot_self_id 时收窄），与后端一致
  let bot_self_ids = DEMO_PUSH_BOT_SELF_IDS;
  if (bot_self_id) bot_self_ids = bot_self_ids.filter((x) => x.bot_self_id === bot_self_id);

  return {
    bots: DEMO_PUSH_BOTS,
    bot_self_ids,
    items,
    total,
    limit,
    offset,
    has_more,
  };
};

// ---- Knowledge 备份 ----
export const generateKnowledgeBackupExport = () => 'documents';
export const generateMemeExportName = () => `memes-${new Date().toISOString().split('T')[0]}.meme`;

export const generateOutputsIndexStatus = () => {
  const allCount = generateKanbanArtifacts().items.length;
  return {
    ready: true,
    indexing: false,
    failed: false,
    indexed_artifacts: allCount,
    indexed_tool_outputs: 0,
    total_artifacts: allCount,
    total_tool_outputs: 0,
  };
};

// ---- AI Artifacts 全局列表（按 root_task_id / task_id / 摘要 / 类型 / 生成时间分页）----
export const generateAllArtifacts = (params: URLSearchParams) => {
  const rootTaskId = params.get('root_task_id') ?? '';
  const taskId = params.get('task_id') ?? '';
  const fromProfile = params.get('from_profile') ?? '';
  const artifactKind = params.get('artifact_kind') ?? '';
  const keyword = (params.get('keyword') ?? '').trim().toLowerCase();
  const createdFrom = (params.get('created_from') ?? '').trim();
  const createdTo = (params.get('created_to') ?? '').trim();
  const includeExpired = params.get('include_expired') === 'true';
  const limitRaw = Number.parseInt(params.get('limit') ?? '500', 10);
  const offsetRaw = Number.parseInt(params.get('offset') ?? '0', 10);
  const limit = Number.isFinite(limitRaw) ? Math.min(2000, Math.max(1, limitRaw)) : 500;
  const offset = Number.isFinite(offsetRaw) ? Math.max(0, offsetRaw) : 0;
  const now = Date.now();
  let items = [...generateKanbanArtifacts().items];
  if (taskId) items = items.filter((item) => item.task_id === taskId);
  else if (rootTaskId) items = items.filter((item) => item.root_task_id === rootTaskId);
  if (fromProfile) items = items.filter((item) => item.from_profile === fromProfile);
  if (artifactKind) items = items.filter((item) => item.artifact_kind === artifactKind);
  if (keyword) {
    items = items.filter((item) =>
      `${item.summary} ${item.id} ${item.root_task_id} ${item.task_id} ${item.from_profile}`
        .toLowerCase()
        .includes(keyword),
    );
  }
  if (createdFrom) {
    items = items.filter(
      (item) => (item.created_at ?? '').slice(0, 10) >= createdFrom.slice(0, 10),
    );
  }
  if (createdTo) {
    items = items.filter((item) => (item.created_at ?? '').slice(0, 10) <= createdTo.slice(0, 10));
  }
  if (!includeExpired) {
    items = items.filter((item) => {
      if (!item.expires_at) return true;
      const expiresAt = Date.parse(item.expires_at);
      return Number.isNaN(expiresAt) || expiresAt >= now;
    });
  }
  items.sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
  const total = items.length;
  const page = items.slice(offset, offset + limit);
  return {
    items: page,
    count: page.length,
    total,
    limit,
    offset,
    has_more: offset + page.length < total,
    search_engine: params.get('search_body') === 'true' && keyword ? 'fts' : 'sql',
    index_status: generateOutputsIndexStatus(),
  };
};

// ---- AI Artifacts From 与类型去重列表（筛选下拉补全）----
export const generateArtifactFromProfiles = (params: URLSearchParams) => {
  const includeExpired = params.get('include_expired') === 'true';
  const now = Date.now();
  const counts = new Map<string, number>();
  const kinds = new Set<string>();
  for (const item of generateKanbanArtifacts().items) {
    if (!includeExpired && item.expires_at) {
      const expiresAt = Date.parse(item.expires_at);
      if (!Number.isNaN(expiresAt) && expiresAt < now) continue;
    }
    counts.set(item.from_profile, (counts.get(item.from_profile) ?? 0) + 1);
    if (item.artifact_kind) kinds.add(item.artifact_kind);
  }
  const items = [...counts.entries()]
    .sort(([aName, aCount], [bName, bCount]) =>
      aCount === bCount ? aName.localeCompare(bName) : bCount - aCount,
    )
    .map(([from_profile, count]) => ({ from_profile, count }));
  return { items, count: items.length, artifact_kinds: [...kinds] };
};

// ---- 自主行动 feed（/ai-artifacts「自主行动」页签）----
const AUTONOMY_DRIVE_KINDS = ['care_user', 'group_topic', 'self_explore', 'rest'];
const AUTONOMY_DELIVERY_MODES = ['immediate_push', 'staged_merge', 'silent_only'];
const AUTONOMY_SUMMARIES = [
  '发现群友连续三天问同一件事，整理成一篇小贴士发回群里。',
  '翻查旧聊天记录，发现上次答错了一个数值，这次主动更正。',
  '群里安静了一阵，用一句话提醒把话题重新拉起来。',
  '把上周攒的资料整理成清单，暂存到工具落盘。',
  '检查了插件更新情况，把两个有新版的插件写进了待办。',
  '统计本周提及次数，发现「早柚」被叫到的频率明显变高。',
];

/** 造一条自主行动记录，字段对齐后端 AutonomyActivity（少字段会让详情弹窗炸掉）。 */
const makeAutonomyActivity = (index: number) => {
  const persona = DEMO_PERSONAS[index % DEMO_PERSONAS.length];
  const steps = [
    {
      step_index: 1,
      tool_name: 'chat_history',
      args_summary: 'limit=50',
      output_text: '读取最近 50 条群聊记录',
      is_error: false,
      resource_ids: [],
      duration_ms: 320,
    },
    {
      step_index: 2,
      tool_name: 'web_search',
      args_summary: 'q=最近讨论的问题',
      output_text: '检索到 3 条相关资料',
      is_error: false,
      resource_ids: [],
      duration_ms: 860,
    },
    {
      step_index: 3,
      tool_name: 'file_write',
      args_summary: 'path=整理清单.md',
      output_text: '已写入工具落盘',
      is_error: false,
      resource_ids: ['to_demo'],
      duration_ms: 140,
    },
  ];
  return {
    id: 1000 + index,
    persona_name: persona.name,
    bot_id: 'sayu_bot',
    bot_self_id: 'tg-sayu',
    drive_kind: AUTONOMY_DRIVE_KINDS[index % AUTONOMY_DRIVE_KINDS.length],
    target_user_id: index % 2 === 0 ? '114514' : '',
    target_session_key: 'demo:group:114514',
    plugins_used: ['SayuStock'],
    steps,
    fact_pack: {
      verified_tools: ['chat_history', 'web_search'],
      factual_observations: ['群内最近 3 天重复询问了同一个数值问题'],
      generated_resources: ['工具落盘/整理清单.md'],
      has_substantive_outcome: index % 3 !== 0,
    },
    summary: AUTONOMY_SUMMARIES[index % AUTONOMY_SUMMARIES.length],
    open_trails: ['口径需要人工确认'],
    delivery_mode: AUTONOMY_DELIVERY_MODES[index % AUTONOMY_DELIVERY_MODES.length],
    step_count: steps.length,
    duration_ms: 1320 + index * 130,
    session_id: `demo-autonomy-${index}`,
    created_at: Math.floor(Date.now() / 1000) - index * 1800,
  };
};

export const generateAutonomyFeed = (params: URLSearchParams) => {
  const personaName = params.get('persona_name') ?? '';
  const limitRaw = Number.parseInt(params.get('limit') ?? '20', 10);
  const offsetRaw = Number.parseInt(params.get('offset') ?? '0', 10);
  const limit = Number.isFinite(limitRaw) ? Math.min(100, Math.max(1, limitRaw)) : 20;
  const offset = Number.isFinite(offsetRaw) ? Math.max(0, offsetRaw) : 0;
  const all = Array.from({ length: 26 }, (_, i) => makeAutonomyActivity(i));
  const filtered = personaName ? all.filter((row) => row.persona_name === personaName) : all;
  return {
    items: filtered.slice(offset, offset + limit),
    total: filtered.length,
    latest: filtered.slice(0, 6),
    personas: DEMO_PERSONAS.map((p) => p.name),
  };
};

// ---- Framework Config（/framework-config 渐进式配置演示数据）----
const DEMO_FRAMEWORK_CONFIG_STORE: Record<
  string,
  {
    id: string;
    name: string;
    full_name: string;
    config: Record<
      string,
      {
        type: string;
        title: string;
        desc: string;
        value: unknown;
        options?: string[];
        secret?: boolean;
      }
    >;
  }
> = {
  GsCore: {
    id: 'GsCore',
    name: '核心配置',
    full_name: 'GsCore',
    config: {
      StartVENV: {
        type: 'GsStr',
        title: 'Python 运行环境',
        desc: '启动与重启 GsCore 时使用的包管理器环境',
        value: 'uv',
        options: ['auto', 'uv', 'poetry', 'pdm', 'python'],
      },
      is_use_custom_restart_command: {
        type: 'GsBool',
        title: '使用自定义重启命令',
        desc: '开启后重启操作将执行下方指定的系统指令',
        value: false,
      },
      restart_command: {
        type: 'GsStr',
        title: '自定义重启指令',
        desc: '完整 shell 启动命令',
        value: 'uv run core',
      },
      AutoUpdateCore: {
        type: 'GsBool',
        title: '每日自动更新核心',
        desc: '定时拉取 GsCore 主分支更新',
        value: true,
      },
      AutoUpdateCoreTime: {
        type: 'GsList',
        title: '核心更新时间',
        desc: '格式 [时, 分]',
        value: [3, 40],
      },
      AutoUpdatePlugins: {
        type: 'GsBool',
        title: '每日自动更新插件',
        desc: '定时拉取已安装插件仓库更新',
        value: true,
      },
      AutoUpdatePluginsTime: {
        type: 'GsList',
        title: '插件更新时间',
        desc: '格式 [时, 分]',
        value: [4, 10],
      },
      AutoRestartCore: {
        type: 'GsBool',
        title: '定时自动重启核心',
        desc: '低峰期自动重启释放内存资源',
        value: false,
      },
      AutoRestartCoreTime: {
        type: 'GsList',
        title: '核心重启时间',
        desc: '格式 [时, 分]',
        value: [4, 40],
      },
      AutoUpdateNotify: {
        type: 'GsBool',
        title: '自动更新结果推送给主人',
        desc: '自动更新完成后向超级管理员发送变更摘要',
        value: true,
      },
      AutoReloadPlugins: {
        type: 'GsBool',
        title: '监听插件文件热重载',
        desc: '插件代码变动后自动热重载模块',
        value: true,
      },
      AutoInstallDep: {
        type: 'GsBool',
        title: '新插件自动安装依赖',
        desc: '安装插件后自动补齐缺失的 Python 依赖',
        value: true,
      },
      AutoUpdateDep: {
        type: 'GsBool',
        title: '更新时同步升级依赖',
        desc: '更新核心或插件时同步检查依赖版本',
        value: false,
      },
      GitMirror: {
        type: 'GsStr',
        title: 'Git 镜像加速前缀',
        desc: '插件商城拉取 GitHub 仓库时使用的镜像地址前缀，留空表示直连 GitHub',
        value: '',
        options: [
          '',
          'https://gitcode.com/gscore-mirror/',
          'https://cnb.cool/gscore-mirror/',
          'https://ghproxy.mihomo.me/',
          'ssh://',
        ],
      },
    },
  },
  GsCore日志配置: {
    id: 'GsCore日志配置',
    name: '日志配置',
    full_name: 'GsCore日志配置',
    config: {
      Level: {
        type: 'GsStr',
        title: '控制台日志等级',
        desc: '低于该等级的调试信息将不在终端输出',
        value: 'INFO',
        options: ['TRACE', 'DEBUG', 'INFO', 'SUCCESS', 'WARNING', 'ERROR'],
      },
      RetentionDays: {
        type: 'GsInt',
        title: '日志文件保留天数',
        desc: '超过天数的历史日志自动归档清理',
        value: 14,
      },
    },
  },
  GsCore数据库配置: {
    id: 'GsCore数据库配置',
    name: '数据库配置',
    full_name: 'GsCore数据库配置',
    config: {
      db_type: {
        type: 'GsStr',
        title: '存储引擎类型',
        desc: '单机部署推荐 SQLite，集群高并发可选 PostgreSQL / MySql',
        value: 'SQLite',
        options: ['SQLite', 'MySql', 'PostgreSQL', '自定义'],
      },
      db_driver: {
        type: 'GsStr',
        title: 'MySQL 异步驱动',
        desc: '选择 SQLAlchemy MySQL 异步连接驱动',
        value: 'aiomysql',
        options: ['aiomysql', 'asyncmy'],
      },
      db_host: {
        type: 'GsStr',
        title: '主机地址',
        desc: '数据库服务器 IP 或域名',
        value: '127.0.0.1',
      },
      db_port: {
        type: 'GsStr',
        title: '端口',
        desc: 'MySQL 默认 3306，PostgreSQL 默认 5432',
        value: '3306',
      },
      db_name: { type: 'GsStr', title: '数据库名', desc: '目标库名称', value: 'GsData' },
      db_user: { type: 'GsStr', title: '用户名', desc: '数据库登录账号', value: 'root' },
      db_password: {
        type: 'GsStr',
        title: '密码',
        desc: '数据库登录密钥',
        value: '',
        secret: true,
      },
      db_custom_url: {
        type: 'GsStr',
        title: '自定义连接串',
        desc: '完整 SQLAlchemy Async DSN',
        value: '',
      },
      db_pool_size: { type: 'GsInt', title: '连接池常驻大小', desc: '并发连接上限', value: 5 },
      db_pool_recycle: {
        type: 'GsInt',
        title: '连接回收周期（秒）',
        desc: '防止长连接被服务端断开',
        value: 3600,
      },
      db_echo: {
        type: 'GsBool',
        title: '输出 SQL 调试语句',
        desc: '开启后打印所有 SQL 查询日志',
        value: false,
      },
      sqlite_cache_size: {
        type: 'GsInt',
        title: 'SQLite 页缓存大小',
        desc: '负值代表 KiB（如 -64000 约 64MB）',
        value: -64000,
      },
      sqlite_synchronous: {
        type: 'GsStr',
        title: 'SQLite 落盘同步级别',
        desc: 'WAL 模式下推荐 NORMAL 兼顾性能与安全',
        value: 'NORMAL',
        options: ['NORMAL', 'FULL', 'OFF'],
      },
    },
  },
  GsCore图片上传: {
    id: 'GsCore图片上传',
    name: '图片上传配置',
    full_name: 'GsCore图片上传',
    config: {
      EnablePicSrv: {
        type: 'GsBool',
        title: '启用图片外链托管服务',
        desc: '为官方机器人或需要公网 URL 的适配器提供图床转换',
        value: true,
      },
      PicUploader: {
        type: 'GsStr',
        title: '图床托管后端',
        desc: '选择外链上传目标服务',
        value: 's3',
        options: ['smms', 's3', 'local', 'custom'],
      },
      AutoDelete: {
        type: 'GsBool',
        title: '发送后自动销毁远端临时图片',
        desc: '节省对象存储容量并保护隐私',
        value: false,
      },
      smms_token: {
        type: 'GsStr',
        title: 'SM.MS Token',
        desc: 'SM.MS API 密钥',
        value: '',
        secret: true,
      },
      s3_endpoint: {
        type: 'GsStr',
        title: 'S3 Endpoint',
        desc: '兼容 S3 / Cloudflare R2 / 阿里云 OSS',
        value: 'https://r2.example.cloudflarestorage.com',
      },
      s3_bucket: { type: 'GsStr', title: 'Bucket 桶名', desc: '存储桶名称', value: 'gscore-media' },
      s3_region: {
        type: 'GsStr',
        title: 'Region 区域',
        desc: '如 auto 或 ap-east-1',
        value: 'auto',
      },
      s3_access_key: {
        type: 'GsStr',
        title: 'Access Key',
        desc: '访问密钥 ID',
        value: 'AKIA_DEMO_KEY',
        secret: true,
      },
      s3_secret_key: {
        type: 'GsStr',
        title: 'Secret Key',
        desc: '私有访问密钥',
        value: 'DEMO_SECRET_KEY',
        secret: true,
      },
      PicSrv: {
        type: 'GsStr',
        title: '本地图床公网访问地址',
        desc: 'Core 内置静态图片服务映射地址',
        value: 'http://127.0.0.1:8765',
      },
      EnableCleanPicSrv: {
        type: 'GsBool',
        title: '定时清理本地图床缓存',
        desc: '自动清理过期图片文件',
        value: true,
      },
      ScheduledCleanPicSrv: {
        type: 'GsStr',
        title: '缓存过期秒数',
        desc: '默认 180 秒',
        value: '180',
      },
      custom_url: {
        type: 'GsStr',
        title: '自定义图床上传接口',
        desc: 'HTTP POST 上传地址',
        value: '',
      },
      custom_header: {
        type: 'GsStr',
        title: '自定义请求头',
        desc: 'JSON 格式鉴权头',
        value: '',
        secret: true,
      },
    },
  },
  发送图片: {
    id: '发送图片',
    name: '发送图片',
    full_name: '发送图片',
    config: Object.fromEntries(
      [
        ['onebot', 'OneBot v11', 'base64'],
        ['onebot_v12', 'OneBot v12', 'base64'],
        ['qqgroup', 'QQ 官方群聊', 'link_remote'],
        ['qqguild', 'QQ 频道', 'link_remote'],
        ['telegram', 'Telegram', 'base64'],
        ['discord', 'Discord', 'base64'],
        ['kook', 'KOOK', 'base64'],
        ['feishu', '飞书 Feishu', 'base64'],
        ['red', 'Red 协议', 'link_local'],
        ['dodo', 'DoDo', 'base64'],
        ['villa', '米游社大别野', 'link_remote'],
        ['console', 'Web 控制台', 'base64'],
      ].map(([key, title, mode]) => [
        key,
        {
          type: 'GsStr',
          title,
          desc: `${title} 适配器图片传输方式`,
          value: mode,
          options: ['base64', 'link_local', 'link_remote', 'link'],
        },
      ]),
    ),
  },
  杂项配置: {
    id: '杂项配置',
    name: '杂项配置',
    full_name: '杂项配置',
    config: {
      AtSenderPos: {
        type: 'GsStr',
        title: '回复消息 @发送者位置',
        desc: '控制机器人回复时提及用户的位置',
        value: '消息最前',
        options: ['消息最前', '消息最后'],
      },
      HelpMode: {
        type: 'GsStr',
        title: '全局帮助卡片配色',
        desc: '内置帮助面板渲染亮色或暗色风格',
        value: 'dark',
        options: ['light', 'dark'],
      },
      EnableForwardMessage: {
        type: 'GsStr',
        title: '合并转发消息策略',
        desc: '长列表响应时是否启用合并转发或按条数阈值触发',
        value: '允许',
        options: [
          '允许',
          '禁止(不发送任何消息)',
          '合并为一条消息',
          '全部拆成单独消息',
          '2',
          '3',
          '4',
          '5',
        ],
      },
      SameUserEventCD: {
        type: 'GsInt',
        title: '单用户指令触发冷却（秒）',
        desc: '0 表示不限制，防止高频刷屏',
        value: 2,
      },
      CommandSemaphore: {
        type: 'GsInt',
        title: '全局指令并发上限',
        desc: '同时执行的指令协程信号量上限',
        value: 25,
      },
      BlackList: {
        type: 'GsListStr',
        title: '全局封禁用户 / 群号黑名单',
        desc: '黑名单内的会话将被框架静默忽略',
        value: [],
      },
      ShieldQQBot: {
        type: 'GsListStr',
        title: '屏蔽其他 QQ 机器人账号列表',
        desc: '自动忽略指定 QQ Bot ID 发送的消息避免互刷',
        value: [],
      },
    },
  },
  GsCore消息缓存: {
    id: 'GsCore消息缓存',
    name: '消息缓存',
    full_name: 'GsCore消息缓存',
    config: {
      CacheHours: {
        type: 'GsInt',
        title: '会话消息落盘缓存时长（小时）',
        desc: '0 表示关闭历史消息缓存；开启后按设定小时数保留消息供撤回/上下文查询',
        value: 0,
      },
    },
  },
  按钮和MD配置: {
    id: '按钮和MD配置',
    name: '按钮和MD配置',
    full_name: '按钮和MD配置',
    config: {
      SendMDPlatform: {
        type: 'GsListStr',
        title: '启用原生 Markdown 平台',
        desc: '勾选支持并允许发送 Markdown 的适配器',
        value: ['qqgroup', 'villa', 'discord'],
        options: [
          'qqgroup',
          'qqguild',
          'villa',
          'kook',
          'dodo',
          'discord',
          'telegram',
          'feishu',
          'console',
        ],
      },
      SendButtonsPlatform: {
        type: 'GsListStr',
        title: '启用交互按钮面板平台',
        desc: '勾选发送可点击内联按钮的适配器',
        value: ['qqgroup', 'qqguild', 'discord', 'telegram', 'console'],
        options: [
          'qqgroup',
          'qqguild',
          'villa',
          'kook',
          'dodo',
          'discord',
          'telegram',
          'feishu',
          'console',
        ],
      },
      SendTemplatePlatform: {
        type: 'GsListStr',
        title: '启用审核模板 Markdown 平台',
        desc: '使用平台备案模板 ID 发送富文本',
        value: ['qqgroup'],
        options: ['qqgroup', 'qqguild'],
      },
      ButtonRow: {
        type: 'GsInt',
        title: '每行默认排列按钮数',
        desc: '未指定排布时的默认单行按钮个数',
        value: 2,
        options: ['1', '2', '3', '4', '5'],
      },
      TryTemplateForQQ: {
        type: 'GsBool',
        title: 'QQ 平台优先尝试匹配模板库',
        desc: '自动将自由 Markdown 匹配至本地已备案模板',
        value: true,
      },
      ForceSendMD: {
        type: 'GsBool',
        title: '强制所有响应转为 Markdown',
        desc: '仅调试使用，未获权限的机器人开启会导致发送失败',
        value: false,
      },
      UseCRLFReplaceLFForMD: {
        type: 'GsBool',
        title: '使用 CRLF 替换 LF 换行符',
        desc: '兼容部分客户端对单 LF 不换行的渲染差异',
        value: true,
      },
      SplitMDAndButtons: {
        type: 'GsBool',
        title: '拆分图文与按钮为两条独立消息',
        desc: '当平台不支持单条消息混排图片与按钮时启用',
        value: false,
      },
    },
  },
  GsCore状态配置: {
    id: 'GsCore状态配置',
    name: '状态配置',
    full_name: 'GsCore状态配置',
    config: {
      CustomName: {
        type: 'GsStr',
        title: '自定义名称',
        desc: '状态面板顶部展示的机器人昵称',
        value: '早柚 GsCore',
      },
      CustomNameAlias: {
        type: 'GsListStr',
        title: '机器人名称别名',
        desc: '状态查询或触发识别的额外昵称列表',
        value: ['早柚', 'gscore'],
      },
      CustomSubtitle: {
        type: 'GsStr',
        title: '自定义副标题',
        desc: '状态卡片副标题签名',
        value: 'High-Performance Bot Core',
      },
      CustomTheme: {
        type: 'GsStr',
        title: '主题强调色',
        desc: '状态面板卡片主色调（支持十六进制色值）',
        value: '#5E4FA9',
        options: ['#5E4FA9', '#38A1F3', '#FFC107', '#4CAF50', '#F44336'],
      },
      StatusCacheTTL: {
        type: 'GsInt',
        title: '状态卡片缓存时长（秒）',
        desc: '短时间内重复查询状态图时复用渲染结果，0 为每次实时生成',
        value: 60,
      },
      CustomBg: {
        type: 'GsBool',
        title: '是否开启自定义背景',
        desc: '开启后可上传专属状态卡片背景图覆盖默认壁纸',
        value: false,
      },
      CustomBgPath: {
        type: 'GsImage',
        title: '自定义背景图片',
        desc: '上传状态面板背景图片素材',
        value: '',
      },
      CustomIcon: {
        type: 'GsBool',
        title: '是否开启自定义头像',
        desc: '开启后可上传专属状态面板头像替换默认图标',
        value: false,
      },
      CustomIconPath: {
        type: 'GsImage',
        title: '自定义头像图片',
        desc: '上传状态面板方形头像图片',
        value: '',
      },
    },
  },
  验证配置: {
    id: '验证配置',
    name: '验证配置',
    full_name: '验证配置',
    config: {
      _pass_API: {
        type: 'GsStr',
        title: '外部验证码识别 API',
        desc: '配置自建验证网关地址以处理风控校验',
        value: '',
        secret: true,
      },
      CaptchaPass: {
        type: 'GsBool',
        title: '启用旧版图形验证透传',
        desc: '已弃用选项，不建议在新环境中开启',
        value: false,
      },
      MysPass: {
        type: 'GsBool',
        title: '启用旧版米游社验证透传',
        desc: '已弃用选项，可能触发上游接口风控',
        value: false,
      },
    },
  },
  'GsCore AI MCP Server配置': {
    id: 'GsCore AI MCP Server配置',
    name: ' AI MCP Server配置',
    full_name: 'GsCore AI MCP Server配置',
    config: {
      enable_mcp_server: {
        type: 'GsBool',
        title: '是否启用MCP Server',
        desc: '将框架全部 @ai_tools 对外暴露为 MCP Server；启用后外部客户端可通过 http(/api/mcp) 或 stdio 调用',
        value: true,
      },
      mcp_server_transport: {
        type: 'GsStr',
        title: 'MCP Server传输协议',
        desc: 'http=挂载到主服务（默认端口 8765）的 mcp_server_path（Streamable HTTP）；stdio=标准输入输出。旧值 sse 视为 http',
        value: 'http',
        options: ['http', 'stdio', 'sse'],
      },
      mcp_server_path: {
        type: 'GsStr',
        title: 'MCP Server HTTP 路径',
        desc: 'http 模式下挂载到主 FastAPI 的路径，与主服务 API 同端口不同 endpoint。默认 /api/mcp',
        value: '/api/mcp',
        options: ['/api/mcp', '/mcp'],
      },
      mcp_server_api_key: {
        type: 'GsStr',
        title: 'MCP Server 静态服务钥（可选）',
        desc: '可选静态 Bearer。key 与插件校验器均空时为开放模式。客户端: Authorization: Bearer <token>',
        value: '',
        secret: true,
      },
    },
  },
};

const DEMO_SYSTEM_CORE_CONFIG: Record<string, unknown> = {
  HOST: '0.0.0.0',
  PORT: '8765',
  ENABLE_HTTP: true,
  WS_TOKEN: 'demo-ws-token-9f8e7d6c',
  REGISTER_CODE: 'GSCORE-DEMO-2026',
  LANGUAGE: 'zh-cn',
  TRUSTED_IPS: ['127.0.0.1', '::1'],
  web_max_sessions: 3,
  web_cors_origins: ['http://localhost:8080'],
  masters: ['10001'],
  superusers: ['10002', '10003'],
  command_start: ['/', '#'],
  framework_aliases: ['GsCore', 'gsuid_core'],
  enable_empty_start: true,
  misfire_grace_time: 60,
  default_bg: '',
  log: {
    level: 'INFO',
    output: ['stdout', 'file'],
    module: true,
  },
};

export const generateSystemCoreConfig = () => structuredClone(DEMO_SYSTEM_CORE_CONFIG);

const DEMO_MCP_SERVER_BOOT_SNAPSHOT = {
  enabled: true,
  transport: 'http',
  path: '/api/mcp',
  apiKey: '',
};

export const generateDemoMcpServerStatus = () => {
  const cfg = DEMO_FRAMEWORK_CONFIG_STORE['GsCore AI MCP Server配置']?.config;
  const configuredEnabled = Boolean(cfg?.enable_mcp_server?.value ?? true);
  const rawTransport = String(cfg?.mcp_server_transport?.value ?? 'http');
  const configuredTransport = rawTransport === 'stdio' ? 'stdio' : 'http';
  const configuredPath = String(cfg?.mcp_server_path?.value ?? '/api/mcp').trim() || '/api/mcp';
  const configuredApiKey = String(cfg?.mcp_server_api_key?.value ?? '');
  const port = Number.parseInt(String(DEMO_SYSTEM_CORE_CONFIG.PORT ?? '8765'), 10) || 8765;
  const running = DEMO_MCP_SERVER_BOOT_SNAPSHOT.enabled;
  const activeKey = running ? DEMO_MCP_SERVER_BOOT_SNAPSHOT.apiKey : configuredApiKey;
  const restartRequired =
    configuredEnabled !== running ||
    (running &&
      (configuredTransport !== DEMO_MCP_SERVER_BOOT_SNAPSHOT.transport ||
        (DEMO_MCP_SERVER_BOOT_SNAPSHOT.transport === 'http' &&
          (configuredPath !== DEMO_MCP_SERVER_BOOT_SNAPSHOT.path ||
            configuredApiKey !== DEMO_MCP_SERVER_BOOT_SNAPSHOT.apiKey))));

  return {
    ai_enabled: true,
    configured_enabled: configuredEnabled,
    running,
    http_mounted: running && DEMO_MCP_SERVER_BOOT_SNAPSHOT.transport === 'http',
    transport: running ? DEMO_MCP_SERVER_BOOT_SNAPSHOT.transport : configuredTransport,
    configured_transport: configuredTransport,
    port,
    path: running ? DEMO_MCP_SERVER_BOOT_SNAPSHOT.path : configuredPath,
    configured_path: configuredPath,
    auth_mode: activeKey ? ('api_key' as const) : ('open' as const),
    has_static_api_key: Boolean(activeKey),
    plugin_verifier_count: 0,
    exported_tool_count: running ? 36 : 0,
    restart_required: restartRequired,
  };
};

export const generateSystemCoreConfigOptions = () => ({
  LANGUAGE: {
    type: 'strictselect',
    options: ['zh-cn', 'en'],
    labels: {
      'zh-cn': '简体中文 (zh-cn)',
      en: 'English (en)',
    },
  },
  log_level: {
    type: 'strictselect',
    options: ['DEBUG', 'INFO', 'WARNING', 'ERROR', 'CRITICAL'],
  },
  log_output: {
    type: 'multiselect',
    options: ['stdout', 'file'],
  },
});

export const applySystemCoreConfigSave = (body: unknown) => {
  if (body && typeof body === 'object') {
    Object.assign(DEMO_SYSTEM_CORE_CONFIG, structuredClone(body as Record<string, unknown>));
  }
  return { updated: true };
};

export const generateCoreFrameworkConfigList = (prefix: string) => {
  if (prefix !== 'GsCore') return [];
  return Object.values(DEMO_FRAMEWORK_CONFIG_STORE).map(({ id, name, full_name }) => ({
    id,
    name,
    full_name,
  }));
};

export const generateCoreFrameworkConfigDetail = (rawName: string) => {
  const decoded = decodeURIComponent(rawName);
  const entry =
    DEMO_FRAMEWORK_CONFIG_STORE[decoded] ??
    Object.values(DEMO_FRAMEWORK_CONFIG_STORE).find(
      (g) => g.full_name === decoded || g.name === decoded || g.id === decoded,
    );
  if (!entry) return null;
  return structuredClone(entry);
};

export const applyCoreFrameworkConfigSave = (rawName: string, body: unknown) => {
  const decoded = decodeURIComponent(rawName);
  const entry =
    DEMO_FRAMEWORK_CONFIG_STORE[decoded] ??
    Object.values(DEMO_FRAMEWORK_CONFIG_STORE).find(
      (g) => g.full_name === decoded || g.name === decoded || g.id === decoded,
    );
  if (entry && body && typeof body === 'object') {
    for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
      if (entry.config[k]) {
        entry.config[k].value = v;
      }
    }
  }
  return { updated: true };
};
