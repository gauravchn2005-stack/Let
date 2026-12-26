import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected display error happened.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Section recovery caught error:', error?.message, info.componentStack);
  }

  handleRetry = (): void => {
    this.setState({ hasError: false, message: '' });
    this.props.onReset?.();
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="mx-auto my-8 max-w-xl rounded-2xl border border-[var(--no-border)] bg-[var(--card)] p-6 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--no)] text-[var(--no-ink)]">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="mt-4 font-display text-xl font-bold text-[var(--ink)]">
            {this.props.fallbackTitle || 'This section paused unexpectedly'}
          </h2>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">
            Your saved notes, quiz sets, and plan are safe. Tap below to reload just this section without losing progress.
          </p>
          <button
            type="button"
            onClick={this.handleRetry}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[var(--acc)] px-5 py-2.5 text-sm font-semibold text-[var(--on)] transition hover:bg-[var(--acc-hover)]"
          >
            <RotateCcw className="h-4 w-4" />
            Reload section
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
