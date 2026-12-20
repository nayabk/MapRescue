async function request(url, options = {}) {
  const res = await fetch(url, { credentials: 'same-origin', ...options });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  // Auth
  getMe: () => request('/api/auth/me'),

  devGoogleLogin: (email, name = '') =>
    request('/api/auth/dev-google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, name }),
    }),

  logout: () =>
    request('/api/auth/logout', {
      method: 'POST',
    }),

  // Rescues
  listRescues: () => request('/api/rescues'),

  getRescue: (slug) => request(`/api/rescues/${encodeURIComponent(slug)}`),

  createRescue: (payload) =>
    request('/api/rescues', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  updateRescue: (slug, payload) =>
    request(`/api/rescues/${encodeURIComponent(slug)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  deleteRescue: (slug) =>
    request(`/api/rescues/${encodeURIComponent(slug)}`, {
      method: 'DELETE',
    }),

  // Searched Areas
  addSearchedArea: (slug, payload) =>
    request(`/api/rescues/${encodeURIComponent(slug)}/areas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  deleteSearchedArea: (slug, areaId, undoToken = '') => {
    const qs = undoToken ? `?undo_token=${encodeURIComponent(undoToken)}` : '';
    return request(`/api/rescues/${encodeURIComponent(slug)}/areas/${areaId}${qs}`, {
      method: 'DELETE',
    });
  },

  // Notes
  addNote: (slug, formDataOrPayload) => {
    if (formDataOrPayload instanceof FormData) {
      return request(`/api/rescues/${encodeURIComponent(slug)}/notes`, {
        method: 'POST',
        body: formDataOrPayload,
      });
    }
    return request(`/api/rescues/${encodeURIComponent(slug)}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(formDataOrPayload),
    });
  },

  deleteNote: (slug, noteId, undoToken = '') => {
    const qs = undoToken ? `?undo_token=${encodeURIComponent(undoToken)}` : '';
    return request(`/api/rescues/${encodeURIComponent(slug)}/notes/${noteId}${qs}`, {
      method: 'DELETE',
    });
  },

  // Photos
  uploadPhoto: (slug, formData) =>
    request(`/api/rescues/${encodeURIComponent(slug)}/photos`, {
      method: 'POST',
      body: formData,
    }),

  addPhotoUrl: (slug, payload) =>
    request(`/api/rescues/${encodeURIComponent(slug)}/photos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  setPrimaryPhoto: (slug, photoId) =>
    request(`/api/rescues/${encodeURIComponent(slug)}/photos/${photoId}/primary`, {
      method: 'PATCH',
    }),

  deletePhoto: (slug, photoId) =>
    request(`/api/rescues/${encodeURIComponent(slug)}/photos/${photoId}`, {
      method: 'DELETE',
    }),

  // Terrain & Geocoding
  refreshTerrain: (slug, body = {}) =>
    request(`/api/rescues/${encodeURIComponent(slug)}/terrain/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  geocode: (q) => request(`/api/geocode?q=${encodeURIComponent(q)}`),

  // Rescue Organizers (Admin or Organizer for this rescue)
  getRescueMembers: (slug) =>
    request(`/api/rescues/${encodeURIComponent(slug)}/members`),

  addRescueOrganizer: (slug, payload) =>
    request(`/api/rescues/${encodeURIComponent(slug)}/organizers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  removeRescueOrganizer: (slug, userId) =>
    request(`/api/rescues/${encodeURIComponent(slug)}/organizers/${userId}`, {
      method: 'DELETE',
    }),

  // Global Admin
  listAdminUsers: () => request('/api/admin/users'),

  updateUserRole: (userId, global_role) =>
    request(`/api/admin/users/${userId}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ global_role }),
    }),

  banUser: (userId, is_banned, reason = '') =>
    request(`/api/admin/users/${userId}/ban`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_banned, reason }),
    }),
};
