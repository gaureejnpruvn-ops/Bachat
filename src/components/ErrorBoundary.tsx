import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error.message || 'अपेक्षित त्रुटी आली आहे / Unexpected error.' };
  }

  render() {
    if (this.state.hasError) {
      let parsedMsg = this.state.errorMessage;
      try {
        const obj = JSON.parse(this.state.errorMessage);
        if (obj && obj.error) {
          parsedMsg = `${obj.error} (${obj.operationType || ''} ${obj.path || ''})`;
        }
      } catch {
        // plain string
      }

      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-xl p-6 shadow-sm">
            <h2 className="text-lg font-bold text-red-700 dark:text-red-400">प्रणाली त्रुटी / Application Error</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 break-words">{parsedMsg}</p>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 px-4 py-2 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-600 transition-colors"
            >
              पुन्हा प्रयत्न करा / Reload
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
