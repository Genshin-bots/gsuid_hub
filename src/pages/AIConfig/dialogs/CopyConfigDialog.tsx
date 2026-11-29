import { useState } from 'react';
import { Copy } from 'lucide-react';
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
import type { AllConfigItem } from '@/lib/api';

export interface CopyConfigDialogProps {
  t: (key: string, params?: Record<string, string | number>) => string;
  source: AllConfigItem | null;
  allConfigsList: readonly AllConfigItem[];
  onClose: () => void;
  onCopy: (provider: string, sourceName: string, newName: string) => Promise<boolean>;
}

function suggestCopyName(source: string, suffix: string, taken: Set<string>): string {
  const base = `${source}${suffix}`;
  if (!taken.has(base)) return base;
  for (let n = 2; n < 100; n += 1) {
    const candidate = `${base}${n}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}${Date.now()}`;
}

export function CopyConfigDialog({
  t,
  source,
  allConfigsList,
  onClose,
  onCopy,
}: CopyConfigDialogProps) {
  const [draftName, setDraftName] = useState(() => {
    if (!source) return '';
    const takenNamesForSameProvider = new Set(
      allConfigsList
        .filter((item) => item.provider === source.provider)
        .map((item) => item.config_name),
    );
    return suggestCopyName(
      source.config_name,
      t('aiConfig.copyConfigSuffix'),
      takenNamesForSameProvider,
    );
  });
  const [copying, setCopying] = useState(false);

  const confirmCopy = async () => {
    if (!source || copying) return;
    setCopying(true);
    try {
      await onCopy(source.provider, source.config_name, draftName);
    } finally {
      setCopying(false);
    }
  };

  return (
    <Dialog
      open={source !== null}
      onOpenChange={(next) => {
        if (!next && !copying) onClose();
      }}
    >
      <DialogContent className="sm:max-w-[440px] glass-card">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Copy className="w-5 h-5 text-primary" />
            {t('aiConfig.copyConfig')}
          </DialogTitle>
          <DialogDescription>
            {t('aiConfig.copyConfigDesc', { name: source?.config_name ?? '' })}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="copyConfigName" className="font-semibold">
            {t('aiConfig.copyConfigName')}
          </Label>
          <Input
            id="copyConfigName"
            value={draftName}
            autoFocus
            onChange={(e) => setDraftName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void confirmCopy();
              }
            }}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={copying} onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button disabled={copying || !draftName.trim()} onClick={() => void confirmCopy()}>
            {t('common.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
