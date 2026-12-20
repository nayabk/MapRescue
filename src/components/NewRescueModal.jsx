import React, { useState } from 'react';
import { X, Search, MapPin, Upload, PlusCircle } from 'lucide-react';
import { api } from '../utils/api';

export default function NewRescueModal({ onClose, onCreated }) {
  const [form, setForm] = useState({
    person_name: '',
    person_age: '',
    person_gender: '',
    person_height: '',
    person_weight: '',
    person_hair: '',
    person_eyes: '',
    clothing_last_worn: '',
    distinguishing_features: '',
    medical_notes: '',
    description: '',
    last_seen_at: '',
    last_seen_location: '',
    emergency_contact: '',
    case_number: '',
    center_lat: '47.6573',
    center_lng: '-122.4055',
    search_radius_m: 1500,
  });

  const [photoFile, setPhotoFile] = useState(null);
  const [locQuery, setLocQuery] = useState('');
  const [locResults, setLocResults] = useState([]);
  const [searchingLoc, setSearchingLoc] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [locPicked, setLocPicked] = useState(false);

  const handleGeocode = async () => {
    if (!locQuery.trim()) return;
    setSearchingLoc(true);
    setError('');
    try {
      const data = await api.geocode(locQuery.trim());
      const results = data.results || [];
      setLocResults(results);
      if (results.length === 0) {
        setError('No matching locations found. You can also enter latitude/longitude directly.');
      } else {
        // Immediately apply the top match so coordinates always update right away
        const top = results[0];
        setForm((prev) => ({
          ...prev,
          center_lat: top.lat.toFixed(5),
          center_lng: top.lng.toFixed(5),
          last_seen_location:
            prev.last_seen_location || top.display_name.split(',').slice(0, 3).join(','),
        }));
        setLocPicked(true);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSearchingLoc(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.person_name.trim()) {
      setError('Missing person name is required.');
      return;
    }

    setSubmitting(true);
    try {
      let lat = Number(form.center_lat);
      let lng = Number(form.center_lng);
      let lastSeenLocation = form.last_seen_location;

      // If user typed a location into the search box but didn't click Find Area yet, geocode it automatically
      if (locQuery.trim() && !locPicked) {
        try {
          const geo = await api.geocode(locQuery.trim());
          if (geo.results?.[0]) {
            lat = geo.results[0].lat;
            lng = geo.results[0].lng;
            if (!lastSeenLocation) {
              lastSeenLocation = geo.results[0].display_name.split(',').slice(0, 3).join(',');
            }
          }
        } catch {
          // fall back to manual coordinates
        }
      }

      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        setError('Please search for a location or enter valid latitude & longitude coordinates.');
        setSubmitting(false);
        return;
      }

      const { rescue } = await api.createRescue({
        ...form,
        last_seen_location: lastSeenLocation,
        center_lat: lat,
        center_lng: lng,
        search_radius_m: Number(form.search_radius_m) || 1500,
      });

      if (photoFile) {
        const fd = new FormData();
        fd.append('photo', photoFile);
        fd.append('caption', 'Primary photo');
        fd.append('is_primary', 'true');
        fd.append('uploaded_by', 'Coordinator');
        await api.uploadPhoto(rescue.slug, fd);
      }

      const { rescue: fullRescue } = await api.getRescue(rescue.slug);
      onCreated(fullRescue);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-slate-950/75 p-3 sm:p-6 backdrop-blur-sm">
      <div className="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/70 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400">
              <PlusCircle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">Start New Rescue Operation</h2>
              <p className="text-xs text-slate-400">
                Creates a dedicated database record &amp; shareable live satellite search map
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

        <form onSubmit={handleSubmit} className="sar-scroll flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* Step 1: Target Area */}
          <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5" /> 1. Target Search Area (Google Satellite Focus)
            </h3>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  placeholder="Search park, neighborhood, trailhead, or city..."
                  value={locQuery}
                  onChange={(e) => {
                    setLocQuery(e.target.value);
                    setLocPicked(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleGeocode();
                    }
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={handleGeocode}
                disabled={searchingLoc}
                className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                {searchingLoc ? 'Searching...' : 'Find Area'}
              </button>
            </div>

            {locResults.length > 0 && (
              <div className="max-h-36 overflow-y-auto sar-scroll rounded-xl border border-slate-700 bg-slate-900 divide-y divide-slate-800">
                {locResults.map((r, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setForm({
                        ...form,
                        center_lat: r.lat.toFixed(5),
                        center_lng: r.lng.toFixed(5),
                        last_seen_location:
                          form.last_seen_location || r.display_name.split(',').slice(0, 3).join(','),
                      });
                      setLocResults([]);
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800"
                  >
                    {r.display_name}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">Latitude *</label>
                <input
                  type="text"
                  required
                  value={form.center_lat}
                  onChange={(e) => setForm({ ...form, center_lat: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">Longitude *</label>
                <input
                  type="text"
                  required
                  value={form.center_lng}
                  onChange={(e) => setForm({ ...form, center_lng: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">Radius (meters)</label>
                <input
                  type="number"
                  min={200}
                  max={10000}
                  step={100}
                  value={form.search_radius_m}
                  onChange={(e) => setForm({ ...form, search_radius_m: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Step 2: Missing Person Information */}
          <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-rose-400">
              2. Missing Person Profile
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Daniel Morales"
                  value={form.person_name}
                  onChange={(e) => setForm({ ...form, person_name: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">Age</label>
                <input
                  type="text"
                  placeholder="e.g., 14"
                  value={form.person_age}
                  onChange={(e) => setForm({ ...form, person_age: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <Input label="Gender" placeholder="Female/Male" value={form.person_gender} onChange={(v) => setForm({ ...form, person_gender: v })} />
              <Input label="Height" placeholder={`5'8"`} value={form.person_height} onChange={(v) => setForm({ ...form, person_height: v })} />
              <Input label="Hair" placeholder="Brown, short" value={form.person_hair} onChange={(v) => setForm({ ...form, person_hair: v })} />
              <Input label="Eyes" placeholder="Brown" value={form.person_eyes} onChange={(v) => setForm({ ...form, person_eyes: v })} />
            </div>

            <Input
              label="Clothing & Gear Last Worn"
              placeholder="e.g., Red fleece hoodie, jeans, white sneakers"
              value={form.clothing_last_worn}
              onChange={(v) => setForm({ ...form, clothing_last_worn: v })}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Last Seen Location Description"
                placeholder="e.g., Cedar Creek Trailhead"
                value={form.last_seen_location}
                onChange={(v) => setForm({ ...form, last_seen_location: v })}
              />
              <Input
                label="Last Seen Date / Time"
                placeholder="e.g., Today at 3:30 PM"
                value={form.last_seen_at}
                onChange={(v) => setForm({ ...form, last_seen_at: v })}
              />
            </div>

            <Input
              label="Medical / Safety Notes (optional)"
              placeholder="e.g., Non-verbal autism, drawn to water, needs insulin..."
              value={form.medical_notes}
              onChange={(v) => setForm({ ...form, medical_notes: v })}
            />

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Full Description &amp; Search Guidance
              </label>
              <textarea
                rows={3}
                placeholder="Circumstances of disappearance, favorite places, direction of travel..."
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Emergency / Command Contact"
                placeholder="e.g., Dial 911 / Dispatch (555) 019-2834"
                value={form.emergency_contact}
                onChange={(v) => setForm({ ...form, emergency_contact: v })}
              />
              <Input
                label="Law Enforcement Case # (optional)"
                placeholder="e.g., SAR-2026-102"
                value={form.case_number}
                onChange={(v) => setForm({ ...form, case_number: v })}
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Primary Photo (shown in map corner)
              </label>
              <label className="flex items-center gap-3 rounded-xl border border-dashed border-slate-700 bg-slate-900/80 px-3.5 py-2.5 cursor-pointer hover:border-amber-400">
                <Upload className="h-4 w-4 text-amber-400 shrink-0" />
                <span className="text-xs text-slate-300 truncate">
                  {photoFile ? photoFile.name : 'Choose a recent photo (JPG, PNG, WebP)...'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-500 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-rose-400 disabled:opacity-50"
            >
              {submitting ? 'Creating Operation...' : 'Launch Rescue Map'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Input({ label, placeholder, value, onChange }) {
  return (
    <div>
      <label className="block text-[11px] font-semibold text-slate-400 mb-1">{label}</label>
      <input
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
      />
    </div>
  );
}
