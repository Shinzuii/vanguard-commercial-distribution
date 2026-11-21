import { Component, type ReactNode } from 'react';
import { ErrorState } from '@/components/ui';

/** A page script that no longer exists, typically because a new version was deployed while this tab was open. */
const STALE = /dynamically imported module|Importing a module script failed|error loading dynamically|Unexpected token '<'/i;
const FLAG = 'vcd-reloaded-for-update';

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean; stale: boolean }> {
  state = { failed: false, stale: false };
  static getDerivedStateFromError(error: Error) { return { failed: true, stale: STALE.test(error?.message ?? '') }; }
  componentDidCatch(error: Error) {
    console.error('UI error:', error.message);
    if (!STALE.test(error?.message ?? '')) return;
    // Reload once to pick up the new version; the flag prevents a reload loop.
    try {
      if (sessionStorage.getItem(FLAG)) return;
      sessionStorage.setItem(FLAG, '1');
    } catch { /* storage unavailable: fall through to the manual Retry */ }
    window.location.reload();
  }
  componentDidMount() {
    try { sessionStorage.removeItem(FLAG); } catch { /* ignore */ }
  }
  render() {
    if (this.state.failed) {
      return (
        <div className="p-6">
          <ErrorState
            message={this.state.stale ? 'A newer version of the app is available. Reload to continue.' : 'This page hit an unexpected problem. Your data is safe.'}
            onRetry={() => (this.state.stale ? window.location.reload() : this.setState({ failed: false }))}
          />
        </div>
      );
    }
    return this.props.children;
  }
}
