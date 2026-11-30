import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, ArrowLeft } from 'lucide-react';
import { clearChunkReloadGuard } from '../lib/lazyWithRetry';

interface Props {
  children: ReactNode;
  onReset?: () => void;
  resetLabel?: string;
}

interface State {
  hasError: boolean;
}

export class ChunkErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ChunkErrorBoundary caught error:', error, info);
  }

  private handleHardReload = async () => {
    clearChunkReloadGuard();
    try {
      const pageUrl = window.location.href.split('#')[0];
      await Promise.race([
        fetch(pageUrl, { cache: 'reload' }),
        new Promise((resolve) => window.setTimeout(resolve, 1500)),
      ]);
    } catch {
      // ignore
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        className="min-h-[60vh] flex items-center justify-center p-6"
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        <div
          className="w-full max-w-sm rounded-3xl p-6 text-center shadow-sm border"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div
            className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl"
            style={{
              backgroundColor: 'var(--accent-subtle)',
              color: 'var(--accent)',
            }}
          >
            <RefreshCw className="h-6 w-6" />
          </div>
          <h2
            className="text-lg font-semibold tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            Aggiornamento disponibile
          </h2>
          <p
            className="mt-2 text-sm leading-relaxed"
            style={{ color: 'var(--text-secondary)' }}
          >
            È stata pubblicata una nuova versione dell&apos;app oppure la connessione è assente. Ricarica per continuare.
          </p>
          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={this.handleHardReload}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold text-white transition active:scale-[0.98]"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <RefreshCw className="h-4 w-4" />
              Ricarica app
            </button>
            {this.props.onReset && (
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false });
                  this.props.onReset?.();
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-medium transition active:scale-[0.98]"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <ArrowLeft className="h-4 w-4" />
                {this.props.resetLabel || 'Torna indietro'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
