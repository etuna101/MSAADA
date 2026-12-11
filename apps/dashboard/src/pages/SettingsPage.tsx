import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, Shield, UserPlus } from 'lucide-react';
import type { CounselorRole, CounselorRow, ServiceHoursConfig } from '@msaada/shared';
import { useAuth } from '../context/AuthContext.js';
import { supabase, WEBHOOK_API_URL } from '../lib/supabase.js';
import { Button, Card, Input, LoadingSkeleton, Textarea } from '../components/ui.js';

interface ConfigRow {
  key: string;
  value: Record<string, unknown>;
}

export function SettingsPage() {
  const { session, counselor } = useAuth();
  const qc = useQueryClient();

  const [helpline, setHelpline] = useState('');
  const [hoursLabel, setHoursLabel] = useState('Mon to Fri, 8am to 8pm');
  const [openHour, setOpenHour] = useState(8);
  const [closeHour, setCloseHour] = useState(20);
  const [retentionDays, setRetentionDays] = useState(30);
  const [extraKeywords, setExtraKeywords] = useState('');
  const [privacyEn, setPrivacyEn] = useState('');
  const [privacySw, setPrivacySw] = useState('');

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<CounselorRole>('counselor');

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const configQuery = useQuery({
    queryKey: ['app_config'],
    queryFn: async () => {
      const res = await supabase.from('app_config').select('key, value').returns<ConfigRow[]>();
      if (res.error) throw new Error(res.error.message);
      return res.data ?? [];
    },
  });

  const counselorsQuery = useQuery({
    queryKey: ['all_counselors'],
    queryFn: async () => {
      const res = await supabase
        .from('counselors')
        .select('*')
        .order('display_name', { ascending: true })
        .returns<CounselorRow[]>();
      if (res.error) throw new Error(res.error.message);
      return res.data ?? [];
    },
  });

  useEffect(() => {
    if (!configQuery.data) return;
    const map = new Map(configQuery.data.map((r) => [r.key, r.value]));
    const h = map.get('national_helpline');
    if (typeof h?.number === 'string') setHelpline(h.number);

    const sh = map.get('service_hours') as Partial<ServiceHoursConfig> | undefined;
    if (sh) {
      if (typeof sh.displayLabel === 'string') setHoursLabel(sh.displayLabel);
      if (typeof sh.openHour === 'number') setOpenHour(sh.openHour);
      if (typeof sh.closeHour === 'number') setCloseHour(sh.closeHour);
    }

    const ret = map.get('retention_days');
    if (typeof ret?.days === 'number') setRetentionDays(ret.days);

    const rk = map.get('risk_keywords');
    if (Array.isArray(rk?.extraKeywords)) {
      setExtraKeywords(rk.extraKeywords.filter((x) => typeof x === 'string').join(', '));
    }

    const pn = map.get('privacy_notice');
    if (typeof pn?.en === 'string') setPrivacyEn(pn.en);
    if (typeof pn?.sw === 'string') setPrivacySw(pn.sw);
  }, [configQuery.data]);

  async function saveSettings(e: FormEvent) {
    e.preventDefault();
    if (!counselor) return;
    setStatusMsg(null);
    setErrorMsg(null);

    const updates = [
      {
        key: 'national_helpline',
        value: { number: helpline.trim() },
        updated_by: counselor.user_id,
      },
      {
        key: 'service_hours',
        value: {
          timezone: 'Africa/Nairobi',
          days: [1, 2, 3, 4, 5],
          openHour,
          openMinute: 0,
          closeHour,
          closeMinute: 0,
          displayLabel: hoursLabel.trim(),
        },
        updated_by: counselor.user_id,
      },
      {
        key: 'retention_days',
        value: { days: retentionDays },
        updated_by: counselor.user_id,
      },
      {
        key: 'risk_keywords',
        value: {
          extraKeywords: extraKeywords
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean),
        },
        updated_by: counselor.user_id,
      },
      {
        key: 'privacy_notice',
        value: { en: privacyEn.trim(), sw: privacySw.trim() },
        updated_by: counselor.user_id,
      },
    ];

    for (const row of updates) {
      const { error } = await supabase.from('app_config').upsert(row, { onConflict: 'key' });
      if (error) {
        setErrorMsg(error.message);
        return;
      }
    }

    await supabase.from('audit_log').insert({
      actor: counselor.user_id,
      action: 'ADMIN_UPDATE_SETTINGS',
      target: 'app_config',
    });

    setStatusMsg('Settings saved.');
    await qc.invalidateQueries({ queryKey: ['app_config'] });
  }

  async function toggleCounselorActive(target: CounselorRow) {
    if (!counselor) return;
    setErrorMsg(null);
    const { error } = await supabase
      .from('counselors')
      .update({ active: !target.active })
      .eq('user_id', target.user_id);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    await supabase.from('audit_log').insert({
      actor: counselor.user_id,
      action: target.active ? 'ADMIN_DEACTIVATE_COUNSELOR' : 'ADMIN_ACTIVATE_COUNSELOR',
      target: target.user_id,
    });

    await qc.invalidateQueries({ queryKey: ['all_counselors'] });
  }

  async function inviteCounselor(e: FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`${WEBHOOK_API_URL}/api/admin/counselors/invite`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token ?? ''}`,
        },
        body: JSON.stringify({
          email: inviteEmail.trim(),
          displayName: inviteName.trim(),
          role: inviteRole,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Could not send invite.');
        return;
      }
      setInviteEmail('');
      setInviteName('');
      setStatusMsg('Invitation sent.');
      await qc.invalidateQueries({ queryKey: ['all_counselors'] });
    } catch {
      setErrorMsg('Failed to reach webhook admin endpoint.');
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-semibold text-ink">Settings</h1>
        <p className="text-sm text-muted">
          Configure helpline details, service hours, retention rules, risk keywords, and counsellor
          accounts.
        </p>
      </div>

      {statusMsg && (
        <div
          role="status"
          className="rounded-lg border border-active-fg/30 bg-active-bg px-4 py-2.5 text-sm text-active-fg"
        >
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-priority-fg/30 bg-priority-bg px-4 py-2.5 text-sm text-priority-fg"
        >
          {errorMsg}
        </div>
      )}

      {configQuery.isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <Card className="p-6">
          <form onSubmit={(e) => void saveSettings(e)} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium text-ink">
                  National helpline number
                </label>
                <Input
                  required
                  value={helpline}
                  onChange={(e) => setHelpline(e.target.value)}
                  placeholder="e.g. 1199"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-ink">
                  Message retention (days after close)
                </label>
                <Input
                  type="number"
                  min={1}
                  max={365}
                  required
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(Number(e.target.value))}
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-ink">
                  Service hours label
                </label>
                <Input
                  required
                  value={hoursLabel}
                  onChange={(e) => setHoursLabel(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-medium text-ink">
                    Open hour (0–23)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    max={23}
                    value={openHour}
                    onChange={(e) => setOpenHour(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-ink">
                    Close hour (0–23)
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={23}
                    value={closeHour}
                    onChange={(e) => setCloseHour(Number(e.target.value))}
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-ink">
                Additional risk keywords (comma-separated)
              </label>
              <Input
                value={extraKeywords}
                onChange={(e) => setExtraKeywords(e.target.value)}
                placeholder="hopeless, cannot go on"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium text-ink">
                  Privacy notice (English)
                </label>
                <Textarea
                  rows={3}
                  value={privacyEn}
                  onChange={(e) => setPrivacyEn(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-ink">
                  Privacy notice (Kiswahili)
                </label>
                <Textarea
                  rows={3}
                  value={privacySw}
                  onChange={(e) => setPrivacySw(e.target.value)}
                />
              </div>
            </div>

            <Button type="submit">
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>Save configuration</span>
            </Button>
          </form>
        </Card>
      )}

      {/* Counsellor Account Management */}
      <Card className="p-6">
        <div className="mb-4 flex items-center gap-2">
          <Shield className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2 className="text-base font-semibold text-ink">Counsellor accounts</h2>
        </div>

        <form onSubmit={(e) => void inviteCounselor(e)} className="mb-6 grid gap-3 sm:grid-cols-4">
          <Input
            type="email"
            required
            placeholder="Email address"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
          />
          <Input
            required
            placeholder="Display name"
            value={inviteName}
            onChange={(e) => setInviteName(e.target.value)}
          />
          <select
            aria-label="Role"
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value as CounselorRole)}
            className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink"
          >
            <option value="counselor">Counsellor</option>
            <option value="coordinator">Coordinator</option>
            <option value="admin">Admin</option>
          </select>
          <Button type="submit">
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>Invite</span>
          </Button>
        </form>

        <div className="divide-y divide-border rounded-lg border border-border">
          {(counselorsQuery.data ?? []).map((c) => (
            <div
              key={c.user_id}
              className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm"
            >
              <div>
                <div className="font-medium text-ink">{c.display_name}</div>
                <div className="text-xs capitalize text-muted">
                  Role: {c.role} · {c.active ? 'Active' : 'Deactivated'}
                </div>
              </div>
              {c.user_id !== counselor?.user_id && (
                <Button
                  type="button"
                  variant={c.active ? 'danger' : 'secondary'}
                  size="sm"
                  onClick={() => void toggleCounselorActive(c)}
                >
                  {c.active ? 'Deactivate' : 'Reactivate'}
                </Button>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
kjkkmkdffgnfnjggnregjnrrsnjkhrtjstrnjtrbtnbntnbtnbbntnbnbbbtnbnj5njn5iuob5nbjnufhb5bujnjnjngjnjbjbnbjbnjjjjbnjhubbjubhtuht
jthruuguhguguhgurthrtnnjnjhrthjnhrtnjbrhrthjnbtjbxtnobitnbtnhbjbjhozuiotjwuoij6bnjiobgoixbijoub8ujtrtfb5jounbhuihhiuhuhuhuhhjnjhuih5
jnjknjntjnjnnbbnjhrtujrthurbuiuhs/iooijsnjbubbjntbjuhtjskt