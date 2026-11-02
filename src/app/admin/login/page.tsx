"use client";

import { Suspense, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Building2,
  Lock,
  Mail,
  ShieldCheck,
  AlertTriangle,
  ArrowRight,
  Loader2,
  Eye,
  EyeOff,
  KeyRound,
  ArrowLeft,
} from "lucide-react";
import { loginAdminAction } from "./actions";

const DEMO_ROLES = [
  {
    label: "Direction / Admin",
    role: "ADMIN",
    email: "admin@complexe-plaza.com",
    password: "PlazaAdmin!2026",
  },
  {
    label: "Réception & Facturation",
    role: "RECEPTIONIST",
    email: "reception@complexe-plaza.com",
    password: "PlazaReception!2026",
  },
  {
    label: "Logistique & Stock",
    role: "STOCK_MANAGER",
    email: "stock@complexe-plaza.com",
    password: "PlazaStock!2026",
  },
];

function AdminLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "/admin";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const fd = new FormData();
    fd.set("email", email);
    fd.set("password", password);
    fd.set("callbackUrl", callbackUrl);

    startTransition(async () => {
      const result = await loginAdminAction(fd);
      if (result.success && result.redirectTo) {
        router.replace(result.redirectTo);
        router.refresh();
      } else {
        setError(result.message);
      }
    });
  }

  function applyQuickCredentials(presetEmail: string, presetPassword: string) {
    setEmail(presetEmail);
    setPassword(presetPassword);
    setError(null);
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col justify-between relative overflow-hidden">
      {/* Halo décoratif */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[700px] h-[400px] bg-amber-500/10 blur-[130px] rounded-full" />

      <header className="relative z-10 max-w-6xl w-full mx-auto px-6 py-6 flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Retour au site vitrine Complexe PLAZA</span>
        </Link>

        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-slate-900 border border-slate-800 text-amber-400">
          <ShieldCheck className="w-3.5 h-3.5" />
          Accès ERP Sécurisé (HMAC-SHA256 &amp; RBAC)
        </span>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md space-y-6">
          {/* En-tête de marque */}
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400 mx-auto shadow-lg">
              <Building2 className="w-7 h-7" />
            </div>
            <p className="text-xs font-bold uppercase tracking-widest text-amber-400">
              Back-Office ERP Interne
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Connexion Administration
            </h1>
            <p className="text-xs text-slate-400 max-w-xs mx-auto">
              Authentification requise pour accéder au pilotage des
              réservations, de la caisse et de l&apos;inventaire.
            </p>
          </div>

          {/* Carte de connexion */}
          <div className="bg-slate-900/90 backdrop-blur-md border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
            {error && (
              <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs font-semibold flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Email Professionnel
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    name="email"
                    required
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@complexe-plaza.com"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Mot de Passe
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? "text" : "password"}
                    name="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••••"
                    className="w-full pl-10 pr-11 py-3 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 p-1"
                    tabIndex={-1}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isPending}
                className="w-full py-3.5 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-sm transition-all flex items-center justify-center gap-2 shadow-md"
              >
                {isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Vérification de sécurité...</span>
                  </>
                ) : (
                  <>
                    <span>Accéder au Back-Office ERP</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            {/* Accès rapide de démonstration par rôle */}
            <div className="pt-5 border-t border-slate-800 space-y-3">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                <span>Comptes habilités par profil (Démo / Test RBAC)</span>
              </div>

              <div className="grid grid-cols-1 gap-2">
                {DEMO_ROLES.map((acct) => (
                  <button
                    key={acct.role}
                    type="button"
                    onClick={() =>
                      applyQuickCredentials(acct.email, acct.password)
                    }
                    className="w-full p-2.5 rounded-xl bg-slate-950/80 hover:bg-slate-800/80 border border-slate-800/90 text-left transition-colors flex items-center justify-between gap-2 group"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-200 group-hover:text-amber-400 transition-colors">
                        {acct.label}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono truncate">
                        {acct.email}
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-800 text-amber-300 border border-slate-700 shrink-0">
                      {acct.role}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 py-5 text-center text-xs text-slate-600">
        Complexe PLAZA • Protection active par jeton HttpOnly signé &amp;
        contrôle d&apos;accès par rôle
      </footer>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400 text-sm">
          Chargement du portail de sécurité...
        </div>
      }
    >
      <AdminLoginForm />
    </Suspense>
  );
}
