/**
 * useProviderConfig
 *
 * 负责「Provider / OpenAI 配置」相关的状态与副作用：
 * - providers / currentProvider：providerConfigApi.getProviders
 * - allConfigs / highLevelConfig / lowLevelConfig / modelSupportMap
 * - openaiConfigData（编辑态）：单个 OpenAI 兼容格式配置
 * - providerConfigOptions：当前 provider 的可选项
 * - 新建 / 编辑表单状态
 * - 4 个 Dialog 的 open 标志 + 触发函数
 * - 3 个 useCallback 异步动作：
 *   - handleCreateOpenaiConfig / handleSaveOpenaiConfig / handleDeleteConfig
 *
 * 由 [`src/pages/AIConfigPage.tsx`](src/pages/AIConfigPage.tsx) 调用。
 */
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  getApiErrorMessage,
  providerConfigApi,
  type AllConfigsSummary,
  type AllConfigItem,
  type OpenAIConfigData,
  type ProviderConfigOptions,
  type ProviderInfo,
  type ProviderPreset,
} from '@/lib/api';
import { useLanguage } from '@/contexts/LanguageContext';

export interface UseProviderConfigReturn {
  // --- 拉取数据 ---
  providers: ProviderInfo[];
  providerPresets: ProviderPreset[];
  selectedPreset: ProviderPreset | null;
  currentProvider: string;
  allConfigs: AllConfigsSummary | null;
  highLevelConfig: string;
  lowLevelConfig: string;
  modelSupportMap: Record<string, string[]>;

  // --- 编辑单个 OpenAI config ---
  openaiConfigData: OpenAIConfigData | null;
  isLoadingOpenaiConfig: boolean;
  isSavingOpenaiConfig: boolean;
  providerConfigOptions: ProviderConfigOptions | null;

  // --- 新建表单 ---
  newConfigProvider: string;
  newConfigName: string;
  newConfigBaseUrl: string;
  newConfigModel: string;
  newConfigApiKeys: string[];
  newConfigModelSupport: string[];
  newConfigModelEffort: string;
  newConfigMaxConcurrency: number;
  /** 仅 Anthropic 等 provider 在 UI 暴露 */
  newConfigMaxTokens: string;
  /** 仅 OpenAI 系列在 UI 暴露 */
  newConfigUsageStatsMode: string;
  /** 仅 OpenAI 系列在 UI 暴露（Anthropic 没有请求方式这一说） */
  newConfigRequestMethod: string;
  /** OpenAI / Anthropic：远端 Web Search off/on */
  newConfigRemoteWebSearch: string;
  /** 仅 OpenAI 系列在 UI 暴露：思考回传 auto/off */
  newConfigSendBackThinking: string;
  /** OpenAI / Anthropic / Gemini：终端用户标识透传 off/hashed/raw */
  newConfigForwardEndUserId: string;
  /** OpenAI / Anthropic / Gemini：`hashed` 模式的盐值 */
  newConfigEndUserIdSalt: string;
  /** 仅 OpenAI 系列在 UI 暴露：视频输入格式 file/video_url */
  newConfigVideoInputFormat: string;
  /** 仅 OpenAI 系列在 UI 暴露：视频采样帧率 */
  newConfigVideoFps: number;
  /** 仅 OpenAI 系列在 UI 暴露：视频块额外参数 (JSON) */
  newConfigVideoPartExtra: string;
  /** 仅 OpenAI 系列在 UI 暴露：视频内联大小上限 (MB) */
  newConfigVideoInlineMaxMb: number;
  /** 仅 OpenAI 系列在 UI 暴露：视频公网 URL 直通 off/on */
  newConfigVideoUrlPassthrough: string;
  /** 仅 Vertex AI：认证方式 api_key / service_account */
  newConfigAuthMode: string;
  /** 仅 Vertex AI：GCP Project ID */
  newConfigProject: string;
  /** 仅 Vertex AI：区域（默认 global） */
  newConfigLocation: string;
  /** 仅 Vertex AI：Service Account JSON 或文件路径 */
  newConfigServiceAccountJson: string;
  newConfigFetchedModels: string[];
  isFetchingNewConfigModels: boolean;

  // --- 编辑表单 ---
  editingConfigName: string;
  editingConfigProvider: string;
  editConfigFetchedModels: string[];
  isFetchingEditConfigModels: boolean;

  // --- Dialog 状态 ---
  isCreateDialogOpen: boolean;
  isEditDialogOpen: boolean;
  isDeleteDialogOpen: boolean;

  // --- Setters（用于 CreateConfigDialog / EditConfigDialog 的受控表单） ---
  setNewConfigProvider: (v: string) => void;
  setNewConfigName: (v: string) => void;
  setNewConfigBaseUrl: (v: string) => void;
  setNewConfigModel: (v: string) => void;
  setNewConfigApiKeys: (v: string[]) => void;
  setNewConfigModelEffort: (v: string) => void;
  setNewConfigModelSupport: (v: string[]) => void;
  setNewConfigMaxConcurrency: (v: number) => void;
  setNewConfigMaxTokens: (v: string) => void;
  setNewConfigUsageStatsMode: (v: string) => void;
  setNewConfigRequestMethod: (v: string) => void;
  setNewConfigRemoteWebSearch: (v: string) => void;
  setNewConfigSendBackThinking: (v: string) => void;
  setNewConfigForwardEndUserId: (v: string) => void;
  setNewConfigEndUserIdSalt: (v: string) => void;
  setNewConfigVideoInputFormat: (v: string) => void;
  setNewConfigVideoFps: (v: number) => void;
  setNewConfigVideoPartExtra: (v: string) => void;
  setNewConfigVideoInlineMaxMb: (v: number) => void;
  /** 仅 OpenAI 系列 */
  setNewConfigVideoUrlPassthrough: (v: string) => void;
  /** 仅 Vertex AI */
  setNewConfigAuthMode: (v: string) => void;
  /** 仅 Vertex AI */
  setNewConfigProject: (v: string) => void;
  /** 仅 Vertex AI */
  setNewConfigLocation: (v: string) => void;
  /** 仅 Vertex AI */
  setNewConfigServiceAccountJson: (v: string) => void;
  applyPreset: (preset: ProviderPreset | null) => void;
  resetNewConfigForm: () => void;
  setIsCreateDialogOpen: (open: boolean) => void;
  setIsEditDialogOpen: (open: boolean) => void;
  setIsDeleteDialogOpen: (open: boolean) => void;
  clearOpenaiConfigData: () => void;

  /**
   * 直接更新 openaiConfigData 某个字段（受 EditConfigDialog 表单约束）。
   *
   * 因为 `max_concurrency` 是数字而后两个枚举是字符串，签名统一放宽到
   * `unknown`：调用方传入什么类型 hook 都原样塞回去，仅在字段不存在时
   * 跳过。
   */
  setOpenaiConfigDataField: (field: keyof OpenAIConfigData, value: unknown) => void;

  // --- 异步动作 ---
  fetchProviderConfigOptions: (provider: string) => Promise<void>;
  fetchProviderModels: (
    provider: string,
    baseUrl: string,
    apiKeys: string[],
    onSuccess: (models: string[]) => void,
    setLoading: (loading: boolean) => void,
  ) => Promise<void>;
  fetchConfigDetailForEdit: (provider: string, configName: string) => Promise<void>;
  refreshAllConfigs: () => Promise<void>;
  handleCreateOpenaiConfig: () => Promise<void>;
  handleSaveOpenaiConfig: () => Promise<void>;
  handleDeleteConfig: () => Promise<void>;
  handleCopyConfig: (provider: string, sourceName: string, newName: string) => Promise<boolean>;

  // --- 触发 dialog 打开 ---
  openEditDialog: (configName: string, provider: string) => void;
  openDeleteDialog: (configName: string, provider: string) => void;

  // --- 派生 ---
  allConfigsList: AllConfigItem[];
  isHighLevelConfigValid: boolean;
  isLowLevelConfigValid: boolean;
  taskModelLacksImage: boolean;

  /** 当 high/low 被清空时由 useAIConfig 内部同步回 */
  setHighLevelConfig: (v: string) => void;
  setLowLevelConfig: (v: string) => void;
  /** 工具：url 是否以 / 结尾 */
  baseUrlHasTrailingSlash: (baseUrl: string) => boolean;
}

export interface UseProviderConfigOptions {
  /** 删除配置文件成功后的通知（便于任务图谱在无未保存草稿时同步刷新） */
  onConfigDeleted?: (deletedFullName: string) => void;
}

export function useProviderConfig(options?: UseProviderConfigOptions): UseProviderConfigReturn {
  const { t } = useLanguage();
  const onConfigDeleted = options?.onConfigDeleted;

  // ---------- Provider list ----------
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [providerPresets, setProviderPresets] = useState<ProviderPreset[]>([]);
  const [selectedPreset, setSelectedPreset] = useState<ProviderPreset | null>(null);
  const [currentProvider, setCurrentProvider] = useState<string>('openai');
  const [allConfigs, setAllConfigs] = useState<AllConfigsSummary | null>(null);
  const [highLevelConfig, setHighLevelConfig] = useState<string>('');
  const [lowLevelConfig, setLowLevelConfig] = useState<string>('');
  const [modelSupportMap, setModelSupportMap] = useState<Record<string, string[]>>({});

  // ---------- OpenAI edit state ----------
  const [openaiConfigData, setOpenaiConfigData] = useState<OpenAIConfigData | null>(null);
  const [isLoadingOpenaiConfig, setIsLoadingOpenaiConfig] = useState(false);
  const [isSavingOpenaiConfig, setIsSavingOpenaiConfig] = useState(false);
  const [providerConfigOptions, setProviderConfigOptions] = useState<ProviderConfigOptions | null>(
    null,
  );

  // ---------- New config form ----------
  const [newConfigProvider, setNewConfigProvider] = useState('openai');
  const [newConfigName, setNewConfigName] = useState('');
  const [newConfigBaseUrl, setNewConfigBaseUrl] = useState('');
  const [newConfigModel, setNewConfigModel] = useState('');
  const [newConfigApiKeys, setNewConfigApiKeys] = useState<string[]>([]);
  const [newConfigModelSupport, setNewConfigModelSupport] = useState<string[]>(['text']);
  const [newConfigModelEffort, setNewConfigModelEffort] = useState('enable');
  // 三个 provider 相关字段：缺省值与后端 options 中的常见代表值对齐
  const [newConfigMaxConcurrency, setNewConfigMaxConcurrency] = useState(2);
  // 仅 Anthropic：默认 8K tokens
  const [newConfigMaxTokens, setNewConfigMaxTokens] = useState('8192');
  // 仅 OpenAI 系列
  const [newConfigUsageStatsMode, setNewConfigUsageStatsMode] = useState('auto');
  const [newConfigRequestMethod, setNewConfigRequestMethod] = useState('chat_completions');
  const [newConfigRemoteWebSearch, setNewConfigRemoteWebSearch] = useState('on');
  const [newConfigSendBackThinking, setNewConfigSendBackThinking] = useState('auto');
  // 默认 off：透传终端用户标识属于要显式打开的行为，不能默认外发
  const [newConfigForwardEndUserId, setNewConfigForwardEndUserId] = useState('off');
  const [newConfigEndUserIdSalt, setNewConfigEndUserIdSalt] = useState('');
  const [newConfigVideoInputFormat, setNewConfigVideoInputFormat] = useState('video_url');
  const [newConfigVideoFps, setNewConfigVideoFps] = useState(0);
  const [newConfigVideoPartExtra, setNewConfigVideoPartExtra] = useState('');
  const [newConfigVideoInlineMaxMb, setNewConfigVideoInlineMaxMb] = useState(12);
  const [newConfigVideoUrlPassthrough, setNewConfigVideoUrlPassthrough] = useState('off');
  const [newConfigAuthMode, setNewConfigAuthMode] = useState('api_key');
  const [newConfigProject, setNewConfigProject] = useState('');
  const [newConfigLocation, setNewConfigLocation] = useState('global');
  const [newConfigServiceAccountJson, setNewConfigServiceAccountJson] = useState('');
  const [newConfigFetchedModels, setNewConfigFetchedModels] = useState<string[]>([]);
  const [editConfigFetchedModels, setEditConfigFetchedModels] = useState<string[]>([]);
  const [isFetchingNewConfigModels, setIsFetchingNewConfigModels] = useState(false);
  const [isFetchingEditConfigModels, setIsFetchingEditConfigModels] = useState(false);

  // ---------- Edit form / Dialog ----------
  const [editingConfigName, setEditingConfigName] = useState('');
  const [editingConfigProvider, setEditingConfigProvider] = useState('openai');
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  // ============================================================================
  // utils
  // ============================================================================
  const baseUrlHasTrailingSlash = useCallback(
    (baseUrl: string) => baseUrl.trim().endsWith('/'),
    [],
  );

  const getFirstApiKey = useCallback(
    (apiKeys: string[]) => apiKeys.find((key) => key.trim())?.trim() || '',
    [],
  );

  const normalizeConfigName = useCallback((name: string, configs: AllConfigItem[]): string => {
    if (!name) return '';
    if (name.includes('++')) return name;
    const match = configs.find((c) => c.config_name === name);
    if (match) return match.name;
    return `openai++${name}`;
  }, []);

  // ============================================================================
  // Fetch helpers
  // ============================================================================
  const fetchProviderConfigOptions = useCallback(async (provider: string) => {
    try {
      const response = await providerConfigApi.getConfigOptions(provider);
      setProviderConfigOptions(response);
    } catch (error) {
      console.error(`Failed to fetch provider config options for ${provider}:`, error);
      setProviderConfigOptions(null);
    }
  }, []);

  const fetchProviderModels = useCallback(
    async (
      provider: string,
      baseUrl: string,
      apiKeys: string[],
      onSuccess: (models: string[]) => void,
      setLoading: (loading: boolean) => void,
    ) => {
      if (provider === 'vertex') {
        onSuccess([]);
        return;
      }
      const trimmedBaseUrl = baseUrl.trim();
      const apiKey = getFirstApiKey(apiKeys);
      if (!trimmedBaseUrl || !apiKey || baseUrlHasTrailingSlash(trimmedBaseUrl)) {
        onSuccess([]);
        return;
      }

      try {
        setLoading(true);
        const models =
          provider === 'anthropic'
            ? await providerConfigApi.fetchAnthropicModels(trimmedBaseUrl, apiKey)
            : provider === 'gemini'
              ? await providerConfigApi.fetchGeminiModels(trimmedBaseUrl, apiKey)
              : await providerConfigApi.fetchOpenAIModels(trimmedBaseUrl, apiKey);
        onSuccess(models);
      } catch (error) {
        console.error(`Failed to fetch ${provider} models:`, error);
        onSuccess([]);
      } finally {
        setLoading(false);
      }
    },
    [baseUrlHasTrailingSlash, getFirstApiKey],
  );

  const fetchConfigDetailForEdit = useCallback(
    async (provider: string, configName: string) => {
      try {
        setIsLoadingOpenaiConfig(true);
        const response = await providerConfigApi.getConfigDetail(provider, configName);
        const cfg = response.config;
        // 后端对各 provider 返回的字段集不一致：
        //  - 共有：base_url / api_key / model_name / model_support / model_effort /
        //          max_concurrency / forward_end_user_id / end_user_id_salt
        //  - Anthropic：额外含 max_tokens / remote_web_search
        //  - OpenAI 系列：额外含 usage_stats_mode / request_method / remote_web_search /
        //                 send_back_thinking / video_*
        // 没有的字段用 `undefined` 占位，UI / save 时按 provider 再处理。
        const configData: OpenAIConfigData = {
          base_url: (cfg.base_url?.data as string) || '',
          api_key: (cfg.api_key?.data as string[]) || [],
          model_name: (cfg.model_name?.data as string) || '',
          model_support: (cfg.model_support?.data as string[]) || ['text'],
          model_effort: (cfg.model_effort?.data as string) || 'enable',
          max_concurrency: (cfg.max_concurrency?.data as number | undefined) ?? 2,
          // 以下三个都是「按 provider 可选」
          max_tokens: cfg.max_tokens?.data as string | undefined,
          usage_stats_mode: cfg.usage_stats_mode?.data as string | undefined,
          request_method: cfg.request_method?.data as string | undefined,
          remote_web_search: cfg.remote_web_search?.data as string | undefined,
          send_back_thinking: cfg.send_back_thinking?.data as string | undefined,
          forward_end_user_id: cfg.forward_end_user_id?.data as string | undefined,
          end_user_id_salt: cfg.end_user_id_salt?.data as string | undefined,
          video_input_format: cfg.video_input_format?.data as string | undefined,
          video_fps:
            typeof cfg.video_fps?.data === 'number' ? (cfg.video_fps.data as number) : undefined,
          video_part_extra: cfg.video_part_extra?.data as string | undefined,
          video_inline_max_mb:
            typeof cfg.video_inline_max_mb?.data === 'number'
              ? (cfg.video_inline_max_mb.data as number)
              : undefined,
          video_url_passthrough: cfg.video_url_passthrough?.data as string | undefined,
          auth_mode: cfg.auth_mode?.data as string | undefined,
          project: cfg.project?.data as string | undefined,
          location: cfg.location?.data as string | undefined,
          service_account_json: cfg.service_account_json?.data as string | undefined,
        };
        setOpenaiConfigData(configData);
        setEditingConfigProvider(provider);
      } catch (error) {
        console.error('Failed to fetch config detail:', error);
        toast.error(t('aiConfig.openaiConfig.loadFailed'));
      } finally {
        setIsLoadingOpenaiConfig(false);
      }
    },
    [t],
  );

  const fetchProviderList = useCallback(async () => {
    try {
      const response = await providerConfigApi.getProviders();
      setProviders(response.providers);
      setCurrentProvider(response.current);
    } catch (error) {
      console.error('Failed to fetch provider list:', error);
    }
  }, []);

  const fetchProviderPresets = useCallback(async () => {
    try {
      const response = await providerConfigApi.getPresets();
      setProviderPresets(response.presets || []);
    } catch (error) {
      console.error('Failed to fetch provider presets:', error);
      setProviderPresets([]);
    }
  }, []);

  const applyPreset = useCallback(
    (preset: ProviderPreset | null) => {
      if (!preset) {
        setSelectedPreset(null);
        return;
      }
      const prevDefaultName = selectedPreset?.default_config_name ?? '';
      setSelectedPreset(preset);
      setNewConfigProvider(preset.provider);
      void fetchProviderConfigOptions(preset.provider);
      setNewConfigName((prev) =>
        !prev.trim() || prev.trim() === prevDefaultName ? preset.default_config_name : prev,
      );
      setNewConfigBaseUrl(preset.base_url);
      setNewConfigModel(preset.default_model);
      setNewConfigModelSupport(
        preset.model_support.length > 0 ? [...preset.model_support] : ['text'],
      );
      setNewConfigModelEffort(preset.model_effort || 'enable');
      setNewConfigMaxConcurrency(preset.max_concurrency || 2);
      setNewConfigUsageStatsMode(preset.usage_stats_mode || 'auto');
      setNewConfigRequestMethod(preset.request_method || 'chat_completions');
      setNewConfigRemoteWebSearch(preset.remote_web_search || 'off');
      setNewConfigSendBackThinking(preset.send_back_thinking || 'auto');
      setNewConfigVideoInputFormat(preset.video_input_format || 'video_url');
      setNewConfigMaxTokens(preset.max_tokens || '8192');
      if (preset.provider === 'vertex') {
        setNewConfigAuthMode(preset.auth_mode || 'api_key');
        setNewConfigLocation(preset.location || 'global');
      }
      setNewConfigFetchedModels([]);
    },
    [fetchProviderConfigOptions, selectedPreset?.default_config_name],
  );

  const fetchAllConfigs = useCallback(async () => {
    try {
      const response = await providerConfigApi.getAllConfigs();
      setAllConfigs(response);
      const configList = response.configs || [];
      setHighLevelConfig(normalizeConfigName(response.high_level_config || '', configList));
      setLowLevelConfig(normalizeConfigName(response.low_level_config || '', configList));
    } catch (error) {
      console.error('Failed to fetch all configs:', error);
    }
  }, [normalizeConfigName]);

  const refreshAllConfigs = useCallback(async () => {
    await fetchAllConfigs();
  }, [fetchAllConfigs]);

  // ---------- 首次加载 ----------
  useEffect(() => {
    fetchProviderList();
    fetchProviderPresets();
    fetchAllConfigs();
  }, [fetchProviderList, fetchProviderPresets, fetchAllConfigs]);

  // ---------- 拉取所选高/低级任务配置的 model_support（用于图片理解能力警告） ----------
  useEffect(() => {
    const list = allConfigs?.configs || [];
    const targets = [highLevelConfig, lowLevelConfig].filter(Boolean);
    targets.forEach((fullName) => {
      if (modelSupportMap[fullName] !== undefined) return;
      const item = list.find((c) => c.name === fullName);
      if (!item) return;
      providerConfigApi
        .getConfigDetail(item.provider, item.config_name)
        .then((detail) => {
          const support = (detail.config?.model_support?.data as string[]) || ['text'];
          setModelSupportMap((prev) => ({ ...prev, [fullName]: support }));
        })
        .catch((error) => {
          console.error('Failed to fetch model_support:', error);
        });
    });
  }, [highLevelConfig, lowLevelConfig, allConfigs, modelSupportMap]);

  // ---------- 实时拉取 CreateConfigDialog 中的 model 列表 ----------
  useEffect(() => {
    if (newConfigProvider === 'vertex') {
      const hasApiKey = newConfigApiKeys.some((k) => k.trim());
      const canProbe =
        newConfigAuthMode === 'service_account'
          ? Boolean(newConfigProject.trim() || newConfigServiceAccountJson.trim())
          : hasApiKey;
      if (!canProbe) {
        setNewConfigFetchedModels([]);
        return;
      }
      const timeout = window.setTimeout(async () => {
        try {
          setIsFetchingNewConfigModels(true);
          const models = await providerConfigApi.fetchVertexModels({
            auth_mode: newConfigAuthMode,
            api_key: newConfigApiKeys,
            project: newConfigProject.trim(),
            location: newConfigLocation.trim() || 'global',
            service_account_json: newConfigServiceAccountJson.trim(),
            base_url: newConfigBaseUrl.trim(),
          });
          setNewConfigFetchedModels(models);
        } catch (error) {
          console.error('Failed to probe Vertex AI models:', error);
          setNewConfigFetchedModels([]);
        } finally {
          setIsFetchingNewConfigModels(false);
        }
      }, 600);
      return () => window.clearTimeout(timeout);
    }
    const timeout = window.setTimeout(() => {
      fetchProviderModels(
        newConfigProvider,
        newConfigBaseUrl,
        newConfigApiKeys,
        setNewConfigFetchedModels,
        setIsFetchingNewConfigModels,
      );
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [
    fetchProviderModels,
    newConfigProvider,
    newConfigBaseUrl,
    newConfigApiKeys,
    newConfigAuthMode,
    newConfigProject,
    newConfigLocation,
    newConfigServiceAccountJson,
  ]);

  useEffect(() => {
    if (!openaiConfigData) {
      setEditConfigFetchedModels([]);
      return;
    }
    if (editingConfigProvider === 'vertex') {
      const mode = openaiConfigData.auth_mode || 'api_key';
      const hasKey = (openaiConfigData.api_key || []).some((k) => k.trim());
      if (mode === 'api_key' && !hasKey) {
        setEditConfigFetchedModels([]);
        return;
      }
      const timeout = window.setTimeout(async () => {
        try {
          setIsFetchingEditConfigModels(true);
          const models = await providerConfigApi.fetchVertexModels({
            auth_mode: mode,
            api_key: openaiConfigData.api_key || [],
            project: (openaiConfigData.project ?? '').trim(),
            location: (openaiConfigData.location ?? '').trim() || 'global',
            service_account_json: openaiConfigData.service_account_json ?? '',
            base_url: openaiConfigData.base_url.trim(),
            config_name: editingConfigName,
          });
          setEditConfigFetchedModels(models);
        } catch (error) {
          console.error('Failed to probe Vertex AI models:', error);
          setEditConfigFetchedModels([]);
        } finally {
          setIsFetchingEditConfigModels(false);
        }
      }, 600);
      return () => window.clearTimeout(timeout);
    }
    const timeout = window.setTimeout(() => {
      fetchProviderModels(
        editingConfigProvider,
        openaiConfigData.base_url,
        openaiConfigData.api_key || [],
        setEditConfigFetchedModels,
        setIsFetchingEditConfigModels,
      );
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [
    fetchProviderModels,
    editingConfigProvider,
    editingConfigName,
    openaiConfigData?.base_url,
    openaiConfigData?.api_key,
    openaiConfigData?.auth_mode,
    openaiConfigData?.project,
    openaiConfigData?.location,
    openaiConfigData?.service_account_json,
  ]);

  // ============================================================================
  // Actions
  // ============================================================================
  const handleSaveOpenaiConfig = useCallback(async () => {
    if (!openaiConfigData || !editingConfigName || !editingConfigProvider) return;
    try {
      setIsSavingOpenaiConfig(true);
      // 共有字段：所有 provider 都要带
      const configData: Record<string, { data: unknown }> = {
        base_url: { data: openaiConfigData.base_url },
        api_key: { data: openaiConfigData.api_key },
        model_name: { data: openaiConfigData.model_name },
        model_support: { data: openaiConfigData.model_support },
        model_effort: { data: openaiConfigData.model_effort || 'enable' },
        max_concurrency: { data: openaiConfigData.max_concurrency },
        forward_end_user_id: {
          data: openaiConfigData.forward_end_user_id || 'off',
        },
        // 盐值允许为空串（无密钥摘要），所以不能用 `||` 兜底成默认值
        end_user_id_salt: {
          data: openaiConfigData.end_user_id_salt ?? '',
        },
      };
      // 按 provider 增删字段，避免 backend 报「未知字段」
      if (editingConfigProvider === 'anthropic') {
        if (openaiConfigData.max_tokens) {
          configData.max_tokens = { data: openaiConfigData.max_tokens };
        }
        configData.remote_web_search = {
          data: openaiConfigData.remote_web_search || 'on',
        };
      } else if (editingConfigProvider === 'gemini') {
        // Gemini 仅使用共有字段（含 forward_end_user_id / end_user_id_salt）
      } else if (editingConfigProvider === 'vertex') {
        configData.auth_mode = { data: openaiConfigData.auth_mode || 'api_key' };
        configData.project = { data: (openaiConfigData.project ?? '').trim() };
        configData.location = { data: (openaiConfigData.location ?? '').trim() || 'global' };
        configData.service_account_json = {
          data: openaiConfigData.service_account_json ?? '',
        };
      } else {
        // 其他类型一律走 OpenAI 系列字段；将来新增 provider 在此分支扩展
        configData.usage_stats_mode = {
          data: openaiConfigData.usage_stats_mode || 'auto',
        };
        configData.request_method = {
          data: openaiConfigData.request_method || 'chat_completions',
        };
        configData.remote_web_search = {
          data: openaiConfigData.remote_web_search || 'on',
        };
        configData.send_back_thinking = {
          data: openaiConfigData.send_back_thinking || 'auto',
        };
        configData.video_input_format = {
          data: openaiConfigData.video_input_format || 'video_url',
        };
        configData.video_fps = {
          data: typeof openaiConfigData.video_fps === 'number' ? openaiConfigData.video_fps : 0,
        };
        configData.video_part_extra = {
          data: openaiConfigData.video_part_extra || '',
        };
        configData.video_inline_max_mb = {
          data:
            typeof openaiConfigData.video_inline_max_mb === 'number'
              ? openaiConfigData.video_inline_max_mb
              : 12,
        };
        configData.video_url_passthrough = {
          data: openaiConfigData.video_url_passthrough || 'off',
        };
      }
      await providerConfigApi.saveConfig(editingConfigProvider, editingConfigName, configData);
      toast.success(t('aiConfig.openaiConfig.saveSuccess'));
      setIsEditDialogOpen(false);
      fetchAllConfigs();
    } catch (error) {
      console.error('Failed to save config:', error);
      toast.error(getApiErrorMessage(error, t('aiConfig.openaiConfig.saveFailed')));
    } finally {
      setIsSavingOpenaiConfig(false);
    }
  }, [openaiConfigData, editingConfigName, editingConfigProvider, t, fetchAllConfigs]);

  const resetNewConfigForm = useCallback(() => {
    setSelectedPreset(null);
    setNewConfigProvider('openai');
    setNewConfigName('');
    setNewConfigBaseUrl('');
    setNewConfigModel('');
    setNewConfigApiKeys([]);
    setNewConfigModelSupport(['text']);
    setNewConfigModelEffort('enable');
    setNewConfigMaxConcurrency(2);
    setNewConfigMaxTokens('8192');
    setNewConfigUsageStatsMode('auto');
    setNewConfigRequestMethod('chat_completions');
    setNewConfigRemoteWebSearch('on');
    setNewConfigSendBackThinking('auto');
    setNewConfigForwardEndUserId('off');
    setNewConfigEndUserIdSalt('');
    setNewConfigVideoInputFormat('video_url');
    setNewConfigVideoFps(0);
    setNewConfigVideoPartExtra('');
    setNewConfigVideoInlineMaxMb(12);
    setNewConfigVideoUrlPassthrough('off');
    setNewConfigAuthMode('api_key');
    setNewConfigProject('');
    setNewConfigLocation('global');
    setNewConfigServiceAccountJson('');
    setNewConfigFetchedModels([]);
  }, []);

  const handleCreateOpenaiConfig = useCallback(async () => {
    if (!newConfigName.trim()) {
      toast.error(t('aiConfig.openaiConfig.nameRequired'));
      return;
    }
    if (newConfigProvider !== 'vertex' && !newConfigBaseUrl.trim()) {
      toast.error(t('aiConfig.openaiConfig.baseUrlRequired'));
      return;
    }
    if (!newConfigModel.trim()) {
      toast.error(t('aiConfig.openaiConfig.modelRequired'));
      return;
    }
    const requiresApiKey =
      newConfigProvider !== 'vertex' || newConfigAuthMode !== 'service_account';
    if (
      requiresApiKey &&
      (newConfigApiKeys.length === 0 || newConfigApiKeys.every((k) => !k.trim()))
    ) {
      toast.error(t('aiConfig.openaiConfig.apiKeyRequired'));
      return;
    }
    try {
      const configName = newConfigName.trim();
      // 共有字段
      const configData: Record<string, { data: unknown }> = {
        base_url: { data: newConfigBaseUrl.trim() },
        api_key: { data: newConfigApiKeys.filter((k) => k.trim()) },
        model_name: { data: newConfigModel.trim() },
        model_support: { data: newConfigModelSupport },
        model_effort: { data: newConfigModelEffort },
        max_concurrency: { data: newConfigMaxConcurrency },
        forward_end_user_id: { data: newConfigForwardEndUserId },
        end_user_id_salt: { data: newConfigEndUserIdSalt },
      };
      if (newConfigProvider === 'anthropic') {
        configData.max_tokens = { data: newConfigMaxTokens };
        configData.remote_web_search = { data: newConfigRemoteWebSearch };
      } else if (newConfigProvider === 'gemini') {
        // Gemini 仅使用共有字段（含 forward_end_user_id / end_user_id_salt）
      } else if (newConfigProvider === 'vertex') {
        configData.auth_mode = { data: newConfigAuthMode || 'api_key' };
        configData.project = { data: newConfigProject.trim() };
        configData.location = { data: newConfigLocation.trim() || 'global' };
        configData.service_account_json = { data: newConfigServiceAccountJson.trim() };
      } else {
        configData.usage_stats_mode = { data: newConfigUsageStatsMode };
        configData.request_method = { data: newConfigRequestMethod };
        configData.remote_web_search = { data: newConfigRemoteWebSearch };
        configData.send_back_thinking = { data: newConfigSendBackThinking };
        configData.video_input_format = { data: newConfigVideoInputFormat };
        configData.video_fps = { data: newConfigVideoFps };
        configData.video_part_extra = { data: newConfigVideoPartExtra };
        configData.video_inline_max_mb = { data: newConfigVideoInlineMaxMb };
        configData.video_url_passthrough = { data: newConfigVideoUrlPassthrough };
      }
      await providerConfigApi.saveConfig(newConfigProvider, configName, configData);
      toast.success(t('aiConfig.openaiConfig.createSuccess', { name: configName }));
      // 必须先刷新再关对话框：图谱「新配置自动绑星核」靠关闭瞬间 pending 是否已被消费来区分成功/取消
      await fetchAllConfigs();
      setIsCreateDialogOpen(false);
      resetNewConfigForm();
    } catch (error) {
      console.error(`Failed to create ${newConfigProvider} config:`, error);
      toast.error(getApiErrorMessage(error, t('aiConfig.openaiConfig.createFailed')));
    }
  }, [
    newConfigName,
    newConfigBaseUrl,
    newConfigModel,
    newConfigApiKeys,
    newConfigModelSupport,
    newConfigModelEffort,
    newConfigMaxConcurrency,
    newConfigMaxTokens,
    newConfigUsageStatsMode,
    newConfigRequestMethod,
    newConfigRemoteWebSearch,
    newConfigSendBackThinking,
    newConfigForwardEndUserId,
    newConfigEndUserIdSalt,
    newConfigVideoInputFormat,
    newConfigVideoFps,
    newConfigVideoPartExtra,
    newConfigVideoInlineMaxMb,
    newConfigVideoUrlPassthrough,
    newConfigAuthMode,
    newConfigProject,
    newConfigLocation,
    newConfigServiceAccountJson,
    newConfigProvider,
    t,
    fetchAllConfigs,
    resetNewConfigForm,
  ]);

  const handleDeleteConfig = useCallback(async () => {
    if (!editingConfigName || !editingConfigProvider) return;
    const fullConfigName = `${editingConfigProvider}++${editingConfigName}`;
    const configsList = allConfigs?.configs || [];
    try {
      const isUsedByHigh = highLevelConfig === fullConfigName;
      const isUsedByLow = lowLevelConfig === fullConfigName;

      if (isUsedByHigh || isUsedByLow) {
        const otherConfig = configsList.find((c) => c.name !== fullConfigName);
        if (otherConfig) {
          if (isUsedByHigh) {
            await providerConfigApi.setHighLevelConfig(otherConfig.name);
          }
          if (isUsedByLow) {
            await providerConfigApi.setLowLevelConfig(otherConfig.name);
          }
        } else {
          if (isUsedByHigh) {
            await providerConfigApi.clearTaskConfig('high');
          }
          if (isUsedByLow) {
            await providerConfigApi.clearTaskConfig('low');
          }
        }
      }

      await providerConfigApi.deleteConfig(editingConfigProvider, editingConfigName);
      toast.success(t('aiConfig.openaiConfig.deleteSuccess', { name: editingConfigName }));
      setIsDeleteDialogOpen(false);
      setEditingConfigName('');
      setHighLevelConfig((prev) => (prev === fullConfigName ? '' : prev));
      setLowLevelConfig((prev) => (prev === fullConfigName ? '' : prev));
      await fetchAllConfigs();
      onConfigDeleted?.(fullConfigName);
    } catch (error) {
      console.error('Failed to delete config:', error);
      toast.error(getApiErrorMessage(error, t('aiConfig.openaiConfig.deleteFailed')));
    }
  }, [
    editingConfigName,
    editingConfigProvider,
    t,
    fetchAllConfigs,
    onConfigDeleted,
    highLevelConfig,
    lowLevelConfig,
    allConfigs,
  ]);

  const handleCopyConfig = useCallback(
    async (sourceProvider: string, sourceName: string, newName: string): Promise<boolean> => {
      const trimmed = newName.trim();
      if (!trimmed) {
        toast.error(t('aiConfig.copyConfigNameRequired'));
        return false;
      }
      if (trimmed === sourceName) {
        toast.error(t('aiConfig.copyConfigSameName'));
        return false;
      }
      if (trimmed.includes('+')) {
        toast.error(t('aiConfig.copyConfigNamePlus'));
        return false;
      }
      try {
        await providerConfigApi.copyConfig(sourceProvider, sourceName, trimmed);
        toast.success(t('aiConfig.copyConfigSuccess', { name: trimmed }));
        await fetchAllConfigs();
        return true;
      } catch (error) {
        console.error('Failed to copy config:', error);
        toast.error(getApiErrorMessage(error, t('aiConfig.copyConfigFailed')));
        return false;
      }
    },
    [t, fetchAllConfigs],
  );

  const openDeleteDialog = useCallback((configName: string, provider: string) => {
    setEditingConfigName(configName);
    setEditingConfigProvider(provider);
    setIsDeleteDialogOpen(true);
  }, []);

  const openEditDialog = useCallback(
    (configName: string, provider: string) => {
      setEditingConfigName(configName);
      setEditingConfigProvider(provider);
      setOpenaiConfigData(null);
      setEditConfigFetchedModels([]);
      fetchConfigDetailForEdit(provider, configName);
      fetchProviderConfigOptions(provider);
      setIsEditDialogOpen(true);
    },
    [fetchConfigDetailForEdit, fetchProviderConfigOptions],
  );

  const _toggleNewConfigCapability = useCallback((cap: string) => {
    setNewConfigModelSupport((prev) =>
      prev.includes(cap) ? prev.filter((v) => v !== cap) : [...prev, cap],
    );
  }, []);

  const clearOpenaiConfigData = useCallback(() => {
    setOpenaiConfigData(null);
    setEditConfigFetchedModels([]);
  }, []);

  const setOpenaiConfigDataField = useCallback((field: keyof OpenAIConfigData, value: unknown) => {
    // 由于 `max_concurrency` 是 number、模型名称是 string、model_support 是 string[]，
    // 这里统一放宽到 unknown：调用方按字段类型传值即可。
    setOpenaiConfigData((prev) => {
      if (!prev) return prev;
      return { ...prev, [field]: value } as OpenAIConfigData;
    });
  }, []);

  // ============================================================================
  // 派生
  // ============================================================================
  const allConfigsList: AllConfigItem[] = allConfigs ? allConfigs.configs || [] : [];

  const isHighLevelConfigValid =
    !!highLevelConfig && allConfigsList.some((c) => c.name === highLevelConfig);

  const isLowLevelConfigValid =
    !!lowLevelConfig && allConfigsList.some((c) => c.name === lowLevelConfig);

  const taskModelLacksImage = (() => {
    const lacks = (fullName: string) => {
      if (!fullName) return false;
      const support = modelSupportMap[fullName];
      if (!support) return false;
      return !support.includes('image');
    };
    return lacks(highLevelConfig) || lacks(lowLevelConfig);
  })();

  return {
    // 拉取数据
    providers,
    providerPresets,
    selectedPreset,
    currentProvider,
    allConfigs,
    highLevelConfig,
    lowLevelConfig,
    modelSupportMap,

    // edit
    openaiConfigData,
    isLoadingOpenaiConfig,
    isSavingOpenaiConfig,
    providerConfigOptions,

    // new form
    newConfigProvider,
    newConfigName,
    newConfigBaseUrl,
    newConfigModel,
    newConfigApiKeys,
    newConfigModelSupport,
    newConfigModelEffort,
    newConfigMaxConcurrency,
    newConfigMaxTokens,
    newConfigUsageStatsMode,
    newConfigRequestMethod,
    newConfigRemoteWebSearch,
    newConfigSendBackThinking,
    newConfigForwardEndUserId,
    newConfigEndUserIdSalt,
    newConfigVideoInputFormat,
    newConfigVideoFps,
    newConfigVideoPartExtra,
    newConfigVideoInlineMaxMb,
    newConfigVideoUrlPassthrough,
    newConfigAuthMode,
    newConfigProject,
    newConfigLocation,
    newConfigServiceAccountJson,
    newConfigFetchedModels,
    isFetchingNewConfigModels,

    // edit form
    editingConfigName,
    editingConfigProvider,
    editConfigFetchedModels,
    isFetchingEditConfigModels,

    // dialog state
    isCreateDialogOpen,
    isEditDialogOpen,
    isDeleteDialogOpen,

    // setters
    setNewConfigProvider,
    setNewConfigName,
    setNewConfigBaseUrl,
    setNewConfigModel,
    setNewConfigApiKeys,
    setNewConfigModelEffort,
    setNewConfigModelSupport,
    setNewConfigMaxConcurrency,
    setNewConfigMaxTokens,
    setNewConfigUsageStatsMode,
    setNewConfigRequestMethod,
    setNewConfigRemoteWebSearch,
    setNewConfigSendBackThinking,
    setNewConfigForwardEndUserId,
    setNewConfigEndUserIdSalt,
    setNewConfigVideoInputFormat,
    setNewConfigVideoFps,
    setNewConfigVideoPartExtra,
    setNewConfigVideoInlineMaxMb,
    setNewConfigVideoUrlPassthrough,
    setNewConfigAuthMode,
    setNewConfigProject,
    setNewConfigLocation,
    setNewConfigServiceAccountJson,
    applyPreset,
    resetNewConfigForm,
    setIsCreateDialogOpen,
    setIsEditDialogOpen,
    setIsDeleteDialogOpen,
    clearOpenaiConfigData,
    setOpenaiConfigDataField,

    // async actions
    fetchProviderConfigOptions,
    fetchProviderModels,
    fetchConfigDetailForEdit,
    refreshAllConfigs,
    handleCreateOpenaiConfig,
    handleSaveOpenaiConfig,
    handleDeleteConfig,
    handleCopyConfig,

    // dialog openers
    openEditDialog,
    openDeleteDialog,

    // 派生
    allConfigsList,
    isHighLevelConfigValid,
    isLowLevelConfigValid,
    taskModelLacksImage,

    // 跨 hook 同步
    setHighLevelConfig,
    setLowLevelConfig,

    // utils
    baseUrlHasTrailingSlash,
  };
}
