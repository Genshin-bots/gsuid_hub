import { useState, type ElementType, type ReactNode } from 'react';
import { Brain, User, Users } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Badge } from '@/components/ui/badge';
import { LabelWithHelp } from '@/components/ui/label-with-help';
import type { MemoryScope } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  formatScopeType,
  isValidScopeAvatarUrl,
  resolveMemoryAssetUrl,
  SCOPE_TYPE_LABEL_KEYS,
  scopeFallbackAvatarUrl,
} from './memoryUtils';

/** 详情双列骨架：桌面左栏定宽自滚、右栏自适应自滚；窄屏上下堆叠由外层整体滚动。 */
export const detailAsideClass =
  'min-w-0 border-b border-border/50 bg-muted/20 p-4 md:w-[340px] md:shrink-0 md:overflow-y-auto md:border-b-0 md:border-r lg:w-[360px]';
export const detailMainClass =
  'flex min-w-0 flex-col gap-3 bg-muted/20 p-4 md:min-h-0 md:flex-1 md:overflow-y-auto';

export function ParticipantAvatar({
  name,
  avatarUrl,
  className,
  fallbackIcon: FallbackIcon,
}: {
  name: string;
  avatarUrl?: string;
  className?: string;
  fallbackIcon?: ElementType;
}) {
  const [failed, setFailed] = useState(false);
  const valid = Boolean(avatarUrl && isValidScopeAvatarUrl(avatarUrl) && !failed);
  const resolvedUrl = valid && avatarUrl ? resolveMemoryAssetUrl(avatarUrl) : '';
  return (
    <span
      className={cn(
        'w-5 h-5 rounded-full overflow-hidden bg-primary/15 text-primary flex items-center justify-center text-[10px] font-semibold shrink-0',
        className,
      )}
    >
      {valid ? (
        <img
          src={resolvedUrl}
          alt={name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : FallbackIcon ? (
        <FallbackIcon className="w-3 h-3" />
      ) : (
        (name || '?').slice(0, 1).toUpperCase()
      )}
    </span>
  );
}

/** 详情左栏的 scope 概要：头像 + 名称 + 类型。 */
export function ScopeSummary({ scopeKey, scope }: { scopeKey: string; scope?: MemoryScope }) {
  const { t } = useLanguage();
  const [failed, setFailed] = useState(false);
  const { type, id } = formatScopeType(scopeKey);
  const direct =
    scope?.avatar_url && isValidScopeAvatarUrl(scope.avatar_url) ? scope.avatar_url : '';
  const avatarUrl = direct ? resolveMemoryAssetUrl(direct) : scopeFallbackAvatarUrl(type, id);
  const FallbackIcon = type === 'group' ? Users : type === 'self' ? Brain : User;
  const typeLabel = SCOPE_TYPE_LABEL_KEYS[type] ? t(SCOPE_TYPE_LABEL_KEYS[type]) : type;
  const displayName = scope?.display_name || id;
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-primary/25 bg-primary/10 text-primary">
        {avatarUrl && !failed ? (
          <img
            src={avatarUrl}
            alt={displayName}
            referrerPolicy="no-referrer"
            loading="lazy"
            className="h-full w-full object-cover"
            onError={() => setFailed(true)}
          />
        ) : (
          <FallbackIcon className="h-4 w-4" />
        )}
      </span>
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-sm font-medium" title={displayName}>
            {displayName}
          </span>
          <Badge variant="outline" className="shrink-0 text-[10px]">
            {typeLabel}
          </Badge>
        </div>
        <p className="truncate font-mono text-[11px] text-muted-foreground" title={scopeKey}>
          {scopeKey}
        </p>
      </div>
    </div>
  );
}

/** 详情左栏的小节：标题（说明走问号）+ 内容。 */
export function MemoryInfoSection({
  title,
  help,
  action,
  children,
}: {
  title: string;
  help?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0">
      <div className="flex min-w-0 items-center gap-2">
        <LabelWithHelp
          label={title}
          description={help}
          className="text-xs font-medium text-muted-foreground"
        />
        {action && <div className="ml-auto shrink-0">{action}</div>}
      </div>
      <div className="mt-2 min-w-0">{children}</div>
    </section>
  );
}
