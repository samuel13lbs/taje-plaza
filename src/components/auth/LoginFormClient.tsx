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
  Check,
  Sparkles,
} from "lucide-react";
import { loginAdminAction } from "@/app/login/actions";
import { StaffRole, ROLE_METADATA } from "@/lib/rbac";
import { cn } from "@/lib/utils";

export interface DevTestAccount {
  role: StaffRole;
  label: string;
  email: string;
  password: string;
  permissions: string;
}

interface LoginFormClientProps {
  isDevelopment: boolean;
  devAccounts: DevTestAccount[];
}

function LoginFormInner({
  isDevelopment,
  devAccounts,
}: LoginFormClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [selectedDevRole, setSelectedDevRole] = useState<StaffRole | null>(
    null
  );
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

  function applyQuickCredentials(acct: DevTestAccount) {
    setEmail(acct.email);
    setPassword(acct.password);
    setSelectedDevRole(acct.role);
    setError(null);
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col justify-between relative overflow-hidden">
      {/* Halo décoratif */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[700px] h-[400px] bg-amber-500/10 blur-[130px] rounded-full" />

      <header className="relative z-10 max-w-6xl w-full mx-auto px-6 py-6 flex items-center justify-between gap-4">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Retour au site vitrine Complexe PLAZA</span>
        </Link>

        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-slate-900 border border-slate-800 text-amber-400">
          <ShieldCheck className="w-3.5 h-3.5" />
          Authentification RBAC &amp; Cookie HttpOnly
        </span>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-8">
        <div
          className={cn(
            "w-full gap-8 items-start",
            isDevelopment && devAccounts.length > 0
              ? "max-w-5xl grid grid-cols-1 lg:grid-cols-12"
              : "max-w-md mx-auto"
          )}
        >
          {/* Colonne Formulaire de Connexion */}
          <div
            className={cn(
              "space-y-6",
              isDevelopment && devAccounts.length > 0 ? "lg:col-span-6" : ""
            )}
          >
            <div className="text-center lg:text-left space-y-2">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400 mx-auto lg:mx-0 shadow-lg">
                <Building2 className="w-7 h-7" />
              </div>
              <p className="text-xs font-bold uppercase tracking-widest text-amber-400">
                Portail Interne &amp; Terrain • Complexe PLAZA
              </p>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                Connexion Sécurisée
              </h1>
              <p className="text-xs text-slate-400">
                Connectez-vous avec votre profil professionnel (
                <code className="text-slate-300 font-mono">ADMIN</code>,{" "}
                <code className="text-slate-300 font-mono">RECEPTIONIST</code> ou{" "}
                <code className="text-slate-300 font-mono">STOCK_MANAGER</code>
                ).
              </p>
            </div>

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
                      placeholder="nom@complexe-plaza.com"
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
                      aria-label={
                        showPassword
                          ? "Masquer le mot de passe"
                          : "Afficher le mot de passe"
                      }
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
                      <span>Vérification des droits...</span>
                    </>
                  ) : (
                    <>
                      <span>Se connecter à mon espace</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>

              <p className="text-[11px] text-slate-500 text-center pt-1">
                Les clients (<code className="font-mono">Role.CLIENT</code>)
                réservent directement sans connexion Back-Office via{" "}
                <Link
                  href="/booking"
                  className="text-amber-400 hover:underline font-semibold"
                >
                  /booking
                </Link>
                .
              </p>
            </div>
          </div>

          {/* Colonne Comptes de Test affichée UNIQUEMENT en mode développement */}
          {isDevelopment && devAccounts.length > 0 && (
            <div className="lg:col-span-6 bg-slate-900/75 border border-amber-500/30 rounded-3xl p-6 sm:p-7 space-y-5 shadow-2xl">
              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-4">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-400">
                    <Sparkles className="w-3.5 h-3.5" />
                    Mode Développement Activé
                  </span>
                  <h2 className="text-lg font-extrabold text-white">
                    Comptes de Test RBAC (Seed Prisma)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Cliquez sur un profil pour pré-remplir ses identifiants et
                    tester ses restrictions d&apos;accès.
                  </p>
                </div>
                <KeyRound className="w-6 h-6 text-amber-400 shrink-0" />
              </div>

              <div className="space-y-3">
                {devAccounts.map((acct) => {
                  const meta = ROLE_METADATA[acct.role];
                  const isSelected = selectedDevRole === acct.role;

                  return (
                    <div
                      key={acct.role}
                      className={cn(
                        "p-4 rounded-2xl border transition-all space-y-2.5",
                        isSelected
                          ? "bg-amber-500/10 border-amber-400"
                          : "bg-slate-950/80 border-slate-800 hover:border-slate-700"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={cn(
                              "px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase shrink-0",
                              meta.badgeClass
                            )}
                          >
                            {acct.role}
                          </span>
                          <span className="text-sm font-bold text-white truncate">
                            {acct.label}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => applyQuickCredentials(acct)}
                          className={cn(
                            "px-3 py-1.5 rounded-xl text-xs font-bold transition-colors shrink-0 inline-flex items-center gap-1",
                            isSelected
                              ? "bg-amber-500 text-slate-950"
                              : "bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-amber-300"
                          )}
                        >
                          {isSelected && <Check className="w-3.5 h-3.5" />}
                          <span>{isSelected ? "Sélectionné" : "Remplir"}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono bg-slate-900/90 p-2.5 rounded-xl border border-slate-800/80">
                        <div className="truncate">
                          <span className="text-slate-500 block text-[10px] font-sans uppercase font-bold">
                            Email
                          </span>
                          <span className="text-slate-200">{acct.email}</span>
                        </div>
                        <div className="truncate">
                          <span className="text-slate-500 block text-[10px] font-sans uppercase font-bold">
                            Mot de passe
                          </span>
                          <span className="text-amber-300 font-bold">
                            {acct.password}
                          </span>
                        </div>
                      </div>

                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        {acct.permissions}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="p-3 rounded-xl bg-slate-950/90 border border-slate-800 text-[11px] text-slate-400">
                <strong className="text-slate-200">Rôle CLIENT (bloqué) :</strong>{" "}
                <code className="font-mono text-slate-300">
                  client.entreprise@ivoire-events.com
                </code>{" "}
                /{" "}
                <code className="font-mono text-slate-300">PlazaClient!2026</code>{" "}
                — Vous pouvez tester qu&apos;un profil CLIENT est bien rejeté ici.
              </div>
            </div>
          )}
        </div>
      </main>

      <footer className="relative z-10 py-5 text-center text-xs text-slate-600">
        Complexe PLAZA • Jeton signé HMAC-SHA256 &amp; Contrôle d&apos;Accès
        Basé sur les Rôles (ADMIN, RECEPTIONIST, STOCK_MANAGER, CLIENT)
      </footer>
    </div>
  );
}

export function LoginFormClient(props: LoginFormClientProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400 text-sm">
          Chargement du portail d&apos;authentification...
        </div>
      }
    >
      <LoginFormInner {...props} />
    </Suspense>
  );
}
