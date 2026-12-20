import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const dbPath = path.join(DATA_DIR, 'rescue.db');
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS rescues (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    person_name TEXT NOT NULL,
    person_nickname TEXT DEFAULT '',
    person_age TEXT DEFAULT '',
    person_gender TEXT DEFAULT '',
    person_height TEXT DEFAULT '',
    person_weight TEXT DEFAULT '',
    person_hair TEXT DEFAULT '',
    person_eyes TEXT DEFAULT '',
    clothing_last_worn TEXT DEFAULT '',
    distinguishing_features TEXT DEFAULT '',
    medical_notes TEXT DEFAULT '',
    description TEXT DEFAULT '',
    last_seen_at TEXT DEFAULT '',
    last_seen_location TEXT DEFAULT '',
    emergency_contact TEXT DEFAULT '',
    case_number TEXT DEFAULT '',
    center_lat REAL NOT NULL,
    center_lng REAL NOT NULL,
    search_radius_m INTEGER NOT NULL DEFAULT 1500,
    target_bounds_json TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS rescue_photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rescue_id INTEGER NOT NULL,
    url TEXT NOT NULL,
    caption TEXT DEFAULT '',
    is_primary INTEGER NOT NULL DEFAULT 0,
    uploaded_by TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (rescue_id) REFERENCES rescues(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS searched_areas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rescue_id INTEGER NOT NULL,
    searcher_name TEXT NOT NULL DEFAULT 'Anonymous Volunteer',
    searcher_contact TEXT DEFAULT '',
    search_method TEXT NOT NULL DEFAULT 'foot',
    coverage_quality TEXT NOT NULL DEFAULT 'thorough',
    draw_mode TEXT NOT NULL DEFAULT 'brush',
    geometry_json TEXT NOT NULL,
    area_sqm REAL NOT NULL DEFAULT 0,
    color TEXT NOT NULL DEFAULT '#10b981',
    notes TEXT DEFAULT '',
    searched_at TEXT NOT NULL DEFAULT (datetime('now')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (rescue_id) REFERENCES rescues(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS rescue_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rescue_id INTEGER NOT NULL,
    author_name TEXT NOT NULL DEFAULT 'Anonymous',
    author_contact TEXT DEFAULT '',
    category TEXT NOT NULL DEFAULT 'info',
    content TEXT NOT NULL,
    lat REAL,
    lng REAL,
    photo_url TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (rescue_id) REFERENCES rescues(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS cached_features (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rescue_id INTEGER NOT NULL,
    category TEXT NOT NULL,
    geojson_json TEXT NOT NULL,
    feature_count INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'overpass',
    fetched_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(rescue_id, category),
    FOREIGN KEY (rescue_id) REFERENCES rescues(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    google_sub TEXT UNIQUE,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL DEFAULT '',
    avatar_url TEXT DEFAULT '',
    global_role TEXT NOT NULL DEFAULT 'volunteer',
    is_banned INTEGER NOT NULL DEFAULT 0,
    banned_reason TEXT DEFAULT '',
    banned_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_login_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS rescue_organizers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rescue_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    assigned_by INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(rescue_id, user_id),
    FOREIGN KEY (rescue_id) REFERENCES rescues(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

// Safe additive migrations for existing databases
function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('rescues', 'created_by_user_id', 'INTEGER');
ensureColumn('searched_areas', 'user_id', 'INTEGER');
ensureColumn('searched_areas', 'client_token', "TEXT DEFAULT ''");
ensureColumn('rescue_notes', 'user_id', 'INTEGER');
ensureColumn('rescue_notes', 'client_token', "TEXT DEFAULT ''");

export const INITIAL_ADMINS = [
  { email: 'nayabk@gmail.com', name: 'Nayab K' },
  { email: 'khanzarah101@gmail.com', name: 'Zarah Khan' },
];

export const PROTECTED_ADMIN_EMAILS = new Set(
  INITIAL_ADMINS.map((a) => a.email.toLowerCase())
);

export function isProtectedAdmin(email) {
  return PROTECTED_ADMIN_EMAILS.has(String(email || '').trim().toLowerCase());
}

export function ensureInitialAdmins() {
  const upsert = db.prepare(`
    INSERT INTO users (email, name, global_role, is_banned)
    VALUES (?, ?, 'admin', 0)
    ON CONFLICT(email) DO UPDATE SET
      global_role = 'admin',
      is_banned = 0,
      name = CASE WHEN users.name = '' THEN excluded.name ELSE users.name END
  `);
  for (const admin of INITIAL_ADMINS) {
    upsert.run(admin.email.toLowerCase(), admin.name);
  }
}

ensureInitialAdmins();

export function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name || row.email.split('@')[0],
    avatar_url: row.avatar_url || '',
    global_role: row.global_role,
    is_protected_admin: isProtectedAdmin(row.email),
    is_banned: Boolean(row.is_banned),
    banned_reason: row.banned_reason || '',
    banned_at: row.banned_at || null,
    created_at: row.created_at,
    last_login_at: row.last_login_at,
  };
}

export function getUserById(id) {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(id));
  return row || null;
}

export function getUserByEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return null;
  return db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(normalized) || null;
}

export function upsertGoogleUser({ googleSub = null, email, name = '', avatarUrl = '' }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) throw new Error('Email is required');

  const protectedAdmin = isProtectedAdmin(normalizedEmail);
  const existing = getUserByEmail(normalizedEmail);

  if (existing) {
    if (existing.is_banned && !protectedAdmin) {
      return { user: existing, banned: true };
    }
    const nextRole = protectedAdmin ? 'admin' : existing.global_role;
    const nextName = name.trim() || existing.name || normalizedEmail.split('@')[0];
    const nextAvatar = avatarUrl || existing.avatar_url || '';
    const nextSub = googleSub || existing.google_sub || null;

    db.prepare(`
      UPDATE users
      SET google_sub = COALESCE(?, google_sub),
          name = ?,
          avatar_url = ?,
          global_role = ?,
          is_banned = CASE WHEN ? = 1 THEN 0 ELSE is_banned END,
          last_login_at = datetime('now')
      WHERE id = ?
    `).run(nextSub, nextName, nextAvatar, nextRole, protectedAdmin ? 1 : 0, existing.id);

    return { user: getUserById(existing.id), banned: false };
  }

  const role = protectedAdmin ? 'admin' : 'volunteer';
  const displayName = name.trim() || normalizedEmail.split('@')[0];
  const info = db
    .prepare(
      `INSERT INTO users (google_sub, email, name, avatar_url, global_role, is_banned)
       VALUES (?, ?, ?, ?, ?, 0)`
    )
    .run(googleSub || null, normalizedEmail, displayName, avatarUrl || '', role);

  return { user: getUserById(Number(info.lastInsertRowid)), banned: false };
}

export function isUserOrganizerForRescue(userId, rescueId) {
  if (!userId || !rescueId) return false;
  const row = db
    .prepare('SELECT 1 FROM rescue_organizers WHERE rescue_id = ? AND user_id = ?')
    .get(Number(rescueId), Number(userId));
  return Boolean(row);
}

export function getEffectiveRoleForRescue(user, rescueId) {
  if (!user) return 'searcher';
  if (user.global_role === 'admin') return 'admin';
  if (rescueId && isUserOrganizerForRescue(user.id, rescueId)) return 'organizer';
  return 'volunteer';
}

export function canManageRescue(user, rescueId) {
  const role = getEffectiveRoleForRescue(user, rescueId);
  return role === 'admin' || role === 'organizer';
}

export function listOrganizersForRescue(rescueId) {
  return db
    .prepare(`
      SELECT u.id, u.email, u.name, u.avatar_url, u.global_role, u.is_banned, ro.created_at AS assigned_at
      FROM rescue_organizers ro
      JOIN users u ON u.id = ro.user_id
      WHERE ro.rescue_id = ?
      ORDER BY ro.created_at ASC
    `)
    .all(Number(rescueId))
    .map((r) => ({
      ...r,
      is_banned: Boolean(r.is_banned),
      is_protected_admin: isProtectedAdmin(r.email),
    }));
}

export function listAllUsers() {
  return db
    .prepare(`
      SELECT u.*,
        (SELECT COUNT(*) FROM rescue_organizers ro WHERE ro.user_id = u.id) AS organizer_rescue_count
      FROM users u
      ORDER BY
        CASE u.global_role WHEN 'admin' THEN 0 ELSE 1 END,
        u.is_banned ASC,
        u.created_at ASC
    `)
    .all()
    .map((u) => ({
      ...sanitizeUser(u),
      organizer_rescue_count: u.organizer_rescue_count || 0,
    }));
}

export function slugify(text) {
  const base = String(text || 'rescue')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'rescue';
}

export function generateUniqueSlug(name, location) {
  const base = slugify(`${name}-${location || ''}`.replace(/-+$/, ''));
  let candidate = base;
  let counter = 2;
  const check = db.prepare('SELECT 1 FROM rescues WHERE slug = ?');
  while (check.get(candidate)) {
    candidate = `${base}-${counter}`;
    counter++;
  }
  return candidate;
}

export function canDeleteOwnedRecord({ viewerUser, viewerRole, clientTokenHash, record }) {
  if (viewerRole === 'admin' || viewerRole === 'organizer') return true;
  if (viewerUser && record.user_id && Number(record.user_id) === Number(viewerUser.id)) return true;
  if (
    !viewerUser &&
    clientTokenHash &&
    record.client_token &&
    record.client_token === clientTokenHash
  ) {
    return true;
  }
  return false;
}

export function getRescueBySlug(slug, viewerUser = null, clientTokenHash = '') {
  const rescue = db.prepare('SELECT * FROM rescues WHERE slug = ?').get(slug);
  if (!rescue) return null;

  const viewerRole = getEffectiveRoleForRescue(viewerUser, rescue.id);

  const photos = db
    .prepare('SELECT * FROM rescue_photos WHERE rescue_id = ? ORDER BY is_primary DESC, id ASC')
    .all(rescue.id);

  const searchedAreas = db
    .prepare('SELECT * FROM searched_areas WHERE rescue_id = ? ORDER BY id DESC')
    .all(rescue.id)
    .map((row) => {
      const canDelete = canDeleteOwnedRecord({
        viewerUser,
        viewerRole,
        clientTokenHash,
        record: row,
      });
      const { client_token: _hidden, ...rest } = row;
      return {
        ...rest,
        geometry: safeJsonParse(row.geometry_json, null),
        can_delete: canDelete,
      };
    });

  const notes = db
    .prepare('SELECT * FROM rescue_notes WHERE rescue_id = ? ORDER BY id DESC')
    .all(rescue.id)
    .map((row) => {
      const canDelete = canDeleteOwnedRecord({
        viewerUser,
        viewerRole,
        clientTokenHash,
        record: row,
      });
      const { client_token: _hidden, ...rest } = row;
      return {
        ...rest,
        can_delete: canDelete,
      };
    });

  const featureRows = db
    .prepare('SELECT category, geojson_json, feature_count, source, fetched_at FROM cached_features WHERE rescue_id = ?')
    .all(rescue.id);

  const terrain = {};
  for (const row of featureRows) {
    terrain[row.category] = {
      geojson: safeJsonParse(row.geojson_json, { type: 'FeatureCollection', features: [] }),
      count: row.feature_count,
      source: row.source,
      fetched_at: row.fetched_at,
    };
  }

  const organizers = listOrganizersForRescue(rescue.id);

  return {
    ...rescue,
    target_bounds: safeJsonParse(rescue.target_bounds_json, null),
    photos,
    searched_areas: searchedAreas,
    notes,
    terrain,
    organizers,
    viewer_role: viewerRole,
    can_manage: viewerRole === 'admin' || viewerRole === 'organizer',
  };
}

export function listRescues(viewerUser = null) {
  const rows = db
    .prepare(`
      SELECT
        r.*,
        (SELECT url FROM rescue_photos p WHERE p.rescue_id = r.id ORDER BY p.is_primary DESC, p.id ASC LIMIT 1) AS primary_photo,
        (SELECT COUNT(*) FROM searched_areas sa WHERE sa.rescue_id = r.id) AS searched_count,
        (SELECT COALESCE(SUM(area_sqm), 0) FROM searched_areas sa WHERE sa.rescue_id = r.id) AS total_searched_sqm,
        (SELECT COUNT(*) FROM rescue_notes n WHERE n.rescue_id = r.id) AS notes_count
      FROM rescues r
      ORDER BY
        CASE r.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END,
        r.updated_at DESC
    `)
    .all();

  return rows.map((r) => {
    const role = getEffectiveRoleForRescue(viewerUser, r.id);
    return {
      ...r,
      viewer_role: role,
      can_manage: role === 'admin' || role === 'organizer',
    };
  });
}

function safeJsonParse(str, fallback) {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}
