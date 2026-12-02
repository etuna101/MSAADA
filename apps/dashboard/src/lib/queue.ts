import type { CounselorConversationRow } from '@msaada/shared';

export type QueueTab = 'waiting' | 'mine' | 'closed';

/**
 * Sorts conversations so Priority (risk_flag = true) chats ALWAYS appear first.
 * Within the same priority tier:
 *  - Waiting: oldest handoff_requested_at first (FIFO SLA)
 *  - Active / Closed: newest activity first
 */
export function sortConversationsForQueue(
  rows: CounselorConversationRow[],
  tab: QueueTab,
): CounselorConversationRow[] {
  return [...rows].sort((a, b) => {
    if (a.risk_flag !== b.risk_flag) {
      return a.risk_flag ? -1 : 1;
    }

    if (tab === 'waiting') {
      const aTime = new Date(a.handoff_requested_at ?? a.created_at).getTime();
      const bTime = new Date(b.handoff_requested_at ?? b.created_at).getTime();
      return aTime - bTime;
    }

    const aRecent = new Date(a.last_user_message_at ?? a.claimed_at ?? a.created_at).getTime();
    const bRecent = new Date(b.last_user_message_at ?? b.claimed_at ?? b.created_at).getTime();
    return bRecent - aRecent;
  });
}

export function filterConversationsByTab(
  rows: CounselorConversationRow[],
  tab: QueueTab,
  counselorUserId: string | undefined,
): CounselorConversationRow[] {
  const filtered = rows.filter((row) => {
    if (tab === 'waiting') return row.status === 'WAITING_HUMAN';
    if (tab === 'mine') {
      return (
        row.status === 'HUMAN' && (!counselorUserId || row.assigned_counselor === counselorUserId)
      );
    }
    return row.status === 'CLOSED';
  });
  return sortConversationsForQueue(filtered, tab);
}
