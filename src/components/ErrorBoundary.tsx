import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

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
    return { hasError: true, errorMessage: error.message || 'No pudimos cargar esta pantalla.' };
  }

  render() {
    if (this.state.hasError) {
      let friendlyMsg = 'No pudimos cargar o guardar tus datos en este momento.';
      try {
        const parsed = JSON.parse(this.state.errorMessage) as { error?: string; path?: string };
        if (parsed.error) {
          friendlyMsg = `No pudimos completar esta acción (${parsed.path || 'datos'}): ${parsed.error}`;
        }
      } catch {
        friendlyMsg = this.state.errorMessage;
      }

      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F5F5F7] p-6">
          <div className="w-full max-w-md rounded-3xl border border-[#E5E7EB] bg-white p-6 shadow-sm">
            <div className="flex items-center gap-3 text-[#0F0F12]">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDF2F8] text-[#D90479] shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <h2 className="font-display text-lg font-bold text-[#0F0F12]">Ups, algo salió mal</h2>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#6B7280] break-words">{friendlyMsg}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#D90479] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#B80366] transition-colors"
            >
              <RotateCcw className="h-4 w-4" />
              Recargar FESTIVA
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
