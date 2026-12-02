const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export interface WindowStatus {
  isOpen: boolean;
  label: string;
  remainingMs: number;
}

export function get24HourWindowStatus(
  lastUserMessageAt: string | null,
  nowMs: number = Date.now(),
): WindowStatus {
  if (!lastUserMessageAt) {
    return {
      isOpen: false,
      label: 'No user message recorded yet',
      remainingMs: 0,
    };
  }
  const lastMs = new Date(lastUserMessageAt).getTime();
  if (Number.isNaN(lastMs)) {
    return { isOpen: false, label: 'Reply window unavailable', remainingMs: 0 };
  }

  const remainingMs = lastMs + TWENTY_FOUR_HOURS_MS - nowMs;
  if (remainingMs <= 0) {
    return {
      isOpen: false,
      label: 'Reply window expired — use an approved template',
      remainingMs: 0,
    };
  }

  const totalMins = Math.floor(remainingMs / 60_000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return {
    isOpen: true,
    label: `Reply window closes in ${hours}h ${mins}m`,
    remainingMs,
  };
}

export interface WaitTimerInfo {
  elapsedMinutes: number;
  label: string;
  urgency: 'normal' | 'warning' | 'overdue';
}

export function getWaitTimerInfo(
  sinceIso: string | null,
  nowMs: number = Date.now(),
): WaitTimerInfo {
  if (!sinceIso) {
    return { elapsedMinutes: 0, label: '0m', urgency: 'normal' };
  }
  const startMs = new Date(sinceIso).getTime();
  if (Number.isNaN(startMs)) {
    return { elapsedMinutes: 0, label: '0m', urgency: 'normal' };
  }
  const diffMins = Math.max(0, Math.floor((nowMs - startMs) / 60_000));
  const hours = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  const label = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

  const urgency = diffMins >= 15 ? 'overdue' : diffMins >= 10 ? 'warning' : 'normal';
  return { elapsedMinutes: diffMins, label, urgency };
}

export function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function isOlderThanDays(iso: string, days = 90, nowMs: number = Date.now()): boolean {
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return false;
  return nowMs - ms > days * 24 * 60 * 60 * 1000;
}
