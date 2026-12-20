import React, { useState, useRef } from 'react';
import {
  X,
  Camera,
  Upload,
  Star,
  Trash2,
  AlertTriangle,
  Phone,
  MapPin,
  Clock,
  Edit3,
  Save,
  MessageSquarePlus,
  Send,
  User,
  CheckCircle2,
  Share2,
} from 'lucide-react';
import { api } from '../utils/api';
import { formatRelativeTime } from '../utils/geo';

const CATEGORY_STYLES = {
  info: 'bg-purple-500/20 text-purple-300 border-purple-500/35',
  sighting: 'bg-rose-500/20 text-rose-300 border-rose-500/35',
  clue: 'bg-amber-500/20 text-amber-300 border-amber-500/35',
  hazard: 'bg-orange-500/20 text-orange-300 border-orange-500/35',
  update: 'bg-sky-500/20 text-sky-300 border-sky-500/35',
};

export default function MissingPersonModal({
  rescue,
  currentUser,
  canManage,
  searcherProfile,
  onClose,
  onRescueUpdated,
  onOpenShare,
  onFlyTo,
}) {
  const [activeTab, setActiveTab] = useState('profile'); // 'profile' | 'photos' | 'info'
  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState(0);
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Editable profile fields
  const [form, setForm] = useState({
    person_name: rescue.person_name || '',
    person_nickname: rescue.person_nickname || '',
    status: rescue.status || 'active',
    person_age: rescue.person_age || '',
    person_gender: rescue.person_gender || '',
    person_height: rescue.person_height || '',
    person_weight: rescue.person_weight || '',
    person_hair: rescue.person_hair || '',
    person_eyes: rescue.person_eyes || '',
    clothing_last_worn: rescue.clothing_last_worn || '',
    distinguishing_features: rescue.distinguishing_features || '',
    medical_notes: rescue.medical_notes || '',
    description: rescue.description || '',
    last_seen_at: rescue.last_seen_at || '',
    last_seen_location: rescue.last_seen_location || '',
    emergency_contact: rescue.emergency_contact || '',
    case_number: rescue.case_number || '',
  });

  // Photo upload state
  const photoInputRef = useRef(null);
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoUrlInput, setPhotoUrlInput] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // User-submitted info / tip state
  const [noteContent, setNoteContent] = useState('');
  const [noteCategory, setNoteCategory] = useState('info');
  const [noteAuthor, setNoteAuthor] = useState(searcherProfile?.name || '');
  const [noteContact, setNoteContact] = useState(searcherProfile?.contact || '');
  const [notePhotoFile, setNotePhotoFile] = useState(null);
  const [submittingNote, setSubmittingNote] = useState(false);

  const photos = rescue.photos || [];
  const activePhoto = photos[Math.min(selectedPhotoIdx, Math.max(0, photos.length - 1))] || null;

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { rescue: updated } = await api.updateRescue(rescue.slug, form);
      onRescueUpdated(updated);
      setIsEditing(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('photo', file);
      fd.append('caption', photoCaption);
      fd.append('uploaded_by', searcherProfile?.name || 'Volunteer');
      await api.uploadPhoto(rescue.slug, fd);
      const { rescue: refreshed } = await api.getRescue(rescue.slug);
      onRescueUpdated(refreshed);
      setPhotoCaption('');
      setSelectedPhotoIdx(refreshed.photos.length - 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploadingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handlePhotoUrlAdd = async (e) => {
    e.preventDefault();
    if (!photoUrlInput.trim()) return;
    setUploadingPhoto(true);
    setError('');
    try {
      await api.addPhotoUrl(rescue.slug, {
        url: photoUrlInput.trim(),
        caption: photoCaption,
        uploaded_by: searcherProfile?.name || 'Volunteer',
      });
      const { rescue: refreshed } = await api.getRescue(rescue.slug);
      onRescueUpdated(refreshed);
      setPhotoUrlInput('');
      setPhotoCaption('');
      setSelectedPhotoIdx(refreshed.photos.length - 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSetPrimary = async (photoId) => {
    try {
      await api.setPrimaryPhoto(rescue.slug, photoId);
      const { rescue: refreshed } = await api.getRescue(rescue.slug);
      onRescueUpdated(refreshed);
      setSelectedPhotoIdx(0);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeletePhoto = async (photoId) => {
    try {
      await api.deletePhoto(rescue.slug, photoId);
      const { rescue: refreshed } = await api.getRescue(rescue.slug);
      onRescueUpdated(refreshed);
      setSelectedPhotoIdx(0);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!noteContent.trim()) return;
    setSubmittingNote(true);
    setError('');
    try {
      if (notePhotoFile) {
        const fd = new FormData();
        fd.append('content', noteContent.trim());
        fd.append('category', noteCategory);
        fd.append('author_name', noteAuthor.trim() || 'Anonymous Volunteer');
        fd.append('author_contact', noteContact.trim());
        fd.append('photo', notePhotoFile);
        await api.addNote(rescue.slug, fd);
      } else {
        await api.addNote(rescue.slug, {
          content: noteContent.trim(),
          category: noteCategory,
          author_name: noteAuthor.trim() || 'Anonymous Volunteer',
          author_contact: noteContact.trim(),
        });
      }
      const { rescue: refreshed } = await api.getRescue(rescue.slug);
      onRescueUpdated(refreshed);
      setNoteContent('');
      setNotePhotoFile(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmittingNote(false);
    }
  };

  const handleDeleteNote = async (noteId) => {
    try {
      await api.deleteNote(rescue.slug, noteId);
      const { rescue: refreshed } = await api.getRescue(rescue.slug);
      onRescueUpdated(refreshed);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/75 p-3 sm:p-6 backdrop-blur-sm">
      <div className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/70 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-slate-700 bg-slate-800">
              {photos[0]?.url ? (
                <img src={photos[0].url} alt={rescue.person_name} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-slate-500">
                  <User className="h-6 w-6" />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-lg sm:text-xl font-extrabold text-white">
                  {rescue.person_name}
                </h2>
                {rescue.person_nickname && (
                  <span className="text-sm text-slate-400">“{rescue.person_nickname}”</span>
                )}
                {rescue.status === 'found' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-bold text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Found Safe
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-xs font-bold text-rose-300">
                    <span className="h-2 w-2 rounded-full bg-rose-400 animate-pulse" /> Active Search
                  </span>
                )}
              </div>
              <p className="truncate text-xs text-slate-400">
                {rescue.case_number ? `Case ${rescue.case_number} · ` : ''}
                {rescue.last_seen_location || 'Missing Person Rescue Profile'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenShare}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 transition"
            >
              <Share2 className="h-3.5 w-3.5" /> Share Rescue
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 bg-slate-800/80 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
              aria-label="Close modal"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 border-b border-slate-800 bg-slate-950/40 px-5 pt-2">
          {[
            { id: 'profile', label: 'Overview & Description' },
            { id: 'photos', label: `Photos (${photos.length})` },
            { id: 'info', label: `Community Info & Tips (${rescue.notes?.length || 0})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`border-b-2 px-4 py-2.5 text-xs sm:text-sm font-semibold transition ${
                activeTab === tab.id
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="mx-5 mt-3 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        {/* Scrollable Content */}
        <div className="sar-scroll flex-1 overflow-y-auto p-5">
          {/* TAB 1: PROFILE & DESCRIPTION */}
          {activeTab === 'profile' && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
              {/* Left column: Photo Gallery Preview */}
              <div className="md:col-span-5 space-y-3">
                <div className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-950">
                  {activePhoto ? (
                    <img
                      src={activePhoto.url}
                      alt={activePhoto.caption || rescue.person_name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center gap-2 text-slate-500">
                      <Camera className="h-10 w-10" />
                      <span className="text-xs">No photos uploaded yet</span>
                    </div>
                  )}
                  {activePhoto?.caption && (
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/95 via-slate-950/75 to-transparent p-3 pt-8 text-xs text-slate-200">
                      {activePhoto.caption}
                    </div>
                  )}
                </div>

                {/* Thumbnail Strip */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {photos.map((p, idx) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPhotoIdx(idx)}
                      className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                        idx === selectedPhotoIdx
                          ? 'border-amber-400 ring-2 ring-amber-400/30'
                          : 'border-slate-700 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img src={p.url} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setActiveTab('photos')}
                    className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl border border-dashed border-slate-600 bg-slate-800/60 text-[10px] font-semibold text-slate-300 hover:border-amber-400 hover:text-amber-300"
                  >
                    <Upload className="h-4 w-4 mb-0.5" />
                    Add
                  </button>
                </div>

                {/* Emergency Contact Banner */}
                {rescue.emergency_contact && (
                  <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-300 mb-1">
                      <Phone className="h-3.5 w-3.5" /> If Located or Seen
                    </div>
                    <p className="text-sm font-semibold text-white">{rescue.emergency_contact}</p>
                  </div>
                )}
              </div>

              {/* Right column: Details or Edit Form */}
              <div className="md:col-span-7 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-slate-400">
                    Missing Person Details
                  </h3>
                  {!isEditing && canManage && (
                    <button
                      type="button"
                      onClick={() => setIsEditing(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-amber-400/60 hover:text-amber-300"
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Edit Details
                    </button>
                  )}
                </div>

                {!isEditing ? (
                  <>
                    {/* Medical / Safety Alert */}
                    {rescue.medical_notes && (
                      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5">
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300 mb-1">
                          <AlertTriangle className="h-4 w-4" /> Medical &amp; Safety Notes
                        </div>
                        <p className="text-sm text-amber-100 leading-relaxed">{rescue.medical_notes}</p>
                      </div>
                    )}

                    {/* Description */}
                    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                      <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                        Circumstances &amp; Description
                      </div>
                      <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                        {rescue.description || 'No description provided yet. Click Edit Details to add information.'}
                      </p>
                    </div>

                    {/* Key Vitals Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {[
                        { label: 'Age', value: rescue.person_age },
                        { label: 'Gender', value: rescue.person_gender },
                        { label: 'Height', value: rescue.person_height },
                        { label: 'Weight', value: rescue.person_weight },
                        { label: 'Hair', value: rescue.person_hair },
                        { label: 'Eyes', value: rescue.person_eyes },
                      ].map((item) => (
                        <div
                          key={item.label}
                          className="rounded-xl border border-slate-800 bg-slate-950/50 p-2.5"
                        >
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            {item.label}
                          </div>
                          <div className="mt-0.5 text-xs sm:text-sm font-semibold text-slate-100">
                            {item.value || '—'}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Clothing & Features */}
                    <div className="space-y-2.5">
                      <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                          Clothing &amp; Gear Last Worn
                        </div>
                        <p className="text-sm text-slate-200">{rescue.clothing_last_worn || 'Not specified'}</p>
                      </div>
                      {rescue.distinguishing_features && (
                        <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                            Distinguishing Features
                          </div>
                          <p className="text-sm text-slate-200">{rescue.distinguishing_features}</p>
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                            <Clock className="h-3.5 w-3.5 text-amber-400" /> Last Seen Time
                          </div>
                          <p className="text-xs sm:text-sm text-slate-200">{rescue.last_seen_at || 'Unknown'}</p>
                        </div>
                        <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                            <MapPin className="h-3.5 w-3.5 text-rose-400" /> Last Seen Location
                          </div>
                          <p className="text-xs sm:text-sm text-slate-200">{rescue.last_seen_location || 'See map'}</p>
                        </div>
                      </div>
                    </div>

                    {/* Quick CTA to enter user info */}
                    <div className="flex items-center justify-between rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3">
                      <div className="text-xs text-sky-100">
                        <span className="font-bold">Have a tip, sighting, or extra detail?</span> Anyone can submit updates for this rescue.
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('info')}
                        className="shrink-0 ml-3 inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-sky-400"
                      >
                        <MessageSquarePlus className="h-3.5 w-3.5" /> Add Info
                      </button>
                    </div>
                  </>
                ) : (
                  <form onSubmit={handleSaveProfile} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Field label="Full Name *" value={form.person_name} onChange={(v) => setForm({ ...form, person_name: v })} required />
                      <Field label="Nickname" value={form.person_nickname} onChange={(v) => setForm({ ...form, person_nickname: v })} />
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-slate-400 mb-1">Status</label>
                        <select
                          value={form.status}
                          onChange={(e) => setForm({ ...form, status: e.target.value })}
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                        >
                          <option value="active">Active Search</option>
                          <option value="paused">Paused</option>
                          <option value="found">Found Safe</option>
                        </select>
                      </div>
                      <Field label="Age" value={form.person_age} onChange={(v) => setForm({ ...form, person_age: v })} />
                      <Field label="Gender" value={form.person_gender} onChange={(v) => setForm({ ...form, person_gender: v })} />
                      <Field label="Height" value={form.person_height} onChange={(v) => setForm({ ...form, person_height: v })} />
                      <Field label="Weight" value={form.person_weight} onChange={(v) => setForm({ ...form, person_weight: v })} />
                      <Field label="Hair" value={form.person_hair} onChange={(v) => setForm({ ...form, person_hair: v })} />
                      <Field label="Eyes" value={form.person_eyes} onChange={(v) => setForm({ ...form, person_eyes: v })} />
                      <Field label="Case Number" value={form.case_number} onChange={(v) => setForm({ ...form, case_number: v })} />
                    </div>
                    <Field label="Clothing Last Worn" value={form.clothing_last_worn} onChange={(v) => setForm({ ...form, clothing_last_worn: v })} />
                    <Field label="Distinguishing Features" value={form.distinguishing_features} onChange={(v) => setForm({ ...form, distinguishing_features: v })} />
                    <Field label="Medical / Safety Notes" value={form.medical_notes} onChange={(v) => setForm({ ...form, medical_notes: v })} multiline />
                    <Field label="Full Description & Circumstances" value={form.description} onChange={(v) => setForm({ ...form, description: v })} multiline rows={4} />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Field label="Last Seen Time" value={form.last_seen_at} onChange={(v) => setForm({ ...form, last_seen_at: v })} />
                      <Field label="Last Seen Location" value={form.last_seen_location} onChange={(v) => setForm({ ...form, last_seen_location: v })} />
                    </div>
                    <Field label="Emergency / Command Contact" value={form.emergency_contact} onChange={(v) => setForm({ ...form, emergency_contact: v })} />

                    <div className="flex items-center justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setIsEditing(false)}
                        className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={saving}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                      >
                        <Save className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Changes'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: PHOTO GALLERY & UPLOAD */}
          {activeTab === 'photos' && (
            <div className="space-y-6">
              {/* Upload Controls */}
              <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Camera className="h-4 w-4 text-amber-400" /> Add Additional Photos (Recent Portraits, Clothing, Gear, Vehicle)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    placeholder="Photo caption (e.g., Wearing blue jacket, trail boots...)"
                    value={photoCaption}
                    onChange={(e) => setPhotoCaption(e.target.value)}
                    className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => photoInputRef.current?.click()}
                      className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                    >
                      <Upload className="h-4 w-4" />
                      {uploadingPhoto ? 'Uploading...' : 'Upload Photo from Device'}
                    </button>
                  </div>
                </div>
                <form onSubmit={handlePhotoUrlAdd} className="flex items-center gap-2">
                  <input
                    type="url"
                    placeholder="Or paste an image URL (https://...)"
                    value={photoUrlInput}
                    onChange={(e) => setPhotoUrlInput(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={uploadingPhoto || !photoUrlInput.trim()}
                    className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                  >
                    Add URL
                  </button>
                </form>
              </div>

              {/* Photo Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {photos.map((photo) => (
                  <div
                    key={photo.id}
                    className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 flex flex-col"
                  >
                    <div className="relative aspect-[4/3] bg-slate-900">
                      <img src={photo.url} alt={photo.caption || ''} className="h-full w-full object-cover" />
                      {photo.is_primary === 1 && (
                        <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-bold text-slate-950 shadow">
                          <Star className="h-3 w-3 fill-slate-950" /> Corner Badge Photo
                        </span>
                      )}
                    </div>
                    <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <p className="text-xs text-slate-200">{photo.caption || 'No caption'}</p>
                        <p className="text-[11px] text-slate-500 mt-1">
                          Added by {photo.uploaded_by || 'Volunteer'} · {formatRelativeTime(photo.created_at)}
                        </p>
                      </div>
                      {canManage && (
                        <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                          {photo.is_primary !== 1 ? (
                            <button
                              type="button"
                              onClick={() => handleSetPrimary(photo.id)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-400 hover:text-amber-300"
                            >
                              <Star className="h-3.5 w-3.5" /> Set as Primary
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-500">Shown on map corner</span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeletePhoto(photo.id)}
                            className="text-slate-500 hover:text-rose-400 p-1"
                            title="Delete photo"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: COMMUNITY INFORMATION, TIPS & UPDATES */}
          {activeTab === 'info' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Entry Form */}
              <form
                onSubmit={handleAddNote}
                className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-950/70 p-4 space-y-3 h-fit"
              >
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <MessageSquarePlus className="h-4 w-4 text-sky-400" /> Submit Information or Sighting
                </h3>
                <p className="text-xs text-slate-400">
                  Share any helpful details, possible sightings, clues, habits, or terrain updates. Name &amp; contact are optional.
                </p>

                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-400 mb-1">Category</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'info', label: 'Info / Detail' },
                      { id: 'sighting', label: 'Sighting' },
                      { id: 'clue', label: 'Clue Found' },
                      { id: 'hazard', label: 'Hazard' },
                      { id: 'update', label: 'Status Update' },
                    ].map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setNoteCategory(cat.id)}
                        className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                          noteCategory === cat.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-400 mb-1">
                    Information / Observation *
                  </label>
                  <textarea
                    required
                    rows={4}
                    placeholder="Enter details, sightings, familiar places they visit, or field notes..."
                    value={noteContent}
                    onChange={(e) => setNoteContent(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    placeholder="Your name (optional)"
                    value={noteAuthor}
                    onChange={(e) => setNoteAuthor(e.target.value)}
                    className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Phone/email (optional)"
                    value={noteContact}
                    onChange={(e) => setNoteContact(e.target.value)}
                    className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-400 mb-1">
                    Attach Photo (optional)
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setNotePhotoFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-200 hover:file:bg-slate-700"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submittingNote || !noteContent.trim()}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {submittingNote ? 'Saving to Rescue Log...' : 'Post Information to Rescue'}
                </button>
              </form>

              {/* Notes List */}
              <div className="lg:col-span-7 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Logged Information, Clues &amp; Updates ({rescue.notes?.length || 0})
                </h3>
                {(rescue.notes || []).length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-800 p-8 text-center text-sm text-slate-500">
                    No community notes or clues logged yet.
                  </div>
                ) : (
                  (rescue.notes || []).map((note) => (
                    <div
                      key={note.id}
                      className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                              CATEGORY_STYLES[note.category] || CATEGORY_STYLES.info
                            }`}
                          >
                            {note.category}
                          </span>
                          <span className="text-xs font-bold text-slate-200">{note.author_name}</span>
                          {note.author_contact && (
                            <span className="text-[11px] text-sky-300">{note.author_contact}</span>
                          )}
                          <span className="text-[11px] text-slate-500">
                            · {formatRelativeTime(note.created_at)}
                          </span>
                        </div>
                        {(note.can_delete || canManage || (currentUser && note.user_id === currentUser.id)) && (
                          <button
                            type="button"
                            onClick={() => handleDeleteNote(note.id)}
                            className="text-slate-600 hover:text-rose-400 p-1"
                            title="Delete entry"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                        {note.content}
                      </p>
                      {note.photo_url && (
                        <img
                          src={note.photo_url}
                          alt="Attached"
                          className="max-h-48 rounded-xl border border-slate-800 object-cover"
                        />
                      )}
                      {Number.isFinite(note.lat) && Number.isFinite(note.lng) && (
                        <button
                          type="button"
                          onClick={() => {
                            onFlyTo?.({ lat: note.lat, lng: note.lng, zoom: 17 });
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400 hover:text-amber-300"
                        >
                          <MapPin className="h-3.5 w-3.5" /> View Pinned Location ({note.lat.toFixed(4)},{' '}
                          {note.lng.toFixed(4)})
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({ label, value, onChange, multiline = false, rows = 2, required = false }) {
  return (
    <div>
      <label className="block text-[11px] font-semibold uppercase text-slate-400 mb-1">{label}</label>
      {multiline ? (
        <textarea
          rows={rows}
          required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
        />
      ) : (
        <input
          type="text"
          required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
        />
      )}
    </div>
  );
}
