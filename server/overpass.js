import { db } from './db.js';

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

function classifyElement(tags) {
  if (!tags) return null;

  // Trails & footpaths
  if (
    tags.highway &&
    ['path', 'footway', 'track', 'bridleway', 'cycleway', 'steps'].includes(tags.highway)
  ) {
    return {
      category: 'trails',
      featureType: tags.highway,
      name: tags.name || tags.ref || `${capitalize(tags.highway)} Trail`,
    };
  }

  // Roads
  if (
    tags.highway &&
    [
      'motorway',
      'trunk',
      'primary',
      'secondary',
      'tertiary',
      'unclassified',
      'residential',
      'living_street',
      'service',
    ].includes(tags.highway)
  ) {
    return {
      category: 'roads',
      featureType: tags.highway,
      name: tags.name || tags.ref || `${capitalize(tags.highway)} Road`,
    };
  }

  // Waterways (creeks, rivers, streams, ponds, lakes, wetlands)
  if (
    tags.waterway ||
    (tags.natural && ['water', 'wetland', 'spring', 'bay'].includes(tags.natural))
  ) {
    const type = tags.waterway || tags.natural;
    return {
      category: 'waterways',
      featureType: type,
      name: tags.name || `${capitalize(type)}`,
    };
  }

  // Public areas (parks, forests, nature reserves, meadows, playgrounds)
  if (
    (tags.leisure &&
      ['park', 'nature_reserve', 'playground', 'pitch', 'garden', 'common', 'recreation_ground'].includes(
        tags.leisure
      )) ||
    (tags.landuse &&
      ['recreation_ground', 'forest', 'meadow', 'village_green', 'cemetery', 'grass'].includes(
        tags.landuse
      )) ||
    tags.boundary === 'national_park'
  ) {
    const type = tags.leisure || tags.landuse || tags.boundary;
    return {
      category: 'public_areas',
      featureType: type,
      name: tags.name || `${capitalize(type.replace(/_/g, ' '))}`,
    };
  }

  // Potential shelter / points of interest / hazards
  if (
    tags.amenity ||
    tags.tourism ||
    tags.man_made ||
    (tags.building &&
      ['ruins', 'abandoned', 'barn', 'shed', 'cabin', 'hut', 'garage', 'church', 'school'].includes(
        tags.building
      )) ||
    (tags.natural && ['cave_entrance', 'cliff', 'beach', 'peak'].includes(tags.natural))
  ) {
    const type =
      tags.amenity || tags.tourism || tags.man_made || tags.building || tags.natural || 'poi';
    return {
      category: 'poi',
      featureType: type,
      name: tags.name || `${capitalize(String(type).replace(/_/g, ' '))}`,
    };
  }

  return null;
}

function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function elementToFeature(el, meta) {
  const props = {
    osmId: `${el.type}/${el.id}`,
    name: meta.name,
    category: meta.category,
    featureType: meta.featureType,
    surface: el.tags?.surface || '',
    access: el.tags?.access || '',
    description: el.tags?.description || '',
  };

  if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
    return {
      type: 'Feature',
      properties: props,
      geometry: { type: 'Point', coordinates: [el.lon, el.lat] },
    };
  }

  if (el.type === 'way' && Array.isArray(el.geometry) && el.geometry.length >= 2) {
    const coords = el.geometry.map((pt) => [pt.lon, pt.lat]);
    const first = coords[0];
    const last = coords[coords.length - 1];
    const isClosed =
      coords.length >= 4 &&
      Math.abs(first[0] - last[0]) < 1e-6 &&
      Math.abs(first[1] - last[1]) < 1e-6;

    const wantsPolygon =
      isClosed &&
      (meta.category === 'public_areas' ||
        (meta.category === 'waterways' && el.tags?.natural) ||
        (meta.category === 'poi' && el.tags?.building));

    if (wantsPolygon) {
      return {
        type: 'Feature',
        properties: props,
        geometry: { type: 'Polygon', coordinates: [coords] },
      };
    }

    if (meta.category === 'poi' && isClosed) {
      // Centroid for POI buildings/parking lots so they show cleanly as clickable markers
      const avgLon = coords.reduce((s, c) => s + c[0], 0) / coords.length;
      const avgLat = coords.reduce((s, c) => s + c[1], 0) / coords.length;
      return {
        type: 'Feature',
        properties: props,
        geometry: { type: 'Point', coordinates: [avgLon, avgLat] },
      };
    }

    return {
      type: 'Feature',
      properties: props,
      geometry: { type: 'LineString', coordinates: coords },
    };
  }

  if (el.center && typeof el.center.lat === 'number' && typeof el.center.lon === 'number') {
    return {
      type: 'Feature',
      properties: props,
      geometry: { type: 'Point', coordinates: [el.center.lon, el.center.lat] },
    };
  }

  return null;
}

export async function fetchAndCacheTerrain(rescueId, centerLat, centerLng, radiusM = 1500) {
  // Keep Overpass bbox compact (<= 2000m half-width) so public mirrors respond in seconds
  const clampedRadius = Math.max(300, Math.min(Number(radiusM) || 1500, 2000));

  // Compute bounding box (south, west, north, east)
  const latDelta = clampedRadius / 111320;
  const lngDelta = clampedRadius / (111320 * Math.max(0.1, Math.cos((centerLat * Math.PI) / 180)));
  const s = (centerLat - latDelta).toFixed(5);
  const n = (centerLat + latDelta).toFixed(5);
  const w = (centerLng - lngDelta).toFixed(5);
  const e = (centerLng + lngDelta).toFixed(5);
  const bbox = `${s},${w},${n},${e}`;

  const query = `
[out:json][timeout:18][bbox:${bbox}];
(
  way["highway"];
  way["waterway"];
  way["natural"="water"];
  way["leisure"~"^(park|nature_reserve|playground|pitch|garden|common|recreation_ground)$"];
  way["landuse"~"^(forest|meadow|recreation_ground|cemetery)$"];
  node["amenity"~"^(shelter|parking|toilets|school|hospital|police|fire_station)$"];
  node["tourism"~"^(camp_site|picnic_site|viewpoint|information)$"];
  node["man_made"~"^(bridge|tower|lighthouse)$"];
);
out geom 450;
`.trim();

  async function queryEndpoint(endpoint, timeoutMs = 20000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json, */*',
          'Accept-Language': 'en-US,en;q=0.9',
          'User-Agent': 'BeaconSAR-RescueOps/1.0',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} (${endpoint})`);
      }
      const rawText = await res.text();
      if (!rawText.trim().startsWith('{')) {
        throw new Error(`Non-JSON response (${endpoint})`);
      }
      const parsed = JSON.parse(rawText);
      if (!Array.isArray(parsed.elements)) {
        throw new Error(`Unexpected payload (${endpoint})`);
      }
      return parsed;
    } finally {
      clearTimeout(timer);
    }
  }

  // Query endpoints sequentially (never hammer the same Overpass IP slot in parallel)
  let data = null;
  const errors = [];
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      data = await queryEndpoint(endpoint, 20000);
      break;
    } catch (err) {
      errors.push(err.message);
    }
  }

  if (!data || !Array.isArray(data.elements)) {
    throw new Error(`OpenStreetMap Overpass mirrors busy or unreachable (${errors.join('; ')})`);
  }

  if (data.elements.length === 0) {
    throw new Error('No OpenStreetMap features returned for this target area');
  }

  const buckets = {
    roads: [],
    trails: [],
    waterways: [],
    public_areas: [],
    poi: [],
  };

  const limits = {
    roads: 180,
    trails: 180,
    waterways: 100,
    public_areas: 80,
    poi: 100,
  };

  for (const el of data.elements) {
    const meta = classifyElement(el.tags);
    if (!meta) continue;
    if (buckets[meta.category].length >= limits[meta.category]) continue;
    const feat = elementToFeature(el, meta);
    if (feat) {
      buckets[meta.category].push(feat);
    }
  }

  const upsert = db.prepare(`
    INSERT INTO cached_features (rescue_id, category, geojson_json, feature_count, source, fetched_at)
    VALUES (?, ?, ?, ?, 'overpass', datetime('now'))
    ON CONFLICT(rescue_id, category) DO UPDATE SET
      geojson_json = excluded.geojson_json,
      feature_count = excluded.feature_count,
      source = excluded.source,
      fetched_at = datetime('now')
  `);

  const result = {};
  for (const [category, features] of Object.entries(buckets)) {
    const fc = { type: 'FeatureCollection', features };
    upsert.run(rescueId, category, JSON.stringify(fc), features.length);
    result[category] = {
      geojson: fc,
      count: features.length,
      source: 'overpass',
      fetched_at: new Date().toISOString(),
    };
  }

  return result;
}

export async function geocodePlace(query) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=6&addressdetails=1&q=${encodeURIComponent(query)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'BeaconSAR-RescueOps/1.0',
        Accept: 'application/json',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
    const rows = await res.json();
    return rows.map((r) => ({
      display_name: r.display_name,
      lat: parseFloat(r.lat),
      lng: parseFloat(r.lon),
      type: r.type,
      category: r.class,
    }));
  } catch (err) {
    clearTimeout(timeout);
    throw err;
  }
}
