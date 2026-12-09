import type { ReactNode } from 'react';
import { CircleAlert, Info, Lightbulb, MessageSquareWarning, TriangleAlert } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { cn } from '@/lib/utils';
import type { GithubAlertType } from '@/lib/githubAlerts';

interface AlertMeta {
  title: string;
  icon: LucideIcon;
  variant: 'default' | 'warning' | 'destructive';
  className?: string;
}

// 标题沿用 GitHub 的英文原文，与仓库页面保持一致
const ALERT_META: Record<GithubAlertType, AlertMeta> = {
  note: {
    title: 'Note',
    icon: Info,
    variant: 'default',
    className: 'glass-alert-tint-info border-sky-500/40',
  },
  tip: {
    title: 'Tip',
    icon: Lightbulb,
    variant: 'default',
    className: 'glass-alert-tint-success border-emerald-500/40',
  },
  important: {
    title: 'Important',
    icon: MessageSquareWarning,
    variant: 'default',
    className: 'glass-alert-tint-accent border-violet-500/40',
  },
  warning: { title: 'Warning', icon: TriangleAlert, variant: 'warning' },
  caution: { title: 'Caution', icon: CircleAlert, variant: 'destructive' },
};

interface MarkdownAlertProps {
  type: GithubAlertType;
  children: ReactNode;
}

export function MarkdownAlert({ type, children }: MarkdownAlertProps) {
  const { title, icon: Icon, variant, className } = ALERT_META[type];
  return (
    <Alert variant={variant} className={cn('my-4', className)}>
      <Icon className="h-4 w-4" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="[&>:first-child]:mt-0 [&>:last-child]:mb-0">
        {children}
      </AlertDescription>
    </Alert>
  );
}
