"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Users,
  ShieldCheck,
  History,
  UserPlus,
  KeyRound,
  Ban,
  CheckCircle2,
  AlertTriangle,
  Search,
  X,
  Loader2,
} from "lucide-react";
import {
  SerializedAuditLog,
  SerializedStaffUser,
} from "@/lib/fallback-data";
import {
  createStaffUserAction,
  resetStaffPasswordAction,
  toggleStaffUserActiveAction,
  updateStaffUserRoleAction,
} from "@/app/admin/users/actions";
import { useAdminToast } from "@/components/admin/AdminToastContext";
import { cn } from "@/lib/utils";

interface UsersAuditManagerProps {
  initialUsers: SerializedStaffUser[];
  initialAuditLogs: SerializedAuditLog[];
  currentAdminId: string;
  usingFallbackData?: boolean;
}

const ROLE_BADGE: Record<
  SerializedStaffUser["role"],
  { label: string; cls: string }
> = {
  ADMIN: {
    label: "ADMIN",
    cls: "bg-amber-500 text-slate-950",
  },
  RECEPTIONIST: {
    label: "RECEPTIONIST",
    cls: "bg-blue-600 text-white",
  },
  STOCK_MANAGER: {
    label: "STOCK_MANAGER",
    cls: "bg-emerald-600 text-white",
  },
};

export function UsersAuditManager({
  initialUsers,
  initialAuditLogs,
  currentAdminId,
  usingFallbackData = false,
}: UsersAuditManagerProps) {
  const router = useRouter();
  const { showToast } = useAdminToast();
  const [activeTab, setActiveTab] = useState<"USERS" | "AUDIT">("USERS");
  const [users, setUsers] = useState<SerializedStaffUser[]>(initialUsers);
  const [auditLogs] = useState<SerializedAuditLog[]>(initialAuditLogs);
  const [auditQuery, setAuditQuery] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<SerializedStaffUser | null>(
    null
  );
  const [isPending, startTransition] = useTransition();

  const filteredLogs = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (log) =>
        log.action.toLowerCase().includes(q) ||
        log.actorName.toLowerCase().includes(q) ||
        log.actorEmail.toLowerCase().includes(q) ||
        log.entityType.toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q)
    );
  }, [auditLogs, auditQuery]);

  function isSecurityRejection(msg?: string): boolean {
    if (!msg) return false;
    return (
      msg.startsWith("Accès refusé") || msg.startsWith("Session")
    );
  }

  function handleCreateUser(formData: FormData) {
    startTransition(async () => {
      const res = await createStaffUserAction(formData);
      if (res.success) {
        showToast("success", res.message);
        setIsCreateOpen(false);
        router.refresh();
      } else if (usingFallbackData && !isSecurityRejection(res.message)) {
        const firstName = String(formData.get("firstName") || "").trim();
        const lastName = String(formData.get("lastName") || "").trim();
        const email = String(formData.get("email") || "").trim().toLowerCase();
        const phone = String(formData.get("phone") || "").trim();
        const role = String(
          formData.get("role") || "RECEPTIONIST"
        ) as SerializedStaffUser["role"];
        setUsers((prev) => [
          ...prev,
          {
            id: `demo-user-${Date.now()}`,
            firstName,
            lastName,
            email,
            phone,
            role,
            isActive: true,
            tokenVersion: 0,
            createdAt: new Date().toISOString(),
          },
        ]);
        setIsCreateOpen(false);
        showToast(
          "success",
          `Compte "${firstName} ${lastName}" (${role}) simulé en Mode Démo.`
        );
      } else {
        showToast("error", res.message);
      }
    });
  }

  function handleRoleChange(
    user: SerializedStaffUser,
    nextRole: SerializedStaffUser["role"]
  ) {
    if (user.role === nextRole) return;
    startTransition(async () => {
      const res = await updateStaffUserRoleAction(user.id, nextRole);
      if (res.success || (usingFallbackData && !isSecurityRejection(res.message))) {
        setUsers((prev) =>
          prev.map((u) =>
            u.id === user.id
              ? { ...u, role: nextRole, tokenVersion: u.tokenVersion + 1 }
              : u
          )
        );
        showToast(
          "success",
          res.success
            ? res.message
            : `Rôle de ${user.firstName} ${user.lastName} passé à ${nextRole} (Mode Démo).`
        );
        if (res.success) router.refresh();
      } else {
        showToast("error", res.message);
      }
    });
  }

  function handleToggleActive(user: SerializedStaffUser) {
    const nextActive = !user.isActive;
    startTransition(async () => {
      const res = await toggleStaffUserActiveAction(user.id, nextActive);
      if (res.success || (usingFallbackData && !isSecurityRejection(res.message))) {
        setUsers((prev) =>
          prev.map((u) =>
            u.id === user.id
              ? {
                  ...u,
                  isActive: nextActive,
                  tokenVersion: !nextActive ? u.tokenVersion + 1 : u.tokenVersion,
                }
              : u
          )
        );
        showToast(
          "success",
          res.success
            ? res.message
            : `Compte ${user.email} ${nextActive ? "réactivé" : "désactivé"} (Mode Démo).`
        );
        if (res.success) router.refresh();
      } else {
        showToast("error", res.message);
      }
    });
  }

  function handleResetPassword(formData: FormData) {
    if (!resetTarget) return;
    startTransition(async () => {
      const res = await resetStaffPasswordAction(formData);
      if (res.success || (usingFallbackData && !isSecurityRejection(res.message))) {
        setUsers((prev) =>
          prev.map((u) =>
            u.id === resetTarget.id
              ? { ...u, tokenVersion: u.tokenVersion + 1 }
              : u
          )
        );
        setResetTarget(null);
        showToast(
          "success",
          res.success
            ? res.message
            : `Mot de passe réinitialisé et sessions révoquées pour ${resetTarget.email} (Mode Démo).`
        );
        if (res.success) router.refresh();
      } else {
        showToast("error", res.message);
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-600">
            <ShieldCheck className="w-3.5 h-3.5" />
            Administration Sécurité &amp; Traçabilité (ADMIN)
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            Comptes Personnel &amp; Journal d&apos;Audit
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Créez des accès employés, révoquez instantanément les sessions
            actives et consultez l&apos;historique des opérations sensibles.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreateOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs shadow-sm transition-colors shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>+ Nouveau Compte Personnel</span>
        </button>
      </div>

      {usingFallbackData && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          <strong>Mode Aperçu (Données Seed) :</strong> PostgreSQL hors ligne —
          les modifications d&apos;utilisateurs sont simulées localement.
        </div>
      )}

      {/* Onglets */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm w-fit">
        <button
          type="button"
          onClick={() => setActiveTab("USERS")}
          className={cn(
            "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all",
            activeTab === "USERS"
              ? "bg-slate-900 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          )}
        >
          <Users className="w-4 h-4" />
          <span>Comptes Personnel ({users.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("AUDIT")}
          className={cn(
            "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all",
            activeTab === "AUDIT"
              ? "bg-slate-900 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          )}
        >
          <History className="w-4 h-4" />
          <span>Journal d&apos;Audit ({auditLogs.length})</span>
        </button>
      </div>

      {/* Onglet 1 : Comptes Personnel */}
      {activeTab === "USERS" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-6">Collaborateur</th>
                  <th className="py-3.5 px-4">Rôle RBAC</th>
                  <th className="py-3.5 px-4">Statut &amp; Révocation</th>
                  <th className="py-3.5 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {users.map((u) => {
                  const isSelf = u.id === currentAdminId;
                  const badge = ROLE_BADGE[u.role];
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="py-4 px-6">
                        <p className="font-bold text-slate-900">
                          {u.firstName} {u.lastName}{" "}
                          {isSelf && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 ml-1">
                              Vous
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500">
                          {u.email} • {u.phone}
                        </p>
                      </td>

                      <td className="py-4 px-4">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              "px-2 py-0.5 rounded-full text-[10px] font-extrabold",
                              badge.cls
                            )}
                          >
                            {badge.label}
                          </span>
                          {!isSelf && (
                            <select
                              disabled={isPending}
                              value={u.role}
                              onChange={(e) =>
                                handleRoleChange(
                                  u,
                                  e.target.value as SerializedStaffUser["role"]
                                )
                              }
                              aria-label={`Changer le rôle de ${u.firstName} ${u.lastName}`}
                              className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white disabled:opacity-50"
                            >
                              <option value="ADMIN">ADMIN</option>
                              <option value="RECEPTIONIST">RECEPTIONIST</option>
                              <option value="STOCK_MANAGER">
                                STOCK_MANAGER
                              </option>
                            </select>
                          )}
                        </div>
                      </td>

                      <td className="py-4 px-4 text-xs">
                        {u.isActive ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Actif (v{u.tokenVersion})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-100 text-red-700 font-bold">
                            <Ban className="w-3.5 h-3.5" />
                            Désactivé (Révoqué)
                          </span>
                        )}
                      </td>

                      <td className="py-4 px-6 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => setResetTarget(u)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold disabled:opacity-40"
                          >
                            <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                            <span>Réinitialiser MDP</span>
                          </button>

                          {!isSelf && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleToggleActive(u)}
                              className={cn(
                                "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border disabled:opacity-40 transition-colors",
                                u.isActive
                                  ? "border-red-200 bg-red-50 hover:bg-red-100 text-red-700"
                                  : "border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
                              )}
                            >
                              {u.isActive ? "Désactiver" : "Réactiver"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Onglet 2 : Journal d'Audit */}
      {activeTab === "AUDIT" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
            <h2 className="text-sm font-bold text-slate-900">
              Journal des actions sensibles ({filteredLogs.length})
            </h2>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={auditQuery}
                onChange={(e) => setAuditQuery(e.target.value)}
                placeholder="Filtrer par action, acteur, référence..."
                className="pl-9 pr-4 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 w-full sm:w-72"
              />
            </div>
          </div>

          <div className="divide-y divide-slate-200">
            {filteredLogs.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Aucune entrée d&apos;audit trouvée.
              </div>
            ) : (
              filteredLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-slate-50/60"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-slate-900 text-amber-400 font-mono font-bold text-[10px]">
                        {log.action}
                      </span>
                      <span className="font-bold text-slate-900">
                        {log.actorName}
                      </span>
                      <span className="text-slate-400">({log.actorRole})</span>
                      <span className="text-slate-400 font-mono">
                        • {log.entityType}:{log.entityId.slice(0, 12)}
                      </span>
                    </div>
                    <p className="text-slate-700 font-medium">{log.summary}</p>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0 font-mono">
                    {new Date(log.createdAt).toLocaleString("fr-FR")}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Modale Création Compte Personnel */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-extrabold text-slate-900">
                Nouveau Compte Personnel
              </h3>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form action={handleCreateUser} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Prénom *
                  </label>
                  <input
                    type="text"
                    name="firstName"
                    required
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Nom *
                  </label>
                  <input
                    type="text"
                    name="lastName"
                    required
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Email professionnel *
                </label>
                <input
                  type="email"
                  name="email"
                  required
                  placeholder="nom@complexe-plaza.com"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Téléphone *
                </label>
                <input
                  type="text"
                  name="phone"
                  required
                  placeholder="+225 07..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Rôle RBAC *
                </label>
                <select
                  name="role"
                  defaultValue="RECEPTIONIST"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                >
                  <option value="RECEPTIONIST">RECEPTIONIST (Réception)</option>
                  <option value="STOCK_MANAGER">
                    STOCK_MANAGER (Gestionnaire Stock)
                  </option>
                  <option value="ADMIN">ADMIN (Direction)</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Mot de passe initial (min. 8 car.) *
                </label>
                <input
                  type="password"
                  name="password"
                  required
                  minLength={8}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-extrabold"
                >
                  {isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Créer le compte</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modale Réinitialisation Mot de passe */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-extrabold text-slate-900">
                Réinitialiser le mot de passe
              </h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Réinitialiser le mot de passe de{" "}
                <strong>{resetTarget.email}</strong> révoque immédiatement
                toutes ses sessions ouvertes.
              </span>
            </div>

            <form action={handleResetPassword} className="space-y-4 text-xs">
              <input type="hidden" name="userId" value={resetTarget.id} />
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Nouveau mot de passe (min. 8 caractères) *
                </label>
                <input
                  type="password"
                  name="newPassword"
                  required
                  minLength={8}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold"
                >
                  {isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Valider &amp; Révoquer</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
