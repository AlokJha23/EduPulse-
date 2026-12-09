import React from 'react';
import { Home, ArrowLeft, Compass } from 'lucide-react';

interface NotFoundPageProps {
  requestedPath: string;
  onGoHome: () => void;
}

export const NotFoundPage: React.FC<NotFoundPageProps> = ({ requestedPath, onGoHome }) => {
  const handleGoBack = () => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      onGoHome();
    }
  };

  return (
    <div className="min-h-screen glass-ambient-dark relative overflow-hidden flex items-center justify-center p-6 text-slate-100">
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="glass-orb absolute -top-28 -left-24 w-96 h-96 rounded-full bg-rose-400/25 blur-3xl" />
        <div className="glass-orb-delayed bottom-0 -right-24 w-96 h-96 rounded-full bg-emerald-400/20 blur-3xl" />
      </div>

      <main className="relative z-10 max-w-lg w-full glass-dark-card rounded-3xl p-8 sm:p-10 text-center space-y-6 border border-white/20 shadow-2xl">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center">
          <Compass className="w-8 h-8 text-amber-200" aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-mono font-bold tracking-widest uppercase text-emerald-300">
            Error 404
          </p>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
            Page Not Found
          </h1>
          <p className="text-sm text-slate-200 leading-relaxed">
            The address <code className="px-2 py-0.5 rounded bg-white/10 text-amber-200 font-mono text-xs break-all">{requestedPath}</code> could not be found in Academiq.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <button
            id="not-found-back-btn"
            type="button"
            onClick={handleGoBack}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Go Back</span>
          </button>

          <button
            id="not-found-home-btn"
            type="button"
            onClick={onGoHome}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-bold text-white shadow-lg transition-colors cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Return to Academiq Home</span>
          </button>
        </div>
      </main>
    </div>
  );
};
