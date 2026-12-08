import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { type PluginDependentsInfo, pluginStoreApi } from '@/lib/api';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Checkbox } from '@/components/ui/checkbox';

interface PluginUninstallDialogProps {
  open: boolean;
  pluginId: string | null;
  pluginName: string;
  loading: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (force: boolean) => Promise<void>;
}

export function PluginUninstallDialog({
  open,
  pluginId,
  pluginName,
  loading,
  onOpenChange,
  onConfirm,
}: PluginUninstallDialogProps) {
  const { t } = useLanguage();
  const [checking, setChecking] = useState(false);
  const [dependents, setDependents] = useState<PluginDependentsInfo | null>(null);
  const [forceChecked, setForceChecked] = useState(false);

  useEffect(() => {
    if (!open || !pluginId) return;
    let cancelled = false;
    setChecking(true);
    setDependents(null);
    setForceChecked(false);
    pluginStoreApi
      .getDependents(pluginId)
      .then((info) => {
        if (!cancelled) setDependents(info);
      })
      .catch(() => {
        // 旧后端不支持 dependents 接口时降级为普通卸载确认。
        if (!cancelled) setDependents(null);
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, pluginId]);

  const requiredBy = dependents?.required_by ?? [];
  const hasStrongDependents = requiredBy.length > 0;
  const confirmDisabled = checking || loading || (hasStrongDependents && !forceChecked);

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('pluginStore.uninstallDialogTitle', { name: pluginName || pluginId || '' })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t('pluginStore.uninstallDialogDesc', { name: pluginName || pluginId || '' })}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {checking ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>{t('pluginStore.checkingDependents')}</span>
          </div>
        ) : (
          hasStrongDependents && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>{t('pluginStore.uninstallBlockedTitle')}</AlertTitle>
              <AlertDescription className="space-y-2 mt-1">
                <p>
                  {t('pluginStore.uninstallBlockedDesc', {
                    list: requiredBy.join('、'),
                  })}
                </p>
                <label className="flex items-start gap-2 pt-1 cursor-pointer text-xs font-medium">
                  <Checkbox
                    checked={forceChecked}
                    onCheckedChange={(val) => setForceChecked(val === true)}
                    className="mt-0.5"
                  />
                  <span>{t('pluginStore.uninstallForceCheckbox')}</span>
                </label>
              </AlertDescription>
            </Alert>
          )
        )}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={loading}>{t('common.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            disabled={confirmDisabled}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={(e) => {
              e.preventDefault();
              void onConfirm(hasStrongDependents);
            }}
          >
            {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {hasStrongDependents
              ? t('pluginStore.forceUninstallButton')
              : t('pluginStore.confirmUninstallButton')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
