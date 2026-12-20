import React, { useEffect, useRef, useState, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  bufferPolylineToPolygon,
  latLngsToPolygon,
  computeGeoJsonAreaSqm,
  formatArea,
  formatRelativeTime,
} from '../utils/geo';

const BASEMAPS = {
  google_hybrid: {
    label: 'Google Hybrid',
    url: 'https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
    subdomains: ['0', '1', '2', '3'],
    attribution: 'Imagery &copy; Google Satellite Hybrid',
    maxZoom: 21,
    maxNativeZoom: 19,
  },
  google_satellite: {
    label: 'Google Satellite',
    url: 'https://mt{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
    subdomains: ['0', '1', '2', '3'],
    attribution: 'Imagery &copy; Google Satellite',
    maxZoom: 21,
    maxNativeZoom: 19,
  },
  google_terrain: {
    label: 'Google Terrain',
    url: 'https://mt{s}.google.com/vt/lyrs=p&x={x}&y={y}&z={z}',
    subdomains: ['0', '1', '2', '3'],
    attribution: 'Terrain &copy; Google',
    maxZoom: 20,
    maxNativeZoom: 17,
  },
  esri_satellite: {
    label: 'Esri Imagery',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    subdomains: [],
    attribution: 'Tiles &copy; Esri',
    maxZoom: 20,
    maxNativeZoom: 18,
  },
  osm: {
    label: 'OpenStreetMap',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    subdomains: ['a', 'b', 'c'],
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 20,
    maxNativeZoom: 19,
  },
};

const METHOD_LABELS = {
  foot: 'On Foot',
  k9: 'K9 Unit',
  drone: 'Drone / Aerial',
  vehicle: 'ATV / Vehicle',
  water: 'Water / Boat',
  other: 'Other',
};

const QUALITY_LABELS = {
  thorough: 'Thorough Search',
  quick: 'Quick Sweep',
  needs_recheck: 'Needs Re-check',
};

const NOTE_COLORS = {
  clue: '#f59e0b',
  sighting: '#ef4444',
  hazard: '#f97316',
  update: '#38bdf8',
  info: '#a855f7',
};

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function SearchMap({
  rescue,
  currentUser,
  canManage,
  basemap,
  visibleLayers,
  drawMode,
  brushWidthMeters,
  activeColor,
  pendingGeometry,
  flyToTarget,
  onHighlightReady,
  onDeleteArea,
  onDeleteNote,
  onDeleteBlocked,
  onPolygonCountChange,
  polygonUndoSignal,
  onPinClick,
  onRetargetClick,
  onFeatureMarkSearched,
  onBasemapFallback,
  onMapReady,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const tileLayerRef = useRef(null);
  const targetGroupRef = useRef(null);
  const terrainGroupsRef = useRef({});
  const searchedGroupRef = useRef(null);
  const notesGroupRef = useRef(null);
  const previewGroupRef = useRef(null);
  const pendingGroupRef = useRef(null);

  // Drawing state refs (mutable for smooth 60fps pointer tracking)
  const isPointerDownRef = useRef(false);
  const activePointerIdRef = useRef(null);
  const strokePointsRef = useRef([]);
  const [polyPoints, setPolyPoints] = useState([]);

  // Keep latest callbacks in refs so Leaflet event listeners never go stale
  const callbacksRef = useRef({
    onHighlightReady,
    onDeleteArea,
    onDeleteNote,
    onDeleteBlocked,
    onPinClick,
    onRetargetClick,
    onFeatureMarkSearched,
    onBasemapFallback,
  });
  callbacksRef.current = {
    onHighlightReady,
    onDeleteArea,
    onDeleteNote,
    onDeleteBlocked,
    onPinClick,
    onRetargetClick,
    onFeatureMarkSearched,
    onBasemapFallback,
  };

  // Notify parent when active polygon vertex count changes (so global Undo button knows!)
  useEffect(() => {
    onPolygonCountChange?.(polyPoints.length);
  }, [polyPoints.length, onPolygonCountChange]);

  // Allow global Undo button / Ctrl+Z to pop the last polygon vertex
  const lastUndoSignalRef = useRef(polygonUndoSignal);
  useEffect(() => {
    if (polygonUndoSignal && polygonUndoSignal !== lastUndoSignalRef.current) {
      lastUndoSignalRef.current = polygonUndoSignal;
      setPolyPoints((prev) => prev.slice(0, -1));
    }
  }, [polygonUndoSignal]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [rescue?.center_lat || 47.6573, rescue?.center_lng || -122.4055],
      zoom: 15,
      zoomControl: false,
      preferCanvas: true,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    targetGroupRef.current = L.layerGroup().addTo(map);
    terrainGroupsRef.current = {
      public_areas: L.layerGroup().addTo(map),
      waterways: L.layerGroup().addTo(map),
      roads: L.layerGroup().addTo(map),
      trails: L.layerGroup().addTo(map),
      poi: L.layerGroup().addTo(map),
    };
    searchedGroupRef.current = L.layerGroup().addTo(map);
    notesGroupRef.current = L.layerGroup().addTo(map);
    previewGroupRef.current = L.layerGroup().addTo(map);
    pendingGroupRef.current = L.layerGroup().addTo(map);

    mapRef.current = map;
    if (onMapReady) onMapReady(map);

    // Ensure Leaflet immediately recalculates bounds after layout settles and on any container/pane resize
    const initTimer = setTimeout(() => {
      map.invalidateSize({ animate: false });
    }, 150);

    let rafId = null;
    const handleResize = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        map.invalidateSize({ animate: false });
      });
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    if (resizeObserver && containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    const handleWakeOrReconnect = () => {
      if (document.visibilityState === 'hidden') return;
      map.invalidateSize({ animate: false });
      tileLayerRef.current?.redraw();
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('online', handleWakeOrReconnect);
    document.addEventListener('visibilitychange', handleWakeOrReconnect);

    return () => {
      clearTimeout(initTimer);
      if (rafId) cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('online', handleWakeOrReconnect);
      document.removeEventListener('visibilitychange', handleWakeOrReconnect);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch basemap (with tile retry & automatic Esri fallback if Google tiles fail)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const cfg = BASEMAPS[basemap] || BASEMAPS.google_hybrid;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const opts = {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
      maxNativeZoom: cfg.maxNativeZoom || cfg.maxZoom,
      keepBuffer: 4,
      updateWhenIdle: false,
    };
    if (cfg.subdomains.length > 0) {
      opts.subdomains = cfg.subdomains;
    }

    const layer = L.tileLayer(cfg.url, opts);

    let loadedCount = 0;
    let errorCount = 0;
    let fallbackTriggered = false;

    layer.on('tileload', () => {
      loadedCount += 1;
    });

    layer.on('tileerror', (evt) => {
      const img = evt?.tile;
      if (img && !img.dataset.sarRetried) {
        img.dataset.sarRetried = '1';
        const origSrc = img.src;
        setTimeout(() => {
          if (img && img.isConnected) {
            const sep = origSrc.includes('?') ? '&' : '?';
            img.src = `${origSrc}${sep}_r=${Date.now()}`;
          }
        }, 1200);
        return;
      }

      errorCount += 1;
      if (
        !fallbackTriggered &&
        loadedCount === 0 &&
        errorCount >= 6 &&
        basemap.startsWith('google_')
      ) {
        fallbackTriggered = true;
        callbacksRef.current.onBasemapFallback?.('esri_satellite');
      }
    });

    layer.addTo(map);
    layer.bringToBack();
    tileLayerRef.current = layer;

    return () => {
      layer.off('tileload');
      layer.off('tileerror');
    };
  }, [basemap]);

  // Re-center map & refresh satellite tiles whenever the rescue or its target coordinates change
  const lastTargetKeyRef = useRef('');
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !rescue) return;
    const targetKey = `${rescue.slug}|${Number(rescue.center_lat).toFixed(5)}|${Number(rescue.center_lng).toFixed(5)}`;
    if (lastTargetKeyRef.current !== targetKey) {
      lastTargetKeyRef.current = targetKey;
      const radius = rescue.search_radius_m || 1500;
      const zoom = radius <= 600 ? 16 : radius <= 1800 ? 15 : radius <= 4000 ? 14 : 13;
      map.invalidateSize({ animate: false });
      map.setView([rescue.center_lat, rescue.center_lng], zoom, { animate: false });
      tileLayerRef.current?.redraw();
    }
  }, [rescue?.slug, rescue?.center_lat, rescue?.center_lng, rescue?.search_radius_m]);

  // Imperative flyToTarget
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToTarget) return;
    if (flyToTarget.bounds) {
      map.fitBounds(flyToTarget.bounds, { padding: [70, 70], maxZoom: 18, animate: true });
    } else if (Number.isFinite(flyToTarget.lat) && Number.isFinite(flyToTarget.lng)) {
      map.invalidateSize({ animate: false });
      map.setView([flyToTarget.lat, flyToTarget.lng], flyToTarget.zoom || 15, { animate: false });
      tileLayerRef.current?.redraw();
    }
  }, [flyToTarget]);

  // Render Target Area Perimeter & Last Known Point (LKP)
  useEffect(() => {
    const group = targetGroupRef.current;
    if (!group || !rescue) return;
    group.clearLayers();

    if (!visibleLayers.target_zone) return;

    const center = [rescue.center_lat, rescue.center_lng];
    const radius = rescue.search_radius_m || 1500;

    // Outer target boundary circle
    L.circle(center, {
      radius,
      color: '#f59e0b',
      weight: 2.5,
      dashArray: '10 8',
      fillColor: '#f59e0b',
      fillOpacity: 0.04,
      interactive: false,
    }).addTo(group);

    // Inner 50% priority ring
    L.circle(center, {
      radius: radius * 0.5,
      color: '#fbbf24',
      weight: 1.2,
      dashArray: '4 8',
      fillOpacity: 0,
      opacity: 0.55,
      interactive: false,
    }).addTo(group);

    // LKP Pulsing Marker
    const lkpIcon = L.divIcon({
      className: 'sar-lkp-marker',
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      html: `
        <div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
          <div class="sar-lkp-ring" style="position:absolute;inset:0;border-radius:9999px;background:rgba(239,68,68,0.45);border:2px solid #ef4444;"></div>
          <div style="position:relative;width:14px;height:14px;border-radius:9999px;background:#ef4444;border:2.5px solid #ffffff;box-shadow:0 2px 10px rgba(0,0,0,0.6);"></div>
        </div>
      `,
    });

    L.marker(center, { icon: lkpIcon, zIndexOffset: 500 })
      .bindPopup(`
        <div style="min-width:190px">
          <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#f87171;margin-bottom:3px;">Last Known Point (LKP)</div>
          <div style="font-size:13px;font-weight:700;color:#fff;margin-bottom:4px;">${escapeHtml(rescue.person_name)}</div>
          <div style="font-size:12px;color:#cbd5e1;">${escapeHtml(rescue.last_seen_location || 'Target Search Center')}</div>
          <div style="font-size:11px;color:#94a3b8;margin-top:6px;font-family:monospace;">${rescue.center_lat.toFixed(5)}, ${rescue.center_lng.toFixed(5)} &middot; ${(radius / 1000).toFixed(2)} km radius</div>
        </div>
      `)
      .addTo(group);
  }, [rescue?.center_lat, rescue?.center_lng, rescue?.search_radius_m, rescue?.person_name, rescue?.last_seen_location, visibleLayers.target_zone]);

  // Render Pulled Local Terrain & Potential Places (Roads, Trails, Waterways, Public Areas, POIs)
  useEffect(() => {
    const groups = terrainGroupsRef.current;
    if (!groups || !rescue?.terrain) return;

    const styles = {
      roads: { color: '#cbd5e1', weight: 2.5, opacity: 0.72 },
      trails: { color: '#fb923c', weight: 3, opacity: 0.92, dashArray: '7 5' },
      waterways: { color: '#38bdf8', weight: 3.5, opacity: 0.9, fillColor: '#0284c7', fillOpacity: 0.28 },
      public_areas: { color: '#4ade80', weight: 2, opacity: 0.78, dashArray: '5 5', fillColor: '#22c55e', fillOpacity: 0.14 },
    };

    const catLabels = {
      roads: 'Local Road',
      trails: 'Trail / Footpath',
      waterways: 'Creek / River / Water',
      public_areas: 'Public Area / Park',
      poi: 'Potential Place / Shelter',
    };

    const catColors = {
      roads: '#cbd5e1',
      trails: '#fb923c',
      waterways: '#38bdf8',
      public_areas: '#4ade80',
      poi: '#c084fc',
    };

    for (const category of ['roads', 'trails', 'waterways', 'public_areas', 'poi']) {
      const layerGroup = groups[category];
      if (!layerGroup) continue;
      layerGroup.clearLayers();

      if (!visibleLayers[category]) continue;
      const fc = rescue.terrain[category]?.geojson;
      if (!fc || !Array.isArray(fc.features)) continue;

      const geoLayer = L.geoJSON(fc, {
        style: () => styles[category] || { color: '#94a3b8', weight: 2 },
        pointToLayer: (feature, latlng) => {
          return L.circleMarker(latlng, {
            radius: 6.5,
            fillColor: '#a855f7',
            color: '#ffffff',
            weight: 1.8,
            fillOpacity: 0.92,
          });
        },
        onEachFeature: (feature, layer) => {
          const props = feature.properties || {};
          const name = props.name || catLabels[category];
          const fType = props.featureType ? props.featureType.replace(/_/g, ' ') : category;
          const btnId = `mark-feat-${Math.random().toString(36).slice(2, 9)}`;

          layer.bindPopup(`
            <div style="min-width:195px">
              <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:${catColors[category]};margin-bottom:2px;">${escapeHtml(catLabels[category])}</div>
              <div style="font-size:13px;font-weight:700;color:#fff;margin-bottom:4px;">${escapeHtml(name)}</div>
              <div style="font-size:11px;color:#94a3b8;text-transform:capitalize;margin-bottom:8px;">Type: ${escapeHtml(fType)}${props.surface ? ` &middot; Surface: ${escapeHtml(props.surface)}` : ''}</div>
              <button id="${btnId}" style="width:100%;padding:6px 10px;border-radius:8px;background:#10b981;color:#052e16;font-weight:700;font-size:11px;border:none;cursor:pointer;">
                Mark Feature as Searched
              </button>
            </div>
          `);

          layer.on('popupopen', () => {
            const btn = document.getElementById(btnId);
            if (btn) {
              btn.onclick = () => {
                layer.closePopup();
                callbacksRef.current.onFeatureMarkSearched?.(feature);
              };
            }
          });
        },
      });

      geoLayer.addTo(layerGroup);
    }
  }, [rescue?.terrain, visibleLayers]);

  // Render Searched Area Highlights
  useEffect(() => {
    const group = searchedGroupRef.current;
    if (!group || !rescue) return;
    group.clearLayers();

    if (!visibleLayers.searched_areas) return;

    for (const area of rescue.searched_areas || []) {
      if (!area.geometry) continue;
      const color = area.color || '#10b981';
      const isRecheck = area.coverage_quality === 'needs_recheck';
      const delBtnId = `del-area-${area.id}`;
      const canRemove = Boolean(
        area.can_delete ?? (canManage || (currentUser && area.user_id === currentUser.id))
      );
      const isEraseMode = drawMode === 'erase';

      const layer = L.geoJSON(
        { type: 'Feature', geometry: area.geometry, properties: area },
        {
          style: {
            color: isEraseMode && canRemove ? '#f43f5e' : color,
            weight: isEraseMode && canRemove ? 3 : isRecheck ? 2.5 : 2,
            dashArray: isRecheck ? '6 5' : isEraseMode && canRemove ? '4 4' : undefined,
            fillColor: color,
            fillOpacity:
              isEraseMode && !canRemove ? 0.14 : isRecheck ? 0.22 : 0.36,
          },
        }
      );

      if (isEraseMode) {
        layer.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          if (canRemove) {
            callbacksRef.current.onDeleteArea?.(area.id);
          } else {
            callbacksRef.current.onDeleteBlocked?.(area.searcher_name);
          }
        });
      } else {
        layer.bindPopup(`
          <div style="min-width:220px">
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;">
              <span style="width:10px;height:10px;border-radius:999px;background:${escapeHtml(color)};display:inline-block;"></span>
              <span style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#cbd5e1;">${escapeHtml(QUALITY_LABELS[area.coverage_quality] || 'Searched Area')}</span>
            </div>
            <div style="font-size:13px;font-weight:700;color:#ffffff;margin-bottom:2px;">${escapeHtml(area.searcher_name)}</div>
            ${area.searcher_contact ? `<div style="font-size:11px;color:#93c5fd;margin-bottom:4px;">Contact: ${escapeHtml(area.searcher_contact)}</div>` : ''}
            <div style="font-size:11px;color:#94a3b8;margin-bottom:6px;">
              ${escapeHtml(METHOD_LABELS[area.search_method] || area.search_method)} &middot; ${escapeHtml(formatArea(area.area_sqm))} &middot; ${escapeHtml(formatRelativeTime(area.searched_at || area.created_at))}
            </div>
            ${area.notes ? `<div style="font-size:12px;color:#e2e8f0;background:rgba(30,41,59,0.85);padding:6px 8px;border-radius:6px;margin-bottom:8px;line-height:1.4;">${escapeHtml(area.notes)}</div>` : ''}
            ${
              canRemove
                ? `<button id="${delBtnId}" style="width:100%;padding:6px 10px;border-radius:8px;background:rgba(239,68,68,0.22);color:#fca5a5;border:1px solid rgba(239,68,68,0.45);font-size:11px;font-weight:700;cursor:pointer;">Delete Highlighted Segment</button>`
                : `<div style="font-size:10px;color:#94a3b8;border-top:1px solid rgba(148,163,184,0.2);padding-top:6px;">Only Admin or Organizer can delete another user&apos;s highlight.</div>`
            }
          </div>
        `);

        layer.on('popupopen', () => {
          if (!canRemove) return;
          const btn = document.getElementById(delBtnId);
          if (btn) {
            btn.onclick = () => {
              layer.closePopup();
              callbacksRef.current.onDeleteArea?.(area.id);
            };
          }
        });
      }

      layer.addTo(group);
    }
  }, [rescue?.searched_areas, visibleLayers.searched_areas, canManage, currentUser?.id, drawMode]);

  // Render Geo-Tagged Notes / Clues / Sightings
  useEffect(() => {
    const group = notesGroupRef.current;
    if (!group || !rescue) return;
    group.clearLayers();

    if (!visibleLayers.clues) return;

    for (const note of rescue.notes || []) {
      if (!Number.isFinite(note.lat) || !Number.isFinite(note.lng)) continue;
      const color = NOTE_COLORS[note.category] || '#f59e0b';
      const delNoteBtnId = `del-note-pin-${note.id}`;
      const canRemoveNote = Boolean(
        note.can_delete ?? (canManage || (currentUser && note.user_id === currentUser.id))
      );

      const icon = L.divIcon({
        className: 'sar-clue-pin',
        iconSize: [24, 24],
        iconAnchor: [12, 12],
        html: `
          <div style="width:22px;height:22px;border-radius:999px;background:${color};border:2.5px solid #0f172a;box-shadow:0 3px 10px rgba(0,0,0,0.55);display:flex;align-items:center;justify-content:center;color:#0f172a;font-weight:800;font-size:11px;">!</div>
        `,
      });

      const marker = L.marker([note.lat, note.lng], { icon, zIndexOffset: 400 });
      marker.bindPopup(`
        <div style="min-width:205px">
          <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:${color};margin-bottom:3px;">${escapeHtml(note.category)}</div>
          <div style="font-size:12px;color:#f8fafc;line-height:1.45;margin-bottom:6px;">${escapeHtml(note.content)}</div>
          ${note.photo_url ? `<img src="${escapeHtml(note.photo_url)}" alt="Clue" style="width:100%;max-height:120px;object-fit:cover;border-radius:6px;margin-bottom:6px;" />` : ''}
          <div style="font-size:11px;color:#94a3b8;margin-bottom:${canRemoveNote ? '8px' : '0'};">By ${escapeHtml(note.author_name)}${note.author_contact ? ` (${escapeHtml(note.author_contact)})` : ''} &middot; ${escapeHtml(formatRelativeTime(note.created_at))}</div>
          ${
            canRemoveNote
              ? `<button id="${delNoteBtnId}" style="width:100%;padding:5px 9px;border-radius:7px;background:rgba(239,68,68,0.2);color:#fca5a5;border:1px solid rgba(239,68,68,0.4);font-size:11px;font-weight:700;cursor:pointer;">Delete Pin</button>`
              : ''
          }
        </div>
      `);

      marker.on('popupopen', () => {
        if (!canRemoveNote) return;
        const btn = document.getElementById(delNoteBtnId);
        if (btn) {
          btn.onclick = () => {
            marker.closePopup();
            callbacksRef.current.onDeleteNote?.(note.id);
          };
        }
      });

      marker.addTo(group);
    }
  }, [rescue?.notes, visibleLayers.clues, canManage, currentUser?.id]);

  // Render pending (unsaved) geometry preview while user adds an optional note
  useEffect(() => {
    const group = pendingGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!pendingGeometry) return;

    L.geoJSON(
      { type: 'Feature', geometry: pendingGeometry },
      {
        style: {
          color: '#ffffff',
          weight: 2.5,
          dashArray: '6 4',
          fillColor: activeColor || '#10b981',
          fillOpacity: 0.45,
        },
        interactive: false,
      }
    ).addTo(group);
  }, [pendingGeometry, activeColor]);

  // Handle drawMode changes (lock/unlock map dragging & click modes)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    setPolyPoints([]);
    previewGroupRef.current?.clearLayers();

    if (drawMode === 'brush' || drawMode === 'lasso') {
      map.dragging.disable();
      map.doubleClickZoom.disable();
    } else {
      map.dragging.enable();
      if (drawMode === 'polygon') {
        map.doubleClickZoom.disable();
      } else {
        map.doubleClickZoom.enable();
      }
    }

    const handleMapClick = (e) => {
      if (drawMode === 'pin') {
        callbacksRef.current.onPinClick?.(e.latlng);
      } else if (drawMode === 'retarget') {
        callbacksRef.current.onRetargetClick?.(e.latlng);
      } else if (drawMode === 'polygon') {
        setPolyPoints((prev) => [...prev, { lat: e.latlng.lat, lng: e.latlng.lng }]);
      }
    };

    map.on('click', handleMapClick);
    return () => {
      map.off('click', handleMapClick);
    };
  }, [drawMode]);

  // Render live click-to-plot polygon preview
  useEffect(() => {
    const group = previewGroupRef.current;
    if (!group || drawMode !== 'polygon') return;
    group.clearLayers();

    if (polyPoints.length === 0) return;

    const coords = polyPoints.map((p) => [p.lat, p.lng]);
    if (polyPoints.length >= 3) {
      L.polygon(coords, {
        color: activeColor,
        weight: 2.5,
        dashArray: '5 4',
        fillColor: activeColor,
        fillOpacity: 0.32,
        interactive: false,
      }).addTo(group);
    } else if (polyPoints.length >= 2) {
      L.polyline(coords, {
        color: activeColor,
        weight: 3,
        dashArray: '5 4',
        interactive: false,
      }).addTo(group);
    }

    for (const pt of polyPoints) {
      L.circleMarker([pt.lat, pt.lng], {
        radius: 5,
        color: '#ffffff',
        fillColor: activeColor,
        fillOpacity: 1,
        weight: 2,
        interactive: false,
      }).addTo(group);
    }
  }, [polyPoints, drawMode, activeColor]);

  const finishPolygon = useCallback(() => {
    if (polyPoints.length < 3) return;
    const geometry = latLngsToPolygon(polyPoints);
    if (geometry) {
      const area_sqm = computeGeoJsonAreaSqm(geometry);
      setPolyPoints([]);
      previewGroupRef.current?.clearLayers();
      callbacksRef.current.onHighlightReady?.({
        geometry,
        area_sqm,
        draw_mode: 'polygon',
      });
    }
  }, [polyPoints]);

  // Pointer event helpers for smooth Mouse + Finger Freehand Brush & Lasso
  const renderLiveStrokePreview = useCallback(
    (points) => {
      const group = previewGroupRef.current;
      if (!group) return;
      group.clearLayers();
      if (points.length === 0) return;

      if (drawMode === 'brush') {
        const poly = bufferPolylineToPolygon(points, brushWidthMeters / 2);
        if (poly) {
          L.geoJSON(
            { type: 'Feature', geometry: poly },
            {
              style: {
                color: '#ffffff',
                weight: 2,
                fillColor: activeColor,
                fillOpacity: 0.42,
              },
              interactive: false,
            }
          ).addTo(group);
        }
      } else if (drawMode === 'lasso') {
        const coords = points.map((p) => [p.lat, p.lng]);
        if (coords.length >= 3) {
          L.polygon(coords, {
            color: '#ffffff',
            weight: 2,
            dashArray: '6 4',
            fillColor: activeColor,
            fillOpacity: 0.36,
            interactive: false,
          }).addTo(group);
        } else {
          L.polyline(coords, {
            color: activeColor,
            weight: 3,
            interactive: false,
          }).addTo(group);
        }
      }
    },
    [drawMode, brushWidthMeters, activeColor]
  );

  const clientPointToLatLng = (e) => {
    const map = mapRef.current;
    const el = containerRef.current;
    if (!map || !el) return null;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    return map.containerPointToLatLng([x, y]);
  };

  const handlePointerDown = (e) => {
    if (drawMode !== 'brush' && drawMode !== 'lasso') return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);

    const latlng = clientPointToLatLng(e);
    if (!latlng) return;

    isPointerDownRef.current = true;
    activePointerIdRef.current = e.pointerId;
    strokePointsRef.current = [{ lat: latlng.lat, lng: latlng.lng }];
    renderLiveStrokePreview(strokePointsRef.current);
  };

  const handlePointerMove = (e) => {
    if (!isPointerDownRef.current || activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    const latlng = clientPointToLatLng(e);
    if (!latlng) return;

    const pts = strokePointsRef.current;
    const prev = pts[pts.length - 1];
    // Avoid ultra-dense duplicate vertices
    if (prev && Math.abs(prev.lat - latlng.lat) < 1e-6 && Math.abs(prev.lng - latlng.lng) < 1e-6) {
      return;
    }
    pts.push({ lat: latlng.lat, lng: latlng.lng });
    renderLiveStrokePreview(pts);
  };

  const finishFreehandStroke = (e) => {
    if (!isPointerDownRef.current || activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    isPointerDownRef.current = false;
    activePointerIdRef.current = null;

    const pts = strokePointsRef.current;
    strokePointsRef.current = [];
    previewGroupRef.current?.clearLayers();

    if (pts.length === 0) return;

    let geometry = null;
    if (drawMode === 'brush') {
      geometry = bufferPolylineToPolygon(pts, brushWidthMeters / 2);
    } else if (drawMode === 'lasso') {
      if (pts.length >= 3) {
        geometry = latLngsToPolygon(pts);
      } else {
        geometry = bufferPolylineToPolygon(pts, 25);
      }
    }

    if (geometry) {
      const area_sqm = computeGeoJsonAreaSqm(geometry);
      callbacksRef.current.onHighlightReady?.({
        geometry,
        area_sqm,
        draw_mode: drawMode,
      });
    }
  };

  const isFreehandActive = drawMode === 'brush' || drawMode === 'lasso';

  return (
    <div className="relative h-full w-full select-none">
      {/* Leaflet Map Canvas */}
      <div
        ref={containerRef}
        className={`h-full w-full ${
          drawMode === 'pin' || drawMode === 'retarget' || drawMode === 'polygon'
            ? 'cursor-crosshair'
            : ''
        }`}
      />

      {/* Unified Mouse + Touch Freehand Highlight Capture Layer */}
      {isFreehandActive && (
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishFreehandStroke}
          onPointerCancel={finishFreehandStroke}
          style={{ touchAction: 'none' }}
          className="absolute inset-0 z-[450] cursor-crosshair"
          aria-label="Freehand search area highlighter canvas"
        />
      )}

      {/* Polygon plotting floating controls */}
      {drawMode === 'polygon' && polyPoints.length > 0 && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-[600] flex items-center gap-2 rounded-full bg-slate-900/95 border border-slate-700/80 px-3 py-1.5 shadow-2xl backdrop-blur-md">
          <span className="text-xs font-medium text-slate-300 px-1">
            {polyPoints.length} point{polyPoints.length === 1 ? '' : 's'}
          </span>
          <button
            type="button"
            onClick={() => setPolyPoints((p) => p.slice(0, -1))}
            className="rounded-full bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            Undo
          </button>
          <button
            type="button"
            disabled={polyPoints.length < 3}
            onClick={finishPolygon}
            className="rounded-full bg-emerald-500 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
          >
            Finish Shape
          </button>
          <button
            type="button"
            onClick={() => setPolyPoints([])}
            className="rounded-full bg-slate-800 px-2.5 py-1 text-xs font-medium text-rose-300 hover:bg-rose-950/60"
          >
            Clear
          </button>
        </div>
      )}
    </div>
  );
}

export { BASEMAPS };
