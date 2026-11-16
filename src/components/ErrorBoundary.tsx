import { Component, type ReactNode } from 'react';
import { ErrorState } from '@/components/ui';

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { console.error('UI error:', error.message); }
  render() {
    if (this.state.failed) {
      return <div className="p-6"><ErrorState message="This page hit an unexpected problem. Your data is safe." onRetry={() => this.setState({ failed: false })} /></div>;
    }
    return this.props.children;
  }
}
