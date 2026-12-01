"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Erreur applicative non interceptée :", error);
  }, [error]);

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-16">
      <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-lg p-8 text-center space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-7 h-7" />
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-extrabold uppercase tracking-widest text-red-600">
            Incident Technique Temporaire
          </p>
          <h1 className="text-2xl font-extrabold text-slate-900">
            Service momentanément indisponible
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Une erreur inattendue est survenue lors du chargement des données du
            Complexe PLAZA. Veuillez réessayer dans quelques instants.
          </p>
        </div>

        {error.digest && (
          <p className="text-[11px] font-mono text-slate-400">
            Code diagnostic : {error.digest}
          </p>
        )}

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Réessayer</span>
          </button>

          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-sm transition-colors"
          >
            <Home className="w-4 h-4" />
            <span>Accueil</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
