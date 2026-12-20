import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  Hand,
  Highlighter,
  Lasso,
  Pentagon,
  MapPin,
  Share2,
  SlidersHorizontal,
  FolderKanban,
  PlusCircle,
  Check,
  X,
  Undo2,
  Satellite,
  Layers,
  Loader2,
  LogIn,
  LogOut,
  Shield,
  Users,
  UserCheck,
  Compass,
  Trash2,
} from 'lucide-react';
import SearchMap, { BASEMAPS } from './components/SearchMap';
import MissingPersonCard from './components/MissingPersonCard';
import MissingPersonModal from './components/MissingPersonModal';
import ShareModal from './components/ShareModal';
import RescuePanel from './components/RescuePanel';
import NewRescueModal from './components/NewRescueModal';
import RescueSwitcherModal from './components/RescueSwitcherModal';
import ClueModal from './components/ClueModal';
import AuthModal from './components/AuthModal';
import AdminModal from './components/AdminModal';
import { api } from './utils/api';
import {
  bufferPolylineToPolygon,
  computeGeoJsonAreaSqm,
  formatArea,
} from './utils/geo';

const STORAGE_KEY_PROFILE = 'beaconsar_volunteer_profile_v1';

const QUICK_COLORS = ['#10b981', '#38bdf8', '#f59e0b', '#a855f7', '#ec4899', '#84cc16'];
const QUICK_METHODS = [
  { id: 'foot', label: 'Foot' },
  { id: 'k9', label: 'K9' },
  { id: 'drone', label: 'Drone' },
  { id: 'vehicle', label: 'Vehicle' },
  { id: 'water', label: 'Water' },
];

function loadProfile() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PROFILE);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {
    name: '',
    contact: '',
    method: 'foot',
    quality: 'thorough',
    color: '#10b981',
  };
}

function getSlugFromUrl() {
  const match = window.location.pathname.match(/^\/rescue\/([^/]+)/);
  if (match) return decodeURIComponent(match[1]);
  const params = new URLSearchParams(window.location.search);
  return params.get('rescue') || '';
}

const ROLE_META = {
  admin: {
    label: 'Admin',
    badgeClass: 'bg-amber-500/20 border-amber-400/50 text-amber-200',
    icon: Shield,
  },
  organizer: {
    label: 'Organizer',
    badgeClass: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200',
    icon: Users,
  },
  volunteer: {
    label: 'Volunteer',
    badgeClass: 'bg-sky-500/20 border-sky-400/45 text-sky-200',
    icon: UserCheck,
  },
  searcher: {
    label: 'Searcher',
    badgeClass: 'bg-slate-800/90 border-slate-600/80 text-slate-300',
    icon: Compass,
  },
};

export default function App() {
  // Authentication & Role state
  const [currentUser, setCurrentUser] = useState(null);
  const [authConfig, setAuthConfig] = useState({
    google_oauth_configured: false,
    dev_auth_enabled: true,
  });
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalMessage, setAuthModalMessage] = useState('');
  const [showAdminModal, setShowAdminModal] = useState(false);

  // Rescues state
  const [rescues, setRescues] = useState([]);
  const [rescue, setRescue] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Volunteer/Searcher identity & highlight prefs
  const [searcherProfile, setSearcherProfile] = useState(loadProfile);
  const [instantSave, setInstantSave] = useState(false);

  // Map UI state
  const [basemap, setBasemap] = useState('google_hybrid');
  const [showBasemapMenu, setShowBasemapMenu] = useState(false);
  const [drawMode, setDrawMode] = useState('pan');
  const [brushWidthMeters, setBrushWidthMeters] = useState(50);
  const [visibleLayers, setVisibleLayers] = useState({
    searched_areas: true,
    trails: true,
    waterways: true,
    public_areas: true,
    roads: true,
    poi: true,
    clues: true,
    target_zone: true,
  });
  const [flyToTarget, setFlyToTarget] = useState(null);

  // Pending highlight confirmation state
  const [pendingHighlight, setPendingHighlight] = useState(null);
  const [pendingNotes, setPendingNotes] = useState('');
  const [savingHighlight, setSavingHighlight] = useState(false);

  // Undo stack for highlights & clue pins + live polygon vertex undo
  const [undoStack, setUndoStack] = useState([]);
  const [undoBusy, setUndoBusy] = useState(false);
  const [polygonPointCount, setPolygonPointCount] = useState(0);
  const [polygonUndoSignal, setPolygonUndoSignal] = useState(0);

  // Modals & Drawer state
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelTab, setPanelTab] = useState('terrain');
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showNewRescueModal, setShowNewRescueModal] = useState(false);
  const [showSwitcherModal, setShowSwitcherModal] = useState(false);
  const [cluePinLatLng, setCluePinLatLng] = useState(null);

  // Terrain loading state
  const [terrainLoading, setTerrainLoading] = useState(false);
  const [terrainStatus, setTerrainStatus] = useState('');
  const terrainReqIdRef = useRef(0);

  // Toast feedback
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message, opts = {}) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, ...opts });
    toastTimerRef.current = setTimeout(() => setToast(null), opts.duration || 4500);
  }, []);

  // Effective role for active rescue: 'admin' | 'organizer' | 'volunteer' | 'searcher'
  const effectiveRole =
    rescue?.viewer_role ||
    (currentUser
      ? currentUser.global_role === 'admin'
        ? 'admin'
        : 'volunteer'
      : 'searcher');
  const canManage = Boolean(rescue?.can_manage);
  const isAdmin = currentUser?.global_role === 'admin';

  // Enforce Controls drawer strictly closed for Searchers & Volunteers
  useEffect(() => {
    if (!canManage && panelOpen) {
      setPanelOpen(false);
    }
    if (!canManage && drawMode === 'retarget') {
      setDrawMode('pan');
    }
  }, [canManage, panelOpen, drawMode]);

  // Persist searcher profile locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(searcherProfile));
    } catch {
      // ignore
    }
  }, [searcherProfile]);

  // Pre-fill volunteer name/contact from Google profile when authenticated
  useEffect(() => {
    if (!currentUser) return;
    setSearcherProfile((prev) => ({
      ...prev,
      name: prev.name || currentUser.name || '',
      contact: prev.contact || currentUser.email || '',
    }));
  }, [currentUser]);

  // Load rescue list & active rescue
  const loadRescueBySlug = useCallback(async (slug, pushUrl = true) => {
    setLoading(true);
    setLoadError('');
    try {
      const [{ rescues: all }, { rescue: full }] = await Promise.all([
        api.listRescues(),
        api.getRescue(slug),
      ]);
      setRescues(all);
      setRescue(full);
      setUndoStack([]);
      setPendingHighlight(null);
      terrainReqIdRef.current += 1;
      setTerrainLoading(false);
      setTerrainStatus('');

      if (pushUrl) {
        const targetPath = `/rescue/${encodeURIComponent(full.slug)}`;
        if (window.location.pathname !== targetPath) {
          window.history.pushState({ slug: full.slug }, '', targetPath);
        }
      }
      document.title = `${full.person_name} — BeaconSAR Rescue Map`;
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial boot: fetch auth session + rescues
  useEffect(() => {
    let active = true;
    async function init() {
      // Check for OAuth redirect error query param
      const params = new URLSearchParams(window.location.search);
      const authError = params.get('auth_error');
      if (authError) {
        const msg =
          authError === 'banned'
            ? 'Your Google account has been banned by an administrator.'
            : `Google sign-in failed: ${authError}`;
        setAuthModalMessage(msg);
        setShowAuthModal(true);
        params.delete('auth_error');
        const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
        window.history.replaceState({}, '', cleanUrl);
      }

      try {
        const [meData, rescuesData] = await Promise.all([api.getMe(), api.listRescues()]);
        if (!active) return;

        setCurrentUser(meData.user || null);
        setAuthConfig({
          google_oauth_configured: Boolean(meData.google_oauth_configured),
          dev_auth_enabled: Boolean(meData.dev_auth_enabled),
        });
        if (meData.banned) {
          setAuthModalMessage('Your account has been banned by an administrator.');
          setShowAuthModal(true);
        }

        const all = rescuesData.rescues || [];
        setRescues(all);
        const urlSlug = getSlugFromUrl();
        const chosen = all.find((r) => r.slug === urlSlug)?.slug || all[0]?.slug || '';
        if (chosen) {
          await loadRescueBySlug(chosen, !urlSlug);
        } else {
          setLoading(false);
        }
      } catch (err) {
        if (active) {
          setLoadError(err.message);
          setLoading(false);
        }
      }
    }
    init();

    const onPopState = () => {
      const slug = getSlugFromUrl();
      if (slug) loadRescueBySlug(slug, false);
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      active = false;
      window.removeEventListener('popstate', onPopState);
    };
  }, [loadRescueBySlug]);

  // Real-time Server-Sent Events subscription for collaborative search updates
  useEffect(() => {
    if (!rescue?.slug) return;
    const slug = rescue.slug;
    const es = new EventSource(`/api/rescues/${encodeURIComponent(slug)}/events`);

    const refreshCurrent = async () => {
      try {
        const { rescue: fresh } = await api.getRescue(slug);
        setRescue(fresh);
      } catch {
        // ignore transient refresh failure
      }
    };

    es.addEventListener('area_added', (e) => {
      try {
        const { area } = JSON.parse(e.data);
        setRescue((prev) => {
          if (!prev) return prev;
          if (prev.searched_areas.some((a) => a.id === area.id)) return prev;
          const computedCanDelete = Boolean(
            prev.can_manage || (currentUser && area.user_id === currentUser.id)
          );
          return {
            ...prev,
            searched_areas: [{ ...area, can_delete: computedCanDelete }, ...prev.searched_areas],
          };
        });
      } catch {
        refreshCurrent();
      }
    });

    es.addEventListener('area_deleted', (e) => {
      try {
        const { areaId } = JSON.parse(e.data);
        setRescue((prev) =>
          prev
            ? { ...prev, searched_areas: prev.searched_areas.filter((a) => a.id !== areaId) }
            : prev
        );
        setUndoStack((prev) => prev.filter((item) => !(item.kind === 'area' && item.id === areaId)));
      } catch {
        refreshCurrent();
      }
    });

    es.addEventListener('rescue_deleted', async () => {
      try {
        const { rescues: all } = await api.listRescues();
        setRescues(all);
        if (all[0]?.slug) {
          loadRescueBySlug(all[0].slug, true);
        } else {
          setRescue(null);
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener('note_added', refreshCurrent);
    es.addEventListener('note_deleted', refreshCurrent);
    es.addEventListener('photo_added', refreshCurrent);
    es.addEventListener('rescue_updated', refreshCurrent);
    es.addEventListener('rescue_refresh', refreshCurrent);
    es.addEventListener('terrain_updated', refreshCurrent);

    return () => es.close();
  }, [rescue?.slug, loadRescueBySlug]);

  const refreshRescueList = useCallback(async () => {
    try {
      const { rescues: all } = await api.listRescues();
      setRescues(all);
    } catch {
      // ignore
    }
  }, []);

  // After Google sign-in or sign-out, reload current rescue & list so viewer_role & can_manage update cleanly
  const syncAfterAuthChange = useCallback(
    async (userObj) => {
      setCurrentUser(userObj || null);
      if (userObj) {
        setSearcherProfile((prev) => ({
          ...prev,
          name: userObj.name || prev.name,
          contact: userObj.email || prev.contact,
        }));
      }
      if (rescue?.slug) {
        await loadRescueBySlug(rescue.slug, false);
      } else {
        await refreshRescueList();
      }
    },
    [rescue?.slug, loadRescueBySlug, refreshRescueList]
  );

  const handleLogout = async () => {
    try {
      await api.logout();
      setPanelOpen(false);
      setShowAdminModal(false);
      await syncAfterAuthChange(null);
      showToast('Signed out — continuing as unauthenticated Searcher');
    } catch (err) {
      showToast(err.message, { isError: true });
    }
  };

  const handleNewRescueClick = () => {
    if (!currentUser) {
      setAuthModalMessage(
        'Sign in with your Google account to create a new rescue operation. You will become Rescue Organizer for that rescue.'
      );
      setShowAuthModal(true);
      return;
    }
    setShowNewRescueModal(true);
  };

  const handleDeleteRescue = useCallback(
    async (slug) => {
      try {
        await api.deleteRescue(slug);
        const { rescues: all } = await api.listRescues();
        setRescues(all);
        showToast('Rescue operation deleted');
        if (rescue?.slug === slug) {
          if (all[0]?.slug) {
            await loadRescueBySlug(all[0].slug, true);
          } else {
            setRescue(null);
            window.history.pushState({}, '', '/');
          }
        }
      } catch (err) {
        showToast(err.message, { isError: true });
      }
    },
    [rescue?.slug, loadRescueBySlug, showToast]
  );

  // Save a highlighted searched area to SQLite
  const saveHighlightToDb = useCallback(
    async (highlight, noteText = '') => {
      if (!rescue) return;
      setSavingHighlight(true);
      try {
        const { area, undo_token } = await api.addSearchedArea(rescue.slug, {
          searcher_name:
            searcherProfile.name.trim() || currentUser?.name || 'Anonymous Searcher',
          searcher_contact: searcherProfile.contact.trim() || currentUser?.email || '',
          search_method: searcherProfile.method,
          coverage_quality: searcherProfile.quality,
          draw_mode: highlight.draw_mode,
          geometry: highlight.geometry,
          area_sqm: highlight.area_sqm,
          color: searcherProfile.color,
          notes: noteText.trim(),
        });

        setRescue((prev) =>
          prev
            ? {
                ...prev,
                searched_areas: prev.searched_areas.some((a) => a.id === area.id)
                  ? prev.searched_areas
                  : [{ ...area, can_delete: true }, ...prev.searched_areas],
              }
            : prev
        );
        setUndoStack((prev) => [
          ...prev.slice(-19),
          {
            kind: 'area',
            id: area.id,
            undoToken: undo_token || '',
            label: `highlight (${formatArea(area.area_sqm)})`,
          },
        ]);
        setPendingHighlight(null);
        setPendingNotes('');
        refreshRescueList();
        showToast(`Saved searched area (${formatArea(area.area_sqm)})`, {
          undoAreaId: area.id,
          undoToken: undo_token,
        });
      } catch (err) {
        showToast(`Could not save highlight: ${err.message}`, { isError: true });
      } finally {
        setSavingHighlight(false);
      }
    },
    [rescue, searcherProfile, currentUser, refreshRescueList, showToast]
  );

  const handleHighlightReady = useCallback(
    (highlight) => {
      if (instantSave) {
        saveHighlightToDb(highlight, '');
      } else {
        setPendingHighlight(highlight);
        setPendingNotes('');
      }
    },
    [instantSave, saveHighlightToDb]
  );

  const handleDeleteArea = useCallback(
    async (areaId, undoToken = '') => {
      if (!rescue) return;
      try {
        await api.deleteSearchedArea(rescue.slug, areaId, undoToken);
        setRescue((prev) =>
          prev
            ? {
                ...prev,
                searched_areas: prev.searched_areas.filter((a) => a.id !== areaId),
              }
            : prev
        );
        setUndoStack((prev) =>
          prev.filter((item) => !(item.kind === 'area' && item.id === areaId))
        );
        refreshRescueList();
        showToast('Deleted highlighted segment');
      } catch (err) {
        showToast(err.message, { isError: true });
      }
    },
    [rescue, refreshRescueList, showToast]
  );

  const handleDeleteNote = useCallback(
    async (noteId, undoToken = '') => {
      if (!rescue) return;
      try {
        await api.deleteNote(rescue.slug, noteId, undoToken);
        setRescue((prev) =>
          prev ? { ...prev, notes: prev.notes.filter((n) => n.id !== noteId) } : prev
        );
        setUndoStack((prev) =>
          prev.filter((item) => !(item.kind === 'note' && item.id === noteId))
        );
        refreshRescueList();
        showToast('Deleted map pin / note');
      } catch (err) {
        showToast(err.message, { isError: true });
      }
    },
    [rescue, refreshRescueList, showToast]
  );

  const canUndo = Boolean(
    pendingHighlight || (drawMode === 'polygon' && polygonPointCount > 0) || undoStack.length > 0
  );

  const handleUndo = useCallback(async () => {
    if (undoBusy) return;
    if (pendingHighlight) {
      setPendingHighlight(null);
      setPendingNotes('');
      showToast('Undid unsaved highlight');
      return;
    }
    if (drawMode === 'polygon' && polygonPointCount > 0) {
      setPolygonUndoSignal((n) => n + 1);
      return;
    }
    if (undoStack.length === 0 || !rescue) return;

    const latest = undoStack[undoStack.length - 1];
    setUndoBusy(true);
    try {
      if (latest.kind === 'area') {
        await api.deleteSearchedArea(rescue.slug, latest.id, latest.undoToken || '');
        setRescue((prev) =>
          prev
            ? { ...prev, searched_areas: prev.searched_areas.filter((a) => a.id !== latest.id) }
            : prev
        );
      } else if (latest.kind === 'note') {
        await api.deleteNote(rescue.slug, latest.id, latest.undoToken || '');
        setRescue((prev) =>
          prev ? { ...prev, notes: prev.notes.filter((n) => n.id !== latest.id) } : prev
        );
      }
      setUndoStack((prev) =>
        prev.filter((item) => !(item.kind === latest.kind && item.id === latest.id))
      );
      refreshRescueList();
      showToast(`Undid ${latest.label}`);
    } catch (err) {
      showToast(err.message, { isError: true });
    } finally {
      setUndoBusy(false);
    }
  }, [undoBusy, pendingHighlight, drawMode, polygonPointCount, undoStack, rescue, refreshRescueList, showToast]);

  // Global Ctrl+Z / Cmd+Z keyboard shortcut for Undo
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const tag = (e.target?.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return;
        if (canUndo) {
          e.preventDefault();
          handleUndo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canUndo, handleUndo]);

  // Convert a pulled map feature directly into a searched highlight
  const handleFeatureMarkSearched = useCallback(
    (feature) => {
      if (!feature?.geometry) return;
      const g = feature.geometry;
      let poly = null;

      if (g.type === 'Polygon') {
        poly = g;
      } else if (g.type === 'LineString' && Array.isArray(g.coordinates)) {
        const latLngs = g.coordinates.map(([lng, lat]) => ({ lat, lng }));
        poly = bufferPolylineToPolygon(latLngs, 28);
      } else if (g.type === 'Point' && Array.isArray(g.coordinates)) {
        poly = bufferPolylineToPolygon([{ lat: g.coordinates[1], lng: g.coordinates[0] }], 35);
      }

      if (!poly) return;
      const area_sqm = computeGeoJsonAreaSqm(poly);
      const featureName = feature.properties?.name || 'Local feature';
      saveHighlightToDb(
        { geometry: poly, area_sqm, draw_mode: 'feature' },
        `Searched ${featureName}`
      );
    },
    [saveHighlightToDb]
  );

  // Pull live local roads, trails, creeks/rivers, public areas, POIs from OpenStreetMap Overpass (Admin/Organizer)
  const handleRefreshTerrain = useCallback(
    async (overrideCoords = null, targetSlugOverride = null) => {
      const activeSlug = targetSlugOverride || rescue?.slug;
      if (!activeSlug) return;

      const reqId = ++terrainReqIdRef.current;
      setTerrainLoading(true);
      setTerrainStatus('Querying OpenStreetMap for roads, trails, creeks, parks & shelters...');
      try {
        const body = overrideCoords
          ? {
              lat: overrideCoords.lat,
              lng: overrideCoords.lng,
              radius_m: overrideCoords.radius_m || rescue?.search_radius_m || 1500,
            }
          : {};
        const data = await api.refreshTerrain(activeSlug, body);
        if (terrainReqIdRef.current !== reqId) return;
        setRescue((prev) =>
          prev && prev.slug === activeSlug ? { ...prev, terrain: data.terrain } : prev
        );
        const total = Object.values(data.terrain || {}).reduce((s, t) => s + (t.count || 0), 0);
        setTerrainStatus(`Loaded ${total} local features from OpenStreetMap.`);
        showToast(`Pulled ${total} local roads, trails, waterways & places`);
      } catch (err) {
        if (terrainReqIdRef.current !== reqId) return;
        setTerrainStatus(err.message);
        showToast(err.message, { isError: true });
      } finally {
        if (terrainReqIdRef.current === reqId) {
          setTerrainLoading(false);
        }
      }
    },
    [rescue?.slug, rescue?.search_radius_m, showToast]
  );

  const handleRetargetLocation = useCallback(
    async (lat, lng, label) => {
      if (!rescue || !canManage) return;
      try {
        const payload = { center_lat: lat, center_lng: lng };
        if (label) payload.last_seen_location = label;
        const { rescue: updated } = await api.updateRescue(rescue.slug, payload);
        setRescue(updated);
        setFlyToTarget({ lat, lng, zoom: 15, ts: Date.now() });
        setDrawMode('pan');
        showToast('Target search area updated. Pulling local features...');
        handleRefreshTerrain({ lat, lng, radius_m: updated.search_radius_m });
      } catch (err) {
        showToast(err.message, { isError: true });
      }
    },
    [rescue, canManage, showToast, handleRefreshTerrain]
  );

  const radiusTimerRef = useRef(null);
  const handleUpdateRadius = (newRadius) => {
    if (!canManage) return;
    setRescue((prev) => (prev ? { ...prev, search_radius_m: newRadius } : prev));
    if (radiusTimerRef.current) clearTimeout(radiusTimerRef.current);
    radiusTimerRef.current = setTimeout(async () => {
      if (!rescue) return;
      try {
        await api.updateRescue(rescue.slug, { search_radius_m: newRadius });
      } catch {
        // ignore
      }
    }, 350);
  };

  if (loading && !rescue) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-slate-950 text-slate-200 gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
        <p className="text-sm font-medium text-slate-400">
          Loading Rescue Operation &amp; Satellite Map...
        </p>
      </div>
    );
  }

  if (loadError && !rescue) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-slate-950 p-6 text-center gap-4">
        <p className="text-lg font-bold text-rose-400">Could not load rescue operation</p>
        <p className="text-sm text-slate-400">{loadError}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950"
        >
          Retry
        </button>
      </div>
    );
  }

  const roleInfo = ROLE_META[effectiveRole] || ROLE_META.searcher;
  const RoleIcon = roleInfo.icon;

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-950">
      {/* FULL-SCREEN INTERACTIVE GOOGLE SATELLITE MAP */}
      <SearchMap
        rescue={rescue}
        currentUser={currentUser}
        canManage={canManage}
        basemap={basemap}
        visibleLayers={visibleLayers}
        drawMode={drawMode}
        brushWidthMeters={brushWidthMeters}
        activeColor={searcherProfile.color}
        pendingGeometry={pendingHighlight?.geometry || null}
        flyToTarget={flyToTarget}
        onHighlightReady={handleHighlightReady}
        onDeleteArea={handleDeleteArea}
        onDeleteNote={handleDeleteNote}
        onDeleteBlocked={(ownerName) =>
          showToast(
            `Cannot delete ${ownerName ? `${ownerName}'s` : "another user's"} highlight — only Admin or Organizer can delete other people's areas.`,
            { isError: true }
          )
        }
        onPolygonCountChange={setPolygonPointCount}
        polygonUndoSignal={polygonUndoSignal}
        onPinClick={(latlng) => {
          setCluePinLatLng(latlng);
          setDrawMode('pan');
        }}
        onRetargetClick={(latlng) => {
          if (canManage) handleRetargetLocation(latlng.lat, latlng.lng);
        }}
        onFeatureMarkSearched={handleFeatureMarkSearched}
        onBasemapFallback={(fallbackKey) => {
          setBasemap(fallbackKey);
          showToast('Google satellite tiles temporarily blocked — switched to Esri Satellite Imagery');
        }}
      />

      {/* TOP-LEFT CORNER: MISSING PERSON PICTURE & NAME CARD */}
      <div className="pointer-events-none fixed top-3 left-3 z-[750]">
        <div className="pointer-events-auto">
          <MissingPersonCard
            rescue={rescue}
            onOpenProfile={() => setShowProfileModal(true)}
          />
        </div>
      </div>

      {/* TOP-RIGHT FLOATING ACTION BAR */}
      <div className="fixed top-3 right-3 z-[750] flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end max-w-[calc(100vw-275px)]">
        {/* Account & Effective Role Pill */}
        {currentUser ? (
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/90 pl-2.5 pr-1.5 py-1.5 shadow-lg backdrop-blur-xl">
            {currentUser.avatar_url ? (
              <img
                src={currentUser.avatar_url}
                alt={currentUser.name}
                className="h-5 w-5 rounded-full object-cover"
              />
            ) : (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-800 text-[10px] font-bold text-slate-200">
                {(currentUser.name || currentUser.email || 'U').charAt(0).toUpperCase()}
              </span>
            )}
            <span className="hidden xl:inline max-w-[110px] truncate text-xs font-semibold text-slate-200">
              {currentUser.name}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-0.5 text-[10px] font-bold ${roleInfo.badgeClass}`}
              title={`Current role on this rescue: ${roleInfo.label}`}
            >
              <RoleIcon className="h-3 w-3" />
              {roleInfo.label}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              title="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setAuthModalMessage('');
              setShowAuthModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/50 bg-slate-950/90 px-2.5 sm:px-3 py-2 text-xs font-bold text-sky-200 shadow-lg backdrop-blur-xl hover:bg-slate-900 hover:border-sky-400"
            title="Currently viewing as unauthenticated Searcher — Sign in with Google"
          >
            <LogIn className="h-3.5 w-3.5 text-sky-400" />
            <span>Sign in</span>
            <span className="hidden lg:inline rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
              Searcher
            </span>
          </button>
        )}

        {/* Global Admin Console Button (Administrator ONLY) */}
        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowAdminModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/60 bg-amber-500/20 px-2.5 sm:px-3 py-2 text-xs font-bold text-amber-200 shadow-lg backdrop-blur-xl hover:bg-amber-500/30"
            title="Open Administrator Console (Users, Roles, Bans & Rescues)"
          >
            <Shield className="h-4 w-4 text-amber-400" />
            <span className="hidden md:inline">Admin</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowSwitcherModal(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/88 px-2.5 sm:px-3 py-2 text-xs font-bold text-slate-100 shadow-lg backdrop-blur-xl hover:border-slate-500 hover:bg-slate-900"
          title="Switch or browse rescue operations"
        >
          <FolderKanban className="h-4 w-4 text-sky-400" />
          <span className="hidden sm:inline">Rescues</span>
          <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
            {rescues.length}
          </span>
        </button>

        <button
          type="button"
          onClick={handleNewRescueClick}
          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-500/20 px-2.5 sm:px-3 py-2 text-xs font-bold text-rose-200 shadow-lg backdrop-blur-xl hover:bg-rose-500/30"
          title="Create a new missing person rescue operation (requires Google sign-in)"
        >
          <PlusCircle className="h-4 w-4 text-rose-400" />
          <span className="hidden md:inline">New Rescue</span>
        </button>

        {rescue && (
          <button
            type="button"
            onClick={() => setShowShareModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-extrabold text-slate-950 shadow-lg hover:bg-amber-400 transition"
            title="Share this rescue map on social media or via link"
          >
            <Share2 className="h-4 w-4" />
            <span>Share</span>
          </button>
        )}

        {/* Controls Drawer Toggle — STRICTLY Admin or Rescue Organizer for this rescue ONLY */}
        {canManage && (
          <button
            type="button"
            onClick={() => setPanelOpen((o) => !o)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold shadow-lg backdrop-blur-xl transition ${
              panelOpen
                ? 'border-amber-400/70 bg-slate-900 text-amber-300'
                : 'border-slate-700/80 bg-slate-950/88 text-slate-100 hover:bg-slate-900'
            }`}
            title="Open Controls (Target Area, Local Terrain Layers, Coverage & Organizers)"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span className="hidden sm:inline">Controls</span>
          </button>
        )}
      </div>

      {/* PENDING HIGHLIGHT CONFIRMATION CARD (Quick optional Name, Contact, Color, Method & Note) */}
      {pendingHighlight && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[800] w-[calc(100vw-24px)] max-w-lg rounded-2xl border border-emerald-400/60 bg-slate-950/96 p-4 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-2">
              <span
                className="h-3 w-3 rounded-full"
                style={{ backgroundColor: searcherProfile.color }}
              />
              <h3 className="text-xs sm:text-sm font-extrabold text-white">
                Save Searched Area ({formatArea(pendingHighlight.area_sqm)})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setPendingHighlight(null)}
              className="rounded-lg p-1 text-slate-400 hover:text-white"
              aria-label="Discard highlight"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
            <input
              type="text"
              placeholder="Your name / team (optional)"
              value={searcherProfile.name}
              onChange={(e) =>
                setSearcherProfile({ ...searcherProfile, name: e.target.value })
              }
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
            />
            <input
              type="text"
              placeholder="Phone / email / radio (optional)"
              value={searcherProfile.contact}
              onChange={(e) =>
                setSearcherProfile({ ...searcherProfile, contact: e.target.value })
              }
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          {/* Compact Method + Color selector so Searchers & Volunteers have full highlight customization */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-1">
              {QUICK_METHODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSearcherProfile({ ...searcherProfile, method: m.id })}
                  className={`rounded-lg px-2 py-1 text-[10px] font-bold transition ${
                    searcherProfile.method === m.id
                      ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                      : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              {QUICK_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setSearcherProfile({ ...searcherProfile, color: hex })}
                  className={`h-5 w-5 rounded-full transition ${
                    searcherProfile.color === hex
                      ? 'ring-2 ring-white ring-offset-1 ring-offset-slate-950 scale-110'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: hex }}
                  aria-label={`Color ${hex}`}
                />
              ))}
            </div>
          </div>

          <input
            type="text"
            placeholder="Optional notes (e.g., checked under bridge & creek bank, all clear)..."
            value={pendingNotes}
            onChange={(e) => setPendingNotes(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                saveHighlightToDb(pendingHighlight, pendingNotes);
              }
            }}
            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none mb-3"
          />

          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={instantSave}
                onChange={(e) => setInstantSave(e.target.checked)}
                className="accent-emerald-500"
              />
              Auto-save next strokes
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingHighlight(null)}
                className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
              >
                Discard
              </button>
              <button
                type="button"
                disabled={savingHighlight}
                onClick={() => saveHighlightToDb(pendingHighlight, pendingNotes)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {savingHighlight ? 'Saving...' : 'Confirm Searched'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM-CENTER FLOATING HIGHLIGHT & MAP DOCK */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[750] flex flex-col items-center gap-2 max-w-[calc(100vw-20px)]">
        {/* Active Draw Mode Helper Banner */}
        {drawMode !== 'pan' && !pendingHighlight && (
          <div className="flex items-center gap-2.5 rounded-full border border-amber-400/50 bg-slate-950/92 px-3.5 py-1.5 text-xs font-semibold text-amber-200 shadow-xl backdrop-blur-xl">
            <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
            <span className="truncate">
              {drawMode === 'brush' &&
                'Drag mouse or finger to highlight searched path/area'}
              {drawMode === 'lasso' &&
                'Trace around searched area with mouse or finger'}
              {drawMode === 'polygon' &&
                'Click/tap corners on map, then press Finish Shape'}
              {drawMode === 'pin' &&
                'Tap map to drop a clue, sighting, or hazard pin'}
              {drawMode === 'erase' &&
                (canManage
                  ? 'Click any highlighted segment on the map to delete it'
                  : 'Click your own highlighted segment on the map to delete it')}
              {drawMode === 'retarget' &&
                'Tap map to set the new target center (LKP)'}
            </span>
            <button
              type="button"
              onClick={() => setDrawMode('pan')}
              className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-200 hover:bg-slate-700 shrink-0"
            >
              Done
            </button>
          </div>
        )}

        {/* Brush Width Quick Selector when Brush is active */}
        {drawMode === 'brush' && (
          <div className="flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-950/90 px-3 py-1 shadow-xl backdrop-blur-xl">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
              Brush Width
            </span>
            {[25, 50, 100, 180].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setBrushWidthMeters(w)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
                  brushWidthMeters === w
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {w}m
              </button>
            ))}
          </div>
        )}

        {/* Main Tool Dock */}
        <div className="flex items-center gap-1 rounded-2xl border border-slate-700/80 bg-slate-950/92 p-1.5 shadow-[0_14px_40px_rgba(0,0,0,0.65)] backdrop-blur-xl">
          {[
            { id: 'pan', label: 'Pan', icon: Hand },
            { id: 'brush', label: 'Highlight Brush', icon: Highlighter },
            { id: 'lasso', label: 'Lasso Area', icon: Lasso },
            { id: 'polygon', label: 'Polygon', icon: Pentagon },
            { id: 'pin', label: 'Clue Pin', icon: MapPin },
            { id: 'erase', label: 'Delete', icon: Trash2 },
          ].map((tool) => {
            const Icon = tool.icon;
            const active = drawMode === tool.id;
            const activeStyle =
              tool.id === 'erase'
                ? 'bg-rose-500 text-white shadow-md'
                : 'bg-amber-500 text-slate-950 shadow-md';
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => setDrawMode(tool.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 sm:px-3 py-2 text-xs font-bold transition ${
                  active
                    ? activeStyle
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
                title={
                  tool.id === 'erase'
                    ? canManage
                      ? 'Delete any highlighted segment'
                      : 'Delete your own highlighted segment'
                    : tool.label
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="hidden lg:inline">{tool.label}</span>
              </button>
            );
          })}

          {/* Undo Button (works for brush/lasso/polygon/pins + Ctrl+Z) */}
          <button
            type="button"
            disabled={!canUndo || undoBusy}
            onClick={handleUndo}
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-bold text-amber-300 hover:bg-slate-800 disabled:opacity-35 disabled:hover:bg-transparent transition"
            title="Undo last highlight or mark (Ctrl+Z)"
          >
            <Undo2 className="h-4 w-4 shrink-0" />
            <span className="hidden xl:inline">Undo</span>
            {undoStack.length > 0 && (
              <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-300">
                {undoStack.length}
              </span>
            )}
          </button>

          <div className="mx-1 h-6 w-px bg-slate-800" />

          {/* Basemap Switcher Trigger */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowBasemapMenu((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 border border-slate-700/80 px-2.5 sm:px-3 py-2 text-xs font-bold text-slate-200 hover:border-amber-400/60"
              title="Switch Satellite / Map Layer"
            >
              <Satellite className="h-4 w-4 text-sky-400 shrink-0" />
              <span className="hidden sm:inline">{BASEMAPS[basemap]?.label}</span>
            </button>

            {showBasemapMenu && (
              <div className="absolute bottom-12 right-0 w-44 rounded-xl border border-slate-700 bg-slate-950/95 p-1.5 shadow-2xl backdrop-blur-xl">
                {Object.entries(BASEMAPS).map(([key, cfg]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setBasemap(key);
                      setShowBasemapMenu(false);
                    }}
                    className={`w-full flex items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition ${
                      basemap === key
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <span>{cfg.label}</span>
                    {basemap === key && <Check className="h-3.5 w-3.5" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Quick Local Terrain Panel Shortcut on Mobile (Admin & Organizer ONLY) */}
          {canManage && (
            <button
              type="button"
              onClick={() => {
                setPanelTab('terrain');
                setPanelOpen(true);
              }}
              className="sm:hidden inline-flex items-center justify-center rounded-xl bg-slate-900 border border-slate-700/80 p-2 text-sky-300"
              title="Controls & Terrain Layers"
            >
              <Layers className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* TOAST NOTIFICATION WITH OPTIONAL UNDO */}
      {toast && (
        <div className="fixed top-[122px] left-3 z-[850] max-w-[310px] flex items-center gap-2.5 rounded-xl border border-slate-700 bg-slate-950/95 px-3.5 py-2.5 text-xs font-semibold text-white shadow-2xl backdrop-blur-xl">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              toast.isError ? 'bg-rose-400' : 'bg-emerald-400'
            }`}
          />
          <span>{toast.message}</span>
          {toast.undoAreaId && (
            <button
              type="button"
              onClick={() => {
                handleDeleteArea(toast.undoAreaId, toast.undoToken || '');
                setToast(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-bold text-amber-300 hover:bg-slate-700 shrink-0"
            >
              <Undo2 className="h-3 w-3" /> Undo
            </button>
          )}
        </div>
      )}

      {/* RIGHT COLLAPSIBLE CONTROLS DRAWER — STRICTLY Admin or Rescue Organizer ONLY */}
      {canManage && (
        <RescuePanel
          rescue={rescue}
          currentUser={currentUser}
          isOpen={panelOpen}
          onClose={() => setPanelOpen(false)}
          activeTab={panelTab}
          onTabChange={setPanelTab}
          searcherProfile={searcherProfile}
          onSearcherProfileChange={setSearcherProfile}
          instantSave={instantSave}
          onInstantSaveChange={setInstantSave}
          visibleLayers={visibleLayers}
          onToggleLayer={(key) =>
            setVisibleLayers((prev) => ({ ...prev, [key]: !prev[key] }))
          }
          drawMode={drawMode}
          onDrawModeChange={setDrawMode}
          terrainLoading={terrainLoading}
          terrainStatus={terrainStatus}
          onRefreshTerrain={() => handleRefreshTerrain()}
          onRetargetLocation={handleRetargetLocation}
          onUpdateRadius={handleUpdateRadius}
          onRecenterMap={() =>
            rescue &&
            setFlyToTarget({
              lat: rescue.center_lat,
              lng: rescue.center_lng,
              zoom: 15,
              ts: Date.now(),
            })
          }
          onFlyTo={(t) => setFlyToTarget({ ...t, ts: Date.now() })}
          onDeleteArea={handleDeleteArea}
          onOpenAdmin={() => setShowAdminModal(true)}
        />
      )}

      {/* MISSING PERSON EXPANDED PROFILE, GALLERY & USER INFO MODAL */}
      {showProfileModal && rescue && (
        <MissingPersonModal
          rescue={rescue}
          currentUser={currentUser}
          canManage={canManage}
          searcherProfile={searcherProfile}
          onClose={() => setShowProfileModal(false)}
          onRescueUpdated={(updated) => {
            setRescue(updated);
            refreshRescueList();
          }}
          onOpenShare={() => {
            setShowProfileModal(false);
            setShowShareModal(true);
          }}
          onFlyTo={(t) => setFlyToTarget({ ...t, ts: Date.now() })}
        />
      )}

      {/* SOCIAL SHARE & QR CODE MODAL */}
      {showShareModal && rescue && (
        <ShareModal rescue={rescue} onClose={() => setShowShareModal(false)} />
      )}

      {/* NEW RESCUE OPERATION WIZARD */}
      {showNewRescueModal && (
        <NewRescueModal
          onClose={() => setShowNewRescueModal(false)}
          onCreated={(created) => {
            setShowNewRescueModal(false);
            setRescue(created);
            refreshRescueList();
            window.history.pushState(
              { slug: created.slug },
              '',
              `/rescue/${encodeURIComponent(created.slug)}`
            );
            showToast(
              `Created rescue for ${created.person_name}! You are Rescue Organizer for this rescue.`
            );
            handleRefreshTerrain(
              { lat: created.center_lat, lng: created.center_lng, radius_m: created.search_radius_m },
              created.slug
            );
          }}
        />
      )}

      {/* MULTI-RESCUE DATABASE SWITCHER */}
      {showSwitcherModal && (
        <RescueSwitcherModal
          rescues={rescues}
          activeSlug={rescue?.slug}
          currentUser={currentUser}
          onSelect={(slug) => {
            setShowSwitcherModal(false);
            loadRescueBySlug(slug, true);
          }}
          onNewRescue={() => {
            setShowSwitcherModal(false);
            handleNewRescueClick();
          }}
          onDeleteRescue={handleDeleteRescue}
          onClose={() => setShowSwitcherModal(false)}
        />
      )}

      {/* DROP CLUE / SIGHTING / HAZARD PIN MODAL */}
      {cluePinLatLng && rescue && (
        <ClueModal
          rescueSlug={rescue.slug}
          latlng={cluePinLatLng}
          searcherProfile={searcherProfile}
          onClose={() => setCluePinLatLng(null)}
          onSaved={async (createdResp) => {
            setCluePinLatLng(null);
            if (createdResp?.note?.id) {
              setUndoStack((prev) => [
                ...prev.slice(-19),
                {
                  kind: 'note',
                  id: createdResp.note.id,
                  undoToken: createdResp.undo_token || '',
                  label: `${createdResp.note.category || 'clue'} pin`,
                },
              ]);
            }
            const { rescue: refreshed } = await api.getRescue(rescue.slug);
            setRescue(refreshed);
            refreshRescueList();
            showToast('Saved geo-pinned clue to rescue log');
          }}
        />
      )}

      {/* GOOGLE AUTHENTICATION MODAL */}
      {showAuthModal && (
        <AuthModal
          authConfig={authConfig}
          initialMessage={authModalMessage}
          onSignedIn={async (data) => {
            setShowAuthModal(false);
            setAuthModalMessage('');
            await syncAfterAuthChange(data.user);
            showToast(
              `Signed in as ${data.user.name} (${
                data.user.global_role === 'admin' ? 'Administrator' : 'Volunteer'
              })`
            );
          }}
          onClose={() => {
            setShowAuthModal(false);
            setAuthModalMessage('');
          }}
        />
      )}

      {/* GLOBAL ADMINISTRATOR CONSOLE */}
      {showAdminModal && isAdmin && (
        <AdminModal
          currentUser={currentUser}
          rescues={rescues}
          activeSlug={rescue?.slug}
          onSelectRescue={(slug) => loadRescueBySlug(slug, true)}
          onRescueDeleted={async (deletedSlug) => {
            const { rescues: all } = await api.listRescues();
            setRescues(all);
            if (rescue?.slug === deletedSlug) {
              if (all[0]?.slug) {
                await loadRescueBySlug(all[0].slug, true);
              } else {
                setRescue(null);
                window.history.pushState({}, '', '/');
              }
            }
          }}
          onClose={() => setShowAdminModal(false)}
        />
      )}
    </div>
  );
}
