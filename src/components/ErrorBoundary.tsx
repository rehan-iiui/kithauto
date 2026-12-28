import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'Something went wrong.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed.error) readable = parsed.error;
    } catch {
      // Plain error message
    }
    return { hasError: true, message: readable };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F6F7F5] dark:bg-[#0B1210] p-6">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131D1A] border border-black/8 dark:border-white/10 p-6 shadow-sm">
            <h1 className="text-lg font-semibold text-[#111917] dark:text-[#ECF1EF]">
              Unable to load Kith
            </h1>
            <p className="mt-2 text-sm text-[#4F5E59] dark:text-[#9EB0AA] break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 w-full rounded-xl bg-[#0F3D34] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#164F44] transition-colors"
            >
              Reload app
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
