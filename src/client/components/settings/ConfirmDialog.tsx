// "Are you sure?" dialog that reads like window.confirm but looks like the rest of the app
// and works the same on tablets:
//
//   const [confirmDialog, confirm] = useConfirm();
//   if (!(await confirm({ title: 'Mark as sent?', body: '...', confirmLabel: 'Mark as sent' }))) return;
//   ...
//   return <>{confirmDialog} ...</>;
import { ReactNode, useCallback, useRef, useState } from 'react';
import Modal from './Modal';

export interface ConfirmOptions {
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export function useConfirm(): [ReactNode, (options: ConfirmOptions) => Promise<boolean>] {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const confirm = useCallback((opts: ConfirmOptions) => {
    // A second confirm while one is open answers the first with "no"
    resolver.current?.(false);
    setOptions(opts);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const finish = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOptions(null);
  };

  const dialog = options ? (
    <Modal title={options.title} onClose={() => finish(false)} size="sm">
      {options.body && <div className="space-y-2 text-sm text-gray-700">{options.body}</div>}
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn btn-secondary" onClick={() => finish(false)}>
          {options.cancelLabel || 'Cancel'}
        </button>
        <button
          type="button"
          className={`btn ${options.danger ? 'btn-danger' : 'btn-primary'}`}
          onClick={() => finish(true)}
        >
          {options.confirmLabel || 'Yes, continue'}
        </button>
      </div>
    </Modal>
  ) : null;

  return [dialog, confirm];
}
