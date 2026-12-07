/**
 * GsCoreAiMcpServerSection
 *
 * AIConfigPage 内部的「作为 MCP 服务」section。
 * 读取 GsCore AI MCP Server 配置（enable_mcp_server / mcp_server_transport /
 * mcp_server_path / mcp_server_api_key）以及运行态状态（/api/ai/mcp-server/status），
 * 展示与主服务共享端口的 Streamable HTTP / stdio 端点与真实鉴权模式。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { GlassAlert } from '@/components/ui/glass-alert';
import { DynamicConfigPanel } from '@/components/config';
import type { ConfigValue } from '@/components/config';
import {
  configApi,
  frameworkConfigApi,
  getApiErrorMessage,
  mcpConfigApi,
  type McpServerAuthMode,
  type McpServerStatus,
  type PluginConfigItem,
} from '@/lib/api';
import {
  buildMcpServerCopyUrl,
  buildMcpServerEndpoint,
  formatMcpServerTransportLabel,
  normalizeMcpServerPath,
  normalizeMcpServerTransport,
  resolveMcpServerAuthMode,
  resolveMcpServerPort,
} from '@/lib/mcpServerUtils';
import {
  Server,
  Save,
  Loader2,
  AlertTriangle,
  ShieldCheck,
  Key,
  Plug,
  Globe,
  Terminal,
  RefreshCw,
  Activity,
  Copy,
  Check,
} from 'lucide-react';
import { toast } from 'sonner';
import { pageGapClass, pageStackClass } from '@/components/layout/PinnedPage';
import { cn } from '@/lib/utils';
import { ConfigCard } from '../shared';

const MCP_SERVER_CONFIG_ENCODED = 'GsCore%20AI%20MCP%20Server%E9%85%8D%E7%BD%AE';
const MCP_SERVER_CONFIG_FULL_NAME = 'GsCore AI MCP Server配置';

interface RawServerConfig {
  id: string;
  name: string;
  full_name: string;
  config: Record<string, PluginConfigItem>;
}

export interface GsCoreAiMcpServerSectionProps {
  t: (key: string, params?: Record<string, string | number>) => string;
}

export function GsCoreAiMcpServerSection({ t }: GsCoreAiMcpServerSectionProps) {
  const [rawConfig, setRawConfig] = useState<RawServerConfig | null>(null);
  const [editedConfig, setEditedConfig] = useState<Record<string, PluginConfigItem>>({});
  const [serverStatus, setServerStatus] = useState<McpServerStatus | null>(null);
  const [fallbackPort, setFallbackPort] = useState<unknown>(undefined);
  const [fallbackRestartRequired, setFallbackRestartRequired] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const fetchStatusOrFallback = useCallback(async () => {
    try {
      const status = await mcpConfigApi.getServerStatus();
      setServerStatus(status);
      setFallbackRestartRequired(false);
      return;
    } catch (error) {
      // 旧版后端或 AI 总开关关闭时无 /api/ai/mcp-server/status，降级读主配置端口
      console.warn('[GsCoreAiMcpServerSection] /api/ai/mcp-server/status unavailable:', error);
      setServerStatus(null);
    }

    try {
      const coreCfg = await configApi.getCoreConfig();
      setFallbackPort(coreCfg.PORT);
    } catch (error) {
      console.warn('[GsCoreAiMcpServerSection] /api/core/config unavailable:', error);
    }
  }, []);

  // ---------------- 数据获取 ----------------
  const fetchConfig = useCallback(async () => {
    try {
      setIsLoading(true);
      const [data] = await Promise.all([
        frameworkConfigApi.getFrameworkConfig(MCP_SERVER_CONFIG_ENCODED),
        fetchStatusOrFallback(),
      ]);
      setRawConfig(data);
      setEditedConfig(JSON.parse(JSON.stringify(data.config || {})));
    } catch (error) {
      console.error('Failed to fetch GsCore AI MCP Server config:', error);
      toast.error(getApiErrorMessage(error, t('gsCoreAiMcpServer.loadFailed')));
      setRawConfig(null);
      setEditedConfig({});
    } finally {
      setIsLoading(false);
    }
  }, [fetchStatusOrFallback, t]);

  useEffect(() => {
    fetchConfig();
  }, [fetchConfig]);

  // ---------------- 派生 ----------------
  const isDirty = useMemo(() => {
    if (!rawConfig) return false;
    return JSON.stringify(editedConfig) !== JSON.stringify(rawConfig.config);
  }, [editedConfig, rawConfig]);

  const savedEnableMcpServer = Boolean(
    (rawConfig?.config.enable_mcp_server?.value as boolean | undefined) ?? false,
  );
  const savedTransport = normalizeMcpServerTransport(rawConfig?.config.mcp_server_transport?.value);
  const savedPath = normalizeMcpServerPath(rawConfig?.config.mcp_server_path?.value);
  const savedApiKey = String(rawConfig?.config.mcp_server_api_key?.value ?? '');

  // 有运行态状态时优先展示当前实际生效的传输、路径、端口与鉴权模式
  const effectiveTransport = serverStatus
    ? normalizeMcpServerTransport(serverStatus.transport)
    : savedTransport;
  const effectivePort = resolveMcpServerPort(serverStatus?.port, fallbackPort);
  const effectivePath = serverStatus ? normalizeMcpServerPath(serverStatus.path) : savedPath;
  const effectiveAuthMode: McpServerAuthMode = resolveMcpServerAuthMode(serverStatus, savedApiKey);
  const pluginVerifierCount = serverStatus?.plugin_verifier_count ?? 0;

  const transportLabel = formatMcpServerTransportLabel(effectiveTransport, effectivePort);
  const endpointDisplay = buildMcpServerEndpoint(effectiveTransport, effectivePort, effectivePath);
  const copyUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
    return buildMcpServerCopyUrl(effectivePort, effectivePath, origin, import.meta.env.DEV);
  }, [effectivePath, effectivePort]);

  const needsRestart = serverStatus ? serverStatus.restart_required : fallbackRestartRequired;
  const isAiDisabledBlock = Boolean(
    serverStatus && !serverStatus.ai_enabled && savedEnableMcpServer,
  );
  const isRunning = serverStatus ? serverStatus.running : savedEnableMcpServer;

  const serviceBadge = useMemo(() => {
    if (serverStatus) {
      if (serverStatus.running) {
        return {
          variant: 'default' as const,
          className: 'bg-green-500/15 text-green-700 dark:text-green-400',
          label: t('gsCoreAiMcpServer.status.running'),
        };
      }
      if (!serverStatus.ai_enabled && savedEnableMcpServer) {
        return {
          variant: 'secondary' as const,
          className: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
          label: t('gsCoreAiMcpServer.status.aiDisabled'),
        };
      }
      if (savedEnableMcpServer) {
        return {
          variant: 'secondary' as const,
          className: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
          label: t('gsCoreAiMcpServer.status.pendingRestart'),
        };
      }
      return {
        variant: 'secondary' as const,
        className: '',
        label: t('gsCoreAiMcpServer.status.disabled'),
      };
    }

    return savedEnableMcpServer
      ? {
          variant: 'default' as const,
          className: 'bg-green-500/15 text-green-700 dark:text-green-400',
          label: t('gsCoreAiMcpServer.status.enabled'),
        }
      : {
          variant: 'secondary' as const,
          className: '',
          label: t('gsCoreAiMcpServer.status.disabled'),
        };
  }, [savedEnableMcpServer, serverStatus, t]);

  const authBadge = useMemo(() => {
    switch (effectiveAuthMode) {
      case 'api_key':
        return {
          variant: 'default' as const,
          className: 'bg-blue-500/15 text-blue-700 dark:text-blue-400',
          label: t('gsCoreAiMcpServer.status.authApiKey'),
        };
      case 'plugin':
        return {
          variant: 'default' as const,
          className: 'bg-blue-500/15 text-blue-700 dark:text-blue-400',
          label: t('gsCoreAiMcpServer.status.authPlugin', { count: pluginVerifierCount }),
        };
      case 'static_and_plugin':
        return {
          variant: 'default' as const,
          className: 'bg-blue-500/15 text-blue-700 dark:text-blue-400',
          label: t('gsCoreAiMcpServer.status.authStaticAndPlugin', { count: pluginVerifierCount }),
        };
      default:
        return {
          variant: 'secondary' as const,
          className: '',
          label: t('gsCoreAiMcpServer.status.authOpen'),
        };
    }
  }, [effectiveAuthMode, pluginVerifierCount, t]);

  // ---------------- 事件 ----------------
  const handleFieldChange = useCallback(
    (_configId: string, fieldKey: string, value: ConfigValue) => {
      setEditedConfig((prev) => {
        const item = prev[fieldKey];
        if (!item) return prev;
        return {
          ...prev,
          [fieldKey]: { ...item, value },
        };
      });
    },
    [],
  );

  const handleSave = useCallback(async () => {
    if (!rawConfig) return;
    try {
      setIsSaving(true);

      const payload: Record<string, unknown> = {};
      Object.entries(editedConfig).forEach(([key, item]) => {
        const original = rawConfig.config[key];
        if (!original) {
          payload[key] = item.value;
          return;
        }
        if (JSON.stringify(item.value) !== JSON.stringify(original.value)) {
          payload[key] = item.value;
        }
      });

      if (Object.keys(payload).length === 0) {
        toast.info(t('gsCoreAiMcpServer.noChanges'));
        return;
      }

      await frameworkConfigApi.updateFrameworkConfig(
        rawConfig.full_name || MCP_SERVER_CONFIG_FULL_NAME,
        payload,
      );

      setRawConfig((prev) =>
        prev ? { ...prev, config: JSON.parse(JSON.stringify(editedConfig)) } : prev,
      );
      if (serverStatus) {
        await fetchStatusOrFallback();
      } else {
        setFallbackRestartRequired(true);
      }
      toast.success(t('gsCoreAiMcpServer.saveSuccess'));
    } catch (error) {
      console.error('Failed to save GsCore AI MCP Server config:', error);
      toast.error(getApiErrorMessage(error, t('gsCoreAiMcpServer.saveFailed')));
    } finally {
      setIsSaving(false);
    }
  }, [editedConfig, fetchStatusOrFallback, rawConfig, serverStatus, t]);

  const handleCopyUrl = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(copyUrl);
      setCopiedUrl(true);
      toast.success(t('gsCoreAiMcpServer.apiKeyCard.copied'));
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedUrl(false);
      }, 2000);
    } catch (error) {
      console.warn('[GsCoreAiMcpServerSection] clipboard copy failed:', error);
      toast.error(t('gsCoreAiMcpServer.apiKeyCard.copyFailed'));
    }
  }, [copyUrl, t]);

  // ---------------- 渲染 ----------------
  return (
    <div className={pageStackClass}>
      {/* 状态总览 */}
      <ConfigCard>
        <div className="grid grid-cols-2 gap-y-3 lg:grid-cols-4 lg:divide-x lg:divide-border/40">
          <StatusTile
            icon={<Activity className="w-5 h-5 shrink-0" />}
            label={t('gsCoreAiMcpServer.status.enable')}
            value={
              <Badge
                variant={serviceBadge.variant}
                className={cn('text-sm', serviceBadge.className)}
              >
                {serviceBadge.label}
              </Badge>
            }
          />
          <StatusTile
            icon={
              effectiveTransport === 'stdio' ? (
                <Terminal className="w-5 h-5 shrink-0" />
              ) : (
                <Globe className="w-5 h-5 shrink-0" />
              )
            }
            label={t('gsCoreAiMcpServer.status.transport')}
            value={
              <span className="block truncate text-sm font-mono" title={transportLabel}>
                {transportLabel}
              </span>
            }
          />
          <StatusTile
            icon={<ShieldCheck className="w-5 h-5 shrink-0" />}
            label={t('gsCoreAiMcpServer.status.auth')}
            value={
              <Badge variant={authBadge.variant} className={cn('text-sm', authBadge.className)}>
                {authBadge.label}
              </Badge>
            }
          />
          <StatusTile
            icon={<Plug className="w-5 h-5 shrink-0" />}
            label={t('gsCoreAiMcpServer.status.endpoints')}
            value={
              <span className="block truncate text-sm font-mono" title={endpointDisplay}>
                {endpointDisplay}
              </span>
            }
          />
        </div>

        {/* AI 总开关关闭提示 */}
        {isAiDisabledBlock && (
          <GlassAlert tone="warning" icon={AlertTriangle}>
            <p className="font-semibold">{t('gsCoreAiMcpServer.banner.aiDisabledTitle')}</p>
            <p className="mt-1 text-muted-foreground">
              {t('gsCoreAiMcpServer.banner.aiDisabledDesc')}
            </p>
          </GlassAlert>
        )}

        {/* 配置变更待重启提示 */}
        {needsRestart && (
          <GlassAlert tone="warning" icon={AlertTriangle}>
            <p className="font-semibold">{t('gsCoreAiMcpServer.banner.restartTitle')}</p>
            <p className="mt-1 text-muted-foreground">
              {t('gsCoreAiMcpServer.banner.restartDesc')}
            </p>
          </GlassAlert>
        )}

        {/* 运行中横幅 */}
        {isRunning && !isAiDisabledBlock && (
          <GlassAlert tone="info" icon={Server}>
            <p className="font-semibold">{t('gsCoreAiMcpServer.banner.activeTitle')}</p>
            <p className="mt-1 text-muted-foreground">
              {effectiveTransport === 'stdio'
                ? serverStatus
                  ? t('gsCoreAiMcpServer.banner.activeStdioDesc', {
                      tools: serverStatus.exported_tool_count,
                    })
                  : t('gsCoreAiMcpServer.banner.activeStdioFallbackDesc')
                : serverStatus
                  ? t('gsCoreAiMcpServer.banner.activeHttpDesc', {
                      port: effectivePort,
                      path: effectivePath,
                      tools: serverStatus.exported_tool_count,
                    })
                  : t('gsCoreAiMcpServer.banner.activeHttpFallbackDesc', {
                      port: effectivePort,
                      path: effectivePath,
                    })}
            </p>
          </GlassAlert>
        )}
      </ConfigCard>

      {/* 配置面板 + 连接与认证示例：xl 双列 */}
      <div className={cn('grid items-start xl:grid-cols-2', pageGapClass)}>
        <ConfigCard
          icon={<Server className="w-5 h-5 text-primary" />}
          title={t('gsCoreAiMcpServer.configCard.title')}
          description={t('gsCoreAiMcpServer.configCard.description')}
          className="min-w-0"
          actions={
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={fetchConfig}
                disabled={isLoading || isSaving}
                className="gap-1"
              >
                <RefreshCw className={cn('w-4 h-4', isLoading && 'animate-spin')} />
                {t('gsCoreAiMcpServer.actions.refresh')}
              </Button>
              <Button
                size="sm"
                onClick={handleSave}
                disabled={!rawConfig || !isDirty || isSaving}
                className="button-solid gap-1"
              >
                {isSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                {t('common.save')}
              </Button>
            </>
          }
        >
          {isLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
            </div>
          ) : !rawConfig || Object.keys(editedConfig).length === 0 ? (
            <div className="py-16 text-center text-muted-foreground">
              <Server className="w-10 h-10 mx-auto mb-2 opacity-50" />
              <p>{t('gsCoreAiMcpServer.empty')}</p>
            </div>
          ) : (
            <DynamicConfigPanel
              config={editedConfig}
              configId={rawConfig.id}
              onChange={handleFieldChange}
              columns={2}
            />
          )}
        </ConfigCard>

        {/* 连接与认证示例 */}
        <ConfigCard
          icon={<Key className="w-5 h-5 text-primary" />}
          title={t('gsCoreAiMcpServer.apiKeyCard.title')}
          description={t('gsCoreAiMcpServer.apiKeyCard.description')}
          className="min-w-0"
          actions={
            effectiveTransport === 'http' ? (
              <Button variant="outline" size="sm" onClick={handleCopyUrl} className="gap-1">
                {copiedUrl ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {t('gsCoreAiMcpServer.apiKeyCard.copyUrl')}
              </Button>
            ) : undefined
          }
        >
          {effectiveTransport === 'stdio' ? (
            <p className="text-xs text-muted-foreground">
              {t('gsCoreAiMcpServer.apiKeyCard.stdioHint')}
            </p>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">
                  {t('gsCoreAiMcpServer.apiKeyCard.endpointLabel')}
                </p>
                {/* 不加 overflow-x-auto：.layout-page-inner 下会套工具栏阴影负 margin */}
                <pre className="rounded-md bg-muted/40 p-3 text-xs font-mono whitespace-pre-wrap break-all">
                  {copyUrl}
                </pre>
                <p className="text-xs text-muted-foreground">
                  {t('gsCoreAiMcpServer.apiKeyCard.endpointHint', { port: effectivePort })}
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">
                  {t('gsCoreAiMcpServer.apiKeyCard.headerLabel')}
                </p>
                {effectiveAuthMode === 'open' ? (
                  <p className="text-xs text-muted-foreground">
                    {t('gsCoreAiMcpServer.apiKeyCard.openMode')}
                  </p>
                ) : effectiveAuthMode === 'plugin' ? (
                  <>
                    <pre className="rounded-md bg-muted/40 p-3 text-xs font-mono whitespace-pre-wrap break-all">
                      {'Authorization: Bearer <plugin_token>'}
                    </pre>
                    <p className="text-xs text-muted-foreground">
                      {t('gsCoreAiMcpServer.apiKeyCard.pluginOnly', {
                        count: pluginVerifierCount,
                      })}
                    </p>
                  </>
                ) : (
                  <>
                    <pre className="rounded-md bg-muted/40 p-3 text-xs font-mono whitespace-pre-wrap break-all">
                      {`Authorization: Bearer ${savedApiKey || '<mcp_server_api_key>'}`}
                    </pre>
                    {effectiveAuthMode === 'static_and_plugin' && (
                      <p className="text-xs text-muted-foreground">
                        {t('gsCoreAiMcpServer.apiKeyCard.staticAndPlugin', {
                          count: pluginVerifierCount,
                        })}
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </ConfigCard>
      </div>

      <p className="text-xs text-muted-foreground">{t('gsCoreAiMcpServer.footnote')}</p>
    </div>
  );
}

// =====================================================================
// 小组件：状态条内的一格（分隔线列表，非嵌套面板）
// =====================================================================
interface StatusTileProps {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
}

function StatusTile({ icon, label, value }: StatusTileProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 lg:px-5 lg:first:pl-0 lg:last:pr-0">
      <div className="flex items-center gap-1.5 text-muted-foreground text-xs">
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <div className="text-sm font-medium min-w-0">{value}</div>
    </div>
  );
}
