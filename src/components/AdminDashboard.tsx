import React, { useCallback, useEffect, useState } from 'react';
import { Archive, Building2, Check, Copy, Edit3, Plus, RotateCcw, Users, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { AdminPgItem } from '../types/app.ts';

interface AdminDashboardProps {
  onOpenOwnerPreview?: (pgId: number) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onOpenOwnerPreview }) => {
  const [pgs, setPgs] = useState<AdminPgItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingPg, setEditingPg] = useState<AdminPgItem | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [formState, setFormState] = useState({
    name: '',
    city: 'Bengaluru',
    ownerName: '',
    ownerEmail: '',
    ownerPhone: '',
  });

  const loadPgs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/admin/pgs');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load PGs.');
      setPgs(data.pgs ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load PGs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPgs();
  }, [loadPgs]);

  const openCreate = () => {
    setEditingPg(null);
    setFormState({
      name: '',
      city: 'Bengaluru',
      ownerName: '',
      ownerEmail: '',
      ownerPhone: '',
    });
    setShowCreateForm(true);
  };

  const openEdit = (pg: AdminPgItem) => {
    setShowCreateForm(false);
    setEditingPg(pg);
    setFormState({
      name: pg.name,
      city: pg.city,
      ownerName: pg.owner?.name ?? '',
      ownerEmail: pg.owner?.email ?? '',
      ownerPhone: pg.owner?.phone ?? '',
    });
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await authFetch('/api/admin/pgs', {
        method: 'POST',
        body: JSON.stringify(formState),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create PG.');
      setShowCreateForm(false);
      await loadPgs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create PG.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPg) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await authFetch(`/api/admin/pgs/${editingPg.id}`, {
        method: 'PATCH',
        body: JSON.stringify(formState),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update PG.');
      setEditingPg(null);
      await loadPgs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update PG.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleArchiveToggle = async (pg: AdminPgItem) => {
    setError(null);
    try {
      const res = await authFetch(`/api/admin/pgs/${pg.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ archived: !pg.archivedAt }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update PG archive state.');
      await loadPgs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update PG.');
    }
  };

  const copyInviteUrl = async (pg: AdminPgItem) => {
    const url = `${window.location.origin}/invite/${pg.inviteToken}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(pg.id);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  const visiblePgs = pgs.filter((p) => (showArchived ? !!p.archivedAt : !p.archivedAt));
  const activeCount = pgs.filter((p) => !p.archivedAt).length;
  const archivedCount = pgs.filter((p) => !!p.archivedAt).length;

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            PG Properties &amp; Owners
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Add PGs, provision owner email logins, and archive closed properties without altering past meal records.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Add PG &amp; Owner
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 w-fit">
        <button
          type="button"
          onClick={() => setShowArchived(false)}
          className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            !showArchived ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Active PGs ({activeCount})
        </button>
        <button
          type="button"
          onClick={() => setShowArchived(true)}
          className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            showArchived ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Archived ({archivedCount})
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Create / Edit PG Form */}
      {(showCreateForm || editingPg) && (
        <form
          onSubmit={editingPg ? handleEditSubmit : handleCreateSubmit}
          className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              {editingPg ? `Edit ${editingPg.name}` : 'Create New PG & Owner Login'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowCreateForm(false);
                setEditingPg(null);
              }}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              aria-label="Close form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">PG Name</label>
              <input
                type="text"
                required
                value={formState.name}
                onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
                placeholder="e.g., Green Leaf Residency PG"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
              <input
                type="text"
                required
                value={formState.city}
                onChange={(e) => setFormState((s) => ({ ...s, city: e.target.value }))}
                placeholder="e.g., Bengaluru"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Owner Name</label>
              <input
                type="text"
                required
                value={formState.ownerName}
                onChange={(e) => setFormState((s) => ({ ...s, ownerName: e.target.value }))}
                placeholder="e.g., Rajesh Kamath"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Owner Login Email</label>
              <input
                type="email"
                required
                value={formState.ownerEmail}
                onChange={(e) => setFormState((s) => ({ ...s, ownerEmail: e.target.value }))}
                placeholder="owner@pgname.in"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Owner Phone</label>
              <input
                type="tel"
                required
                value={formState.ownerPhone}
                onChange={(e) => setFormState((s) => ({ ...s, ownerPhone: e.target.value }))}
                placeholder="+91 98450 00000"
                className="w-full sm:max-w-xs min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <p className="mt-1.5 text-xs text-slate-500">
                When this owner signs in with Google using the email above, their PG owner dashboard opens automatically.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setShowCreateForm(false);
                setEditingPg(null);
              }}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Saving...' : editingPg ? 'Save Changes' : 'Create PG'}
            </button>
          </div>
        </form>
      )}

      {/* PG Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((n) => (
            <div key={n} className="h-44 rounded-2xl bg-white border border-slate-200 animate-pulse p-5" />
          ))}
        </div>
      ) : visiblePgs.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center">
          <p className="text-sm font-semibold text-slate-900">
            {showArchived ? 'No archived PGs' : 'No active PGs yet'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {showArchived
              ? 'Archived PGs remain preserved here so historical meal counts stay intact.'
              : 'Click "Add PG & Owner" above to onboard your first property.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visiblePgs.map((pg) => (
            <article
              key={pg.id}
              className="rounded-2xl bg-white border border-slate-200 p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">{pg.name}</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {pg.city} · 1 Main Kitchen · {pg.archivedAt ? 'Archived' : 'Active'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(pg)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                      aria-label={`Edit ${pg.name}`}
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleArchiveToggle(pg)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                      aria-label={pg.archivedAt ? `Restore ${pg.name}` : `Archive ${pg.name}`}
                      title={pg.archivedAt ? 'Restore PG' : 'Archive PG'}
                    >
                      {pg.archivedAt ? (
                        <RotateCcw className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <Archive className="h-4 w-4 text-amber-600" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3 space-y-1.5 text-xs text-slate-600">
                  <p>
                    <span className="font-semibold text-slate-800">Owner:</span>{' '}
                    {pg.owner ? `${pg.owner.name} · ${pg.owner.email}` : 'Unassigned'}
                  </p>
                  {pg.owner?.phone && (
                    <p>
                      <span className="font-semibold text-slate-800">Phone:</span> {pg.owner.phone}
                    </p>
                  )}
                  <div className="flex items-center gap-4 pt-1 text-slate-700 font-medium tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-slate-400" />
                      {pg.activeBuildings} buildings
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      {pg.activeRenters} active renters
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => copyInviteUrl(pg)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {copiedId === pg.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Invite link copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-400" />
                      Copy Invite Link
                    </>
                  )}
                </button>

                {onOpenOwnerPreview && !pg.archivedAt && (
                  <button
                    type="button"
                    onClick={() => onOpenOwnerPreview(pg.id)}
                    className="ml-auto inline-flex items-center gap-1.5 min-h-[40px] rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    Open Owner View
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
