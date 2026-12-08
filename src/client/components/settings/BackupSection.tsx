// Backups: the whole point of moving off paper is that records are never lost again,
// which only holds if a copy lives somewhere other than this computer.
import { useCallback, useEffect, useState } from 'react';
import api, { ApiError } from '../../utils/api';
import { formatDateTime } from '../../utils/dates';
import { useAuth } from '../../contexts/AuthContext';
import { ErrorAlert, LoadingState, SuccessAlert, WarningAlert } from '../ui';
import type { BackupStatus } from '../../types';

export default function BackupSection() {
  const { isAdmin, user } = useAuth();
  const canSeeStatus = isAdmin || user?.role === 'pastor';
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<unknown>(null);
  const [statusHidden, setStatusHidden] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<unknown>(null);
  const [downloaded, setDownloaded] = useState(false);

  const loadStatus = useCallback(() => {
    if (!canSeeStatus) {
      // Only administrators and pastors can see backup status
      setStatusHidden(true);
      setStatusLoading(false);
      return;
    }
    setStatusLoading(true);
    setStatusError(null);
    api
      .getBackupStatus()
      .then((data: BackupStatus) => setStatus(data))
      .catch((err: unknown) => {
        // Some servers only show this to administrators; that is not an error worth showing
        if (err instanceof ApiError && err.status === 403) setStatusHidden(true);
        else setStatusError(err);
      })
      .finally(() => setStatusLoading(false));
  }, [canSeeStatus]);

  useEffect(loadStatus, [loadStatus]);

  const handleDownload = async () => {
    setDownloading(true);
    setDownloadError(null);
    setDownloaded(false);
    try {
      await api.downloadBackup();
      setDownloaded(true);
      loadStatus();
    } catch (err) {
      setDownloadError(err);
    } finally {
      setDownloading(false);
    }
  };

  const days = status?.daysSinceBackup;

  return (
    <div className="space-y-4">
      <div className="space-y-2 text-gray-700">
        <p>
          Paper register books have survived for centuries. A computer can fail, be stolen, or be damaged in a single afternoon. The
          whole point of this app is that your parish's records are never lost again, and that is only true if a copy lives somewhere
          other than this computer.
        </p>
        <p>
          A backup is one file that holds all of your parish's records. Download one at least once a week and after any large import,
          then move it to a USB drive kept in the parish safe, or to another trusted place away from this office.
        </p>
      </div>

      <div className="rounded-md border border-gray-200 p-4">
        {statusLoading ? (
          <LoadingState label="Checking the last backup..." />
        ) : statusError ? (
          <ErrorAlert error={statusError} onRetry={loadStatus} />
        ) : statusHidden ? (
          <p className="text-sm text-gray-600">Your parish administrator can see when the last backup was made.</p>
        ) : status ? (
          <div className="space-y-3">
            <p className="text-gray-900">
              <span className="text-sm text-gray-500">Last backup: </span>
              {status.lastBackupAt ? (
                <strong>
                  {formatDateTime(status.lastBackupAt)}
                  {typeof days === 'number' && <> ({days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`})</>}
                </strong>
              ) : (
                <strong>No backup has been downloaded from the app yet.</strong>
              )}
            </p>
            {status.lastAutomaticBackupAt && (
              <p className="text-sm text-gray-600">
                The app also saves automatic copies on the computer that runs it (latest: {formatDateTime(status.lastAutomaticBackupAt)}). Those
                help if something is entered by mistake, but they are lost with that computer, so they do not replace a downloaded backup.
              </p>
            )}
            {(status.backupRecommended || !status.lastBackupAt) && (
              <WarningAlert>
                {!isAdmin
                  ? 'A backup is overdue. Please ask your parish administrator to download one.'
                  : status.lastBackupAt
                    ? 'It has been a while since the last backup. Please download one now.'
                    : 'Please download a first backup now, and keep it somewhere other than this computer.'}
              </WarningAlert>
            )}
          </div>
        ) : null}
      </div>

      {isAdmin ? (
        <div className="space-y-3">
          <ErrorAlert error={downloadError} />
          {downloaded && (
            <SuccessAlert>
              The backup file was downloaded (look in your Downloads folder). Now copy it to a USB drive or another safe place away from
              this computer.
            </SuccessAlert>
          )}
          <button type="button" onClick={handleDownload} disabled={downloading} className="btn btn-primary disabled:opacity-50">
            {downloading ? 'Preparing backup...' : 'Download a backup now'}
          </button>
          <p className="text-xs text-gray-500">
            The backup file contains every record in full. Keep it as carefully as you would keep the register books themselves.
          </p>
        </div>
      ) : (
        <p className="text-sm text-gray-600">Only a parish administrator can download a backup. If one has not been made recently, please remind them.</p>
      )}
    </div>
  );
}
