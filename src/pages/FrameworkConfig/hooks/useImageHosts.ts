import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  getApiErrorMessage,
  type ImageHostCircuitBreakerPolicy,
  type ImageHostCleanupPolicy,
  type ImageHostCreateInstancePayload,
  type ImageHostInstancePolicy,
  type ImageHostOverview,
  type ImageHostRoutingPolicy,
  type ImageHostTestResult,
  imageHostApi,
  type PluginConfigItem,
} from '@/lib/api';
import { isFieldValueEqual } from '../classifyGroups';
import { buildConfigRecordPayload, countModifiedConfigFields } from '../sections/imageHostUtils';

export interface ImageHostPolicyDraft {
  enable_pic_srv: boolean;
  routing: ImageHostRoutingPolicy;
  circuit_breaker: ImageHostCircuitBreakerPolicy;
  cleanup: ImageHostCleanupPolicy;
  instances: Record<string, ImageHostInstancePolicy>;
}

const DEFAULT_CLEANUP_POLICY: ImageHostCleanupPolicy = {
  chat_delay_sec: 30,
  markdown_delay_sec: 86400,
};

function normalizeInstancePolicy(pol: ImageHostInstancePolicy): ImageHostInstancePolicy {
  return {
    enabled: pol.enabled,
    priority: pol.priority,
    weight: pol.weight,
    auto_delete: pol.auto_delete ?? true,
  };
}

function buildPolicyDraftFromOverview(ov: ImageHostOverview): ImageHostPolicyDraft {
  const instances: Record<string, ImageHostInstancePolicy> = {};
  for (const item of ov.instances) {
    instances[item.instance_id] = normalizeInstancePolicy(item.policy);
  }
  for (const orphan of ov.orphaned_instances) {
    if (!(orphan.instance_id in instances)) {
      instances[orphan.instance_id] = normalizeInstancePolicy(orphan.policy);
    }
  }
  return {
    enable_pic_srv: ov.enable_pic_srv,
    routing: structuredClone(ov.routing),
    circuit_breaker: structuredClone(ov.circuit_breaker),
    cleanup: ov.cleanup ? structuredClone(ov.cleanup) : { ...DEFAULT_CLEANUP_POLICY },
    instances,
  };
}

function buildConfigDraftsFromOverview(
  ov: ImageHostOverview,
): Record<string, Record<string, PluginConfigItem>> {
  const out: Record<string, Record<string, PluginConfigItem>> = {};
  for (const item of ov.instances) {
    out[item.instance_id] = structuredClone(item.config);
  }
  return out;
}

function buildLabelDraftsFromOverview(ov: ImageHostOverview): Record<string, string> {
  const out: Record<string, string> = {};
  for (const item of ov.instances) {
    out[item.instance_id] = item.label;
  }
  return out;
}

function isValidOverviewShape(data: unknown): data is ImageHostOverview {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Partial<ImageHostOverview>;
  return (
    Array.isArray(obj.instances) &&
    Array.isArray(obj.drivers) &&
    Boolean(obj.routing && typeof obj.routing === 'object') &&
    Boolean(obj.circuit_breaker && typeof obj.circuit_breaker === 'object')
  );
}

export function useImageHosts(enabled = true) {
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;

  const [overview, setOverview] = useState<ImageHostOverview | null>(null);
  const [policyDraft, setPolicyDraft] = useState<ImageHostPolicyDraft | null>(null);
  const [originalPolicy, setOriginalPolicy] = useState<ImageHostPolicyDraft | null>(null);
  const [configDrafts, setConfigDrafts] = useState<
    Record<string, Record<string, PluginConfigItem>>
  >({});
  const [originalConfigs, setOriginalConfigs] = useState<
    Record<string, Record<string, PluginConfigItem>>
  >({});
  const [labelDrafts, setLabelDrafts] = useState<Record<string, string>>({});
  const [originalLabels, setOriginalLabels] = useState<Record<string, string>>({});

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSavingPolicy, setIsSavingPolicy] = useState(false);
  const [savingConfigId, setSavingConfigId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, ImageHostTestResult>>({});
  const [unsupportedLegacyBackend, setUnsupportedLegacyBackend] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadSeqRef = useRef(0);

  const syncFromOverview = useCallback((ov: ImageHostOverview) => {
    setOverview(ov);
    const pol = buildPolicyDraftFromOverview(ov);
    setPolicyDraft(pol);
    setOriginalPolicy(structuredClone(pol));
    const cfgs = buildConfigDraftsFromOverview(ov);
    setConfigDrafts(cfgs);
    setOriginalConfigs(structuredClone(cfgs));
    const labels = buildLabelDraftsFromOverview(ov);
    setLabelDrafts(labels);
    setOriginalLabels({ ...labels });
  }, []);

  const loadOverview = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      const seq = ++loadSeqRef.current;
      if (!enabled) {
        setIsLoading(false);
        setIsRefreshing(false);
        setLoadError(null);
        setOverview(null);
        setUnsupportedLegacyBackend(false);
        return;
      }
      if (mode === 'initial') {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }
      setLoadError(null);

      try {
        const data = await imageHostApi.getOverview();
        if (seq !== loadSeqRef.current) return;
        if (!isValidOverviewShape(data)) {
          setUnsupportedLegacyBackend(true);
          setOverview(null);
          return;
        }
        setUnsupportedLegacyBackend(false);
        syncFromOverview(data);
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        const msg = getApiErrorMessage(err, '');
        if (/404|not found/i.test(msg)) {
          setUnsupportedLegacyBackend(true);
          setOverview(null);
        } else {
          setLoadError(msg || tRef.current('frameworkConfig.loadFailed'));
        }
      } finally {
        if (seq === loadSeqRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [enabled, syncFromOverview],
  );

  useEffect(() => {
    void loadOverview('initial');
  }, [loadOverview]);

  const policyChangedCount = useMemo(() => {
    if (!policyDraft || !originalPolicy) return 0;
    let count = 0;
    if (policyDraft.enable_pic_srv !== originalPolicy.enable_pic_srv) count += 1;
    for (const k of Object.keys(policyDraft.routing) as (keyof ImageHostRoutingPolicy)[]) {
      if (!isFieldValueEqual(policyDraft.routing[k], originalPolicy.routing[k])) count += 1;
    }
    for (const k of Object.keys(
      policyDraft.circuit_breaker,
    ) as (keyof ImageHostCircuitBreakerPolicy)[]) {
      if (!isFieldValueEqual(policyDraft.circuit_breaker[k], originalPolicy.circuit_breaker[k])) {
        count += 1;
      }
    }
    for (const k of Object.keys(policyDraft.cleanup) as (keyof ImageHostCleanupPolicy)[]) {
      if (!isFieldValueEqual(policyDraft.cleanup[k], originalPolicy.cleanup[k])) {
        count += 1;
      }
    }
    for (const [iid, cur] of Object.entries(policyDraft.instances)) {
      const orig = originalPolicy.instances[iid];
      if (!orig || !isFieldValueEqual(cur, orig)) count += 1;
    }
    return count;
  }, [policyDraft, originalPolicy]);

  const dirtyConfigInstanceIds = useMemo(() => {
    const dirty: string[] = [];
    for (const iid of Object.keys(configDrafts)) {
      const cfgDiff = countModifiedConfigFields(configDrafts[iid], originalConfigs[iid]);
      const labelDiff = (labelDrafts[iid] ?? '') !== (originalLabels[iid] ?? '');
      if (cfgDiff > 0 || labelDiff) {
        dirty.push(iid);
      }
    }
    return dirty;
  }, [configDrafts, labelDrafts, originalConfigs, originalLabels]);

  const totalConfigChangedFields = useMemo(() => {
    let count = 0;
    for (const iid of dirtyConfigInstanceIds) {
      count += countModifiedConfigFields(configDrafts[iid], originalConfigs[iid]);
      if ((labelDrafts[iid] ?? '') !== (originalLabels[iid] ?? '')) count += 1;
    }
    return count;
  }, [configDrafts, dirtyConfigInstanceIds, labelDrafts, originalConfigs, originalLabels]);

  const totalDirtyCount = policyChangedCount + totalConfigChangedFields;

  const setEnablePicSrv = useCallback((enabled: boolean) => {
    setPolicyDraft((prev) => (prev ? { ...prev, enable_pic_srv: enabled } : prev));
  }, []);

  const updateRouting = useCallback(
    <K extends keyof ImageHostRoutingPolicy>(key: K, value: ImageHostRoutingPolicy[K]) => {
      setPolicyDraft((prev) =>
        prev ? { ...prev, routing: { ...prev.routing, [key]: value } } : prev,
      );
    },
    [],
  );

  const updateCircuitBreaker = useCallback(
    <K extends keyof ImageHostCircuitBreakerPolicy>(
      key: K,
      value: ImageHostCircuitBreakerPolicy[K],
    ) => {
      setPolicyDraft((prev) =>
        prev ? { ...prev, circuit_breaker: { ...prev.circuit_breaker, [key]: value } } : prev,
      );
    },
    [],
  );

  const updateCleanup = useCallback(
    <K extends keyof ImageHostCleanupPolicy>(key: K, value: ImageHostCleanupPolicy[K]) => {
      setPolicyDraft((prev) =>
        prev ? { ...prev, cleanup: { ...prev.cleanup, [key]: value } } : prev,
      );
    },
    [],
  );

  const updateInstancePolicy = useCallback(
    (instanceId: string, patch: Partial<ImageHostInstancePolicy>) => {
      setPolicyDraft((prev) => {
        if (!prev) return prev;
        const cur = prev.instances[instanceId] ?? {
          enabled: false,
          priority: 100,
          weight: 10,
          auto_delete: true,
        };
        return {
          ...prev,
          instances: {
            ...prev.instances,
            [instanceId]: { ...cur, ...patch },
          },
        };
      });
    },
    [],
  );

  const updateInstanceConfigField = useCallback(
    (instanceId: string, fieldKey: string, value: unknown) => {
      setConfigDrafts((prev) => {
        const instCfg = prev[instanceId];
        const field = instCfg?.[fieldKey];
        if (!instCfg || !field) return prev;
        return {
          ...prev,
          [instanceId]: {
            ...instCfg,
            [fieldKey]: { ...field, value },
          },
        };
      });
    },
    [],
  );

  const updateInstanceLabel = useCallback((instanceId: string, label: string) => {
    setLabelDrafts((prev) => ({ ...prev, [instanceId]: label }));
  }, []);

  const resetInstanceConfig = useCallback(
    (instanceId: string) => {
      if (originalConfigs[instanceId]) {
        setConfigDrafts((prev) => ({
          ...prev,
          [instanceId]: structuredClone(originalConfigs[instanceId]),
        }));
      }
      if (originalLabels[instanceId] !== undefined) {
        setLabelDrafts((prev) => ({
          ...prev,
          [instanceId]: originalLabels[instanceId],
        }));
      }
    },
    [originalConfigs, originalLabels],
  );

  const resetPolicy = useCallback(() => {
    if (originalPolicy) {
      setPolicyDraft(structuredClone(originalPolicy));
    }
  }, [originalPolicy]);

  const resetAll = useCallback(() => {
    if (originalPolicy) {
      setPolicyDraft(structuredClone(originalPolicy));
    }
    setConfigDrafts(structuredClone(originalConfigs));
    setLabelDrafts({ ...originalLabels });
  }, [originalConfigs, originalLabels, originalPolicy]);

  const saveInstanceConfig = useCallback(
    async (instanceId: string, { silent = false }: { silent?: boolean } = {}) => {
      const cfg = configDrafts[instanceId];
      if (!cfg) return false;
      const origCfg = originalConfigs[instanceId];
      const payload = buildConfigRecordPayload(cfg, origCfg);
      const item = overview?.instances.find((x) => x.instance_id === instanceId);
      const labelToSend =
        item && !item.is_default ? (labelDrafts[instanceId] ?? item.label).trim() : undefined;

      setSavingConfigId(instanceId);
      try {
        const res = await imageHostApi.updateInstanceConfig({
          instance_id: instanceId,
          label: labelToSend,
          config: payload,
        });
        setOverview(res.overview);
        const updatedInst = res.instance;
        if (updatedInst) {
          setConfigDrafts((prev) => ({
            ...prev,
            [instanceId]: structuredClone(updatedInst.config),
          }));
          setOriginalConfigs((prev) => ({
            ...prev,
            [instanceId]: structuredClone(updatedInst.config),
          }));
          setLabelDrafts((prev) => ({ ...prev, [instanceId]: updatedInst.label }));
          setOriginalLabels((prev) => ({ ...prev, [instanceId]: updatedInst.label }));
        }
        if (!silent) {
          toast.success(tRef.current('frameworkConfig.media.imageHost.configHotReloaded'));
        }
        return true;
      } catch (err) {
        toast.error(getApiErrorMessage(err, tRef.current('frameworkConfig.saveFailed')));
        return false;
      } finally {
        setSavingConfigId(null);
      }
    },
    [configDrafts, labelDrafts, originalConfigs, overview?.instances],
  );

  const savePolicy = useCallback(
    async ({ silent = false }: { silent?: boolean } = {}) => {
      if (!policyDraft) return true;
      setIsSavingPolicy(true);
      try {
        const updatedOverview = await imageHostApi.savePolicy({
          enable_pic_srv: policyDraft.enable_pic_srv,
          routing: policyDraft.routing,
          circuit_breaker: policyDraft.circuit_breaker,
          cleanup: policyDraft.cleanup,
          instances: policyDraft.instances,
        });
        setOverview(updatedOverview);
        const nextPol = buildPolicyDraftFromOverview(updatedOverview);
        setPolicyDraft(nextPol);
        setOriginalPolicy(structuredClone(nextPol));
        if (!silent) {
          toast.success(tRef.current('frameworkConfig.media.imageHost.policyHotReloaded'));
        }
        return true;
      } catch (err) {
        toast.error(getApiErrorMessage(err, tRef.current('frameworkConfig.saveFailed')));
        return false;
      } finally {
        setIsSavingPolicy(false);
      }
    },
    [policyDraft],
  );

  const saveAllDirty = useCallback(async () => {
    let ok = true;
    for (const iid of dirtyConfigInstanceIds) {
      const saved = await saveInstanceConfig(iid, { silent: true });
      if (!saved) ok = false;
    }
    if (policyChangedCount > 0) {
      const savedPol = await savePolicy({ silent: true });
      if (!savedPol) ok = false;
    }
    if (ok && (dirtyConfigInstanceIds.length > 0 || policyChangedCount > 0)) {
      toast.success(tRef.current('frameworkConfig.media.imageHost.allHotReloaded'));
    }
    return ok;
  }, [dirtyConfigInstanceIds, policyChangedCount, saveInstanceConfig, savePolicy]);

  const createInstance = useCallback(async (payload: ImageHostCreateInstancePayload) => {
    try {
      const res = await imageHostApi.createInstance(payload);
      // 仅增量合并新建实例，避免覆盖其他卡片上尚未保存的配置与策略草稿
      setOverview(res.overview);
      const created = res.instance;
      if (created) {
        const iid = created.instance_id;
        setPolicyDraft((prev) =>
          prev
            ? { ...prev, instances: { ...prev.instances, [iid]: structuredClone(created.policy) } }
            : buildPolicyDraftFromOverview(res.overview),
        );
        setOriginalPolicy((prev) =>
          prev
            ? { ...prev, instances: { ...prev.instances, [iid]: structuredClone(created.policy) } }
            : buildPolicyDraftFromOverview(res.overview),
        );
        setConfigDrafts((prev) => ({ ...prev, [iid]: structuredClone(created.config) }));
        setOriginalConfigs((prev) => ({ ...prev, [iid]: structuredClone(created.config) }));
        setLabelDrafts((prev) => ({ ...prev, [iid]: created.label }));
        setOriginalLabels((prev) => ({ ...prev, [iid]: created.label }));
      }
      toast.success(tRef.current('frameworkConfig.media.imageHost.accountCreated'));
      return created;
    } catch (err) {
      toast.error(getApiErrorMessage(err, tRef.current('frameworkConfig.saveFailed')));
      return null;
    }
  }, []);

  const deleteInstance = useCallback(async (instanceId: string) => {
    try {
      const ov = await imageHostApi.deleteInstance(instanceId);
      // 仅移除被删实例的草稿与快照，保留其他卡片未保存改动
      setOverview(ov);
      const omitKey = <T>(rec: Record<string, T>): Record<string, T> => {
        if (!(instanceId in rec)) return rec;
        const next = { ...rec };
        delete next[instanceId];
        return next;
      };
      setPolicyDraft((prev) => (prev ? { ...prev, instances: omitKey(prev.instances) } : prev));
      setOriginalPolicy((prev) => (prev ? { ...prev, instances: omitKey(prev.instances) } : prev));
      setConfigDrafts(omitKey);
      setOriginalConfigs(omitKey);
      setLabelDrafts(omitKey);
      setOriginalLabels(omitKey);
      toast.success(tRef.current('frameworkConfig.media.imageHost.accountDeleted'));
      return true;
    } catch (err) {
      toast.error(getApiErrorMessage(err, tRef.current('frameworkConfig.saveFailed')));
      return false;
    }
  }, []);

  const testInstance = useCallback(async (instanceId: string) => {
    setTestingId(instanceId);
    try {
      const res = await imageHostApi.testInstance(instanceId, true);
      setTestResults((prev) => ({ ...prev, [instanceId]: res }));
      if (res.instance) {
        setOverview((prev) =>
          prev
            ? {
                ...prev,
                instances: prev.instances.map((item) =>
                  item.instance_id === instanceId ? res.instance! : item,
                ),
              }
            : prev,
        );
      }
      if (res.ok) {
        toast.success(
          tRef.current('frameworkConfig.media.imageHost.testSuccessToast', {
            ms: res.latency_ms,
          }),
        );
      } else {
        toast.error(res.error || tRef.current('frameworkConfig.media.imageHost.testFailedToast'));
      }
      return res;
    } catch (err) {
      const errMsg = getApiErrorMessage(
        err,
        tRef.current('frameworkConfig.media.imageHost.testFailedToast'),
      );
      setTestResults((prev) => ({
        ...prev,
        [instanceId]: {
          ok: false,
          latency_ms: 0,
          url: null,
          deleted: false,
          error: errMsg,
          instance: null,
        },
      }));
      toast.error(errMsg);
      return null;
    } finally {
      setTestingId(null);
    }
  }, []);

  const resetCircuit = useCallback(async (instanceId?: string) => {
    try {
      const ov = await imageHostApi.resetCircuit(
        instanceId ? { instance_id: instanceId } : { reset_all: true },
      );
      setOverview(ov);
      toast.success(tRef.current('frameworkConfig.media.imageHost.circuitResetDone'));
      return true;
    } catch (err) {
      toast.error(getApiErrorMessage(err, tRef.current('frameworkConfig.saveFailed')));
      return false;
    }
  }, []);

  return {
    overview,
    policyDraft,
    originalPolicy,
    configDrafts,
    originalConfigs,
    labelDrafts,
    originalLabels,
    isLoading,
    isRefreshing,
    isSaving: isSavingPolicy || savingConfigId !== null,
    savingConfigId,
    testingId,
    testResults,
    unsupportedLegacyBackend,
    loadError,
    policyChangedCount,
    dirtyConfigInstanceIds,
    totalConfigChangedFields,
    totalDirtyCount,
    refresh: () => loadOverview('refresh'),
    setEnablePicSrv,
    updateRouting,
    updateCircuitBreaker,
    updateCleanup,
    updateInstancePolicy,
    updateInstanceConfigField,
    updateInstanceLabel,
    resetInstanceConfig,
    resetPolicy,
    resetAll,
    saveInstanceConfig,
    savePolicy,
    saveAllDirty,
    createInstance,
    deleteInstance,
    testInstance,
    resetCircuit,
  };
}

export type ImageHostsController = ReturnType<typeof useImageHosts>;
