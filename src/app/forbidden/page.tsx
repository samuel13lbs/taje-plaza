import Link from "next/link";
import { ShieldAlert, ArrowLeft, LogOut, LockKeyhole } from "lucide-react";
import { getAdminSession } from "@/lib/auth";
import { getDefaultHomeForRole, ROLE_METADATA } from "@/lib/rbac";
import { logoutAdminAction } from "@/app/login/actions";

export const dynamic = "force-dynamic";

interface ForbiddenPageProps {
  searchParams?: {
    from?: string;
    reason?: string;
  };
}

export default async function ForbiddenPage({
  searchParams,
}: ForbiddenPageProps) {
  const session = await getAdminSession();
  const roleMeta = session ? ROLE_METADATA[session.role] : null;
  const safeHome = session ? getDefaultHomeForRole(session.role) : "/login";

  return (
    <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center px-4 py-12">
      <div className="max-w-lg w-full bg-slate-900 border border-red-500/30 rounded-3xl p-8 shadow-2xl space-y-6">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-red-500/15 border border-red-500/40 text-red-400 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div>
            <span className="text-xs font-extrabold uppercase tracking-widest text-red-400">
              HTTP 403 • Accès Refusé (RBAC)
            </span>
            <h1 className="text-2xl font-extrabold text-white mt-0.5">
              Zone Non Autorisée
            </h1>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-2 text-sm">
          {session && roleMeta ? (
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <span className="text-slate-400 text-xs">Profil connecté :</span>
              <span className="inline-flex items-center gap-2">
                <span className="text-xs font-bold text-white">
                  {session.name}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${roleMeta.badgeClass}`}
                >
                  {session.role}
                </span>
              </span>
            </div>
          ) : null}

          {searchParams?.from && (
            <p className="text-xs text-slate-400">
              Route demandée :{" "}
              <code className="px-1.5 py-0.5 rounded bg-slate-800 text-red-300 font-mono">
                {searchParams.from}
              </code>
            </p>
          )}

          <p className="text-xs text-slate-200 leading-relaxed pt-1 flex items-start gap-2">
            <LockKeyhole className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              {searchParams?.reason ||
                "Votre rôle actuel ne dispose pas des autorisations nécessaires pour consulter cette ressource."}
            </span>
          </p>
        </div>

        {roleMeta && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200">
            <strong className="block text-amber-300 mb-0.5">
              Périmètre autorisé pour {session?.role} :
            </strong>
            <span>{roleMeta.summary}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
          <Link
            href={safeHome}
            className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Retour à mon espace autorisé</span>
          </Link>

          <form action={logoutAdminAction}>
            <button
              type="submit"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-800 hover:bg-red-900/70 text-slate-200 hover:text-white font-bold text-sm transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>Changer de compte</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
