// Catches a crash while drawing a page so the user sees a calm message instead of a blank
// screen, and can copy a debug report (no record content) for whoever supports them.
import { Component, ErrorInfo, ReactNode } from 'react';
import { buildDebugReport, clientLog } from '../utils/logger';
import { copyToClipboard } from './settings/CopyText';

interface Props {
  children: ReactNode;
  /** When this value changes (e.g. the page address), the boundary resets and tries again */
  resetKey?: string;
  /** 'page' keeps the app header usable; 'app' fills the screen */
  variant?: 'app' | 'page';
}

interface State {
  error: Error | null;
  report: string | null;
  copyStatus: 'idle' | 'copied' | 'failed';
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, report: null, copyStatus: 'idle' };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    clientLog.error(`Page crashed: ${error.message}`, {
      stack: [
        ...(error.stack || '').split('\n').slice(0, 6),
        '--- component stack ---',
        ...(info.componentStack || '').trim().split('\n').slice(0, 6),
      ].join('\n'),
    });
  }

  componentDidUpdate(prevProps: Props) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null, report: null, copyStatus: 'idle' });
    }
  }

  handleCopy = async () => {
    const report = buildDebugReport();
    const ok = await copyToClipboard(report);
    this.setState({ report, copyStatus: ok ? 'copied' : 'failed' });
  };

  render() {
    const { error, report, copyStatus } = this.state;
    if (!error) return this.props.children;

    const isApp = this.props.variant !== 'page';
    return (
      <div className={isApp ? 'flex min-h-screen items-center justify-center bg-gray-100 px-4' : 'py-8'}>
        <div className="card mx-auto max-w-xl" role="alert">
          <h1 className="text-xl font-semibold text-gray-900">Something went wrong on this page</h1>
          <p className="mt-3 text-gray-700">
            Records that were already saved are safe. Reloading the page usually fixes this. If it keeps
            happening, copy the debug report and send it to whoever helps you with this app.
          </p>
          <p className="mt-2 text-sm text-gray-500">The debug report contains no names or record details.</p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              Reload
            </button>
            <button type="button" className="btn btn-secondary" onClick={this.handleCopy}>
              Copy debug report
            </button>
            <a href="/" className="btn btn-secondary text-center">
              Go to the dashboard
            </a>
          </div>
          <p className="mt-3 text-sm" role="status" aria-live="polite">
            {copyStatus === 'copied' && <span className="text-green-700">Debug report copied. Paste it into your message.</span>}
            {copyStatus === 'failed' && (
              <span className="text-gray-700">The report could not be copied automatically. Select the text below and copy it.</span>
            )}
          </p>
          {copyStatus === 'failed' && report && (
            <textarea
              readOnly
              aria-label="Debug report"
              value={report}
              rows={8}
              className="input mt-2 font-mono text-xs"
              onFocus={(e) => e.currentTarget.select()}
            />
          )}
        </div>
      </div>
    );
  }
}
