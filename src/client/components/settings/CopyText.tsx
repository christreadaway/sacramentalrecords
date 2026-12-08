// Copy-to-clipboard helpers. The clipboard API is missing on plain http:// pages that are
// not localhost (a common office setup), so every copy has a fallback: the text stays
// visible and selected, and the user is told to press Ctrl+C.
import { useId, useRef, useState } from 'react';

/** Try the clipboard API, then the old execCommand route. Returns false if both failed. */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy method
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Turn a relative link from the server (/register?invitation=...) into a full address. */
export function absoluteLink(link: string): string {
  if (/^https?:\/\//i.test(link)) return link;
  return `${window.location.origin}${link.startsWith('/') ? '' : '/'}${link}`;
}

/**
 * Read-only text (a link, a report) with a Copy button that stays on screen until the
 * page is left, so nobody has to rush to copy it.
 */
export function CopyableText({
  label,
  value,
  multiline = false,
  copyLabel = 'Copy',
}: {
  label: string;
  value: string;
  multiline?: boolean;
  copyLabel?: string;
}) {
  const id = useId();
  const fieldRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  const handleCopy = async () => {
    const ok = await copyToClipboard(value);
    setStatus(ok ? 'copied' : 'failed');
    if (!ok) {
      fieldRef.current?.focus();
      fieldRef.current?.select();
    }
  };

  const selectAll = () => fieldRef.current?.select();

  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <div className={`flex gap-2 ${multiline ? 'flex-col' : 'flex-col sm:flex-row'}`}>
        {multiline ? (
          <textarea
            id={id}
            ref={fieldRef}
            readOnly
            value={value}
            rows={10}
            onFocus={selectAll}
            className="input font-mono text-xs"
          />
        ) : (
          <input id={id} ref={fieldRef} readOnly value={value} onFocus={selectAll} className="input font-mono text-sm" />
        )}
        <button type="button" onClick={handleCopy} className="btn btn-secondary whitespace-nowrap sm:self-start">
          {copyLabel}
        </button>
      </div>
      <p className="mt-1 min-h-[1.25rem] text-sm" role="status" aria-live="polite">
        {status === 'copied' && <span className="text-green-700">Copied. You can now paste it where you need it.</span>}
        {status === 'failed' && (
          <span className="text-gray-700">This computer would not let the app copy it. The text is selected: press Ctrl+C (Command+C on a Mac) to copy it.</span>
        )}
      </p>
    </div>
  );
}
