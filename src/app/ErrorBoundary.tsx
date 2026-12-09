import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@/design/components/Button';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected error occurred.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('KIRANA OS ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh flex flex-col items-center justify-center p-6 text-center bg-[var(--bg-app)] text-[var(--text-primary)]">
          <h1 className="text-xl font-extrabold">Something went wrong</h1>
          <p className="text-sm text-[var(--text-muted)] mt-2 max-w-md">{this.state.message}</p>
          <Button className="mt-5" onClick={() => window.location.reload()}>
            Reload Application
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}
