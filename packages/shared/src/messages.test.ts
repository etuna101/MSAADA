import { describe, expect, it } from 'vitest';
import { formatLastVerifiedDate, formatVerifiedResourceReply, getMessages } from './messages.js';

describe('formatLastVerifiedDate', () => {
  it('formats ISO date strings cleanly in DD MMM YYYY UTC', () => {
    expect(formatLastVerifiedDate('2026-11-15T10:30:00.000Z')).toBe('15 Nov 2026');
  });

  it('handles invalid dates gracefully', () => {
    expect(formatLastVerifiedDate('not-a-date')).toBe('Unknown date');
  });
});

describe('formatVerifiedResourceReply', () => {
  it('appends Last verified date and R8 emergency disclaimer', () => {
    const chunks = formatVerifiedResourceReply({
      title: 'Exam stress',
      body: 'Take short breaks every 45 minutes and breathe slowly.',
      lastVerifiedAt: '2026-10-05T00:00:00Z',
      helpline: '1199',
      lang: 'en',
    });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toContain('Last verified: 05 Oct 2026');
    expect(chunks[0]).toContain(
      'This is not an emergency service. If you are in danger or thinking of harming yourself, call the national helpline: 1199.',
    );
  });

  it('splits long bodies into two messages and includes footer on the second message', () => {
    const longBody = Array.from(
      { length: 12 },
      (_, i) => `Paragraph ${i + 1}: ` + 'x'.repeat(110),
    ).join('\n\n');
    const chunks = formatVerifiedResourceReply({
      title: 'Sleep',
      body: longBody,
      lastVerifiedAt: '2026-10-05T00:00:00Z',
      helpline: '1199',
    });
    expect(chunks).toHaveLength(2);
    expect(chunks[1]).toContain('Last verified: 05 Oct 2026');
    expect(chunks[1]).toContain('This is not an emergency service.');
  });

  it('marks Kiswahili copy as NEEDS NATIVE REVIEW', () => {
    const sw = getMessages('sw');
    expect(sw.welcome).toContain('NEEDS NATIVE REVIEW');
  });
});
