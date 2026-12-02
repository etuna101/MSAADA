import { describe, expect, it } from 'vitest';
import type { CounselorConversationRow } from '@msaada/shared';
import { filterConversationsByTab, sortConversationsForQueue } from './queue.js';

function makeConv(overrides: Partial<CounselorConversationRow>): CounselorConversationRow {
  return {
    id: overrides.id ?? '1',
    session_code: overrides.session_code ?? 'MS-1001',
    display_label: overrides.display_label ?? 'User #1001',
    status: overrides.status ?? 'WAITING_HUMAN',
    language: 'en',
    risk_flag: overrides.risk_flag ?? false,
    assigned_counselor: overrides.assigned_counselor ?? null,
    assigned_counselor_name: null,
    topic_key: null,
    topic_title: null,
    handoff_requested_at: overrides.handoff_requested_at ?? '2026-12-02T10:00:00.000Z',
    claimed_at: null,
    last_user_message_at: '2026-12-02T10:00:00.000Z',
    closed_at: null,
    created_at: '2026-12-02T09:55:00.000Z',
  };
}

describe('queue sorting and tab filtering', () => {
  it('always sorts risk_flag Priority chats first in Waiting queue', () => {
    const olderNormal = makeConv({
      id: 'normal-old',
      risk_flag: false,
      handoff_requested_at: '2026-12-02T08:00:00.000Z',
    });
    const newerPriority = makeConv({
      id: 'risk-new',
      risk_flag: true,
      handoff_requested_at: '2026-12-02T10:30:00.000Z',
    });
    const newerNormal = makeConv({
      id: 'normal-new',
      risk_flag: false,
      handoff_requested_at: '2026-12-02T10:15:00.000Z',
    });

    const sorted = sortConversationsForQueue([olderNormal, newerNormal, newerPriority], 'waiting');
    expect(sorted.map((c) => c.id)).toEqual(['risk-new', 'normal-old', 'normal-new']);
  });

  it('filters Waiting, My chats, and Closed accurately', () => {
    const rows = [
      makeConv({ id: 'w1', status: 'WAITING_HUMAN' }),
      makeConv({ id: 'm1', status: 'HUMAN', assigned_counselor: 'c1' }),
      makeConv({ id: 'm2', status: 'HUMAN', assigned_counselor: 'c2' }),
      makeConv({ id: 'cl1', status: 'CLOSED' }),
    ];

    expect(filterConversationsByTab(rows, 'waiting', 'c1').map((r) => r.id)).toEqual(['w1']);
    expect(filterConversationsByTab(rows, 'mine', 'c1').map((r) => r.id)).toEqual(['m1']);
    expect(filterConversationsByTab(rows, 'closed', 'c1').map((r) => r.id)).toEqual(['cl1']);
  });
});
