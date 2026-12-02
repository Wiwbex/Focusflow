import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('FocusFlow crashed:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="loading-screen error-screen">
          <span className="brandmark">✦</span>
          <b>FocusFlow 遇到了问题</b>
          <small>本地数据仍然保存在浏览器中。重新加载通常可以恢复。</small>
          <button className="btn primary" onClick={() => window.location.reload()}>
            重新加载
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}