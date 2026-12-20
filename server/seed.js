import fs from 'node:fs';
import path from 'node:path';
import { db, UPLOADS_DIR } from './db.js';

function ensureSampleImages() {
  const files = {
    'sample-elena-portrait.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 480">
      <defs>
        <linearGradient id="bg1" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#1e3a5f"/>
          <stop offset="100%" stop-color="#0f2537"/>
        </linearGradient>
        <linearGradient id="jacket" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#d97706"/>
          <stop offset="100%" stop-color="#b45309"/>
        </linearGradient>
      </defs>
      <rect width="400" height="480" fill="url(#bg1)"/>
      <circle cx="320" cy="90" r="110" fill="#38bdf8" opacity="0.1"/>
      <circle cx="80" cy="400" r="120" fill="#f59e0b" opacity="0.08"/>
      <!-- Soft woodland bokeh -->
      <circle cx="65" cy="85" r="24" fill="#34d399" opacity="0.12"/>
      <circle cx="340" cy="210" r="32" fill="#34d399" opacity="0.1"/>
      <!-- Hair back -->
      <ellipse cx="200" cy="182" rx="82" ry="96" fill="#3b2618"/>
      <!-- Shoulders / mustard rain jacket -->
      <path d="M55 480 C65 345 125 312 200 312 C275 312 335 345 345 480 Z" fill="url(#jacket)"/>
      <path d="M168 315 L200 375 L232 315" fill="#1e293b" opacity="0.85"/>
      <line x1="200" y1="375" x2="200" y2="480" stroke="#78350f" stroke-width="4"/>
      <!-- Neck -->
      <rect x="178" y="255" width="44" height="65" rx="20" fill="#e8be9e"/>
      <!-- Face -->
      <ellipse cx="200" cy="196" rx="64" ry="78" fill="#f2cbb0"/>
      <!-- Hair front -->
      <path d="M134 190 C134 115 266 115 266 190 C254 148 228 134 200 134 C168 134 146 152 134 190 Z" fill="#4a2e1b"/>
      <path d="M134 176 C122 225 128 282 146 314 C152 276 152 232 146 194 Z" fill="#3b2618"/>
      <path d="M266 176 C278 225 272 282 254 314 C248 276 248 232 254 194 Z" fill="#3b2618"/>
      <!-- Glasses -->
      <g stroke="#334155" stroke-width="3.2" fill="rgba(255,255,255,0.12)">
        <rect x="152" y="182" width="38" height="26" rx="10"/>
        <rect x="210" y="182" width="38" height="26" rx="10"/>
        <line x1="190" y1="194" x2="210" y2="194"/>
      </g>
      <!-- Eyes -->
      <circle cx="171" cy="195" r="4.5" fill="#1e293b"/>
      <circle cx="229" cy="195" r="4.5" fill="#1e293b"/>
      <circle cx="172.5" cy="193.5" r="1.4" fill="#fff"/>
      <circle cx="230.5" cy="193.5" r="1.4" fill="#fff"/>
      <!-- Eyebrows -->
      <path d="M156 175 Q171 169 186 174" stroke="#3b2618" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M214 174 Q229 169 244 175" stroke="#3b2618" stroke-width="3" fill="none" stroke-linecap="round"/>
      <!-- Nose & warm smile -->
      <path d="M200 198 Q196 214 203 219" stroke="#cfa182" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <path d="M180 234 Q200 248 220 234" stroke="#b96d5b" stroke-width="3.2" fill="none" stroke-linecap="round"/>
      <!-- Badge overlay -->
      <rect x="18" y="424" width="364" height="38" rx="10" fill="rgba(15,23,42,0.72)"/>
      <text x="200" y="448" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="14" font-weight="600" fill="#f8fafc">Recent Photo — Wearing Amber Rain Jacket</text>
    </svg>`,

    'sample-elena-trail.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0f172a"/>
          <stop offset="100%" stop-color="#1e3a4c"/>
        </linearGradient>
      </defs>
      <rect width="600" height="400" fill="url(#sky)"/>
      <!-- Evergreens -->
      <polygon points="90,310 140,120 190,310" fill="#14532d"/>
      <polygon points="150,320 215,90 280,320" fill="#166534"/>
      <polygon points="360,310 420,105 480,310" fill="#14532d"/>
      <polygon points="440,320 510,130 580,320" fill="#15803d"/>
      <!-- Trail -->
      <path d="M250 400 Q295 320 310 260 L340 260 Q360 320 420 400 Z" fill="#78716c"/>
      <!-- Backpack detail illustration -->
      <g transform="translate(240,145)">
        <rect x="20" y="30" width="80" height="105" rx="22" fill="#0284c7" stroke="#e0f2fe" stroke-width="3"/>
        <rect x="34" y="62" width="52" height="42" rx="10" fill="#0369a1"/>
        <line x1="20" y1="115" x2="100" y2="115" stroke="#fbbf24" stroke-width="5"/>
        <path d="M40 30 C40 8 80 8 80 30" fill="none" stroke="#e0f2fe" stroke-width="5"/>
      </g>
      <rect x="20" y="338" width="560" height="44" rx="10" fill="rgba(15,23,42,0.82)"/>
      <text x="300" y="365" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="15" font-weight="600" fill="#f8fafc">Carried Blue Daypack with Reflective Yellow Lower Stripe</text>
    </svg>`,

    'sample-elena-boots.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400">
      <rect width="600" height="400" fill="#1e293b"/>
      <rect x="40" y="40" width="520" height="270" rx="18" fill="#0f172a" stroke="#334155" stroke-width="2"/>
      <!-- Hiking boot tread reference -->
      <g transform="translate(170,70)">
        <ellipse cx="60" cy="105" rx="44" ry="88" fill="#475569" stroke="#94a3b8" stroke-width="3"/>
        <g fill="#1e293b">
          <polygon points="35,45 60,30 85,45 60,60"/>
          <polygon points="32,80 60,65 88,80 60,95"/>
          <polygon points="35,115 60,100 85,115 60,130"/>
          <rect x="34" y="148" width="52" height="14" rx="4"/>
          <rect x="40" y="170" width="40" height="12" rx="4"/>
        </g>
      </g>
      <g transform="translate(310,70)">
        <text x="0" y="60" font-family="Inter,system-ui,sans-serif" font-size="18" font-weight="700" fill="#fbbf24">Footwear &amp; Print Ref</text>
        <text x="0" y="95" font-family="Inter,system-ui,sans-serif" font-size="14" fill="#cbd5e1">Size 8.5 Women's</text>
        <text x="0" y="122" font-family="Inter,system-ui,sans-serif" font-size="14" fill="#cbd5e1">Dark Olive Hiking Boots</text>
        <text x="0" y="149" font-family="Inter,system-ui,sans-serif" font-size="14" fill="#cbd5e1">Chevron Lug Sole Pattern</text>
        <text x="0" y="180" font-family="Inter,system-ui,sans-serif" font-size="13" fill="#94a3b8">Check muddy creek banks</text>
        <text x="0" y="200" font-family="Inter,system-ui,sans-serif" font-size="13" fill="#94a3b8">&amp; soft trail shoulders.</text>
      </g>
      <rect x="40" y="332" width="520" height="44" rx="10" fill="rgba(15,23,42,0.88)"/>
      <text x="300" y="359" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="15" font-weight="600" fill="#f8fafc">Footwear Reference — Olive Trail Boots (Chevron Tread)</text>
    </svg>`,
  };

  for (const [filename, content] of Object.entries(files)) {
    const filePath = path.join(UPLOADS_DIR, filename);
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, content, 'utf8');
    }
  }
}

export function seedIfEmpty() {
  ensureSampleImages();

  const existing = db.prepare('SELECT COUNT(*) AS count FROM rescues').get();
  if (existing && existing.count > 0) return;

  const insertRescue = db.prepare(`
    INSERT INTO rescues (
      slug, title, status, person_name, person_nickname, person_age, person_gender,
      person_height, person_weight, person_hair, person_eyes, clothing_last_worn,
      distinguishing_features, medical_notes, description, last_seen_at,
      last_seen_location, emergency_contact, case_number, center_lat, center_lng,
      search_radius_m
    ) VALUES (
      @slug, @title, @status, @person_name, @person_nickname, @person_age, @person_gender,
      @person_height, @person_weight, @person_hair, @person_eyes, @clothing_last_worn,
      @distinguishing_features, @medical_notes, @description, @last_seen_at,
      @last_seen_location, @emergency_contact, @case_number, @center_lat, @center_lng,
      @search_radius_m
    )
  `);

  const result = insertRescue.run({
    slug: 'elena-vance-discovery-park',
    title: 'Discovery Park Trail Search — Elena Vance (Sample Operation)',
    status: 'active',
    person_name: 'Elena Vance',
    person_nickname: 'Ellie',
    person_age: '68',
    person_gender: 'Female',
    person_height: `5'5" (165 cm)`,
    person_weight: '138 lbs (63 kg)',
    person_hair: 'Dark brown with silver streaks, shoulder-length',
    person_eyes: 'Hazel (wears rectangular dark-rimmed glasses)',
    clothing_last_worn: 'Mustard/amber hooded rain jacket, dark navy hiking pants, olive trail boots, blue daypack with reflective yellow stripe',
    distinguishing_features: 'Wears silver compass pendant; mild limp on left leg when tired',
    medical_notes: 'Mild early-stage memory disorientation; carries daily blood pressure medication in daypack. May seek shelter near benches, trailhead structures, or coastal overlooks.',
    description: 'Elena went for an afternoon nature walk starting from the Discovery Park Visitor Center Loop Trail around 2:15 PM and did not return to her vehicle by sunset. Her cell phone last pinged near the South Bluff / Loop Trail junction at 4:40 PM. Volunteers are asked to check side trails, ravine creek beds, picnic shelters, and wooded clearings carefully without disturbing potential footprints.',
    last_seen_at: 'Yesterday, 2:15 PM PST',
    last_seen_location: 'Discovery Park Visitor Center & Loop Trail, Seattle, WA',
    emergency_contact: 'SAR Command Post: (206) 555-0194 / Dial 911 immediately if located',
    case_number: 'SAR-2026-0418 (DEMO)',
    center_lat: 47.6573,
    center_lng: -122.4055,
    search_radius_m: 1400,
  });

  const rescueId = Number(result.lastInsertRowid);

  const insertPhoto = db.prepare(`
    INSERT INTO rescue_photos (rescue_id, url, caption, is_primary, uploaded_by)
    VALUES (?, ?, ?, ?, ?)
  `);
  insertPhoto.run(rescueId, '/uploads/sample-elena-portrait.svg', 'Most recent portrait — wearing the mustard/amber rain jacket last seen in.', 1, 'Incident Command');
  insertPhoto.run(rescueId, '/uploads/sample-elena-trail.svg', 'Blue daypack with reflective yellow lower stripe carried on the hike.', 0, 'Family Liaison');
  insertPhoto.run(rescueId, '/uploads/sample-elena-boots.svg', 'Footwear & sole tread reference (Size 8.5 olive hiking boots).', 0, 'Tracking Team');

  const insertArea = db.prepare(`
    INSERT INTO searched_areas (
      rescue_id, searcher_name, searcher_contact, search_method, coverage_quality,
      draw_mode, geometry_json, area_sqm, color, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Pre-seeded searched polygon 1 (Visitor Center & East Meadow)
  insertArea.run(
    rescueId,
    'Marcus Chen (Team Alpha)',
    'marcus.sar@example.org | Ch. 4',
    'foot',
    'thorough',
    'lasso',
    JSON.stringify({
      type: 'Polygon',
      coordinates: [[
        [-122.4038, 47.6596],
        [-122.3982, 47.6594],
        [-122.3976, 47.6558],
        [-122.4024, 47.6553],
        [-122.4044, 47.6574],
        [-122.4038, 47.6596],
      ]],
    }),
    158000,
    '#10b981',
    'Checked visitor center parking, picnic tables, restrooms, and surrounding open meadow. All clear.'
  );

  // Pre-seeded searched brush swath 2 (South Bluff Trail corridor)
  insertArea.run(
    rescueId,
    'Priya Nair & K9 Scout',
    '(206) 555-0142',
    'k9',
    'thorough',
    'brush',
    JSON.stringify({
      type: 'Polygon',
      coordinates: [[
        [-122.4075, 47.6562],
        [-122.4098, 47.6542],
        [-122.4126, 47.6531],
        [-122.4148, 47.6536],
        [-122.4152, 47.6546],
        [-122.4122, 47.6543],
        [-122.4092, 47.6555],
        [-122.4066, 47.6571],
        [-122.4075, 47.6562],
      ]],
    }),
    62400,
    '#38bdf8',
    'Swept South Bluff Trail corridor with air-scent K9. Faint boot print near upper overlook bench, logged as clue.'
  );

  const insertNote = db.prepare(`
    INSERT INTO rescue_notes (rescue_id, author_name, author_contact, category, content, lat, lng)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertNote.run(
    rescueId,
    'Priya Nair',
    '(206) 555-0142',
    'clue',
    'Possible chevron-pattern boot print on muddy edge of South Bluff Overlook bench heading west toward lighthouse switchbacks.',
    47.6539,
    -122.4124
  );
  insertNote.run(
    rescueId,
    'Incident Command',
    'Radio Ch. 1',
    'update',
    'Priority sectors: North Creek ravine, West Point Lighthouse beach structures, and Wolf Tree Nature Trail creek bridge.',
    47.6612,
    -122.4178
  );

  // Pre-seed realistic Discovery Park terrain features so the map works immediately even offline
  const seedTerrain = {
    roads: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { name: 'Discovery Park Blvd', category: 'roads', featureType: 'tertiary' },
          geometry: {
            type: 'LineString',
            coordinates: [[-122.3935, 47.6562], [-122.3982, 47.6572], [-122.4018, 47.6584], [-122.4052, 47.6606]],
          },
        },
        {
          type: 'Feature',
          properties: { name: 'Idaho Ave (Service Access)', category: 'roads', featureType: 'service' },
          geometry: {
            type: 'LineString',
            coordinates: [[-122.4018, 47.6584], [-122.4065, 47.6589], [-122.4112, 47.6596], [-122.4165, 47.6615], [-122.4265, 47.6619]],
          },
        },
        {
          type: 'Feature',
          properties: { name: 'W Government Way', category: 'roads', featureType: 'secondary' },
          geometry: {
            type: 'LineString',
            coordinates: [[-122.392, 47.6581], [-122.3975, 47.6584], [-122.402, 47.6586]],
          },
        },
      ],
    },
    trails: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { name: 'Discovery Park Loop Trail (North)', category: 'trails', featureType: 'path' },
          geometry: {
            type: 'LineString',
            coordinates: [[-122.4018, 47.6584], [-122.4045, 47.6622], [-122.4095, 47.6641], [-122.4152, 47.6632], [-122.4188, 47.6602]],
          },
        },
        {
          type: 'Feature',
          properties: { name: 'South Bluff Trail', category: 'trails', featureType: 'footway' },
          geometry: {
            type: 'LineString',
            coordinates: [[-122.4025, 47.6572], [-122.4072, 47.6561], [-122.4126, 47.6536], [-122.4184, 47.6552], [-122.4242, 47.6608]],
          },
        },
        {
          type: 'Feature',
          properties: { name: 'Wolf Tree Nature Trail', category: 'trails', featureType: 'path' },
          geometry: {
            type: 'LineString',
            coordinates: [[-122.4055, 47.6618], [-122.4088, 47.6606], [-122.4119, 47.6582], [-122.4138, 47.6564]],
          },
        },
        {
          type: 'Feature',
          properties: { name: 'Hidden Valley Ravine Trail', category: 'trails', featureType: 'track' },
          geometry: {
            type: 'LineString',
            coordinates: [[-122.4095, 47.6641], [-122.4125, 47.6615], [-122.4168, 47.6586]],
          },
        },
      ],
    },
    waterways: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { name: 'North Ravine Creek', category: 'waterways', featureType: 'stream' },
          geometry: {
            type: 'LineString',
            coordinates: [[-122.4062, 47.6612], [-122.4105, 47.6626], [-122.4158, 47.6642], [-122.4202, 47.6654]],
          },
        },
        {
          type: 'Feature',
          properties: { name: 'Wolf Tree Spring Creek', category: 'waterways', featureType: 'stream' },
          geometry: {
            type: 'LineString',
            coordinates: [[-122.4072, 47.6588], [-122.4114, 47.6579], [-122.4159, 47.6568], [-122.4215, 47.6561]],
          },
        },
        {
          type: 'Feature',
          properties: { name: 'Capehart Pond & Wetland', category: 'waterways', featureType: 'water' },
          geometry: {
            type: 'Polygon',
            coordinates: [[
              [-122.4046, 47.6544], [-122.4034, 47.6544], [-122.4032, 47.6534], [-122.4048, 47.6535], [-122.4046, 47.6544],
            ]],
          },
        },
      ],
    },
    public_areas: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { name: 'South Meadow Open Field', category: 'public_areas', featureType: 'meadow' },
          geometry: {
            type: 'Polygon',
            coordinates: [[
              [-122.4112, 47.6574], [-122.4064, 47.6576], [-122.4058, 47.6548], [-122.4115, 47.6546], [-122.4112, 47.6574],
            ]],
          },
        },
        {
          type: 'Feature',
          properties: { name: 'Daybreak Star Cultural Grounds', category: 'public_areas', featureType: 'park' },
          geometry: {
            type: 'Polygon',
            coordinates: [[
              [-122.4118, 47.6648], [-122.4072, 47.6650], [-122.4068, 47.6626], [-122.4119, 47.6625], [-122.4118, 47.6648],
            ]],
          },
        },
        {
          type: 'Feature',
          properties: { name: 'North Beach & Bluff Reserve', category: 'public_areas', featureType: 'nature_reserve' },
          geometry: {
            type: 'Polygon',
            coordinates: [[
              [-122.4238, 47.6648], [-122.4164, 47.6652], [-122.4158, 47.6622], [-122.4242, 47.6620], [-122.4238, 47.6648],
            ]],
          },
        },
      ],
    },
    poi: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { name: 'Discovery Park Visitor Center', category: 'poi', featureType: 'information' },
          geometry: { type: 'Point', coordinates: [-122.4018, 47.6584] },
        },
        {
          type: 'Feature',
          properties: { name: 'South Bluff Overlook Bench & Shelter', category: 'poi', featureType: 'viewpoint' },
          geometry: { type: 'Point', coordinates: [-122.4126, 47.6536] },
        },
        {
          type: 'Feature',
          properties: { name: 'West Point Lighthouse & Outbuildings', category: 'poi', featureType: 'lighthouse' },
          geometry: { type: 'Point', coordinates: [-122.4265, 47.6619] },
        },
        {
          type: 'Feature',
          properties: { name: 'Historic Fort Lawton Chapel / Sheds', category: 'poi', featureType: 'shelter' },
          geometry: { type: 'Point', coordinates: [-122.4042, 47.6602] },
        },
        {
          type: 'Feature',
          properties: { name: 'North Creek Wooden Footbridge', category: 'poi', featureType: 'bridge' },
          geometry: { type: 'Point', coordinates: [-122.4105, 47.6626] },
        },
        {
          type: 'Feature',
          properties: { name: 'South Parking Lot & Restrooms', category: 'poi', featureType: 'parking' },
          geometry: { type: 'Point', coordinates: [-122.4036, 47.6552] },
        },
      ],
    },
  };

  const insertFeature = db.prepare(`
    INSERT INTO cached_features (rescue_id, category, geojson_json, feature_count, source)
    VALUES (?, ?, ?, ?, 'seed')
  `);
  for (const [category, fc] of Object.entries(seedTerrain)) {
    insertFeature.run(rescueId, category, JSON.stringify(fc), fc.features.length);
  }
}
