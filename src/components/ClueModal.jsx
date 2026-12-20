import React, { useState } from 'react';
import { X, MapPin, Send } from 'lucide-react';
import { api } from '../utils/api';

export default function ClueModal({ rescueSlug, latlng, searcherProfile, onClose, onSaved }) {
  const [category, setCategory] = useState('clue');
  const [content, setContent] = useState('');
  const [authorName, setAuthorName] = useState(searcherProfile?.name || '');
  const [authorContact, setAuthorContact] = useState(searcherProfile?.contact || '');
  const [photoFile, setPhotoFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!content.trim()) return;
    setSaving(true);
    setError('');
    try {
      let createdResp;
      if (photoFile) {
        const fd = new FormData();
        fd.append('category', category);
        fd.append('content', content.trim());
        fd.append('author_name', authorName.trim() || 'Anonymous Volunteer');
        fd.append('author_contact', authorContact.trim());
        fd.append('lat', String(latlng.lat));
        fd.append('lng', String(latlng.lng));
        fd.append('photo', photoFile);
        createdResp = await api.addNote(rescueSlug, fd);
      } else {
        createdResp = await api.addNote(rescueSlug, {
          category,
          content: content.trim(),
          author_name: authorName.trim() || 'Anonymous Volunteer',
          author_contact: authorContact.trim(),
          lat: latlng.lat,
          lng: latlng.lng,
        });
      }
      onSaved(createdResp);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-amber-400" />
            <div>
              <h3 className="text-sm font-extrabold text-white">Drop Field Pin</h3>
              <p className="font-mono text-[10px] text-slate-400">
                {latlng.lat.toFixed(5)}, {latlng.lng.toFixed(5)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3">
          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="grid grid-cols-4 gap-1.5">
            {[
              { id: 'clue', label: 'Clue' },
              { id: 'sighting', label: 'Sighting' },
              { id: 'hazard', label: 'Hazard' },
              { id: 'info', label: 'Note' },
            ].map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`rounded-lg border py-1.5 text-xs font-bold transition ${
                  category === c.id
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-950 text-slate-400'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <textarea
            required
            rows={3}
            placeholder="Describe what you observed at this exact spot (e.g., footprint, item, steep drop, sighting)..."
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
          />

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Your name (optional)"
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />
            <input
              type="text"
              placeholder="Contact (optional)"
              value={authorContact}
              onChange={(e) => setAuthorContact(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />
          </div>

          <input
            type="file"
            accept="image/*"
            onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
            className="w-full text-xs text-slate-300 file:mr-2 file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 py-1.5 file:text-xs file:font-semibold file:text-slate-200"
          />

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !content.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Pin'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
