const EARTH_RADIUS_M = 6371008.8;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function haversineDistance(a, b) {
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLng = (b.lng - a.lng) * DEG_TO_RAD;
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Project {lat, lng} to local tangent plane meters around an origin
 */
function toMeters(pt, originLat, originLng) {
  const cosLat = Math.cos(originLat * DEG_TO_RAD);
  const x = (pt.lng - originLng) * DEG_TO_RAD * EARTH_RADIUS_M * cosLat;
  const y = (pt.lat - originLat) * DEG_TO_RAD * EARTH_RADIUS_M;
  return { x, y };
}

function toLatLng(xy, originLat, originLng) {
  const cosLat = Math.cos(originLat * DEG_TO_RAD);
  const lat = originLat + (xy.y / EARTH_RADIUS_M) * RAD_TO_DEG;
  const lng = originLng + (xy.x / (EARTH_RADIUS_M * Math.max(0.05, cosLat))) * RAD_TO_DEG;
  return [Number(lng.toFixed(6)), Number(lat.toFixed(6))];
}

/**
 * Simplify a sequence of {lat, lng} points using minimum spacing in meters
 */
export function simplifyLatLngs(points, minStepMeters = 6) {
  if (!points || points.length <= 2) return points || [];
  const out = [points[0]];
  let last = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    if (haversineDistance(last, points[i]) >= minStepMeters) {
      out.push(points[i]);
      last = points[i];
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

/**
 * Buffer a freehand polyline ({lat, lng}[]) into a smooth GeoJSON Polygon with rounded caps
 */
export function bufferPolylineToPolygon(latLngs, halfWidthMeters = 30) {
  if (!latLngs || latLngs.length === 0) return null;
  const r = Math.max(5, halfWidthMeters);
  const originLat = latLngs[0].lat;
  const originLng = latLngs[0].lng;

  const cleaned = simplifyLatLngs(latLngs, Math.max(4, r * 0.28));

  // Single tap / very short stroke -> circle polygon
  if (cleaned.length === 1 || (cleaned.length === 2 && haversineDistance(cleaned[0], cleaned[1]) < 3)) {
    const c = toMeters(cleaned[0], originLat, originLng);
    const ring = [];
    const steps = 18;
    for (let i = 0; i <= steps; i++) {
      const ang = (i / steps) * Math.PI * 2;
      ring.push(toLatLng({ x: c.x + Math.cos(ang) * r, y: c.y + Math.sin(ang) * r }, originLat, originLng));
    }
    return { type: 'Polygon', coordinates: [ring] };
  }

  const pts = cleaned.map((p) => toMeters(p, originLat, originLng));
  const leftSide = [];
  const rightSide = [];

  for (let i = 0; i < pts.length; i++) {
    let dx = 0;
    let dy = 0;

    if (i === 0) {
      dx = pts[1].x - pts[0].x;
      dy = pts[1].y - pts[0].y;
    } else if (i === pts.length - 1) {
      dx = pts[i].x - pts[i - 1].x;
      dy = pts[i].y - pts[i - 1].y;
    } else {
      const dx1 = pts[i].x - pts[i - 1].x;
      const dy1 = pts[i].y - pts[i - 1].y;
      const len1 = Math.hypot(dx1, dy1) || 1;
      const dx2 = pts[i + 1].x - pts[i].x;
      const dy2 = pts[i + 1].y - pts[i].y;
      const len2 = Math.hypot(dx2, dy2) || 1;
      dx = dx1 / len1 + dx2 / len2;
      dy = dy1 / len1 + dy2 / len2;
      if (Math.hypot(dx, dy) < 0.001) {
        dx = dx1;
        dy = dy1;
      }
    }

    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    leftSide.push({ x: pts[i].x + nx * r, y: pts[i].y + ny * r });
    rightSide.push({ x: pts[i].x - nx * r, y: pts[i].y - ny * r });
  }

  // Build rounded endcap at end
  const last = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  const endAngle = Math.atan2(last.y - prev.y, last.x - prev.x);
  const endCap = [];
  for (let s = 1; s < 6; s++) {
    const ang = endAngle + Math.PI / 2 - (s / 6) * Math.PI;
    endCap.push({ x: last.x + Math.cos(ang) * r, y: last.y + Math.sin(ang) * r });
  }

  // Rounded endcap at start
  const first = pts[0];
  const second = pts[1];
  const startAngle = Math.atan2(second.y - first.y, second.x - first.x);
  const startCap = [];
  for (let s = 1; s < 6; s++) {
    const ang = startAngle - Math.PI / 2 - (s / 6) * Math.PI;
    startCap.push({ x: first.x + Math.cos(ang) * r, y: first.y + Math.sin(ang) * r });
  }

  const combined = [...leftSide, ...endCap, ...rightSide.reverse(), ...startCap];
  const ring = combined.map((p) => toLatLng(p, originLat, originLng));
  ring.push(ring[0]);

  return {
    type: 'Polygon',
    coordinates: [ring],
  };
}

/**
 * Convert an array of {lat, lng} vertices into a closed GeoJSON Polygon
 */
export function latLngsToPolygon(latLngs) {
  if (!latLngs || latLngs.length < 3) return null;
  const cleaned = simplifyLatLngs(latLngs, 4);
  if (cleaned.length < 3) return null;
  const ring = cleaned.map((p) => [Number(p.lng.toFixed(6)), Number(p.lat.toFixed(6))]);
  ring.push(ring[0]);
  return {
    type: 'Polygon',
    coordinates: [ring],
  };
}

/**
 * Compute area in square meters of a GeoJSON Polygon
 */
export function computeGeoJsonAreaSqm(geometry) {
  if (!geometry || geometry.type !== 'Polygon' || !geometry.coordinates?.[0]) return 0;
  const ring = geometry.coordinates[0];
  if (ring.length < 4) return 0;

  const originLat = ring[0][1];
  const originLng = ring[0][0];
  const pts = ring.map(([lng, lat]) => toMeters({ lat, lng }, originLat, originLng));

  let area = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    area += pts[i].x * pts[i + 1].y - pts[i + 1].x * pts[i].y;
  }
  return Math.abs(area) / 2;
}

export function formatArea(sqm) {
  const val = Number(sqm) || 0;
  if (val <= 0) return '0 m²';
  const acres = val / 4046.8564224;
  if (val >= 1_000_000) {
    return `${(val / 1_000_000).toFixed(2)} km² (${acres.toFixed(1)} ac)`;
  }
  if (acres >= 1) {
    return `${acres.toFixed(1)} acres (${(val / 10_000).toFixed(2)} ha)`;
  }
  return `${Math.round(val).toLocaleString()} m² (${acres.toFixed(2)} ac)`;
}

export function formatShortArea(sqm) {
  const val = Number(sqm) || 0;
  const acres = val / 4046.8564224;
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)} km²`;
  if (acres >= 0.5) return `${acres.toFixed(1)} ac`;
  return `${Math.round(val).toLocaleString()} m²`;
}

export function formatRelativeTime(dateStr) {
  if (!dateStr) return '';
  const parsed = new Date(dateStr.includes('T') ? dateStr : `${dateStr.replace(' ', 'T')}Z`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  const diffSec = Math.max(0, Math.floor((Date.now() - parsed.getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 14) return `${days}d ago`;
  return parsed.toLocaleDateString();
}
