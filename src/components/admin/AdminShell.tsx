"use client";

import { usePathname } from "next/navigation";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { AdminSessionPayload } from "@/lib/auth";

export function AdminShell({
  session,
  children,
}: {
  session: AdminSessionPayload | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  if (pathname === "/admin/login") {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <AdminSidebar session={session} />
      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print h-16 bg-white border-b border-slate-200 px-8 flex items-center justify-between sticky top-0 z-20">
          <div>
            <p className="text-xs font-medium text-slate-500">
              Back-Office de Gestion Intégrée
            </p>
            <h2 className="text-sm font-semibold text-slate-800">
              Événementiel • Hébergement • Location Matériel • Cave &amp; Boissons
            </h2>
          </div>
          <div className="flex items-center gap-3">
            {session && (
              <span className="hidden sm:inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-800 border border-slate-200">
                <span>{session.name}</span>
                <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-bold">
                  {session.role}
                </span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Système Opérationnel
            </span>
          </div>
        </header>
        <main className="flex-1 p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
