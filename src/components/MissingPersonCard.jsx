import React from 'react';
import { Camera, ChevronRight, AlertTriangle, CheckCircle2, Clock, User } from 'lucide-react';

export default function MissingPersonCard({ rescue, onOpenProfile }) {
  if (!rescue) return null;

  const primaryPhoto = rescue.photos?.[0]?.url || '';
  const photoCount = rescue.photos?.length || 0;
  const isFound = rescue.status === 'found';
  const isPaused = rescue.status === 'paused';

  return (
    <button
      type="button"
      onClick={onOpenProfile}
      id="missing-person-corner-card"
      className="group relative flex items-center gap-3 rounded-2xl bg-slate-950/88 border border-slate-700/80 p-2.5 pr-3.5 text-left shadow-[0_14px_38px_rgba(0,0,0,0.65)] backdrop-blur-xl transition-all hover:border-amber-400/70 hover:bg-slate-900/95 active:scale-[0.99] max-w-[250px] sm:max-w-[295px] lg:max-w-[330px]"
      title="Click for full profile, more photos, description & to add information"
    >
      {/* Portrait Thumbnail */}
      <div className="relative h-16 w-16 sm:h-[72px] sm:w-[72px] shrink-0 overflow-hidden rounded-xl border border-slate-700 bg-slate-800">
        {primaryPhoto ? (
          <img
            src={primaryPhoto}
            alt={rescue.person_name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-slate-500">
            <User className="h-8 w-8" />
          </div>
        )}

        {photoCount > 1 && (
          <div className="absolute bottom-1 right-1 flex items-center gap-0.5 rounded-md bg-slate-950/85 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200 backdrop-blur-sm">
            <Camera className="h-2.5 w-2.5 text-amber-400" />
            {photoCount}
          </div>
        )}
      </div>

      {/* Missing Person Name & Quick Facts */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 mb-0.5">
          {isFound ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              <CheckCircle2 className="h-2.5 w-2.5" />
              Found Safe
            </span>
          ) : isPaused ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-500/20 border border-slate-500/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-300">
              <Clock className="h-2.5 w-2.5" />
              Paused
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 border border-rose-500/45 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-300">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
              Missing Person
            </span>
          )}
        </div>

        <div className="flex items-baseline gap-1.5 truncate">
          <h2 className="truncate text-sm sm:text-base font-extrabold text-white tracking-tight">
            {rescue.person_name}
          </h2>
          {rescue.person_age && (
            <span className="shrink-0 text-xs font-medium text-slate-400">
              Age {rescue.person_age}
            </span>
          )}
        </div>

        <p className="truncate text-[11px] text-slate-300 mt-0.5">
          {rescue.clothing_last_worn || rescue.last_seen_location || 'Tap for full description'}
        </p>

        <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-400 group-hover:text-amber-300">
          <span>Photos, details &amp; add info</span>
          <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </div>
      </div>

      {rescue.medical_notes && !isFound && (
        <span
          className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-slate-950 shadow-md"
          title="Has medical / safety alert"
        >
          <AlertTriangle className="h-3 w-3" />
        </span>
      )}
    </button>
  );
}
