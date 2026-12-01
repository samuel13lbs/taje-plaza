"use client";

import { useEffect } from "react";
import Link from "next/link";
import { DatabaseZap, RotateCcw, LayoutDashboard } from "lucide-react";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Erreur Back-Office PLAZA :", error);
  }, [error]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-12">
      <div className="max-w-lg w-full bg-white rounded-3xl border border-red-200 shadow-sm p-8 space-y-5">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
            <DatabaseZap className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <span className="text-xs font-extrabold uppercase tracking-wider text-red-600">
              Back-Office • Erreur Serveur
            </span>
            <h1 className="text-xl font-extrabold text-slate-900">
              Impossible de charger cet écran ERP
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              La base de données PostgreSQL est inaccessible ou une erreur
              d&apos;exécution s&apos;est produite. En production, les données de
              démonstration sont désactivées afin d&apos;éviter tout affichage
              erroné.
            </p>
          </div>
        </div>

        {error.digest && (
          <div className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-500">
            Digest : {error.digest}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition-colors"
          >
            <RotateCcw className="w-4 h-4 text-amber-400" />
            <span>Réessayer</span>
          </button>

          <Link
            href="/admin"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-xs transition-colors"
          >
            <LayoutDashboard className="w-4 h-4" />
            <span>Tableau de bord</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
