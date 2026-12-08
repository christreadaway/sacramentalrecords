// Small shared building blocks so every page handles loading, errors, empty lists,
// and paging the same way. Use these instead of hand-rolled versions.
import { ReactNode } from 'react';
import { ApiError, errorMessage } from '../utils/api';

/** Red message box for a failed load or save. Shows the reference code for support. */
export function ErrorAlert({ error, onRetry, className = '' }: { error: unknown; onRetry?: () => void; className?: string }) {
  if (!error) return null;
  const message = typeof error === 'string' ? error : errorMessage(error);
  const rawId = error instanceof ApiError ? error.requestId : undefined;
  // Server errors already end with "Reference: <id>"; do not show it twice
  const requestId = rawId && !message.includes(rawId) ? rawId : undefined;
  return (
    <div role="alert" className={`rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800 ${className}`}>
      <p className="font-medium">{message}</p>
      {requestId && <p className="mt-1 text-xs text-red-600">Reference: {requestId}</p>}
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-2 text-sm font-medium text-red-700 underline hover:text-red-900">
          Try again
        </button>
      )}
    </div>
  );
}

/** Green confirmation message after a successful action. */
export function SuccessAlert({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div role="status" className={`rounded-md border border-green-200 bg-green-50 p-4 text-sm text-green-800 ${className}`}>
      {children}
    </div>
  );
}

/** Yellow notice for warnings the user should act on (e.g. a notice could not be created). */
export function WarningAlert({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div role="status" className={`rounded-md border border-yellow-200 bg-yellow-50 p-4 text-sm text-yellow-900 ${className}`}>
      {children}
    </div>
  );
}

export function LoadingState({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center py-12 text-gray-500" role="status" aria-live="polite">
      <svg className="mr-2 h-5 w-5 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
      </svg>
      {label}
    </div>
  );
}

/** Shown when a list has no rows. Only use after loading succeeded (never for an error). */
export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="py-12 text-center">
      <p className="text-gray-700 font-medium">{title}</p>
      {children && <div className="mt-2 text-sm text-gray-500">{children}</div>}
    </div>
  );
}

export function Pagination({
  page,
  total,
  limit,
  onPageChange,
}: {
  page: number;
  total: number;
  limit: number;
  onPageChange: (page: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  if (total <= limit) return null;
  const from = (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);
  return (
    <nav
      className="flex flex-col gap-2 border-t border-gray-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
      aria-label="Pagination"
    >
      <p className="text-sm text-gray-600">
        Showing {from} to {to} of {total}
      </p>
      <div className="flex gap-2">
        <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          Previous
        </button>
        <span className="hidden self-center text-sm text-gray-600 sm:inline">
          Page {page} of {totalPages}
        </span>
        <button type="button" className="btn btn-secondary" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>
          Next
        </button>
      </div>
    </nav>
  );
}

/** Labelled form field: ties the label to the input for screen readers. */
export function Field({
  id,
  label,
  required,
  hint,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
        {required && <span className="text-red-600" aria-hidden="true"> *</span>}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

export const SACRAMENT_LABELS: Record<string, string> = {
  baptism: 'Baptism',
  first_communion: 'First Communion',
  confirmation: 'Confirmation',
  marriage: 'Marriage',
  death: 'Death / Funeral',
  profession_of_faith: 'Profession of Faith (reception into full communion)',
  annulment: 'Declaration of Nullity',
};

export function sacramentLabel(type: string | null | undefined): string {
  if (!type) return '';
  return SACRAMENT_LABELS[type] || type.replace(/_/g, ' ');
}
