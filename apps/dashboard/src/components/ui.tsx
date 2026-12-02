import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react';
import type { ConversationStatus } from '@msaada/shared';

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
}) {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
  const sizes = {
    sm: 'px-3 py-1.5 text-sm',
    md: 'px-4 py-2 text-sm',
  };
  const variants = {
    primary: 'bg-primary text-white hover:bg-primary-hover shadow-sm',
    secondary:
      'bg-surface text-ink border border-border hover:bg-surface-muted shadow-sm',
    ghost: 'text-muted hover:text-ink hover:bg-surface-muted',
    danger: 'bg-priority-bg text-priority-fg border border-priority-fg/20 hover:opacity-90',
  };
  return (
    <button
      className={cn(base, sizes[size], variants[variant], className)}
      {...props}
    />
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-primary',
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-primary',
        className,
      )}
      {...props}
    />
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'rounded-lg border border-border bg-surface shadow-sm',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function PriorityBadge() {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md bg-priority-bg px-2 py-0.5 text-xs font-semibold text-priority-fg"
      role="status"
    >
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Priority</span>
    </span>
  );
}

export function StatusBadge({ status }: { status: ConversationStatus }) {
  if (status === 'WAITING_HUMAN') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-waiting-bg px-2.5 py-1 text-xs font-medium text-waiting-fg">
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Waiting</span>
      </span>
    );
  }
  if (status === 'HUMAN') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-active-bg px-2.5 py-1 text-xs font-medium text-active-fg">
        <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Active chat</span>
      </span>
    );
  }
  if (status === 'CLOSED') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-surface-muted px-2.5 py-1 text-xs font-medium text-muted">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Closed</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-surface-muted px-2.5 py-1 text-xs font-medium text-muted">
      <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-4" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-16 animate-pulse rounded-lg border border-border bg-surface-muted"
        />
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
}: {
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center p-8 text-center">
      <div className="mb-3 rounded-full bg-surface-muted p-3 text-muted">{icon}</div>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <p className="mt-1 max-w-xs text-sm text-muted">{description}</p>
    </div>
  );
}
