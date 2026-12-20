import React, { useEffect, useState, useCallback } from 'react';
import {
  X,
  Shield,
  ShieldCheck,
  ShieldOff,
  Ban,
  CheckCircle2,
  Trash2,
  Lock,
  Users,
  FolderKanban,
  RefreshCw,
} from 'lucide-react';
import { api } from '../utils/api';
import { formatRelativeTime } from '../utils/geo';

export default function AdminModal({
  currentUser,
  rescues,
  activeSlug,
  onSelectRescue,
  onRescueDeleted,
  onClose,
}) {
  const [tab, setTab] = useState('users'); // 'users' | 'rescues'
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.listAdminUsers();
      setUsers(data.users || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleToggleAdmin = async (user) => {
    setBusyId(`role-${user.id}`);
    setError('');
    setMessage('');
    try {
      const nextRole = user.global_role === 'admin' ? 'volunteer' : 'admin';
      const { user: updated } = await api.updateUserRole(user.id, nextRole);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
      setMessage(
        nextRole === 'admin'
          ? `${updated.email} upgraded to Administrator.`
          : `${updated.email} changed to Volunteer.`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleBan = async (user) => {
    setBusyId(`ban-${user.id}`);
    setError('');
    setMessage('');
    try {
      const nextBanned = !user.is_banned;
      const reason = nextBanned ? 'Banned by administrator' : '';
      const { user: updated } = await api.banUser(user.id, nextBanned, reason);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
      setMessage(
        nextBanned
          ? `${updated.email} has been banned and signed out.`
          : `${updated.email} has been unbanned.`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteRescue = async (slug) => {
    setBusyId(`del-${slug}`);
    setError('');
    setMessage('');
    try {
      await api.deleteRescue(slug);
      setConfirmDeleteSlug('');
      setMessage(`Deleted rescue "${slug}".`);
      onRescueDeleted(slug);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-950/80 p-3 sm:p-6 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-amber-500/40 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/80 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">Administrator Console</h2>
              <p className="text-xs text-slate-400">
                Manage authenticated Google accounts, Administrator upgrades, bans, and rescue deletions
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/40 px-5 pt-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTab('users')}
              className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-bold transition ${
                tab === 'users'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Authenticated Users ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('rescues')}
              className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-bold transition ${
                tab === 'rescues'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <FolderKanban className="h-3.5 w-3.5" />
              All Rescues ({rescues.length})
            </button>
          </div>
          {tab === 'users' && (
            <button
              type="button"
              onClick={fetchUsers}
              className="mb-1.5 inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:text-white"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          )}
        </div>

        {error && (
          <div className="mx-5 mt-3 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
        {message && (
          <div className="mx-5 mt-3 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs text-emerald-200">
            {message}
          </div>
        )}

        <div className="sar-scroll flex-1 overflow-y-auto p-5 space-y-3">
          {tab === 'users' && (
            <>
              {loading && users.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">Loading users...</div>
              ) : (
                users.map((u) => {
                  const isProtected = u.is_protected_admin;
                  const isSelf = currentUser?.id === u.id;
                  return (
                    <div
                      key={u.id}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 ${
                        u.is_banned
                          ? 'border-rose-500/35 bg-rose-950/20'
                          : 'border-slate-800 bg-slate-950/60'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-white">{u.name}</span>
                          {u.global_role === 'admin' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                              <ShieldCheck className="h-3 w-3" /> Administrator
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/20 border border-sky-500/35 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                              Volunteer
                            </span>
                          )}
                          {isProtected && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 border border-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                              <Lock className="h-2.5 w-2.5 text-amber-400" /> Protected Founding Admin
                            </span>
                          )}
                          {u.is_banned && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/25 border border-rose-500/50 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                              <Ban className="h-2.5 w-2.5" /> Banned
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {u.email}
                          {u.organizer_rescue_count > 0 && (
                            <span className="text-emerald-300">
                              {' '}
                              · Organizer on {u.organizer_rescue_count} rescue
                              {u.organizer_rescue_count === 1 ? '' : 's'}
                            </span>
                          )}
                          <span className="text-slate-500">
                            {' '}
                            · Last login {formatRelativeTime(u.last_login_at)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {!isProtected && !u.is_banned && (
                          <button
                            type="button"
                            disabled={busyId === `role-${u.id}`}
                            onClick={() => handleToggleAdmin(u)}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                              u.global_role === 'admin'
                                ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                                : 'border-amber-500/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                            }`}
                          >
                            {u.global_role === 'admin' ? (
                              <>
                                <ShieldOff className="h-3.5 w-3.5" /> Make Volunteer
                              </>
                            ) : (
                              <>
                                <ShieldCheck className="h-3.5 w-3.5" /> Upgrade to Admin
                              </>
                            )}
                          </button>
                        )}

                        {!isProtected && !isSelf && (
                          <button
                            type="button"
                            disabled={busyId === `ban-${u.id}`}
                            onClick={() => handleToggleBan(u)}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                              u.is_banned
                                ? 'border-emerald-500/45 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                                : 'border-rose-500/45 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                            }`}
                          >
                            {u.is_banned ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" /> Unban
                              </>
                            ) : (
                              <>
                                <Ban className="h-3.5 w-3.5" /> Ban User
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}

          {tab === 'rescues' && (
            <>
              {rescues.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">No rescues in database.</div>
              ) : (
                rescues.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/60 p-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white truncate">{r.person_name}</span>
                        {r.slug === activeSlug && (
                          <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                            Viewing
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400 truncate mt-0.5">
                        {r.last_seen_location || `${r.center_lat.toFixed(4)}, ${r.center_lng.toFixed(4)}`} ·{' '}
                        {r.searched_count || 0} highlights · {r.notes_count || 0} notes
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectRescue(r.slug);
                          onClose();
                        }}
                        className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                      >
                        Open
                      </button>
                      {confirmDeleteSlug === r.slug ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === `del-${r.slug}`}
                            onClick={() => handleDeleteRescue(r.slug)}
                            className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSlug('')}
                            className="rounded-xl border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSlug(r.slug)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/30"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
