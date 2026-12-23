import { useState, useRef, useEffect, type ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { NumberInput } from '@/components/ui/number-input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { InputWithDropdown } from '@/components/ui/input-with-dropdown';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { MarkdownTooltip } from './MarkdownTooltip';
import { TimePicker } from '@/components/ui/time-picker';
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
import { Separator } from '@/components/ui/separator';
import { TruncatedText } from '@/components/ui/truncated-text';
import {
  CalendarIcon,
  X,
  Upload,
  Bell,
  CreditCard,
  Settings,
  Clock,
  Cog,
  MessageSquare,
  Image,
  Shield,
  Database,
  Zap,
  Key,
  Loader2,
  Eye,
  FileText,
  Files,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import { format } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { configValuesEqual } from '@/lib/featureUtils';
import { assetsApi, type PluginConfigItem } from '@/lib/api';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { TagsInput } from './TagsInput';
import { SecretInput } from './SecretInput';
import { resolveDividerSubtitle } from './dividerDisplay';
import { ButtonConfigField } from './ButtonConfigField';

// 根据 title 关键词匹配图标
const getTitleIcon = (title: string) => {
  const lowerTitle = title.toLowerCase();

  if (lowerTitle.includes('推送') || lowerTitle.includes('通知') || lowerTitle.includes('消息')) {
    return <Bell className="w-4 h-4" />;
  }
  if (lowerTitle.includes('支付') || lowerTitle.includes('付费') || lowerTitle.includes('购买')) {
    return <CreditCard className="w-4 h-4" />;
  }
  if (lowerTitle.includes('模式')) {
    return <Settings className="w-4 h-4" />;
  }
  if (lowerTitle.includes('定时') || lowerTitle.includes('时间') || lowerTitle.includes('调度')) {
    return <Clock className="w-4 h-4" />;
  }
  if (lowerTitle.includes('安全') || lowerTitle.includes('验证') || lowerTitle.includes('权限')) {
    return <Shield className="w-4 h-4" />;
  }
  if (lowerTitle.includes('数据库') || lowerTitle.includes('存储')) {
    return <Database className="w-4 h-4" />;
  }
  if (lowerTitle.includes('图片') || lowerTitle.includes('图像')) {
    return <Image className="w-4 h-4" />;
  }
  if (lowerTitle.includes('ключ') || lowerTitle.includes('api') || lowerTitle.includes('key')) {
    return <Key className="w-4 h-4" />;
  }
  if (lowerTitle.includes('消息') || lowerTitle.includes('回复')) {
    return <MessageSquare className="w-4 h-4" />;
  }
  if (lowerTitle.includes('性能') || lowerTitle.includes('优化')) {
    return <Zap className="w-4 h-4" />;
  }

  // 默认图标
  return <Cog className="w-4 h-4" />;
};

// 判断字段是否应被视为 secret（启发式检测）
function isSecretField(field: ConfigFieldDefinition): boolean {
  return !!field.secret;
}

// #TODO: Replace with actual API types
export type ConfigFieldType =
  | 'text'
  | 'number'
  | 'boolean'
  | 'select'
  | 'strictselect'
  | 'multiselect'
  | 'list'
  | 'tags'
  | 'date'
  | 'time'
  | 'email'
  | 'url'
  | 'image'
  | 'password'
  | 'divider'
  | 'color'
  | 'fileupload'
  | 'filesupload'
  | 'timerange'
  | 'repeatgroup'
  | 'button';

export interface ConfigButtonState {
  phase: string;
  progress: number;
  message: string;
  fields: Record<string, string>;
}

export interface ConfigButtonStatusField {
  key: string;
  label: string;
}

export type ConfigValue =
  | string
  | number
  | boolean
  | string[]
  | [number, number]
  | [[number, number], [number, number]]
  | ConfigButtonState
  | null;

export interface ConfigFieldDefinition {
  type: ConfigFieldType;
  label: string;
  value: ConfigValue;
  /** 后端下发的默认值；与当前值不同时显示「还原默认值」按钮 */
  default?: ConfigValue;
  options?: string[];
  // strictselect 专用：把枚举原值映射成展示标签（如 zh-cn -> 简体中文），保存仍用原值
  optionLabels?: Record<string, string>;
  placeholder?: string;
  description?: string;
  required?: boolean;
  disabled?: boolean;
  upload_to?: string;
  filename?: string;
  suffix?: string;
  // 新增字段
  secret?: boolean;
  regex?: string;
  min_value?: number;
  max_value?: number;
  rawType?: string; // 原始后端类型标识，用于保存时的类型转换
  // gsrepeatgroup 专用：子字段描述(供 RepeatGroupField 渲染)
  template?: Record<string, PluginConfigItem>;
  // gsbutton
  endpoint?: string;
  buttonLabel?: string;
  level?: string;
  confirmText?: string;
  statusFields?: ConfigButtonStatusField[];
  showProgress?: boolean;
  pollMs?: number;
}

interface ConfigFieldProps {
  fieldKey: string;
  field: ConfigFieldDefinition;
  onChange: (key: string, value: ConfigValue) => void;
  showLabel?: boolean;
  className?: string;
}

export interface ConfigDividerHeadingProps {
  title?: string | null;
  subtitle?: string | null;
  actions?: ReactNode;
  className?: string;
}

/**
 * 配置分节标题 + 分割线（与插件配置页 `gsdivider` 同源）。
 * 供 `ConfigField` 的 divider 与手写分组页面（如 AI 高级设置）共同复用，保证视觉一致。
 */
export function ConfigDividerHeading({
  title,
  subtitle,
  actions,
  className,
}: ConfigDividerHeadingProps) {
  const dividerHeading = title ? (
    <h4 className="inline-flex max-w-[calc(100%-0.25rem)] min-w-0 items-center rounded-sm bg-primary px-3 py-1 text-base font-bold leading-snug tracking-wide text-background">
      <TruncatedText text={title} />
    </h4>
  ) : null;

  if (title && subtitle) {
    return (
      // 分节边界上方的留白必须明显大于普通字段行距（pt-8 + 外层行距），
      // 否则标题/分割线几乎顶到上一组控件，看不出「新一节」的断点。
      <div
        data-config-divider=""
        className={cn('flex w-full flex-col items-start pt-8 pb-2', className)}
      >
        <div className="flex w-full min-w-0 items-center gap-3">
          {dividerHeading}
          {actions != null && <div className="ml-auto shrink-0">{actions}</div>}
        </div>
        <Separator className="my-1.5 w-full" />
        <p className="text-xs text-muted-foreground">{subtitle}</p>
      </div>
    );
  }
  if (title) {
    return (
      <div
        data-config-divider=""
        className={cn('flex w-full items-center gap-3 pt-8 pb-2', className)}
      >
        {dividerHeading}
        <Separator className="flex-1" />
        {actions != null && <div className="shrink-0">{actions}</div>}
      </div>
    );
  }
  if (subtitle) {
    return (
      <div data-config-divider="" className={cn('flex w-full flex-col gap-1 pt-6 pb-2', className)}>
        <Separator className="w-full" />
        <p className="text-xs text-muted-foreground">{subtitle}</p>
      </div>
    );
  }
  return (
    <div data-config-divider="" className={cn('flex w-full items-center pt-6 pb-2', className)}>
      <Separator className="flex-1" />
    </div>
  );
}

export function ConfigField({
  fieldKey,
  field,
  onChange,
  showLabel = true,
  className,
}: ConfigFieldProps) {
  const { t } = useLanguage();
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const value = field.value;

  // 是否为密钥字段（仅由后端 secret 属性决定）
  const isSecret = isSecretField(field);

  // regex 校验状态
  const [regexError, setRegexError] = useState<string | null>(null);

  // 图片删除确认对话框状态
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);

  // 防御性转为字符串，避免后端返回非 string 类型时 .includes('.') 崩溃
  const labelText = field.label == null ? '' : String(field.label);
  const placeholderText = field.placeholder == null ? '' : String(field.placeholder);
  const descriptionText = field.description == null ? '' : String(field.description);

  // Translate label if it's an i18n key (contains a dot), otherwise use as-is
  const displayLabel = labelText.includes('.') ? t(labelText) : labelText;
  const displayPlaceholder = placeholderText
    ? placeholderText.includes('.')
      ? t(placeholderText)
      : placeholderText
    : placeholderText;
  const displayDescription = descriptionText
    ? descriptionText.includes('.')
      ? t(descriptionText)
      : descriptionText
    : descriptionText;

  // regex 校验
  const validateRegex = (val: string) => {
    if (!field.regex) {
      setRegexError(null);
      return true;
    }
    try {
      const re = new RegExp(field.regex);
      if (!re.test(val)) {
        setRegexError(`输入不符合格式要求`);
        return false;
      }
      setRegexError(null);
      return true;
    } catch {
      setRegexError(null);
      return true;
    }
  };

  useEffect(() => {
    if (field.regex && typeof value === 'string') {
      validateRegex(value);
    } else {
      setRegexError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field.regex, value]);

  const isDividerField = field.type === 'divider';

  // ============================================================
  // 密码/secret 输入框（带眼睛切换；不用 type=password，避免浏览器自动填充）
  // ============================================================
  const renderSecretInput = () => {
    return (
      <SecretInput
        value={String(value ?? '')}
        onChange={(val) => {
          onChange(fieldKey, val);
          if (field.regex) validateRegex(val);
        }}
        placeholder={displayPlaceholder || `输入${displayLabel}`}
        disabled={field.disabled}
        className={cn(regexError && 'border-destructive focus-visible:ring-destructive')}
      />
    );
  };

  // ============================================================
  // 主渲染
  // ============================================================
  const renderField = () => {
    // Divider 类型
    if (field.type === 'divider') {
      // 标题：后端 GsDivider.data（value）；空则回退 title（label）
      // 副标题：GsDivider.desc，小字放在标题下面（与后端 39-plugin-config-types 一致）
      const dividerTitle = typeof value === 'string' && value ? value : displayLabel || null;
      const dividerSubtitle = resolveDividerSubtitle(descriptionText, dividerTitle, fieldKey);

      return <ConfigDividerHeading title={dividerTitle} subtitle={dividerSubtitle} />;
    }

    switch (field.type) {
      // ----------------------------------------------------------
      // 文本类：text / email / url / password
      // ----------------------------------------------------------
      case 'text':
      case 'email':
      case 'url':
      case 'password':
        if (isSecret || field.type === 'password') {
          return renderSecretInput();
        }
        return (
          <div className="relative">
            <Input
              type={field.type === 'email' ? 'email' : field.type === 'url' ? 'url' : 'text'}
              value={value as string}
              onChange={(e) => {
                onChange(fieldKey, e.target.value);
                if (field.regex) validateRegex(e.target.value);
              }}
              placeholder={displayPlaceholder || `输入${displayLabel}`}
              disabled={field.disabled}
              className={cn(
                'bg-background h-10',
                regexError && 'border-destructive focus-visible:ring-destructive',
              )}
            />
            {regexError && (
              <div className="absolute -bottom-5 left-0 flex items-center gap-1 text-destructive text-xs">
                <AlertCircle className="w-3 h-3" />
                <span>{regexError}</span>
              </div>
            )}
          </div>
        );

      // ----------------------------------------------------------
      // 数字
      // ----------------------------------------------------------
      case 'number': {
        return (
          <NumberInput
            value={value === undefined || value === null ? '' : (value as number | string)}
            allowFloat
            min={field.min_value}
            max={field.max_value}
            placeholder={displayPlaceholder}
            disabled={field.disabled}
            onValueChange={(next) => {
              onChange(fieldKey, next);
            }}
            onBlur={() => {
              if (typeof value !== 'number') {
                const parsed = Number(value);
                const fallback = field.min_value ?? 0;
                onChange(fieldKey, Number.isNaN(parsed) ? fallback : parsed);
              }
            }}
            className="bg-background"
          />
        );
      }

      // ----------------------------------------------------------
      // 布尔开关
      // ----------------------------------------------------------
      case 'boolean':
        return (
          // 窄屏靠上对齐：开关在 40px 盒子里居中时，标签→开关是 16px，
          // 而输入框类字段是 8px —— 同一列里两种字段的行间距对不上。
          // 靠上后开关与同排输入框的顶边齐平，标签间距统一为 8px。
          // 桌面保持居中，视觉不变。
          <div className="flex h-10 items-start sm:items-center">
            <Switch
              checked={value as boolean}
              onCheckedChange={(checked) => onChange(fieldKey, checked)}
              disabled={field.disabled}
            />
          </div>
        );

      // ----------------------------------------------------------
      // 下拉选择
      // ----------------------------------------------------------
      case 'select':
        if (field.options && field.options.length > 0) {
          return (
            <InputWithDropdown
              value={String(value ?? '')}
              onChange={(val) => onChange(fieldKey, val)}
              options={field.options}
              placeholder={displayPlaceholder || '请选择'}
              inputPlaceholder={displayPlaceholder || '请输入或选择'}
              disabled={field.disabled}
            />
          );
        }
        return (
          <Input
            value={String(value ?? '')}
            onChange={(e) => onChange(fieldKey, e.target.value)}
            placeholder={displayPlaceholder || `输入${displayLabel}`}
            disabled={field.disabled}
            className="bg-background h-10"
          />
        );

      // ----------------------------------------------------------
      // 严格下拉：只能选 options 中的值，不允许自由输入
      // ----------------------------------------------------------
      case 'strictselect':
        return (
          <Select
            value={String(value ?? '')}
            onValueChange={(val) => onChange(fieldKey, val)}
            disabled={field.disabled}
          >
            <SelectTrigger className="bg-background h-10">
              <SelectValue placeholder={displayPlaceholder || t('common.pleaseSelect')} />
            </SelectTrigger>
            <SelectContent>
              {(field.options ?? []).map((option) => (
                <SelectItem key={option} value={option}>
                  {field.optionLabels?.[option] ?? option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );

      // ----------------------------------------------------------
      // 多选标签
      // ----------------------------------------------------------
      case 'multiselect':
        return (
          <TagsInput
            value={
              Array.isArray(value) && value.every((v) => typeof v === 'string')
                ? (value as string[])
                : []
            }
            onChange={(newValue) => onChange(fieldKey, newValue)}
            placeholder={displayPlaceholder || '输入并回车添加...'}
            disabled={field.disabled}
            options={field.options}
          />
        );

      // ----------------------------------------------------------
      // 日期选择器
      // ----------------------------------------------------------
      case 'date':
        return (
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className={cn(
                  'ui-field-trigger w-full justify-start text-left bg-background h-10 hover:text-foreground',
                  !value && 'text-muted-foreground',
                )}
                disabled={field.disabled}
              >
                <CalendarIcon className="mr-2 h-4 w-4" />
                {value ? format(new Date(value as string), 'PPP', { locale: zhCN }) : '选择日期'}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0">
              <Calendar
                mode="single"
                selected={value ? new Date(value as string) : undefined}
                onSelect={(date) => onChange(fieldKey, date?.toISOString().split('T')[0] || '')}
                className="pointer-events-auto"
              />
            </PopoverContent>
          </Popover>
        );

      // ----------------------------------------------------------
      // 时间选择器（单个时间点）
      // ----------------------------------------------------------
      case 'time':
        return (
          <TimePicker
            value={value as string | [number, number]}
            onChange={(val) => onChange(fieldKey, val)}
            disabled={field.disabled}
          />
        );

      // ----------------------------------------------------------
      // 时间范围选择器（两个 TimePicker 组合）
      // ----------------------------------------------------------
      case 'timerange': {
        const timeRange =
          Array.isArray(value) && value.length === 2
            ? (value as [[number, number], [number, number]])
            : ([
                [0, 0],
                [23, 59],
              ] as [[number, number], [number, number]]);

        return (
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <TimePicker
                value={timeRange[0]}
                onChange={(val) => onChange(fieldKey, [val, timeRange[1]])}
                disabled={field.disabled}
              />
            </div>
            <span className="text-muted-foreground text-sm shrink-0 px-1">至</span>
            <div className="flex-1">
              <TimePicker
                value={timeRange[1]}
                onChange={(val) => onChange(fieldKey, [timeRange[0], val])}
                disabled={field.disabled}
              />
            </div>
          </div>
        );
      }

      // ----------------------------------------------------------
      // 标签输入
      // ----------------------------------------------------------
      case 'list':
      case 'tags':
        return (
          <TagsInput
            value={
              Array.isArray(value) && value.every((v) => typeof v === 'string')
                ? (value as string[])
                : []
            }
            onChange={(newValue) => onChange(fieldKey, newValue)}
            placeholder={displayPlaceholder}
            disabled={field.disabled}
            options={field.options}
          />
        );

      // ----------------------------------------------------------
      // 颜色选择器（主题化 Popover）
      // ----------------------------------------------------------
      case 'color': {
        const hexValue = typeof value === 'string' && value ? value : '#000000';
        const displayColor = hexValue.length >= 7 ? hexValue.substring(0, 7) : hexValue;

        return (
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className="ui-field-trigger w-full justify-start text-left bg-background h-10 gap-2 hover:text-foreground"
                disabled={field.disabled}
              >
                <div
                  className="w-5 h-5 rounded border border-border/50 shrink-0"
                  style={{ backgroundColor: displayColor }}
                />
                <span className="font-mono text-sm">{hexValue}</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-64 p-4 space-y-3">
              <div className="flex items-center gap-3">
                <div
                  className="w-12 h-12 rounded-lg border border-border/50 shadow-inner"
                  style={{ backgroundColor: displayColor }}
                />
                <div className="flex-1">
                  <Label className="text-xs text-muted-foreground mb-1 block">HEX 颜色值</Label>
                  <Input
                    type="text"
                    value={hexValue}
                    onChange={(e) => {
                      let val = e.target.value;
                      if (!val.startsWith('#')) val = `#${val}`;
                      onChange(fieldKey, val);
                    }}
                    placeholder="#RRGGBB"
                    disabled={field.disabled}
                    className="bg-background h-9 font-mono text-sm"
                  />
                </div>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">拾色器</Label>
                <input
                  type="color"
                  value={displayColor}
                  onChange={(e) => onChange(fieldKey, e.target.value)}
                  disabled={field.disabled}
                  className="w-full h-10 rounded-md border border-border cursor-pointer bg-transparent p-1 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded [&::-webkit-color-swatch]:border-0"
                />
              </div>
            </PopoverContent>
          </Popover>
        );
      }

      // ----------------------------------------------------------
      // 文件上传（紧凑单行布局，与其他 input 框高度一致）
      // ----------------------------------------------------------
      case 'fileupload':
      case 'filesupload': {
        const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
          const files = e.target.files;
          if (!files || files.length === 0) return;

          setIsUploading(true);
          try {
            if (field.type === 'filesupload') {
              const paths: string[] = [];
              for (let i = 0; i < files.length; i++) {
                const data = await assetsApi.upload(files[i], (value as string) || field.upload_to);
                paths.push(data.path);
              }
              onChange(fieldKey, paths.length > 0 ? (value as string) || field.upload_to : '');
              toast.success(`${files.length} 个文件已上传`);
            } else {
              const targetFilename =
                field.filename && field.suffix ? `${field.filename}.${field.suffix}` : undefined;
              const data = await assetsApi.upload(files[0], field.upload_to, targetFilename);
              onChange(fieldKey, data.path);
              toast.success('文件已上传并更新配置');
            }
          } catch (error) {
            toast.error(error instanceof Error ? error.message : '上传失败');
          } finally {
            setIsUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
          }
        };

        const isMultiple = field.type === 'filesupload';
        const acceptSuffix = field.suffix ? `.${field.suffix}` : undefined;

        return (
          <>
            <input
              type="file"
              ref={fileInputRef}
              className="hidden"
              accept={acceptSuffix}
              multiple={isMultiple}
              onChange={handleFileChange}
              disabled={field.disabled || isUploading}
            />
            <Button
              variant="outline"
              className="w-full h-10 gap-2 justify-start text-left font-normal"
              disabled={field.disabled || isUploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {isUploading ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : isMultiple ? (
                <Files className="w-4 h-4 shrink-0 text-muted-foreground" />
              ) : (
                <FileText className="w-4 h-4 shrink-0 text-muted-foreground" />
              )}
              <span className={cn('truncate flex-1', !value && 'text-muted-foreground')}>
                {isUploading
                  ? '正在上传...'
                  : value
                    ? String(value)
                    : isMultiple
                      ? '上传文件（批量）'
                      : '上传文件'}
              </span>
              {value && !isUploading && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange(fieldKey, '');
                  }}
                  className="p-0.5 hover:bg-destructive/10 hover:text-destructive rounded transition-colors shrink-0"
                  disabled={field.disabled}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
              {!isUploading && <Upload className="w-4 h-4 shrink-0 text-muted-foreground" />}
            </Button>
          </>
        );
      }

      // ----------------------------------------------------------
      // 图片上传
      // ----------------------------------------------------------
      // 图片上传（紧凑单行布局）
      // ----------------------------------------------------------
      case 'image': {
        const previewUrl = assetsApi.getPreviewUrl(value as string);

        const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
          const file = e.target.files?.[0];
          if (!file) return;

          setIsUploading(true);
          try {
            const targetFilename =
              field.filename && field.suffix ? `${field.filename}.${field.suffix}` : undefined;
            const data = await assetsApi.upload(file, field.upload_to, targetFilename);
            onChange(fieldKey, data.path);
            toast.success('图片已上传并更新配置');
          } catch (error) {
            toast.error(error instanceof Error ? error.message : '未知错误');
          } finally {
            setIsUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
          }
        };

        const handleDeleteClick = () => {
          setShowDeleteDialog(true);
        };

        const handleConfirmDelete = async () => {
          if (value) {
            try {
              await assetsApi.delete(value as string);
              onChange(fieldKey, '');
              toast.success('图片已从服务器删除');
            } catch (error) {
              const errorMsg = error instanceof Error ? error.message : '';
              toast.error(errorMsg ? `无法删除图片: ${errorMsg}` : '无法删除图片，请稍后重试');
            }
          } else {
            onChange(fieldKey, '');
          }
          setShowDeleteDialog(false);
        };

        return (
          <>
            <input
              type="file"
              ref={fileInputRef}
              className="hidden"
              accept="image/*"
              onChange={handleImageFileChange}
              disabled={field.disabled || isUploading}
            />
            <Button
              variant="outline"
              className="w-full h-10 gap-2 justify-start text-left font-normal"
              disabled={field.disabled || isUploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {isUploading ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : value ? (
                <div className="w-6 h-6 rounded border border-border/50 overflow-hidden shrink-0 bg-muted/30">
                  <img
                    src={previewUrl}
                    alt=""
                    className="w-full h-full object-contain"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src =
                        'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9ImN1cnJlbnRDb2xvciIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiPjxyZWN0IHdpZHRoPSIxOCIgaGVpZ2h0PSIxOCIgeD0iMyIgeT0iMyIgcng9IjIiIHJ5PSIyIi8+PHBhdGggZD0ibTIxIDE1LTUtNS02IDYiLz48Y2lyY2xlIGN4PSI5IiBjeT0iOSIgcj0iMiIvPjwvc3ZnPg==';
                    }}
                  />
                </div>
              ) : (
                <Image className="w-4 h-4 shrink-0 text-muted-foreground" />
              )}
              <span className={cn('truncate flex-1', !value && 'text-muted-foreground')}>
                {isUploading ? '正在上传...' : value ? String(value) : '上传图片'}
              </span>
              {value && !isUploading && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteClick();
                  }}
                  className="p-0.5 hover:bg-destructive/10 hover:text-destructive rounded transition-colors shrink-0"
                  disabled={field.disabled}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
              {!isUploading && <Upload className="w-4 h-4 shrink-0 text-muted-foreground" />}
            </Button>

            <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>确认删除图片</AlertDialogTitle>
                  <AlertDialogDescription>
                    确定要删除这张图片吗？删除后图片会从服务器上永久移除，无法恢复。
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>取消</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={handleConfirmDelete}
                    className="bg-destructive hover:bg-destructive/90"
                  >
                    删除
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        );
      }

      // ----------------------------------------------------------
      // 默认兜底
      // ----------------------------------------------------------
      default:
        return (
          <Input
            value={String(value ?? '')}
            onChange={(e) => onChange(fieldKey, e.target.value)}
            disabled={field.disabled}
            className="bg-background h-10"
          />
        );
    }
  };

  // Divider 类型：不需要 Label，直接渲染；作为首项时清掉上方分节留白
  if (isDividerField) {
    return (
      <div className={cn('col-span-full first:[&>[data-config-divider]]:pt-0', className)}>
        {renderField()}
      </div>
    );
  }

  if (field.type === 'button') {
    return (
      <div className={cn('col-span-full space-y-1', className)}>
        {showLabel && (
          <Label className="text-sm font-medium text-muted-foreground flex h-5 min-w-0 items-center gap-2">
            <span className="flex shrink-0 items-center">{getTitleIcon(displayLabel)}</span>
            <TruncatedText text={displayLabel} />
            {displayDescription && (
              <span className="shrink-0">
                <MarkdownTooltip content={displayDescription} side="top" className="max-w-xs" />
              </span>
            )}
          </Label>
        )}
        <ButtonConfigField field={field} />
      </div>
    );
  }

  const canResetToDefault =
    field.default !== undefined && !field.disabled && !configValuesEqual(value, field.default);

  return (
    <TooltipProvider delayDuration={100}>
      <div className={cn('flex flex-col', className)}>
        {showLabel && (
          /*
           * 标题永远单行：过长用省略号截断，**绝不折行**。
           * 折行会把整行控件顶歪 —— 两列网格里尤其明显（同排另一个字段的控件
           * 还停在原位，一高一低）。min-w-0 + truncate 是关键：光加 truncate
           * 不加 min-w-0，flex item 仍拒绝收缩，文字照样撑出容器换行。
           * 原先的 h-auto sm:h-5 更是把折行的第二行溢出到 20px 的盒子里。
           */
          <Label className="text-sm font-medium text-muted-foreground mb-2 flex h-5 min-w-0 items-center gap-2">
            <span className="flex shrink-0 items-center">{getTitleIcon(displayLabel)}</span>
            <TruncatedText text={displayLabel} />
            {field.required && <span className="shrink-0 text-destructive ml-1">*</span>}
            {isSecret && (
              <span className="shrink-0 inline-flex h-4 items-center gap-0.5 text-[10px] leading-none px-1.5 rounded-full border border-amber-500/50 text-amber-600 dark:text-amber-400 bg-amber-500/5 whitespace-nowrap">
                <Eye className="w-2.5 h-2.5" />
                密钥
              </span>
            )}
            {displayDescription && (
              <span className="shrink-0">
                <MarkdownTooltip content={displayDescription} side="top" className="max-w-xs" />
              </span>
            )}
            {canResetToDefault && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => onChange(fieldKey, field.default as ConfigValue)}
                    className="ml-auto inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground/70 transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={t('common.resetToDefault')}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top">{t('common.resetToDefault')}</TooltipContent>
              </Tooltip>
            )}
          </Label>
        )}
        {renderField()}
      </div>
    </TooltipProvider>
  );
}
