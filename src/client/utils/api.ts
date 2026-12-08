// API client. Every request carries the sign-in token, every failure becomes an ApiError
// with the server's message and request id, and a 401 signs the user out cleanly.
import { clientLog } from './logger';

const API_BASE = '/api';

let authToken: string | null = null;
let onUnauthorized: ((message: string) => void) | null = null;

export class ApiError extends Error {
  status: number;
  code?: string;
  requestId?: string;
  details?: unknown;
  constructor(message: string, status: number, code?: string, requestId?: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.details = details;
  }
}

/** Human-readable message for any error thrown by the API client. */
export function errorMessage(err: unknown, fallback = 'Something went wrong.'): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof TypeError) return 'Could not reach the server. Check that the app is still running on this computer.';
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function authHeaders(): Record<string, string> {
  return authToken ? { Authorization: `Bearer ${authToken}` } : {};
}

async function toApiError(response: Response, path: string): Promise<ApiError> {
  let body: any = null;
  try {
    body = await response.json();
  } catch {
    // not JSON (proxy error page, server down)
  }
  const requestId = body?.requestId || response.headers.get('X-Request-Id') || undefined;
  // No JSON body on a 5xx means our server never answered (the dev proxy or a gateway did)
  const message =
    body?.error ||
    (response.status >= 500
      ? 'The server is not responding. Check that the app is still running on this computer.'
      : `Request failed (${response.status})`);
  const err = new ApiError(message, response.status, body?.code, requestId, body?.details);
  clientLog[response.status >= 500 ? 'error' : 'warn']('API request failed', {
    status: response.status,
    requestId,
    context: { method: path.split(' ')[0], endpoint: path.split(' ')[1]?.replace(/\?.*$/, '') },
  });
  if (response.status === 401 && authToken && onUnauthorized) onUnauthorized(message);
  return err;
}

export async function request<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const headers: Record<string, string> = { ...authHeaders() };
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
  });
  if (!response.ok) throw await toApiError(response, `${method} ${path}`);
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function qs(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const s = search.toString();
  return s ? `?${s}` : '';
}

async function fetchBlob(path: string): Promise<{ blob: Blob; filename: string | null }> {
  const response = await fetch(`${API_BASE}${path}`, { headers: authHeaders() });
  if (!response.ok) throw await toApiError(response, `GET ${path}`);
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  return { blob: await response.blob(), filename: match ? match[1] : null };
}

/** Download a file (CSV template, backup) with the sign-in token attached. */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const { blob, filename } = await fetchBlob(path);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Open a PDF in a new tab with the sign-in token attached. Call directly from a click
 * handler: the tab is opened before the request so pop-up blockers allow it.
 * Falls back to a download if the tab could not be opened.
 */
export async function openPdf(path: string, fallbackName: string): Promise<void> {
  const tab = window.open('', '_blank');
  if (tab) {
    tab.document.title = 'Preparing document...';
    tab.document.body.innerText = 'Preparing document...';
  }
  try {
    const { blob, filename } = await fetchBlob(path);
    const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
    if (tab) {
      tab.location.href = url;
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || fallbackName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}

/** Object URL for a protected file (e.g. a scanned page image). Revoke it when done. */
export async function fetchObjectUrl(path: string): Promise<string> {
  const { blob } = await fetchBlob(path);
  return URL.createObjectURL(blob);
}

export const api = {
  // ---------------------------------------------------------------- session
  setAuthToken: (token: string | null) => {
    authToken = token;
  },
  /** Called by AuthContext: runs when any request comes back 401 while signed in. */
  setUnauthorizedHandler: (handler: ((message: string) => void) | null) => {
    onUnauthorized = handler;
  },

  // ---------------------------------------------------------------- auth
  login: (email: string, password: string) => request('POST', '/auth/login', { email, password }),
  register: (data: any) => request('POST', '/auth/register', data),
  getMe: () => request('GET', '/auth/me'),
  checkDomain: (domain: string) => request('GET', `/auth/check-domain/${encodeURIComponent(domain)}`),
  getInvitation: (token: string) => request('GET', `/auth/invitation/${encodeURIComponent(token)}`),
  changePassword: (currentPassword: string, newPassword: string) =>
    request('POST', '/auth/change-password', { currentPassword, newPassword }),
  getPasswordReset: (token: string) => request('GET', `/auth/password-reset/${encodeURIComponent(token)}`),
  resetPassword: (token: string, newPassword: string) => request('POST', '/auth/password-reset', { token, newPassword }),

  // ---------------------------------------------------------------- staff (parish administrators)
  getStaff: () => request('GET', '/staff'),
  inviteStaff: (email: string, role: string) => request('POST', '/staff/invitations', { email, role }),
  getStaffInvitations: () => request('GET', '/staff/invitations'),
  revokeStaffInvitation: (id: string) => request('POST', `/staff/invitations/${id}/revoke`),
  setStaffRole: (id: string, role: string) => request('PUT', `/staff/${id}/role`, { role }),
  deactivateStaff: (id: string) => request('POST', `/staff/${id}/deactivate`),
  reactivateStaff: (id: string) => request('POST', `/staff/${id}/reactivate`),
  createPasswordReset: (id: string) => request('POST', `/staff/${id}/password-reset`),

  // ---------------------------------------------------------------- admin: backup, audit, logs
  getBackupStatus: () => request('GET', '/admin/backup/status'),
  downloadBackup: () => downloadFile('/admin/backup', 'sacramental-records-backup.db'),
  getAuditTrail: (
    params: { entityType?: string; entityId?: string; personId?: string; action?: string; page?: number; limit?: number } = {}
  ) =>
    request('GET', `/admin/audit${qs(params)}`),
  getServerInfo: () => request('GET', '/logs/info'),
  getRecentServerLogs: (limit = 100) => request('GET', `/logs/recent${qs({ limit })}`),

  // ---------------------------------------------------------------- dashboard
  getDashboardStats: () => request('GET', '/dashboard/stats'),
  quickSearch: (query: string) => request('GET', `/dashboard/quick-search${qs({ q: query })}`),
  getRegisterYears: (type: string) => request('GET', `/dashboard/register-years/${type}`),

  // ---------------------------------------------------------------- persons
  getPersons: (params: { search?: string; page?: number; limit?: number } = {}) => request('GET', `/persons${qs(params)}`),
  getPerson: (id: string) => request('GET', `/persons/${id}`),
  findPossibleDuplicates: (params: { firstName: string; lastName: string; dateOfBirth?: string; excludeId?: string }) =>
    request('GET', `/persons/duplicates${qs(params)}`),
  createPerson: (data: any) => request('POST', '/persons', data),
  updatePerson: (id: string, data: any) => request('PUT', `/persons/${id}`, data),
  deletePerson: (id: string) => request('DELETE', `/persons/${id}`),

  // ---------------------------------------------------------------- sacramental records
  getSacraments: (params: { type?: string; startDate?: string; endDate?: string; page?: number; limit?: number } = {}) =>
    request('GET', `/sacraments${qs(params)}`),
  getSacrament: (id: string) => request('GET', `/sacraments/${id}`),
  getRegister: (type: string, year?: number) => request('GET', `/sacraments/register/${type}${qs({ year })}`),
  createSacrament: (data: any) => request('POST', '/sacraments', data),
  updateSacrament: (id: string, data: any) => request('PUT', `/sacraments/${id}`, data),
  createBatchSacraments: (personId: string, events: any[]) => request('POST', '/sacraments/batch', { personId, events }),
  annotateSacrament: (id: string, annotation: string) => request('POST', `/sacraments/${id}/annotate`, { annotation }),
  recordAnnulment: (id: string, annulmentDate: string, tribunalReference: string) =>
    request('POST', `/sacraments/${id}/annulment`, { annulmentDate, tribunalReference }),

  // ---------------------------------------------------------------- notifications
  getNotifications: (params: { status?: string; direction?: string; page?: number; limit?: number } = {}) =>
    request('GET', `/notifications${qs(params)}`),
  getNotification: (id: string) => request('GET', `/notifications/${id}`),
  getPendingNotificationCount: () => request('GET', '/notifications/pending-count'),
  markNotificationSent: (id: string) => request('POST', `/notifications/${id}/send`),
  markNotificationReceived: (id: string) => request('POST', `/notifications/${id}/receive`),
  markNotificationRecorded: (id: string, localPersonId?: string) =>
    request('POST', `/notifications/${id}/record`, localPersonId ? { localPersonId } : {}),
  createIncomingNotification: (data: any) => request('POST', '/notifications/incoming', data),

  // ---------------------------------------------------------------- parishes
  getParishes: (search?: string) => request('GET', `/parishes${qs({ search })}`),
  getOurParish: () => request('GET', '/parishes/our-parish'),
  updateOurParish: (data: any) => request('PUT', '/parishes/our-parish', data),
  createParish: (data: any) => request('POST', '/parishes', data),

  // ---------------------------------------------------------------- record requests
  getRecordRequests: (params: { direction?: string; status?: string; page?: number; limit?: number } = {}) =>
    request('GET', `/record-requests${qs(params)}`),
  getRecordRequest: (id: string) => request('GET', `/record-requests/${id}`),
  createRecordRequest: (data: any) => request('POST', '/record-requests', data),
  fulfillRecordRequest: (id: string, data: any) => request('POST', `/record-requests/${id}/fulfill`, data),
  denyRecordRequest: (id: string, responseNotes?: string) => request('POST', `/record-requests/${id}/deny`, { responseNotes }),
  cancelRecordRequest: (id: string) => request('POST', `/record-requests/${id}/cancel`),
  inviteParish: (data: any) => request('POST', '/record-requests/invite', data),
  getSentInvitations: () => request('GET', '/record-requests/invitations/sent'),
  getRecordRequestCounts: () => request('GET', '/record-requests/counts'),

  // ---------------------------------------------------------------- CSV / Excel import
  previewImport: (file: File, sacramentType: string) => {
    const form = new FormData();
    form.append('file', file);
    form.append('sacramentType', sacramentType);
    return request('POST', '/import/preview', form);
  },
  executeImport: (file: File, sacramentType: string, church: string, churchCity: string, minister: string, ministerType: string) => {
    const form = new FormData();
    form.append('file', file);
    form.append('sacramentType', sacramentType);
    form.append('church', church);
    form.append('churchCity', churchCity);
    form.append('minister', minister);
    form.append('ministerType', ministerType);
    return request('POST', '/import/execute', form);
  },
  downloadTemplate: (sacramentType: string) =>
    downloadFile(`/import/template/${sacramentType}`, `${sacramentType}_import_template.csv`),

  // ---------------------------------------------------------------- scanned register books (OCR)
  getDocumentUploads: (params: { status?: string; registerType?: string; page?: number; limit?: number } = {}) =>
    request('GET', `/documents/uploads${qs(params)}`),
  getDocumentUpload: (id: string) => request('GET', `/documents/uploads/${id}`),
  uploadDocument: (form: FormData) => request('POST', '/documents/uploads', form),
  processDocument: (id: string) => request('POST', `/documents/uploads/${id}/process`),
  deleteDocumentUpload: (id: string) => request('DELETE', `/documents/uploads/${id}`),
  /** Object URL of the original scan; pass page for a rendered PDF page image. Revoke when done. */
  getDocumentPageImageUrl: (id: string, page?: number) =>
    fetchObjectUrl(`/documents/uploads/${id}/${page ? `pages/${page}/image` : 'file'}`),
  getReviewQueue: (params: { status?: string; registerType?: string; uploadId?: string; page?: number; limit?: number } = {}) =>
    request('GET', `/documents/review-queue${qs(params)}`),
  getReviewItem: (id: string) => request('GET', `/documents/review-queue/${id}`),
  updateReviewItem: (id: string, data: any) => request('PUT', `/documents/review-queue/${id}`, data),
  createRecordFromReviewItem: (id: string, data: any) => request('POST', `/documents/review-queue/${id}/create-record`, data),
  skipReviewItem: (id: string, reason?: string) => request('POST', `/documents/review-queue/${id}/skip`, { reason }),
  restoreReviewItem: (id: string) => request('POST', `/documents/review-queue/${id}/restore`),
  getDocumentStats: () => request('GET', '/documents/stats'),

  // ---------------------------------------------------------------- PDFs
  downloadCertificate: (type: string, personId: string, eventId?: string) =>
    openPdf(`/export/certificate/${type}/${personId}${qs({ eventId })}`, `${type}_certificate.pdf`),
  downloadNotificationLetter: (notificationId: string) =>
    openPdf(`/export/notification-letter/${notificationId}`, 'notification_letter.pdf'),
  downloadRegisterPage: (type: string, year: number) => openPdf(`/export/register/${type}/${year}`, `${type}_register_${year}.pdf`),
};

export default api;
