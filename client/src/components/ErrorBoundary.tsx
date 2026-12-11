import { Component, type ReactNode } from 'react';

/** Shows a message instead of a blank page when rendering crashes. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    // Navigating elsewhere clears the error.
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 p-6 text-center">
        <h1 className="text-lg font-semibold">Щось пішло не так</h1>
        <p className="max-w-md text-sm text-slate-500">{this.state.error.message}</p>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => history.back()}>
            Назад
          </button>
          <button className="btn-primary" onClick={() => location.reload()}>
            Оновити сторінку
          </button>
        </div>
      </div>
    );
  }
}
