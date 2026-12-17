import { Component, ErrorInfo, ReactNode } from 'react';

interface PageErrorBoundaryProps {
  children: ReactNode;
  title: string;
  retryLabel?: string;
  demoHref?: string;
}

interface PageErrorBoundaryState {
  hasError: boolean;
}

export default class PageErrorBoundary extends Component<PageErrorBoundaryProps, PageErrorBoundaryState> {
  state: PageErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): PageErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[PageErrorBoundary]', error, errorInfo.componentStack);
  }

  private retry = () => this.setState({ hasError: false });

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <main role="alert" style={{ maxWidth: 720, margin: '12vh auto', padding: 28, color: 'var(--text-main)', background: 'var(--bg-panel)', border: '1px solid var(--border-color)', borderRadius: 18 }}>
        <h1>{this.props.title}</h1>
        <p style={{ color: 'var(--text-muted)' }}>
          This page hit an unexpected error. Retry the page{this.props.demoHref ? ' or open a read-only demo while the service recovers.' : '.'}
        </p>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <button type="button" onClick={this.retry} style={{ padding: '10px 16px', border: 0, borderRadius: 8, cursor: 'pointer', fontWeight: 700, background: 'var(--accent-primary)', color: 'var(--on-accent, #000)' }}>
            {this.props.retryLabel || 'Retry page'}
          </button>
          {this.props.demoHref && <a href={this.props.demoHref} style={{ alignSelf: 'center', color: 'var(--accent-primary)' }}>Open read-only demo</a>}
        </div>
      </main>
    );
  }
}
