import { useRef } from 'react';
import { Check, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { ConfigField } from '@/components/config';
import { Button } from '@/components/ui/button';

export interface ServiceAccountJsonFieldProps {
  t: (key: string, params?: Record<string, string | number>) => string;
  value: string;
  onChange: (value: string) => void;
  /** 从上传的 JSON 中检测到 project_id 时回调，供上层在为空时自动回填。 */
  onDetectedProjectId?: (projectId: string) => void;
  placeholder: string;
  disabled?: boolean;
}

/**
 * Vertex AI Service Account 凭证输入（粘贴 JSON / 本地路径 + 客户端读取 .json 文件）。
 * 私钥不经 `/api/assets/upload`，直接读取文本填入受 secret_mask 保护的 `service_account_json` 字段。
 */
export function ServiceAccountJsonField({
  t,
  value,
  onChange,
  onDetectedProjectId,
  placeholder,
  disabled = false,
}: ServiceAccountJsonFieldProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hasInlineJson = value.trim().startsWith('{');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = (await file.text()).trim();
      const parsed: unknown = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('invalid_json');
      }
      onChange(text);
      const rawProject = (parsed as Record<string, unknown>).project_id;
      const projectId = typeof rawProject === 'string' ? rawProject.trim() : '';
      if (projectId) {
        onDetectedProjectId?.(projectId);
        toast.success(
          t('aiConfig.serviceProvider.vertexSaUploadedWithProject', { project: projectId }),
        );
      } else {
        toast.success(t('aiConfig.serviceProvider.vertexSaUploaded'));
      }
    } catch {
      toast.error(t('aiConfig.serviceProvider.vertexSaInvalidJson'));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="flex items-center gap-2 min-w-0">
      <div className="min-w-0 flex-1">
        <ConfigField
          fieldKey="service_account_json"
          field={{
            type: 'password',
            label: 'service_account_json',
            value,
            placeholder,
            description: '',
            disabled,
          }}
          showLabel={false}
          onChange={(_k, v) => onChange(v as string)}
        />
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        disabled={disabled}
        onChange={(e) => void handleFileChange(e)}
      />
      <Button
        type="button"
        variant="outline"
        className="h-10 shrink-0 gap-1.5 px-3 text-xs"
        disabled={disabled}
        onClick={() => fileInputRef.current?.click()}
      >
        {hasInlineJson ? (
          <Check className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <Upload className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
        )}
        <span className="whitespace-nowrap">
          {hasInlineJson
            ? t('aiConfig.serviceProvider.vertexSaLoadedBtn')
            : t('aiConfig.serviceProvider.vertexSaUploadBtn')}
        </span>
      </Button>
    </div>
  );
}
