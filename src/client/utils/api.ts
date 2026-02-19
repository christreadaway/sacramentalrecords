// API utility functions

const API_BASE = '/api';

async function handleResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(error.error || 'Request failed');
  }
  return response.json();
}

export const api = {
  // Dashboard
  getDashboardStats: () =>
    fetch(`${API_BASE}/dashboard/stats`).then(handleResponse),

  quickSearch: (query: string) =>
    fetch(`${API_BASE}/dashboard/quick-search?q=${encodeURIComponent(query)}`).then(handleResponse),

  getRegisterYears: (type: string) =>
    fetch(`${API_BASE}/dashboard/register-years/${type}`).then(handleResponse),

  // Persons
  getPersons: (params: { search?: string; page?: number; limit?: number } = {}) => {
    const searchParams = new URLSearchParams();
    if (params.search) searchParams.set('search', params.search);
    if (params.page) searchParams.set('page', String(params.page));
    if (params.limit) searchParams.set('limit', String(params.limit));
    return fetch(`${API_BASE}/persons?${searchParams}`).then(handleResponse);
  },

  getPerson: (id: string) =>
    fetch(`${API_BASE}/persons/${id}`).then(handleResponse),

  createPerson: (data: any) =>
    fetch(`${API_BASE}/persons`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),

  updatePerson: (id: string, data: any) =>
    fetch(`${API_BASE}/persons/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),

  // Sacramental Events
  getSacraments: (params: { type?: string; startDate?: string; endDate?: string; page?: number; limit?: number } = {}) => {
    const searchParams = new URLSearchParams();
    if (params.type) searchParams.set('type', params.type);
    if (params.startDate) searchParams.set('startDate', params.startDate);
    if (params.endDate) searchParams.set('endDate', params.endDate);
    if (params.page) searchParams.set('page', String(params.page));
    if (params.limit) searchParams.set('limit', String(params.limit));
    return fetch(`${API_BASE}/sacraments?${searchParams}`).then(handleResponse);
  },

  getRegister: (type: string, year?: number) => {
    const searchParams = new URLSearchParams();
    if (year) searchParams.set('year', String(year));
    return fetch(`${API_BASE}/sacraments/register/${type}?${searchParams}`).then(handleResponse);
  },

  createSacrament: (data: any) =>
    fetch(`${API_BASE}/sacraments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),

  createBatchSacraments: (personId: string, events: any[]) =>
    fetch(`${API_BASE}/sacraments/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ personId, events }),
    }).then(handleResponse),

  annotateSacrament: (id: string, annotation: string) =>
    fetch(`${API_BASE}/sacraments/${id}/annotate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ annotation }),
    }).then(handleResponse),

  recordAnnulment: (id: string, annulmentDate: string, tribunalReference: string) =>
    fetch(`${API_BASE}/sacraments/${id}/annulment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ annulmentDate, tribunalReference }),
    }).then(handleResponse),

  // Notifications
  getNotifications: (params: { status?: string; direction?: string; page?: number; limit?: number } = {}) => {
    const searchParams = new URLSearchParams();
    if (params.status) searchParams.set('status', params.status);
    if (params.direction) searchParams.set('direction', params.direction);
    if (params.page) searchParams.set('page', String(params.page));
    if (params.limit) searchParams.set('limit', String(params.limit));
    return fetch(`${API_BASE}/notifications?${searchParams}`).then(handleResponse);
  },

  getNotification: (id: string) =>
    fetch(`${API_BASE}/notifications/${id}`).then(handleResponse),

  getPendingNotificationCount: () =>
    fetch(`${API_BASE}/notifications/pending-count`).then(handleResponse),

  markNotificationSent: (id: string) =>
    fetch(`${API_BASE}/notifications/${id}/send`, { method: 'POST' }).then(handleResponse),

  markNotificationReceived: (id: string) =>
    fetch(`${API_BASE}/notifications/${id}/receive`, { method: 'POST' }).then(handleResponse),

  markNotificationRecorded: (id: string) =>
    fetch(`${API_BASE}/notifications/${id}/record`, { method: 'POST' }).then(handleResponse),

  createIncomingNotification: (data: any) =>
    fetch(`${API_BASE}/notifications/incoming`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),

  // Parishes
  getParishes: (search?: string) => {
    const searchParams = search ? `?search=${encodeURIComponent(search)}` : '';
    return fetch(`${API_BASE}/parishes${searchParams}`).then(handleResponse);
  },

  getOurParish: () =>
    fetch(`${API_BASE}/parishes/our-parish`).then(handleResponse),

  createParish: (data: any) =>
    fetch(`${API_BASE}/parishes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),

  setupParish: (data: any) =>
    fetch(`${API_BASE}/parishes/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),

  updateParish: (id: string, data: any) =>
    fetch(`${API_BASE}/parishes/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),

  // Import
  previewImport: (file: File, sacramentType: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('sacramentType', sacramentType);
    return fetch(`${API_BASE}/import/preview`, {
      method: 'POST',
      body: formData,
    }).then(handleResponse);
  },

  executeImport: (file: File, sacramentType: string, church: string, churchCity: string, minister: string, ministerType: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('sacramentType', sacramentType);
    formData.append('church', church);
    formData.append('churchCity', churchCity);
    formData.append('minister', minister);
    formData.append('ministerType', ministerType);
    return fetch(`${API_BASE}/import/execute`, {
      method: 'POST',
      body: formData,
    }).then(handleResponse);
  },

  downloadTemplate: (sacramentType: string) => {
    window.open(`${API_BASE}/import/template/${sacramentType}`, '_blank');
  },

  // Export
  downloadCertificate: (type: string, personId: string, eventId?: string) => {
    const params = eventId ? `?eventId=${eventId}` : '';
    window.open(`${API_BASE}/export/certificate/${type}/${personId}${params}`, '_blank');
  },

  downloadNotificationLetter: (notificationId: string) => {
    window.open(`${API_BASE}/export/notification-letter/${notificationId}`, '_blank');
  },

  downloadRegisterPage: (type: string, year: number) => {
    window.open(`${API_BASE}/export/register/${type}/${year}`, '_blank');
  },
};

export default api;
