import { useState } from 'react';
import { User, Users } from 'lucide-react';

import { qqAvatarFallback } from '@/lib/qqAvatar';
import { cn } from '@/lib/utils';

export interface TargetAvatarProps {
  kind: 'group' | 'user';
  /** 群号 / QQ 号；数字时用 QQ 头像源兜底 */
  id?: string;
  avatarUrl?: string;
  className?: string;
  iconClassName?: string;
}

/** 群 / 用户目标头像：后端头像优先，数字 id 回退 QQ 头像源，再退化为类型图标。 */
export function TargetAvatar({ kind, id, avatarUrl, className, iconClassName }: TargetAvatarProps) {
  const [failed, setFailed] = useState(false);
  const rawUrl = (avatarUrl || '').trim();
  const backendValid =
    /^https?:\/\//i.test(rawUrl) || rawUrl.startsWith('/api/') || rawUrl.startsWith('data:image/');
  const url = backendValid ? rawUrl : qqAvatarFallback(kind, id);
  const showImage = Boolean(url) && !failed;
  const FallbackIcon = kind === 'group' ? Users : User;

  return (
    <span
      className={cn(
        'flex h-4 w-4 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-primary',
        className,
      )}
    >
      {showImage ? (
        <img
          src={url}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <FallbackIcon className={cn('h-2.5 w-2.5', iconClassName)} />
      )}
    </span>
  );
}
