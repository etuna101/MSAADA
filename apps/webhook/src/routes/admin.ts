import express, { type Request, type Response, type Router } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { logger, maskId } from '../lib/logger.js';
import type { MsaadaStore } from '../lib/store.js';
import type { AuthVerifier } from './send.js';

const InviteCounselorSchema = z.object({
  email: z.string().email(),
  displayName: z.string().trim().min(2).max(100),
  role: z.enum(['counselor', 'coordinator', 'admin']),
});

export interface AdminRouterDeps {
  store: MsaadaStore;
  auth: AuthVerifier;
  supabaseAdmin?: SupabaseClient;
}

export function createAdminRouter(deps: AdminRouterDeps): Router {
  const router = express.Router();
  router.use(express.json({ limit: '32kb' }));

  router.post('/api/admin/counselors/invite', async (req: Request, res: Response) => {
    const authHeader = req.header('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing bearer token' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const verified = await deps.auth.verifyBearerToken(token);
    if (!verified) {
      res.status(401).json({ error: 'Invalid token' });
      return;
    }

    const actor = await deps.store.getActiveCounselor(verified.userId);
    if (!actor || actor.role !== 'admin') {
      res.status(403).json({ error: 'Admin role required' });
      return;
    }

    const parsed = InviteCounselorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request', details: parsed.error.flatten() });
      return;
    }

    if (!deps.supabaseAdmin) {
      res.status(503).json({ error: 'Supabase admin client not configured' });
      return;
    }

    try {
      const { data, error } = await deps.supabaseAdmin.auth.admin.inviteUserByEmail(
        parsed.data.email,
        {
          data: { display_name: parsed.data.displayName },
        },
      );

      if (error || !data.user) {
        res.status(400).json({ error: error?.message ?? 'Invite failed' });
        return;
      }

      const { error: upsertErr } = await deps.supabaseAdmin.from('counselors').upsert({
        user_id: data.user.id,
        display_name: parsed.data.displayName,
        role: parsed.data.role,
        active: true,
      });

      if (upsertErr) {
        res.status(500).json({ error: upsertErr.message });
        return;
      }

      await deps.store.writeAuditLog({
        actor: actor.user_id,
        action: 'ADMIN_INVITE_COUNSELOR',
        target: data.user.id,
        metadata: { role: parsed.data.role },
      });

      logger.info('admin_invited_counselor', { targetId: maskId(data.user.id) });
      res.status(201).json({ userId: data.user.id, role: parsed.data.role });
    } catch (err) {
      logger.error('admin_invite_error', {
        message: err instanceof Error ? err.message : 'unknown',
      });
      res.status(500).json({ error: 'Failed to invite counsellor' });
    }
  });

  return router;
}
