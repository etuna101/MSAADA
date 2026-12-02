import { describe, expect, it } from 'vitest';
import { get24HourWindowStatus, getWaitTimerInfo, isOlderThanDays } from './time.js';

describe('dashboard time & SLA helpers', () => {
  it('computes 24-hour WhatsApp reply window correctly', () => {
    const now = new Date('2026-12-02T12:00:00.000Z').getTime();
    const open = get24HourWindowStatus('2026-12-02T06:48:00.000Z', now);
    expect(open.isOpen).toBe(true);
    expect(open.label).toBe('Reply window closes in 18h 48m');

    const expired = get24HourWindowStatus('2026-12-01T11:59:00.000Z', now);
    expect(expired.isOpen).toBe(false);
    expect(expired.label).toContain('expired');
  });

  it('marks waiting timer warning at 10 minutes and overdue at 15 minutes', () => {
    const now = new Date('2026-12-02T12:00:00.000Z').getTime();
    expect(getWaitTimerInfo('2026-12-02T11:55:00.000Z', now).urgency).toBe('normal');
    expect(getWaitTimerInfo('2026-12-02T11:49:00.000Z', now).urgency).toBe('warning');
    expect(getWaitTimerInfo('2026-12-02T11:44:00.000Z', now).urgency).toBe('overdue');
  });

  it('flags content older than 90 days', () => {
    const now = new Date('2026-12-02T12:00:00.000Z').getTime();
    expect(isOlderThanDays('2026-08-01T00:00:00.000Z', 90, now)).toBe(true);
    expect(isOlderThanDays('2026-11-15T00:00:00.000Z', 90, now)).toBe(false);
  });
});
