import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { AppleDrawing } from './AppleIllustrations';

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
        <div className="flex min-h-screen items-center justify-center bg-[#FAF7F5] p-6">
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-[#E5D7D3] bg-white shadow-sm">
            <div className="h-2 w-full festiva-leaf-ribbon" aria-hidden="true" />
            <div className="p-6">
              <div className="flex items-center justify-between gap-3 text-[#1F1112]">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDF1F2] text-[#C81E2B] shrink-0">
                    <AlertTriangle className="h-5 w-5" />
                  </div>
                  <h2 className="font-display text-lg font-bold text-[#1F1112]">Ups, algo salió mal</h2>
                </div>
                <AppleDrawing className="h-10 w-10 shrink-0" />
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#6E5A58] break-words">{friendlyMsg}</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-5 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#C81E2B] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#A11520] transition-colors"
              >
                <RotateCcw className="h-4 w-4" />
                Recargar FESTIVA
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
