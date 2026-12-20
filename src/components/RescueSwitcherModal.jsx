import React, { useState } from 'react';
import { X, PlusCircle, MapPin, User, CheckCircle2, Clock, Trash2 } from 'lucide-react';
import { formatShortArea, formatRelativeTime } from '../utils/geo';

export default function RescueSwitcherModal({
  rescues,
  activeSlug,
  currentUser,
  onSelect,
  onNewRescue,
  onDeleteRescue,
  onClose,
}) {
  const [confirmSlug, setConfirmSlug] = useState('');
  const isAdmin = currentUser?.global_role === 'admin';
  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="relative flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/70 px-5 py-4">
          <div>
            <h2 className="text-base font-extrabold text-white">Rescue Operations Database</h2>
            <p className="text-xs text-slate-400">
              Each rescue maintains its own map, photos, searched highlights, clues &amp; shareable link
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onNewRescue}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-400"
            >
              <PlusCircle className="h-3.5 w-3.5" /> New Rescue
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="sar-scroll flex-1 overflow-y-auto p-4 space-y-2.5">
          {rescues.map((r) => {
            const isActive = r.slug === activeSlug;
            return (
              <div
                key={r.id}
                className={`w-full flex items-center gap-3.5 rounded-2xl border p-3 transition ${
                  isActive
                    ? 'border-amber-400/80 bg-amber-500/10'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-700 hover:bg-slate-900'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelect(r.slug)}
                  className="flex flex-1 items-center gap-3.5 text-left min-w-0"
                >
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-slate-700 bg-slate-800">
                    {r.primary_photo ? (
                      <img src={r.primary_photo} alt={r.person_name} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-500">
                        <User className="h-6 w-6" />
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-extrabold text-white truncate">{r.person_name}</span>
                      {r.person_age && (
                        <span className="text-xs text-slate-400">Age {r.person_age}</span>
                      )}
                      {r.status === 'found' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                          <CheckCircle2 className="h-2.5 w-2.5" /> Found Safe
                        </span>
                      ) : r.status === 'paused' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-500/20 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                          <Clock className="h-2.5 w-2.5" /> Paused
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                          Active
                        </span>
                      )}
                      {r.viewer_role === 'organizer' && (
                        <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                          Organizer
                        </span>
                      )}
                      {isActive && (
                        <span className="rounded-full bg-amber-500/25 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                          Open
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 text-xs text-slate-400 mt-0.5 truncate">
                      <MapPin className="h-3 w-3 shrink-0 text-slate-500" />
                      <span className="truncate">{r.last_seen_location || `${r.center_lat.toFixed(3)}, ${r.center_lng.toFixed(3)}`}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      {r.searched_count || 0} highlights ({formatShortArea(r.total_searched_sqm)}) ·{' '}
                      {r.notes_count || 0} notes · Updated {formatRelativeTime(r.updated_at)}
                    </div>
                  </div>
                </button>

                {isAdmin && (
                  <div className="shrink-0">
                    {confirmSlug === r.slug ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmSlug('');
                            onDeleteRescue?.(r.slug);
                          }}
                          className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-rose-500"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmSlug('')}
                          className="rounded-lg border border-slate-700 px-2 py-1.5 text-[11px] text-slate-300"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmSlug(r.slug)}
                        className="rounded-xl p-2 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                        title="Delete rescue (Administrator)"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
