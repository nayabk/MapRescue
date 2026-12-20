import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import {
  db,
  UPLOADS_DIR,
  generateUniqueSlug,
  getRescueBySlug,
  listRescues,
  getUserById,
  getUserByEmail,
  isProtectedAdmin,
  canManageRescue,
  getEffectiveRoleForRescue,
  canDeleteOwnedRecord,
  listOrganizersForRescue,
  listAllUsers,
  sanitizeUser,
} from './db.js';
import { seedIfEmpty } from './seed.js';
import { fetchAndCacheTerrain, geocodePlace } from './overpass.js';
import {
  attachAuth,
  registerAuthRoutes,
  requireAuth,
  requireAdmin,
  requireRescueManager,
  invalidateUserSessions,
  ensureClientTokenHash,
} from './auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

seedIfEmpty();

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 3000;
const UNDO_SECRET = crypto.randomBytes(24).toString('hex');

function makeAreaUndoToken(areaId) {
  return crypto.createHmac('sha256', UNDO_SECRET).update(`area:${areaId}`).digest('hex').slice(0, 24);
}

function makeNoteUndoToken(noteId) {
  return crypto.createHmac('sha256', UNDO_SECRET).update(`note:${noteId}`).digest('hex').slice(0, 24);
}

app.use(express.json({ limit: '15mb' }));
app.use(attachAuth);
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '7d' }));

// File upload configuration
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg'].includes(ext) ? ext : '.jpg';
    const unique = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`;
    cb(null, unique);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'));
    }
  },
});

// Server-Sent Events (SSE) clients per rescue slug for live volunteer updates
const sseClients = new Map();

function broadcastRescueEvent(slug, eventType, payload) {
  const clients = sseClients.get(slug);
  if (!clients || clients.size === 0) return;
  const frame = `event: ${eventType}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) {
    try {
      res.write(frame);
    } catch {
      clients.delete(res);
    }
  }
}

// Auth routes (/api/auth/*)
registerAuthRoutes(app);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

// Geocode search
app.get('/api/geocode', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q || q.length < 2) {
    return res.json({ results: [] });
  }
  try {
    const results = await geocodePlace(q);
    res.json({ results });
  } catch (err) {
    res.status(502).json({ error: 'Geocoding unavailable right now', details: err.message, results: [] });
  }
});

// List all rescues (with effective viewer_role and can_manage per rescue)
app.get('/api/rescues', (req, res) => {
  res.json({ rescues: listRescues(req.user) });
});

// Create a new rescue operation (any authenticated Google user; creator becomes Rescue Organizer for this rescue)
app.post('/api/rescues', requireAuth, (req, res) => {
  try {
    const body = req.body || {};
    const personName = String(body.person_name || '').trim();
    if (!personName) {
      return res.status(400).json({ error: 'Missing person name is required' });
    }
    const centerLat = Number(body.center_lat);
    const centerLng = Number(body.center_lng);
    if (!Number.isFinite(centerLat) || !Number.isFinite(centerLng)) {
      return res.status(400).json({ error: 'Valid target coordinates (center_lat, center_lng) are required' });
    }

    const lastSeenLoc = String(body.last_seen_location || '').trim();
    const slug = generateUniqueSlug(personName, lastSeenLoc.split(',')[0]);
    const title = String(body.title || '').trim() || `Search for ${personName}`;
    const radiusM = Math.max(200, Math.min(Number(body.search_radius_m) || 1500, 20000));

    const stmt = db.prepare(`
      INSERT INTO rescues (
        slug, title, status, person_name, person_nickname, person_age, person_gender,
        person_height, person_weight, person_hair, person_eyes, clothing_last_worn,
        distinguishing_features, medical_notes, description, last_seen_at,
        last_seen_location, emergency_contact, case_number, center_lat, center_lng,
        search_radius_m, created_by_user_id
      ) VALUES (
        @slug, @title, @status, @person_name, @person_nickname, @person_age, @person_gender,
        @person_height, @person_weight, @person_hair, @person_eyes, @clothing_last_worn,
        @distinguishing_features, @medical_notes, @description, @last_seen_at,
        @last_seen_location, @emergency_contact, @case_number, @center_lat, @center_lng,
        @search_radius_m, @created_by_user_id
      )
    `);

    const info = stmt.run({
      slug,
      title,
      status: body.status || 'active',
      person_name: personName,
      person_nickname: String(body.person_nickname || '').trim(),
      person_age: String(body.person_age || '').trim(),
      person_gender: String(body.person_gender || '').trim(),
      person_height: String(body.person_height || '').trim(),
      person_weight: String(body.person_weight || '').trim(),
      person_hair: String(body.person_hair || '').trim(),
      person_eyes: String(body.person_eyes || '').trim(),
      clothing_last_worn: String(body.clothing_last_worn || '').trim(),
      distinguishing_features: String(body.distinguishing_features || '').trim(),
      medical_notes: String(body.medical_notes || '').trim(),
      description: String(body.description || '').trim(),
      last_seen_at: String(body.last_seen_at || '').trim(),
      last_seen_location: lastSeenLoc,
      emergency_contact: String(body.emergency_contact || '').trim(),
      case_number: String(body.case_number || '').trim(),
      center_lat: centerLat,
      center_lng: centerLng,
      search_radius_m: radiusM,
      created_by_user_id: req.user.id,
    });

    const rescueId = Number(info.lastInsertRowid);

    // Creator becomes Rescue Organizer for this rescue only
    db.prepare(
      'INSERT OR IGNORE INTO rescue_organizers (rescue_id, user_id, assigned_by) VALUES (?, ?, ?)'
    ).run(rescueId, req.user.id, req.user.id);

    // Optional initial photo URL
    if (body.primary_photo_url) {
      db.prepare(
        'INSERT INTO rescue_photos (rescue_id, url, caption, is_primary, uploaded_by) VALUES (?, ?, ?, 1, ?)'
      ).run(rescueId, String(body.primary_photo_url).trim(), 'Primary Photo', req.user.name || 'Organizer');
    }

    const created = getRescueBySlug(slug, req.user, req.clientTokenHash);
    res.status(201).json({ rescue: created });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create rescue', details: err.message });
  }
});

// Get single rescue by slug
app.get('/api/rescues/:slug', (req, res) => {
  const rescue = getRescueBySlug(req.params.slug, req.user, req.clientTokenHash);
  if (!rescue) {
    return res.status(404).json({ error: 'Rescue operation not found' });
  }
  res.json({ rescue });
});

// Delete a rescue (Administrator ONLY)
app.delete('/api/rescues/:slug', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT id, slug FROM rescues WHERE slug = ?').get(req.params.slug);
  if (!existing) {
    return res.status(404).json({ error: 'Rescue operation not found' });
  }
  db.prepare('DELETE FROM rescues WHERE id = ?').run(existing.id);
  broadcastRescueEvent(existing.slug, 'rescue_deleted', { slug: existing.slug });
  res.json({ ok: true, deleted_slug: existing.slug });
});

// SSE real-time stream per rescue
app.get('/api/rescues/:slug/events', (req, res) => {
  const { slug } = req.params;
  const rescue = db.prepare('SELECT id FROM rescues WHERE slug = ?').get(slug);
  if (!rescue) return res.status(404).end();

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ slug })}\n\n`);

  if (!sseClients.has(slug)) sseClients.set(slug, new Set());
  sseClients.get(slug).add(res);

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.get(slug)?.delete(res);
  });
});

// Update rescue profile / target area / status (Admin or Rescue Organizer for this rescue ONLY)
app.patch('/api/rescues/:slug', requireRescueManager, (req, res) => {
  const existing = req.rescue;

  const allowed = [
    'title',
    'status',
    'person_name',
    'person_nickname',
    'person_age',
    'person_gender',
    'person_height',
    'person_weight',
    'person_hair',
    'person_eyes',
    'clothing_last_worn',
    'distinguishing_features',
    'medical_notes',
    'description',
    'last_seen_at',
    'last_seen_location',
    'emergency_contact',
    'case_number',
    'center_lat',
    'center_lng',
    'search_radius_m',
    'target_bounds_json',
  ];

  const updates = [];
  const params = {};
  for (const field of allowed) {
    if (req.body[field] !== undefined) {
      updates.push(`${field} = @${field}`);
      params[field] =
        field === 'center_lat' || field === 'center_lng'
          ? Number(req.body[field])
          : field === 'search_radius_m'
          ? Math.max(200, Math.min(Number(req.body[field]) || 1500, 20000))
          : req.body[field];
    }
  }

  if (updates.length > 0) {
    params.id = existing.id;
    db.prepare(`UPDATE rescues SET ${updates.join(', ')}, updated_at = datetime('now') WHERE id = @id`).run(
      params
    );

    if (params.center_lat !== undefined || params.center_lng !== undefined) {
      const newLat = params.center_lat ?? existing.center_lat;
      const newLng = params.center_lng ?? existing.center_lng;
      const moved =
        Math.abs(newLat - existing.center_lat) > 0.0005 ||
        Math.abs(newLng - existing.center_lng) > 0.0005;
      if (moved) {
        db.prepare('DELETE FROM cached_features WHERE rescue_id = ?').run(existing.id);
      }
    }
  }

  const updated = getRescueBySlug(req.params.slug, req.user, req.clientTokenHash);
  broadcastRescueEvent(req.params.slug, 'rescue_updated', { slug: req.params.slug });
  res.json({ rescue: updated });
});

// Upload photo (file or URL) for missing person (any non-banned user or searcher)
app.post('/api/rescues/:slug/photos', upload.single('photo'), (req, res) => {
  if (req.authBanned) return res.status(403).json({ error: 'Account banned.' });
  const rescue = db.prepare('SELECT id FROM rescues WHERE slug = ?').get(req.params.slug);
  if (!rescue) return res.status(404).json({ error: 'Rescue not found' });

  let photoUrl = '';
  if (req.file) {
    photoUrl = `/uploads/${req.file.filename}`;
  } else if (req.body?.url) {
    photoUrl = String(req.body.url).trim();
  } else {
    return res.status(400).json({ error: 'Photo file or URL is required' });
  }

  const caption = String(req.body?.caption || '').trim();
  const uploadedBy = String(req.body?.uploaded_by || req.user?.name || 'Searcher').trim();
  const wantsPrimary = req.body?.is_primary === 'true' || req.body?.is_primary === true;

  const existingPhotos = db
    .prepare('SELECT COUNT(*) AS count FROM rescue_photos WHERE rescue_id = ?')
    .get(rescue.id);
  const canSetPrimary = existingPhotos.count === 0 || (wantsPrimary && canManageRescue(req.user, rescue.id));
  const isPrimary = canSetPrimary ? 1 : 0;

  if (isPrimary) {
    db.prepare('UPDATE rescue_photos SET is_primary = 0 WHERE rescue_id = ?').run(rescue.id);
  }

  const info = db
    .prepare(
      'INSERT INTO rescue_photos (rescue_id, url, caption, is_primary, uploaded_by) VALUES (?, ?, ?, ?, ?)'
    )
    .run(rescue.id, photoUrl, caption, isPrimary, uploadedBy);

  const photo = db.prepare('SELECT * FROM rescue_photos WHERE id = ?').get(Number(info.lastInsertRowid));
  db.prepare("UPDATE rescues SET updated_at = datetime('now') WHERE id = ?").run(rescue.id);
  broadcastRescueEvent(req.params.slug, 'photo_added', { photo });
  res.status(201).json({ photo });
});

// Set primary photo (Admin or Rescue Organizer ONLY)
app.patch('/api/rescues/:slug/photos/:photoId/primary', requireRescueManager, (req, res) => {
  const rescue = req.rescue;
  db.prepare('UPDATE rescue_photos SET is_primary = 0 WHERE rescue_id = ?').run(rescue.id);
  db.prepare('UPDATE rescue_photos SET is_primary = 1 WHERE id = ? AND rescue_id = ?').run(
    Number(req.params.photoId),
    rescue.id
  );
  broadcastRescueEvent(req.params.slug, 'rescue_refresh', {});
  res.json({ ok: true });
});

// Delete photo (Admin or Rescue Organizer ONLY)
app.delete('/api/rescues/:slug/photos/:photoId', requireRescueManager, (req, res) => {
  const rescue = req.rescue;
  db.prepare('DELETE FROM rescue_photos WHERE id = ? AND rescue_id = ?').run(
    Number(req.params.photoId),
    rescue.id
  );
  broadcastRescueEvent(req.params.slug, 'rescue_refresh', {});
  res.json({ ok: true });
});

// Add a searched area highlight (open to Searchers, Volunteers, Organizers, Admins)
app.post('/api/rescues/:slug/areas', (req, res) => {
  if (req.authBanned) return res.status(403).json({ error: 'Account banned.' });
  const rescue = db.prepare('SELECT id FROM rescues WHERE slug = ?').get(req.params.slug);
  if (!rescue) return res.status(404).json({ error: 'Rescue not found' });

  const body = req.body || {};
  if (!body.geometry || !body.geometry.type || !body.geometry.coordinates) {
    return res.status(400).json({ error: 'Valid GeoJSON geometry is required' });
  }

  const defaultName = req.user ? req.user.name || req.user.email : 'Anonymous Searcher';
  const searcherName = String(body.searcher_name || '').trim() || defaultName;
  const searcherContact = String(body.searcher_contact || '').trim() || (req.user?.email || '');
  const searchMethod = String(body.search_method || 'foot').trim();
  const coverageQuality = String(body.coverage_quality || 'thorough').trim();
  const drawMode = String(body.draw_mode || 'brush').trim();
  const areaSqm = Math.max(0, Number(body.area_sqm) || 0);
  const color = String(body.color || '#10b981').trim();
  const notes = String(body.notes || '').trim();

  const clientToken = req.user ? '' : ensureClientTokenHash(req, res);

  const info = db
    .prepare(
      `INSERT INTO searched_areas (
        rescue_id, searcher_name, searcher_contact, search_method, coverage_quality,
        draw_mode, geometry_json, area_sqm, color, notes, user_id, client_token
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      rescue.id,
      searcherName,
      searcherContact,
      searchMethod,
      coverageQuality,
      drawMode,
      JSON.stringify(body.geometry),
      areaSqm,
      color,
      notes,
      req.user ? req.user.id : null,
      clientToken
    );

  db.prepare("UPDATE rescues SET updated_at = datetime('now') WHERE id = ?").run(rescue.id);

  const areaId = Number(info.lastInsertRowid);
  const row = db.prepare('SELECT * FROM searched_areas WHERE id = ?').get(areaId);
  const { client_token: _hidden, ...cleanRow } = row;
  const broadcastArea = { ...cleanRow, geometry: JSON.parse(row.geometry_json) };
  const area = { ...broadcastArea, can_delete: true };

  broadcastRescueEvent(req.params.slug, 'area_added', { area: broadcastArea });
  res.status(201).json({ area, undo_token: makeAreaUndoToken(areaId) });
});

// Delete a searched area highlight (Admin/Organizer can delete anyone's; others only their own)
app.delete('/api/rescues/:slug/areas/:areaId', (req, res) => {
  const rescue = db.prepare('SELECT id FROM rescues WHERE slug = ?').get(req.params.slug);
  if (!rescue) return res.status(404).json({ error: 'Rescue not found' });

  const areaId = Number(req.params.areaId);
  const existing = db
    .prepare('SELECT * FROM searched_areas WHERE id = ? AND rescue_id = ?')
    .get(areaId, rescue.id);
  if (!existing) return res.status(404).json({ error: 'Searched area not found' });

  const undoToken = String(req.query.undo_token || req.headers['x-undo-token'] || '');
  const hasUndo = undoToken && undoToken === makeAreaUndoToken(areaId);
  const viewerRole = getEffectiveRoleForRescue(req.user, rescue.id);
  const canDelete = canDeleteOwnedRecord({
    viewerUser: req.user,
    viewerRole,
    clientTokenHash: req.clientTokenHash,
    record: existing,
  });

  if (!canDelete && !hasUndo) {
    return res.status(403).json({
      error:
        "Only an Administrator or Rescue Organizer can delete other people's highlighted areas. You can only delete your own.",
    });
  }

  db.prepare('DELETE FROM searched_areas WHERE id = ? AND rescue_id = ?').run(areaId, rescue.id);
  db.prepare("UPDATE rescues SET updated_at = datetime('now') WHERE id = ?").run(rescue.id);

  broadcastRescueEvent(req.params.slug, 'area_deleted', { areaId });
  res.json({ ok: true });
});

// Add user-contributed info / tip / sighting / clue note (open to all non-banned users & searchers)
app.post('/api/rescues/:slug/notes', upload.single('photo'), (req, res) => {
  if (req.authBanned) return res.status(403).json({ error: 'Account banned.' });
  const rescue = db.prepare('SELECT id FROM rescues WHERE slug = ?').get(req.params.slug);
  if (!rescue) return res.status(404).json({ error: 'Rescue not found' });

  const content = String(req.body?.content || '').trim();
  if (!content) {
    return res.status(400).json({ error: 'Note content is required' });
  }

  const defaultAuthor = req.user ? req.user.name || req.user.email : 'Anonymous Searcher';
  const authorName = String(req.body?.author_name || '').trim() || defaultAuthor;
  const authorContact = String(req.body?.author_contact || '').trim() || (req.user?.email || '');
  const category = String(req.body?.category || 'info').trim();
  const lat = req.body?.lat !== undefined && req.body?.lat !== '' ? Number(req.body.lat) : null;
  const lng = req.body?.lng !== undefined && req.body?.lng !== '' ? Number(req.body.lng) : null;
  const photoUrl = req.file ? `/uploads/${req.file.filename}` : String(req.body?.photo_url || '').trim();
  const clientToken = req.user ? '' : ensureClientTokenHash(req, res);

  const info = db
    .prepare(
      `INSERT INTO rescue_notes (rescue_id, author_name, author_contact, category, content, lat, lng, photo_url, user_id, client_token)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      rescue.id,
      authorName,
      authorContact,
      category,
      content,
      Number.isFinite(lat) ? lat : null,
      Number.isFinite(lng) ? lng : null,
      photoUrl,
      req.user ? req.user.id : null,
      clientToken
    );

  db.prepare("UPDATE rescues SET updated_at = datetime('now') WHERE id = ?").run(rescue.id);

  const noteId = Number(info.lastInsertRowid);
  const rawNote = db.prepare('SELECT * FROM rescue_notes WHERE id = ?').get(noteId);
  const { client_token: _hiddenNoteToken, ...cleanNote } = rawNote;
  const note = { ...cleanNote, can_delete: true };
  broadcastRescueEvent(req.params.slug, 'note_added', { note: cleanNote });
  res.status(201).json({ note, undo_token: makeNoteUndoToken(noteId) });
});

// Delete a note / clue pin (Admin/Organizer can delete anyone's; others only their own)
app.delete('/api/rescues/:slug/notes/:noteId', (req, res) => {
  const rescue = db.prepare('SELECT id FROM rescues WHERE slug = ?').get(req.params.slug);
  if (!rescue) return res.status(404).json({ error: 'Rescue not found' });

  const noteId = Number(req.params.noteId);
  const existing = db
    .prepare('SELECT * FROM rescue_notes WHERE id = ? AND rescue_id = ?')
    .get(noteId, rescue.id);
  if (!existing) return res.status(404).json({ error: 'Note not found' });

  const undoToken = String(req.query.undo_token || req.headers['x-undo-token'] || '');
  const hasUndo = undoToken && undoToken === makeNoteUndoToken(noteId);
  const viewerRole = getEffectiveRoleForRescue(req.user, rescue.id);
  const canDelete = canDeleteOwnedRecord({
    viewerUser: req.user,
    viewerRole,
    clientTokenHash: req.clientTokenHash,
    record: existing,
  });

  if (!canDelete && !hasUndo) {
    return res.status(403).json({
      error:
        "Only an Administrator or Rescue Organizer can delete other people's notes or pins. You can only delete your own.",
    });
  }

  db.prepare('DELETE FROM rescue_notes WHERE id = ? AND rescue_id = ?').run(noteId, rescue.id);
  broadcastRescueEvent(req.params.slug, 'note_deleted', { noteId });
  res.json({ ok: true });
});

// Pull live local roads, trails, creeks/rivers, public areas, and POIs via Overpass API (Admin or Organizer ONLY)
app.post('/api/rescues/:slug/terrain/refresh', requireRescueManager, async (req, res) => {
  const rescue = req.rescue;
  const lat = req.body?.lat !== undefined ? Number(req.body.lat) : rescue.center_lat;
  const lng = req.body?.lng !== undefined ? Number(req.body.lng) : rescue.center_lng;
  const radius = req.body?.radius_m !== undefined ? Number(req.body.radius_m) : rescue.search_radius_m;

  try {
    const terrain = await fetchAndCacheTerrain(rescue.id, lat, lng, radius);
    broadcastRescueEvent(req.params.slug, 'terrain_updated', { terrain });
    res.json({ terrain, source: 'overpass' });
  } catch (err) {
    res.status(502).json({
      error: 'Could not reach OpenStreetMap Overpass API right now. Cached map layers remain active.',
      details: err.message,
    });
  }
});

// ---------------------------------------------------------------------------
// Rescue Organizer Management (Admin or Rescue Organizer for this rescue)
// ---------------------------------------------------------------------------

app.get('/api/rescues/:slug/members', requireRescueManager, (req, res) => {
  const organizers = listOrganizersForRescue(req.rescue.id);
  const organizerIds = new Set(organizers.map((o) => o.id));
  const allUsers = listAllUsers();

  // Volunteers eligible to be upgraded to Rescue Organizer for this rescue
  const volunteers = allUsers.filter(
    (u) => !u.is_banned && u.global_role !== 'admin' && !organizerIds.has(u.id)
  );
  const admins = allUsers.filter((u) => !u.is_banned && u.global_role === 'admin');

  res.json({ organizers, volunteers, admins });
});

app.post('/api/rescues/:slug/organizers', requireRescueManager, (req, res) => {
  const { user_id, email } = req.body || {};
  let target = null;
  if (user_id) {
    target = getUserById(user_id);
  } else if (email) {
    target = getUserByEmail(email);
  }

  if (!target) {
    return res.status(404).json({
      error: 'Authenticated user not found. Ask them to sign in with their Google account first.',
    });
  }
  if (target.is_banned) {
    return res.status(400).json({ error: 'Cannot promote a banned user.' });
  }

  db.prepare(
    'INSERT OR IGNORE INTO rescue_organizers (rescue_id, user_id, assigned_by) VALUES (?, ?, ?)'
  ).run(req.rescue.id, target.id, req.user.id);

  broadcastRescueEvent(req.params.slug, 'rescue_refresh', {});
  res.status(201).json({
    organizers: listOrganizersForRescue(req.rescue.id),
    promoted: sanitizeUser(target),
  });
});

app.delete('/api/rescues/:slug/organizers/:userId', requireRescueManager, (req, res) => {
  const targetId = Number(req.params.userId);
  db.prepare('DELETE FROM rescue_organizers WHERE rescue_id = ? AND user_id = ?').run(
    req.rescue.id,
    targetId
  );
  broadcastRescueEvent(req.params.slug, 'rescue_refresh', {});
  res.json({ organizers: listOrganizersForRescue(req.rescue.id) });
});

// ---------------------------------------------------------------------------
// Global Administrator Endpoints (Admin ONLY)
// ---------------------------------------------------------------------------

app.get('/api/admin/users', requireAdmin, (_req, res) => {
  res.json({ users: listAllUsers() });
});

app.patch('/api/admin/users/:userId/role', requireAdmin, (req, res) => {
  const target = getUserById(req.params.userId);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  const nextRole = String(req.body?.global_role || '').trim();
  if (!['admin', 'volunteer'].includes(nextRole)) {
    return res.status(400).json({ error: 'Role must be "admin" or "volunteer".' });
  }
  if (target.is_banned && nextRole === 'admin') {
    return res.status(400).json({ error: 'Unban the user before promoting to Administrator.' });
  }
  if (isProtectedAdmin(target.email) && nextRole !== 'admin') {
    return res.status(403).json({
      error: 'Founding administrators (nayabk@gmail.com and khanzarah101@gmail.com) cannot be demoted.',
    });
  }

  db.prepare('UPDATE users SET global_role = ? WHERE id = ?').run(nextRole, target.id);
  res.json({ user: sanitizeUser(getUserById(target.id)) });
});

app.patch('/api/admin/users/:userId/ban', requireAdmin, (req, res) => {
  const target = getUserById(req.params.userId);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  const ban = Boolean(req.body?.is_banned);
  const reason = String(req.body?.reason || '').trim();

  if (ban && isProtectedAdmin(target.email)) {
    return res.status(403).json({
      error: 'Founding administrators (nayabk@gmail.com and khanzarah101@gmail.com) cannot be banned.',
    });
  }
  if (ban && target.id === req.user.id) {
    return res.status(400).json({ error: 'You cannot ban your own account.' });
  }

  if (ban) {
    db.prepare(
      "UPDATE users SET is_banned = 1, banned_reason = ?, banned_at = datetime('now') WHERE id = ?"
    ).run(reason, target.id);
    invalidateUserSessions(target.id);
  } else {
    db.prepare('UPDATE users SET is_banned = 0, banned_reason = "", banned_at = NULL WHERE id = ?').run(
      target.id
    );
  }

  res.json({ user: sanitizeUser(getUserById(target.id)) });
});

// Helper to escape HTML attributes for Open Graph meta injection
function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Serve static production frontend & inject rich Open Graph social-sharing meta tags for /rescue/:slug
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR, { index: false }));

  app.get(['/', '/rescue/:slug', '/new'], (req, res) => {
    const indexPath = path.join(DIST_DIR, 'index.html');
    let html = fs.readFileSync(indexPath, 'utf8');

    const slug = req.params.slug;
    let ogTags = `
      <meta property="og:site_name" content="BeaconSAR Rescue Operations" />
      <meta property="og:title" content="BeaconSAR — Missing Person Search &amp; Rescue Map" />
      <meta property="og:description" content="Coordinate search coverage on satellite maps, highlight searched areas, and share live rescue updates." />
      <meta property="og:type" content="website" />
      <meta name="twitter:card" content="summary_large_image" />
    `;

    if (slug) {
      const rescue = getRescueBySlug(slug);
      if (rescue) {
        const origin = `${req.protocol}://${req.get('host')}`;
        const primaryPhoto = rescue.photos?.[0]?.url
          ? rescue.photos[0].url.startsWith('http')
            ? rescue.photos[0].url
            : `${origin}${rescue.photos[0].url}`
          : '';
        const title = `MISSING: ${rescue.person_name}${rescue.person_age ? ` (Age ${rescue.person_age})` : ''} — Join Search Map`;
        const desc = [
          rescue.last_seen_location ? `Last seen: ${rescue.last_seen_location}.` : '',
          rescue.clothing_last_worn ? `Wearing: ${rescue.clothing_last_worn}.` : '',
          rescue.description ? rescue.description.slice(0, 160) : '',
        ]
          .filter(Boolean)
          .join(' ');
        const shareUrl = `${origin}/rescue/${encodeURIComponent(rescue.slug)}`;

        html = html.replace(
          /<title>.*?<\/title>/,
          `<title>${escapeAttr(title)} | BeaconSAR</title>`
        );

        ogTags = `
          <meta property="og:site_name" content="BeaconSAR Rescue Operations" />
          <meta property="og:title" content="${escapeAttr(title)}" />
          <meta property="og:description" content="${escapeAttr(desc)}" />
          <meta property="og:url" content="${escapeAttr(shareUrl)}" />
          <meta property="og:type" content="website" />
          ${primaryPhoto ? `<meta property="og:image" content="${escapeAttr(primaryPhoto)}" />` : ''}
          <meta name="twitter:card" content="summary_large_image" />
          <meta name="twitter:title" content="${escapeAttr(title)}" />
          <meta name="twitter:description" content="${escapeAttr(desc)}" />
          ${primaryPhoto ? `<meta name="twitter:image" content="${escapeAttr(primaryPhoto)}" />` : ''}
        `;
      }
    }

    html = html.replace('<!--OG_META_TAGS-->', ogTags);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(html);
  });
}

app.listen(PORT, () => {
  console.log(`BeaconSAR server running at http://localhost:${PORT}`);
});
