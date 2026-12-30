import * as React from 'react';
import { CloudUpload, Copy, HardDrive, Layers, Loader2, Play, Plus } from 'lucide-react';
import { DynamicConfigPanel } from '@/components/config';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PluginIcon } from '@/components/ui/plugin-icon';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useLanguage } from '@/contexts/LanguageContext';
import type {
  ImageHostCreateInstancePayload,
  ImageHostDriverInfo,
  ImageHostInstanceItem,
  PluginConfigItem,
} from '@/lib/api';
import { buildConfigRecordPayload } from './imageHostUtils';

interface ImageHostCreateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  drivers: ImageHostDriverInfo[];
  instances: ImageHostInstanceItem[];
  initialDriverKey?: string | null;
  cloneSource?: ImageHostInstanceItem | null;
  onCreate: (payload: ImageHostCreateInstancePayload) => Promise<ImageHostInstanceItem | null>;
  onTestInstance: (instanceId: string) => Promise<unknown>;
}

function renderDriverIcon(driver: ImageHostDriverInfo) {
  if (!driver.builtin) {
    return <PluginIcon pluginName={driver.plugin_name} className="h-4 w-4 shrink-0" />;
  }
  switch (driver.icon || driver.name) {
    case 's3':
      return <Layers className="h-4 w-4 shrink-0 text-amber-500" />;
    case 'smms':
      return <CloudUpload className="h-4 w-4 shrink-0 text-sky-500" />;
    default:
      return <HardDrive className="h-4 w-4 shrink-0 text-emerald-500" />;
  }
}

export function ImageHostCreateDialog({
  open,
  onOpenChange,
  drivers,
  instances,
  initialDriverKey,
  cloneSource,
  onCreate,
  onTestInstance,
}: ImageHostCreateDialogProps) {
  const { t } = useLanguage();

  const multiDrivers = React.useMemo(
    () => drivers.filter((d) => d.supports_multi_profile),
    [drivers],
  );

  const [driverKey, setDriverKey] = React.useState('');
  const [label, setLabel] = React.useState('');
  const [enableOnCreate, setEnableOnCreate] = React.useState(true);
  const [configDraft, setConfigDraft] = React.useState<Record<string, PluginConfigItem>>({});
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const selectedDriver = React.useMemo(
    () => multiDrivers.find((d) => d.driver_key === driverKey) ?? multiDrivers[0] ?? null,
    [driverKey, multiDrivers],
  );

  const wasOpenRef = React.useRef(false);

  React.useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;
    if (cloneSource) {
      setDriverKey(cloneSource.driver_key);
      setLabel(`${cloneSource.label} (${t('frameworkConfig.media.imageHost.copySuffix')})`);
      setEnableOnCreate(cloneSource.policy.enabled);
      const drv = multiDrivers.find((d) => d.driver_key === cloneSource.driver_key);
      const baseSchema = drv ? structuredClone(drv.config_schema) : {};
      for (const [k, item] of Object.entries(cloneSource.config)) {
        if (k in baseSchema) {
          baseSchema[k] = { ...baseSchema[k], value: structuredClone(item.value) };
        }
      }
      setConfigDraft(baseSchema);
      return;
    }
    const targetKey =
      (initialDriverKey && multiDrivers.some((d) => d.driver_key === initialDriverKey)
        ? initialDriverKey
        : multiDrivers[0]?.driver_key) ?? '';
    setDriverKey(targetKey);
    const drv = multiDrivers.find((d) => d.driver_key === targetKey);
    const existingCount = instances.filter((i) => i.driver_key === targetKey).length;
    setLabel(drv ? `${drv.display_name} #${existingCount + 1}` : '');
    setEnableOnCreate(true);
    setConfigDraft(drv ? structuredClone(drv.config_schema) : {});
  }, [cloneSource, initialDriverKey, instances, multiDrivers, open, t]);

  const handleDriverChange = (nextKey: string) => {
    setDriverKey(nextKey);
    const drv = multiDrivers.find((d) => d.driver_key === nextKey);
    const existingCount = instances.filter((i) => i.driver_key === nextKey).length;
    setLabel(drv ? `${drv.display_name} #${existingCount + 1}` : '');
    setConfigDraft(drv ? structuredClone(drv.config_schema) : {});
  };

  const handleFieldChange = (_cfgId: string, key: string, value: unknown) => {
    setConfigDraft((prev) => {
      const existing = prev[key];
      if (!existing) return prev;
      return {
        ...prev,
        [key]: { ...existing, value },
      };
    });
  };

  const submit = async (andTest: boolean) => {
    if (!selectedDriver || !label.trim() || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const payload: ImageHostCreateInstancePayload = {
        driver_key: selectedDriver.driver_key,
        label: label.trim(),
        config: buildConfigRecordPayload(configDraft, selectedDriver.config_schema),
        clone_from_instance_id: cloneSource ? cloneSource.instance_id : null,
        policy: {
          enabled: enableOnCreate,
          priority: cloneSource ? cloneSource.policy.priority : selectedDriver.default_priority,
          weight: cloneSource ? cloneSource.policy.weight : selectedDriver.default_weight,
          auto_delete: cloneSource ? (cloneSource.policy.auto_delete ?? true) : true,
        },
      };
      const created = await onCreate(payload);
      if (created) {
        onOpenChange(false);
        if (andTest) {
          void onTestInstance(created.instance_id);
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] max-w-2xl flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {cloneSource ? (
              <Copy className="h-5 w-5 text-primary" />
            ) : (
              <Plus className="h-5 w-5 text-primary" />
            )}
            <span>
              {cloneSource
                ? t('frameworkConfig.media.imageHost.cloneDialogTitle')
                : t('frameworkConfig.media.imageHost.createDialogTitle')}
            </span>
          </DialogTitle>
          <DialogDescription>
            {cloneSource
              ? t('frameworkConfig.media.imageHost.cloneDialogDesc', {
                  source: cloneSource.label,
                })
              : t('frameworkConfig.media.imageHost.createDialogDesc')}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto pr-1">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">
                {t('frameworkConfig.media.imageHost.selectDriverLabel')}
              </Label>
              <Select
                value={driverKey}
                onValueChange={handleDriverChange}
                disabled={Boolean(cloneSource)}
              >
                <SelectTrigger className="h-10 bg-background/60">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {multiDrivers.map((drv) => (
                    <SelectItem key={drv.driver_key} value={drv.driver_key}>
                      <span className="inline-flex items-center gap-2">
                        {renderDriverIcon(drv)}
                        <span>{drv.display_name}</span>
                        <Badge variant="outline" className="ml-1 font-mono text-[10px]">
                          {drv.builtin
                            ? t('frameworkConfig.media.imageHost.sourceBuiltin')
                            : drv.plugin_name}
                        </Badge>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">
                {t('frameworkConfig.media.imageHost.accountNameLabel')}
              </Label>
              <Input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={t('frameworkConfig.media.imageHost.accountNamePlaceholder')}
                className="h-10 bg-background/60"
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border/50 bg-background/40 px-3.5 py-2.5">
            <div className="space-y-0.5">
              <p className="text-xs font-medium text-foreground">
                {t('frameworkConfig.media.imageHost.enableOnCreateLabel')}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {t('frameworkConfig.media.imageHost.enableOnCreateHelp')}
              </p>
            </div>
            <Switch checked={enableOnCreate} onCheckedChange={setEnableOnCreate} />
          </div>

          {selectedDriver && Object.keys(configDraft).length > 0 && (
            <div className="rounded-lg border border-border/50 bg-background/30 p-3.5">
              <DynamicConfigPanel
                config={configDraft}
                configId={selectedDriver.driver_key}
                onChange={handleFieldChange}
              />
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 border-t border-border/40 pt-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => void submit(true)}
            disabled={!selectedDriver || !label.trim() || isSubmitting}
            className="gap-1.5"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            <span>{t('frameworkConfig.media.imageHost.createAndTest')}</span>
          </Button>
          <Button
            type="button"
            onClick={() => void submit(false)}
            disabled={!selectedDriver || !label.trim() || isSubmitting}
            className="button-solid gap-1.5"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            <span>{t('frameworkConfig.media.imageHost.createNow')}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
