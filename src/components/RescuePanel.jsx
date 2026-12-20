import React, { useState, useEffect, useCallback } from 'react';
import {
  User,
  Layers,
  Activity,
  RefreshCw,
  Search,
  Crosshair,
  Target,
  MapPin,
  Trash2,
  X,
  Compass,
  Route,
  Waves,
  Trees,
  Home,
  Navigation,
  CheckCircle2,
  AlertCircle,
  Users,
  UserPlus,
  Shield,
} from 'lucide-react';
import { api } from '../utils/api';
import { formatArea, formatShortArea, formatRelativeTime } from '../utils/geo';

const HIGHLIGHT_COLORS = [
  { hex: '#10b981', name: 'Emerald' },
  { hex: '#38bdf8', name: 'Sky Blue' },
  { hex: '#f59e0b', name: 'Amber' },
  { hex: '#a855f7', name: 'Violet' },
  { hex: '#ec4899', name: 'Pink' },
  { hex: '#84cc16', name: 'Lime' },
];

const METHODS = [
  { id: 'foot', label: 'On Foot' },
  { id: 'k9', label: 'K9 Unit' },
  { id: 'drone', label: 'Drone' },
  { id: 'vehicle', label: 'ATV / Vehicle' },
  { id: 'water', label: 'Water / Boat' },
  { id: 'other', label: 'Other' },
];

const QUALITIES = [
  { id: 'thorough', label: 'Thorough', desc: 'High-confidence visual sweep' },
  { id: 'quick', label: 'Quick Sweep', desc: 'Fast pass / hasty search' },
  { id: 'needs_recheck', label: 'Needs Recheck', desc: 'Dense brush / partial check' },
];

export default function RescuePanel({
  rescue,
  currentUser,
  isOpen,
  onClose,
  activeTab,
  onTabChange,
  searcherProfile,
  onSearcherProfileChange,
  instantSave,
  onInstantSaveChange,
  visibleLayers,
  onToggleLayer,
  drawMode,
  onDrawModeChange,
  terrainLoading,
  terrainStatus,
  onRefreshTerrain,
  onRetargetLocation,
  onUpdateRadius,
  onRecenterMap,
  onFlyTo,
  onDeleteArea,
  onOpenAdmin,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [placeResults, setPlaceResults] = useState([]);
  const [placeError, setPlaceError] = useState('');

  // Rescue Organizer Team Management state
  const [teamData, setTeamData] = useState({ organizers: [], volunteers: [], admins: [] });
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamError, setTeamError] = useState('');
  const [teamMsg, setTeamMsg] = useState('');
  const [promoteEmail, setPromoteEmail] = useState('');

  const loadTeam = useCallback(async () => {
    if (!rescue?.slug) return;
    setTeamLoading(true);
    setTeamError('');
    try {
      const data = await api.getRescueMembers(rescue.slug);
      setTeamData({
        organizers: data.organizers || [],
        volunteers: data.volunteers || [],
        admins: data.admins || [],
      });
    } catch (err) {
      setTeamError(err.message);
    } finally {
      setTeamLoading(false);
    }
  }, [rescue?.slug]);

  useEffect(() => {
    if (isOpen && activeTab === 'team' && rescue?.slug) {
      loadTeam();
    }
  }, [isOpen, activeTab, rescue?.slug, loadTeam]);

  const handlePromoteOrganizer = async (payload) => {
    setTeamError('');
    setTeamMsg('');
    try {
      const res = await api.addRescueOrganizer(rescue.slug, payload);
      setPromoteEmail('');
      setTeamMsg(`${res.promoted?.email || 'User'} upgraded to Rescue Organizer for this rescue.`);
      await loadTeam();
    } catch (err) {
      setTeamError(err.message);
    }
  };

  const handleRemoveOrganizer = async (userId) => {
    setTeamError('');
    setTeamMsg('');
    try {
      await api.removeRescueOrganizer(rescue.slug, userId);
      setTeamMsg('Removed Rescue Organizer role for this rescue.');
      await loadTeam();
    } catch (err) {
      setTeamError(err.message);
    }
  };

  if (!isOpen || !rescue) return null;

  const totalSearchedSqm = (rescue.searched_areas || []).reduce(
    (sum, a) => sum + (Number(a.area_sqm) || 0),
    0
  );
  const targetCircleSqm = Math.PI * (rescue.search_radius_m || 1500) ** 2;
  const coveragePct = Math.min(100, (totalSearchedSqm / Math.max(1, targetCircleSqm)) * 100);
  const uniqueSearchers = new Set(
    (rescue.searched_areas || []).map((a) => (a.searcher_name || '').toLowerCase())
  ).size;

  const handlePlaceSearch = async (e) => {
    e.preventDefault();
    const raw = searchQuery.trim();
    if (!raw) return;

    // Support direct lat, lng coordinate entry (e.g. "47.6475, -121.9129")
    const coordMatch = raw.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (coordMatch) {
      const lat = parseFloat(coordMatch[1]);
      const lng = parseFloat(coordMatch[2]);
      if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        setPlaceError('');
        setPlaceResults([]);
        onRetargetLocation(lat, lng, `${lat.toFixed(4)}, ${lng.toFixed(4)}`);
        return;
      }
    }

    setSearchingPlace(true);
    setPlaceError('');
    try {
      const data = await api.geocode(raw);
      const results = data.results || [];
      setPlaceResults(results);
      if (results.length === 0) {
        setPlaceError('No locations matched. Try a city, park, address, or lat, lng.');
      } else {
        // Immediately retarget to top match so clicking Go / pressing Enter moves the map right away!
        const top = results[0];
        onRetargetLocation(
          top.lat,
          top.lng,
          top.display_name.split(',').slice(0, 2).join(',')
        );
      }
    } catch (err) {
      setPlaceError(err.message);
    } finally {
      setSearchingPlace(false);
    }
  };

  const layerItems = [
    {
      key: 'searched_areas',
      label: 'Highlighted Searched Areas',
      count: rescue.searched_areas?.length || 0,
      color: 'bg-emerald-400',
      icon: CheckCircle2,
    },
    {
      key: 'trails',
      label: 'Trails & Footpaths',
      count: rescue.terrain?.trails?.count || 0,
      color: 'bg-orange-400',
      icon: Route,
    },
    {
      key: 'waterways',
      label: 'Creeks, Rivers & Water',
      count: rescue.terrain?.waterways?.count || 0,
      color: 'bg-sky-400',
      icon: Waves,
    },
    {
      key: 'public_areas',
      label: 'Public Areas, Parks & Woods',
      count: rescue.terrain?.public_areas?.count || 0,
      color: 'bg-green-400',
      icon: Trees,
    },
    {
      key: 'roads',
      label: 'Local Roads & Access',
      count: rescue.terrain?.roads?.count || 0,
      color: 'bg-slate-300',
      icon: Navigation,
    },
    {
      key: 'poi',
      label: 'Shelters, Bridges & POIs',
      count: rescue.terrain?.poi?.count || 0,
      color: 'bg-purple-400',
      icon: Home,
    },
    {
      key: 'clues',
      label: 'Clue & Sighting Pins',
      count: (rescue.notes || []).filter((n) => Number.isFinite(n.lat)).length,
      color: 'bg-amber-400',
      icon: MapPin,
    },
    {
      key: 'target_zone',
      label: 'Target Search Perimeter',
      count: null,
      color: 'bg-rose-400',
      icon: Target,
    },
  ];

  const flyToArea = (area) => {
    const coords = area.geometry?.coordinates?.[0];
    if (Array.isArray(coords) && coords.length > 0) {
      const lats = coords.map((c) => c[1]);
      const lngs = coords.map((c) => c[0]);
      onFlyTo({
        bounds: [
          [Math.min(...lats), Math.min(...lngs)],
          [Math.max(...lats), Math.max(...lngs)],
        ],
      });
    }
  };

  return (
    <aside className="fixed top-16 right-3 bottom-24 z-[700] flex w-[calc(100vw-24px)] max-w-[360px] flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-950/92 shadow-2xl backdrop-blur-xl">
      {/* Drawer Header & Tabs */}
      <div className="flex items-center justify-between border-b border-slate-800 px-3 pt-2.5 pb-0">
        <div className="flex items-center gap-0.5">
          {[
            { id: 'searcher', label: 'Searcher', icon: User },
            { id: 'terrain', label: 'Map', icon: Layers },
            { id: 'log', label: 'Log', icon: Activity },
            { id: 'team', label: 'Roles', icon: Users },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex items-center gap-1 border-b-2 px-2.5 py-2 text-[11px] font-bold transition ${
                  activeTab === tab.id
                    ? 'border-amber-400 text-amber-300'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="mb-1.5 rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          aria-label="Close panel"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Tab Body */}
      <div className="sar-scroll flex-1 overflow-y-auto p-4 space-y-4">
        {/* TAB 1: SEARCHER IDENTITY & HIGHLIGHT OPTIONS */}
        {activeTab === 'searcher' && (
          <>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-3">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  Your Volunteer Info (Optional)
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Attached to areas you highlight so coordinators know who searched what. Leave blank to stay anonymous.
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Your Name or Team (optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g., Jordan Lee / Team Bravo"
                  value={searcherProfile.name}
                  onChange={(e) =>
                    onSearcherProfileChange({ ...searcherProfile, name: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Contact Info — Phone, Email, or Radio (optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g., (206) 555-0188 or Radio Ch. 3"
                  value={searcherProfile.contact}
                  onChange={(e) =>
                    onSearcherProfileChange({ ...searcherProfile, contact: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            {/* Search Method */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                Search Method
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {METHODS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      onSearcherProfileChange({ ...searcherProfile, method: m.id })
                    }
                    className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                      searcherProfile.method === m.id
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Coverage Quality */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                Coverage Thoroughness
              </label>
              <div className="space-y-1.5">
                {QUALITIES.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() =>
                      onSearcherProfileChange({ ...searcherProfile, quality: q.id })
                    }
                    className={`w-full flex items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
                      searcherProfile.quality === q.id
                        ? 'border-emerald-400/70 bg-emerald-500/15'
                        : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold text-slate-100">{q.label}</div>
                      <div className="text-[10px] text-slate-400">{q.desc}</div>
                    </div>
                    <span
                      className={`h-3.5 w-3.5 rounded-full border-2 ${
                        searcherProfile.quality === q.id
                          ? 'border-emerald-400 bg-emerald-400'
                          : 'border-slate-600'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            {/* Highlight Color */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                Highlight Color
              </label>
              <div className="flex items-center gap-2">
                {HIGHLIGHT_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() =>
                      onSearcherProfileChange({ ...searcherProfile, color: c.hex })
                    }
                    title={c.name}
                    className={`h-7 w-7 rounded-full transition ${
                      searcherProfile.color === c.hex
                        ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-950 scale-110'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
            </div>

            {/* Instant Save toggle */}
            <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2.5 cursor-pointer">
              <div>
                <div className="text-xs font-bold text-slate-100">Instant-Save Highlights</div>
                <div className="text-[10px] text-slate-400">
                  Save immediately on mouse/finger lift without note prompt
                </div>
              </div>
              <input
                type="checkbox"
                checked={instantSave}
                onChange={(e) => onInstantSaveChange(e.target.checked)}
                className="h-4 w-4 accent-amber-500 rounded"
              />
            </label>
          </>
        )}

        {/* TAB 2: LOCAL TERRAIN LAYERS & TARGET AREA */}
        {activeTab === 'terrain' && (
          <>
            {/* Target Search Area Controls (pinned at TOP so search & results are always visible) */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Target Search Area
              </h3>

              {/* Geocode Search */}
              <form onSubmit={handlePlaceSearch} className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
                  <input
                    type="text"
                    placeholder="City, park, address, or lat, lng..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 pl-8 pr-2.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searchingPlace}
                  className="rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  {searchingPlace ? '...' : 'Go'}
                </button>
              </form>

              {placeError && <p className="text-[11px] text-rose-300">{placeError}</p>}

              {placeResults.length > 1 && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-semibold text-slate-400">
                    <span>Moved to top match — or pick another:</span>
                    <button
                      type="button"
                      onClick={() => setPlaceResults([])}
                      className="text-slate-500 hover:text-slate-300"
                    >
                      Hide
                    </button>
                  </div>
                  <div className="max-h-36 overflow-y-auto sar-scroll rounded-xl border border-slate-700 bg-slate-950 divide-y divide-slate-800">
                    {placeResults.map((r, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          onRetargetLocation(
                            r.lat,
                            r.lng,
                            r.display_name.split(',').slice(0, 2).join(',')
                          );
                          setPlaceResults([]);
                        }}
                        className="w-full px-3 py-2 text-left text-[11px] text-slate-200 hover:bg-slate-800"
                      >
                        <div className="font-semibold line-clamp-1">{r.display_name}</div>
                        <div className="text-[10px] text-slate-500">
                          {r.lat.toFixed(4)}, {r.lng.toFixed(4)}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Search Radius Slider */}
              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="font-semibold text-slate-300">Target Radius</span>
                  <span className="font-mono font-bold text-amber-300">
                    {(rescue.search_radius_m / 1000).toFixed(2)} km ({(rescue.search_radius_m * 0.000621371).toFixed(2)} mi)
                  </span>
                </div>
                <input
                  type="range"
                  min={300}
                  max={5000}
                  step={100}
                  value={rescue.search_radius_m || 1500}
                  onChange={(e) => onUpdateRadius(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onDrawModeChange(drawMode === 'retarget' ? 'pan' : 'retarget')
                  }
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-bold transition ${
                    drawMode === 'retarget'
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  {drawMode === 'retarget' ? 'Tap Map Now...' : 'Move LKP Pin'}
                </button>
                <button
                  type="button"
                  onClick={onRecenterMap}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-2.5 py-2 text-[11px] font-bold text-slate-200 hover:bg-slate-700"
                >
                  <Compass className="h-3.5 w-3.5" />
                  Recenter Zone
                </button>
              </div>
            </div>

            {/* Pull Local Features Action */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-sky-400">
                  Local Terrain &amp; Potential Places
                </h3>
                <button
                  type="button"
                  disabled={terrainLoading}
                  onClick={onRefreshTerrain}
                  className="inline-flex items-center gap-1 rounded-lg bg-sky-500/20 border border-sky-500/40 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:bg-sky-500/30 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${terrainLoading ? 'animate-spin' : ''}`} />
                  {terrainLoading ? 'Pulling...' : 'Pull Live OSM'}
                </button>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Automatically pulls local roads, trails, creeks, rivers, public parks, and shelters from OpenStreetMap. Click any feature on the map to mark it searched.
              </p>
              {terrainStatus && (
                <div className="flex items-center gap-1.5 rounded-lg bg-slate-950/80 px-2.5 py-1.5 text-[11px] text-slate-300">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>{terrainStatus}</span>
                </div>
              )}

              {/* Layer Toggles */}
              <div className="space-y-1 pt-1">
                {layerItems.map((item) => {
                  const Icon = item.icon;
                  const checked = !!visibleLayers[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => onToggleLayer(item.key)}
                      className={`w-full flex items-center justify-between rounded-xl border px-2.5 py-2 text-left transition ${
                        checked
                          ? 'border-slate-700 bg-slate-950/90 text-slate-100'
                          : 'border-slate-800/60 bg-slate-950/30 text-slate-500'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${item.color} ${
                            checked ? 'opacity-100' : 'opacity-30'
                          }`}
                        />
                        <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />
                        <span className="truncate text-xs font-medium">{item.label}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.count !== null && (
                          <span className="rounded-md bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                            {item.count}
                          </span>
                        )}
                        <span
                          className={`h-4 w-7 rounded-full p-0.5 transition ${
                            checked ? 'bg-amber-500' : 'bg-slate-700'
                          }`}
                        >
                          <span
                            className={`block h-3 w-3 rounded-full bg-white transition-transform ${
                              checked ? 'translate-x-3' : 'translate-x-0'
                            }`}
                          />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* TAB 3: COVERAGE & ACTIVITY LOG */}
        {activeTab === 'log' && (
          <>
            {/* Stats Grid */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-2.5 text-center">
                <div className="text-sm font-extrabold text-emerald-400">
                  {formatShortArea(totalSearchedSqm)}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">Area Covered</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-2.5 text-center">
                <div className="text-sm font-extrabold text-amber-400">
                  {coveragePct.toFixed(1)}%
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">Target Zone</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-2.5 text-center">
                <div className="text-sm font-extrabold text-sky-400">{uniqueSearchers}</div>
                <div className="text-[10px] text-slate-400 mt-0.5">Volunteers</div>
              </div>
            </div>

            {/* Searched Areas List */}
            <div className="space-y-2">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Highlighted Searched Sectors ({rescue.searched_areas?.length || 0})
              </h3>

              {(rescue.searched_areas || []).length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-800 p-5 text-center text-xs text-slate-500">
                  No areas highlighted yet. Use the Brush or Lasso tool at the bottom to highlight where you searched.
                </div>
              ) : (
                (rescue.searched_areas || []).map((area) => (
                  <div
                    key={area.id}
                    className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 hover:border-slate-700 transition"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => flyToArea(area)}
                        className="flex-1 text-left min-w-0"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: area.color || '#10b981' }}
                          />
                          <span className="truncate text-xs font-bold text-white">
                            {area.searcher_name}
                          </span>
                        </div>
                        {area.searcher_contact && (
                          <div className="text-[11px] text-sky-300 mt-0.5 truncate">
                            {area.searcher_contact}
                          </div>
                        )}
                        <div className="text-[10px] text-slate-400 mt-1">
                          {formatArea(area.area_sqm)} · {area.search_method} ·{' '}
                          {formatRelativeTime(area.searched_at || area.created_at)}
                        </div>
                        {area.notes && (
                          <p className="mt-1.5 text-[11px] text-slate-300 line-clamp-2">
                            {area.notes}
                          </p>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteArea(area.id)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                        title="Remove highlight"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {/* TAB 4: RESCUE ORGANIZERS & ROLE UPGRADES */}
        {activeTab === 'team' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  Promote Volunteer to Organizer
                </h3>
                <button
                  type="button"
                  onClick={loadTeam}
                  className="text-[10px] font-semibold text-slate-400 hover:text-white"
                >
                  {teamLoading ? '...' : 'Refresh'}
                </button>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Rescue Organizers get Controls access for <strong>{rescue.person_name}</strong> only. Enter a signed-in volunteer&apos;s Google email or pick from below.
              </p>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (promoteEmail.trim()) handlePromoteOrganizer({ email: promoteEmail.trim() });
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="email"
                  placeholder="volunteer@gmail.com"
                  value={promoteEmail}
                  onChange={(e) => setPromoteEmail(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!promoteEmail.trim()}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                >
                  <UserPlus className="h-3.5 w-3.5" /> Add
                </button>
              </form>

              {teamError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-[11px] text-rose-200">
                  {teamError}
                </div>
              )}
              {teamMsg && (
                <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] text-emerald-200">
                  {teamMsg}
                </div>
              )}
            </div>

            {/* Active Rescue Organizers */}
            <div className="space-y-1.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Rescue Organizers ({teamData.organizers.length})
              </h4>
              {teamData.organizers.length === 0 ? (
                <p className="text-[11px] text-slate-500 italic">
                  No rescue-specific organizers assigned yet (Administrators always have full access).
                </p>
              ) : (
                teamData.organizers.map((org) => (
                  <div
                    key={org.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">{org.name}</div>
                      <div className="text-[10px] text-slate-400 truncate">{org.email}</div>
                    </div>
                    {org.global_role !== 'admin' && (
                      <button
                        type="button"
                        onClick={() => handleRemoveOrganizer(org.id)}
                        className="rounded-lg px-2 py-1 text-[10px] font-semibold text-rose-300 hover:bg-rose-500/15"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Eligible Volunteers */}
            <div className="space-y-1.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Authenticated Volunteers ({teamData.volunteers.length})
              </h4>
              {teamData.volunteers.length === 0 ? (
                <p className="text-[11px] text-slate-500 italic">
                  No unpromoted volunteers signed in yet.
                </p>
              ) : (
                teamData.volunteers.map((vol) => (
                  <div
                    key={vol.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/50 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-200 truncate">{vol.name}</div>
                      <div className="text-[10px] text-slate-400 truncate">{vol.email}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handlePromoteOrganizer({ user_id: vol.id })}
                      className="shrink-0 rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-1 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/30"
                    >
                      Make Organizer
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Global Admins Notice + Admin Console Shortcut */}
            {currentUser?.global_role === 'admin' && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-amber-500/50 bg-amber-500/15 px-3 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
              >
                <Shield className="h-4 w-4 text-amber-400" />
                Open Global Admin Console
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
