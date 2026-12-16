import React from 'react';

interface ErrorBoundaryState {
  errorMessage: string | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { errorMessage: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { errorMessage: error?.message || 'Unexpected runtime error.' };
  }

  render() {
    if (this.state.errorMessage) {
      return (
        <div
          role="alert"
          className="flex min-h-dvh w-screen flex-col items-center justify-center bg-slate-50 p-6 text-center text-slate-900 dark:bg-[#090d16] dark:text-slate-100"
        >
          <div className="max-w-md rounded-2xl border border-rose-500/40 bg-white p-6 shadow-xl dark:bg-[#101725]">
            <h1 className="text-base font-bold text-rose-600 dark:text-rose-400">
              Runtime Recovery Notice
            </h1>
            <p className="mt-2 break-words text-xs text-slate-600 dark:text-slate-300">
              {this.state.errorMessage.slice(0, 260)}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ errorMessage: null })}
              className="mt-4 min-h-11 rounded-xl bg-amber-500 px-5 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              Recover Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
