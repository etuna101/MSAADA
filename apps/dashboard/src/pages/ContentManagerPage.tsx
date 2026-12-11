import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, BookOpen, Building2, CheckCircle2, Edit3, Plus } from 'lucide-react';
import type { ServiceDirectoryRow, VerifiedResourceRow } from '@msaada/shared';
import { useAuth } from '../context/AuthContext.js';
import { supabase } from '../lib/supabase.js';
import { formatDateTime, isOlderThanDays } from '../lib/time.js';
import { Button, Card, EmptyState, Input, LoadingSkeleton, Textarea } from '../components/ui.js';

export function ContentManagerPage() {
  const { counselor } = useAuth();
  const qc = useQueryClient();
  const [section, setSection] = useState<'topics' | 'services'>('topics');
  const [editingTopic, setEditingTopic] = useState<VerifiedResourceRow | null>(null);
  const [editingService, setEditingService] = useState<Partial<ServiceDirectoryRow> | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const resourcesQuery = useQuery({
    queryKey: ['verified_resources'],
    queryFn: async () => {
      const res = await supabase
        .from('verified_resources')
        .select('*')
        .order('sort_order', { ascending: true })
        .returns<VerifiedResourceRow[]>();
      if (res.error) throw new Error(res.error.message);
      return res.data ?? [];
    },
  });

  const servicesQuery = useQuery({
    queryKey: ['service_directory'],
    queryFn: async () => {
      const res = await supabase
        .from('service_directory')
        .select('*')
        .order('sort_order', { ascending: true })
        .returns<ServiceDirectoryRow[]>();
      if (res.error) throw new Error(res.error.message);
      return res.data ?? [];
    },
  });

  async function markVerifiedToday(table: 'verified_resources' | 'service_directory', id: string) {
    setErrorMsg(null);
    setFeedback(null);
    const nowIso = new Date().toISOString();
    const { error } = await supabase.from(table).update({ last_verified_at: nowIso }).eq('id', id);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    if (counselor) {
      await supabase.from('audit_log').insert({
        actor: counselor.user_id,
        action: `MARK_VERIFIED_${table.toUpperCase()}`,
        target: id,
      });
    }

    setFeedback('Marked as verified today.');
    await qc.invalidateQueries({ queryKey: [table] });
  }

  async function saveTopic(e: FormEvent) {
    e.preventDefault();
    if (!editingTopic || !counselor) return;
    setErrorMsg(null);
    setFeedback(null);

    const { error } = await supabase
      .from('verified_resources')
      .update({
        title: editingTopic.title,
        body_en: editingTopic.body_en,
        body_sw: editingTopic.body_sw,
        source_name: editingTopic.source_name,
        reviewed_by: editingTopic.reviewed_by,
        active: editingTopic.active,
      })
      .eq('id', editingTopic.id);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    await supabase.from('audit_log').insert({
      actor: counselor.user_id,
      action: 'UPDATE_VERIFIED_RESOURCE',
      target: editingTopic.id,
    });

    setEditingTopic(null);
    setFeedback('Topic updated.');
    await qc.invalidateQueries({ queryKey: ['verified_resources'] });
  }

  async function saveService(e: FormEvent) {
    e.preventDefault();
    if (!editingService || !counselor) return;
    setErrorMsg(null);
    setFeedback(null);

    const payload = {
      name: editingService.name ?? '',
      type: editingService.type ?? '',
      phone: editingService.phone ?? '',
      hours: editingService.hours ?? '',
      location: editingService.location ?? '',
      sort_order: editingService.sort_order ?? 10,
      active: editingService.active ?? true,
    };

    const res = editingService.id
      ? await supabase.from('service_directory').update(payload).eq('id', editingService.id)
      : await supabase.from('service_directory').insert(payload);

    if (res.error) {
      setErrorMsg(res.error.message);
      return;
    }

    await supabase.from('audit_log').insert({
      actor: counselor.user_id,
      action: editingService.id ? 'UPDATE_SERVICE_ENTRY' : 'CREATE_SERVICE_ENTRY',
      target: editingService.id ?? payload.name,
    });

    setEditingService(null);
    setFeedback('Service entry saved.');
    await qc.invalidateQueries({ queryKey: ['service_directory'] });
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-ink">Content manager</h1>
          <p className="text-sm text-muted">
            Review and verify mental-health information topics and referral services. Items older
            than 90 days are flagged for re-verification.
          </p>
        </div>

        <div className="flex rounded-lg bg-surface-muted p-1">
          <button
            type="button"
            onClick={() => setSection('topics')}
            className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium ${
              section === 'topics' ? 'bg-surface text-ink shadow-sm' : 'text-muted'
            }`}
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            <span>Topics ({resourcesQuery.data?.length ?? 0})</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('services')}
            className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium ${
              section === 'services' ? 'bg-surface text-ink shadow-sm' : 'text-muted'
            }`}
          >
            <Building2 className="h-4 w-4" aria-hidden="true" />
            <span>Service directory ({servicesQuery.data?.length ?? 0})</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-lg border border-active-fg/30 bg-active-bg px-4 py-2.5 text-sm text-active-fg"
        >
          {feedback}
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

      {section === 'topics' ? (
        <div className="space-y-4">
          {editingTopic && (
            <Card className="p-5">
              <h2 className="mb-4 text-base font-semibold">Edit topic: {editingTopic.title}</h2>
              <form onSubmit={(e) => void saveTopic(e)} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">Title</label>
                    <Input
                      required
                      value={editingTopic.title}
                      onChange={(e) => setEditingTopic({ ...editingTopic, title: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">Source name</label>
                    <Input
                      required
                      value={editingTopic.source_name}
                      onChange={(e) =>
                        setEditingTopic({ ...editingTopic, source_name: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">Reviewed by</label>
                    <Input
                      required
                      value={editingTopic.reviewed_by}
                      onChange={(e) =>
                        setEditingTopic({ ...editingTopic, reviewed_by: e.target.value })
                      }
                    />
                  </div>
                  <div className="flex items-end">
                    <label className="inline-flex items-center gap-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        checked={editingTopic.active}
                        onChange={(e) =>
                          setEditingTopic({ ...editingTopic, active: e.target.checked })
                        }
                      />
                      <span>Active in WhatsApp menu</span>
                    </label>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">
                    English body (max ~900 chars recommended)
                  </label>
                  <Textarea
                    rows={4}
                    required
                    value={editingTopic.body_en}
                    onChange={(e) => setEditingTopic({ ...editingTopic, body_en: e.target.value })}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">
                    Kiswahili body
                  </label>
                  <Textarea
                    rows={4}
                    required
                    value={editingTopic.body_sw}
                    onChange={(e) => setEditingTopic({ ...editingTopic, body_sw: e.target.value })}
                  />
                </div>

                <div className="flex gap-2">
                  <Button type="submit">Save changes</Button>
                  <Button type="button" variant="secondary" onClick={() => setEditingTopic(null)}>
                    Cancel
                  </Button>
                </div>
              </form>
            </Card>
          )}

          <Card className="overflow-hidden">
            {resourcesQuery.isLoading ? (
              <LoadingSkeleton rows={4} />
            ) : (resourcesQuery.data?.length ?? 0) === 0 ? (
              <EmptyState
                icon={<BookOpen className="h-5 w-5" />}
                title="No topics found"
                description="Seed or insert verified_resources rows in Supabase to manage them here."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-surface-muted text-xs uppercase text-muted">
                    <tr>
                      <th className="px-4 py-3">Topic</th>
                      <th className="px-4 py-3">Reviewed by</th>
                      <th className="px-4 py-3">Last verified</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {resourcesQuery.data?.map((item) => {
                      const stale = isOlderThanDays(item.last_verified_at, 90);
                      return (
                        <tr key={item.id} className="hover:bg-surface-muted/40">
                          <td className="px-4 py-3">
                            <div className="font-medium text-ink">{item.title}</div>
                            <div className="text-xs text-muted">{item.topic_key}</div>
                          </td>
                          <td className="px-4 py-3 text-muted">{item.reviewed_by}</td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span>{formatDateTime(item.last_verified_at)}</span>
                              {stale && (
                                <span className="inline-flex items-center gap-1 rounded bg-waiting-bg px-2 py-0.5 text-xs font-medium text-waiting-fg">
                                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Older than 90 days</span>
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium ${
                                item.active
                                  ? 'bg-active-bg text-active-fg'
                                  : 'bg-surface-muted text-muted'
                              }`}
                            >
                              {item.active ? 'Active' : 'Hidden'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex flex-wrap justify-end gap-2">
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() =>
                                  void markVerifiedToday('verified_resources', item.id)
                                }
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Mark as verified today</span>
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingTopic(item)}
                              >
                                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Edit</span>
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              onClick={() =>
                setEditingService({
                  name: '',
                  type: 'Campus Counselling',
                  phone: '',
                  hours: '',
                  location: '',
                  sort_order: (servicesQuery.data?.length ?? 0) + 1,
                  active: true,
                })
              }
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add service</span>
            </Button>
          </div>

          {editingService && (
            <Card className="p-5">
              <h2 className="mb-4 text-base font-semibold">
                {editingService.id ? `Edit service: ${editingService.name}` : 'Add service'}
              </h2>
              <form onSubmit={(e) => void saveService(e)} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">Name</label>
                    <Input
                      required
                      value={editingService.name ?? ''}
                      onChange={(e) =>
                        setEditingService({ ...editingService, name: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">Type</label>
                    <Input
                      required
                      value={editingService.type ?? ''}
                      onChange={(e) =>
                        setEditingService({ ...editingService, type: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">Phone</label>
                    <Input
                      required
                      value={editingService.phone ?? ''}
                      onChange={(e) =>
                        setEditingService({ ...editingService, phone: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">Hours</label>
                    <Input
                      required
                      value={editingService.hours ?? ''}
                      onChange={(e) =>
                        setEditingService({ ...editingService, hours: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">Location</label>
                    <Input
                      required
                      value={editingService.location ?? ''}
                      onChange={(e) =>
                        setEditingService({ ...editingService, location: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">Sort order</label>
                    <Input
                      type="number"
                      required
                      value={editingService.sort_order ?? 1}
                      onChange={(e) =>
                        setEditingService({
                          ...editingService,
                          sort_order: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={editingService.active ?? true}
                    onChange={(e) =>
                      setEditingService({ ...editingService, active: e.target.checked })
                    }
                  />
                  <span>Active in directory</span>
                </label>

                <div className="flex gap-2">
                  <Button type="submit">Save service</Button>
                  <Button type="button" variant="secondary" onClick={() => setEditingService(null)}>
                    Cancel
                  </Button>
                </div>
              </form>
            </Card>
          )}

          <Card className="overflow-hidden">
            {servicesQuery.isLoading ? (
              <LoadingSkeleton rows={4} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-surface-muted text-xs uppercase text-muted">
                    <tr>
                      <th className="px-4 py-3">Service</th>
                      <th className="px-4 py-3">Contact & Hours</th>
                      <th className="px-4 py-3">Last verified</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {servicesQuery.data?.map((svc) => {
                      const stale = isOlderThanDays(svc.last_verified_at, 90);
                      return (
                        <tr key={svc.id} className="hover:bg-surface-muted/40">
                          <td className="px-4 py-3">
                            <div className="font-medium text-ink">{svc.name}</div>
                            <div className="text-xs text-muted">
                              {svc.type} · {svc.location}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-muted">
                            <div className="font-medium text-ink">{svc.phone}</div>
                            <div>{svc.hours}</div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span>{formatDateTime(svc.last_verified_at)}</span>
                              {stale && (
                                <span className="inline-flex items-center gap-1 rounded bg-waiting-bg px-2 py-0.5 text-xs font-medium text-waiting-fg">
                                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Older than 90 days</span>
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex flex-wrap justify-end gap-2">
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => void markVerifiedToday('service_directory', svc.id)}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Mark as verified today</span>
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingService(svc)}
                              >
                                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Edit</span>
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
