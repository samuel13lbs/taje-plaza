"use client";

import { useEffect, useState, useTransition } from "react";
import {
  BedDouble,
  CheckCircle2,
  Sparkles,
  Wrench,
  DoorClosed,
  AlertTriangle,
  Users,
  CalendarOff,
  Loader2,
  X,
} from "lucide-react";
import { ResourceStatus } from "@prisma/client";
import { SerializedResource } from "@/lib/fallback-data";
import {
  staffCompleteCleaningAction,
  staffMoveRoomToCleaningAction,
  staffReportRoomIssueAction,
} from "@/app/staff/rooms/actions";
import { cn } from "@/lib/utils";

interface StaffRoomsClientProps {
  initialRooms: SerializedResource[];
  usingFallbackData?: boolean;
}

const STATUS_META: Record<
  ResourceStatus,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    cardBorder: string;
    icon: typeof CheckCircle2;
  }
> = {
  CLEANING: {
    label: "En attente de ménage (CLEANING)",
    shortLabel: "CLEANING",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
    cardBorder: "border-amber-300",
    icon: Sparkles,
  },
  AVAILABLE: {
    label: "Prête / Disponible (AVAILABLE)",
    shortLabel: "AVAILABLE",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
    cardBorder: "border-emerald-200",
    icon: CheckCircle2,
  },
  OCCUPIED: {
    label: "Occupée (OCCUPIED)",
    shortLabel: "OCCUPIED",
    badgeClass: "bg-blue-100 text-blue-900 border-blue-300",
    cardBorder: "border-blue-200",
    icon: DoorClosed,
  },
  MAINTENANCE: {
    label: "Maintenance technique (MAINTENANCE)",
    shortLabel: "MAINTENANCE",
    badgeClass: "bg-red-100 text-red-900 border-red-300",
    cardBorder: "border-red-300",
    icon: Wrench,
  },
};

const QUICK_ISSUE_PRESETS = [
  "Climatisation en panne",
  "Fuite d'eau / Plomberie",
  "Panne électrique / Éclairage",
  "Serrure ou porte défectueuse",
];

const STATUS_SORT_WEIGHT: Record<ResourceStatus, number> = {
  CLEANING: 0,
  MAINTENANCE: 1,
  OCCUPIED: 2,
  AVAILABLE: 3,
};

function isSecurityRejection(msg?: string): boolean {
  if (!msg) return false;
  return msg.startsWith("Accès refusé") || msg.startsWith("Session expirée");
}

export function StaffRoomsClient({
  initialRooms,
  usingFallbackData = false,
}: StaffRoomsClientProps) {
  const [rooms, setRooms] = useState<SerializedResource[]>(initialRooms);
  const [filter, setFilter] = useState<"ALL" | ResourceStatus>("ALL");
  const [issueRoomId, setIssueRoomId] = useState<string | null>(null);
  const [issueReason, setIssueReason] = useState<string>("");
  const [issueDays, setIssueDays] = useState<number>(2);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [pendingRoomId, setPendingRoomId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setRooms(initialRooms);
  }, [initialRooms]);

  const sortedRooms = [...rooms].sort(
    (a, b) => STATUS_SORT_WEIGHT[a.status] - STATUS_SORT_WEIGHT[b.status]
  );

  const visibleRooms =
    filter === "ALL"
      ? sortedRooms
      : sortedRooms.filter((r) => r.status === filter);

  const counts = {
    ALL: rooms.length,
    CLEANING: rooms.filter((r) => r.status === "CLEANING").length,
    AVAILABLE: rooms.filter((r) => r.status === "AVAILABLE").length,
    OCCUPIED: rooms.filter((r) => r.status === "OCCUPIED").length,
    MAINTENANCE: rooms.filter((r) => r.status === "MAINTENANCE").length,
  };

  function handleCompleteCleaning(room: SerializedResource) {
    setFeedback(null);
    setPendingRoomId(room.id);
    startTransition(async () => {
      const res = await staffCompleteCleaningAction(room.id);
      setPendingRoomId(null);

      if (
        res.success ||
        (usingFallbackData && !isSecurityRejection(res.message))
      ) {
        setRooms((prev) =>
          prev.map((r) =>
            r.id === room.id ? { ...r, status: "AVAILABLE" } : r
          )
        );
        setFeedback({
          type: "success",
          text: res.success
            ? res.message
            : `"${room.name}" passée en Disponible (AVAILABLE) — Ménage terminé !`,
        });
      } else {
        setFeedback({ type: "error", text: res.message });
      }
    });
  }

  function handleMoveToCleaning(room: SerializedResource) {
    setFeedback(null);
    setPendingRoomId(room.id);
    startTransition(async () => {
      const res = await staffMoveRoomToCleaningAction(room.id);
      setPendingRoomId(null);

      if (
        res.success ||
        (usingFallbackData && !isSecurityRejection(res.message))
      ) {
        setRooms((prev) =>
          prev.map((r) =>
            r.id === room.id
              ? {
                  ...r,
                  status: "CLEANING",
                  blocks: r.status === "MAINTENANCE" ? [] : r.blocks,
                }
              : r
          )
        );
        setFeedback({
          type: "success",
          text: res.success
            ? res.message
            : `"${room.name}" passée en statut Ménage (CLEANING).`,
        });
      } else {
        setFeedback({ type: "error", text: res.message });
      }
    });
  }

  function openIssuePanel(room: SerializedResource) {
    setIssueRoomId(room.id);
    setIssueReason("");
    setIssueDays(2);
    setFeedback(null);
  }

  function handleSubmitIssue(e: React.FormEvent, room: SerializedResource) {
    e.preventDefault();
    const cleanReason = issueReason.trim();
    if (!cleanReason) {
      setFeedback({
        type: "error",
        text: "Veuillez sélectionner ou saisir le motif du problème technique.",
      });
      return;
    }

    setFeedback(null);
    setPendingRoomId(room.id);

    const fd = new FormData();
    fd.set("resourceId", room.id);
    fd.set("reason", cleanReason);
    fd.set("durationDays", String(issueDays));

    startTransition(async () => {
      const res = await staffReportRoomIssueAction(fd);
      setPendingRoomId(null);

      if (
        res.success ||
        (usingFallbackData && !isSecurityRejection(res.message))
      ) {
        const now = new Date();
        const end = new Date(
          now.getTime() + issueDays * 24 * 60 * 60 * 1000
        );
        const newBlock = res.createdBlock || {
          id: `block-staff-${Date.now()}`,
          resourceId: room.id,
          startDate: now.toISOString(),
          endDate: end.toISOString(),
          reason: cleanReason,
        };

        setRooms((prev) =>
          prev.map((r) =>
            r.id === room.id
              ? {
                  ...r,
                  status: "MAINTENANCE",
                  blocks: [newBlock, ...r.blocks],
                }
              : r
          )
        );
        setIssueRoomId(null);
        setIssueReason("");
        setFeedback({
          type: "success",
          text: res.success
            ? res.message
            : `Problème signalé sur "${room.name}" : statut passé à MAINTENANCE et ResourceBlock créé (${issueDays} j.).`,
        });
      } else {
        setFeedback({ type: "error", text: res.message });
      }
    });
  }

  return (
    <div className="space-y-4">
      <div>
        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600">
          Outil Terrain #2
        </span>
        <h1 className="text-xl font-extrabold text-slate-900 mt-0.5">
          Gestion Ménage &amp; Chambres
        </h1>
        <p className="text-xs text-slate-600 mt-0.5">
          Validez les chambres prêtes en 1 clic ou bloquez immédiatement une
          suite en cas d&apos;incident technique.
        </p>
      </div>

      {usingFallbackData && (
        <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          <strong>Mode Démo :</strong> PostgreSQL non connecté — les transitions
          et créations de <code className="font-mono">ResourceBlock</code>{" "}
          s&apos;affichent en direct.
        </div>
      )}

      {/* Filtres rapides par statut */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        {(
          [
            { key: "ALL", label: `Toutes (${counts.ALL})` },
            { key: "CLEANING", label: `Ménage (${counts.CLEANING})` },
            { key: "AVAILABLE", label: `Dispo (${counts.AVAILABLE})` },
            { key: "OCCUPIED", label: `Occupées (${counts.OCCUPIED})` },
            { key: "MAINTENANCE", label: `Maint. (${counts.MAINTENANCE})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={cn(
              "px-3.5 py-2.5 rounded-2xl text-xs font-extrabold whitespace-nowrap border transition-all active:scale-95 shrink-0",
              filter === tab.key
                ? "bg-slate-900 text-amber-400 border-slate-900 shadow-sm"
                : "bg-white text-slate-700 border-slate-200"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Notification retour */}
      {feedback && (
        <div
          className={cn(
            "p-3.5 rounded-2xl border text-xs font-semibold flex items-start gap-2",
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          )}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Cartes des chambres */}
      {visibleRooms.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-xs text-slate-500">
          Aucune chambre dans cette catégorie.
        </div>
      ) : (
        <div className="space-y-3.5">
          {visibleRooms.map((room) => {
            const meta = STATUS_META[room.status];
            const StatusIcon = meta.icon;
            const isRoomPending = isPending && pendingRoomId === room.id;
            const isReportingThisRoom = issueRoomId === room.id;

            return (
              <div
                key={room.id}
                className={cn(
                  "bg-white rounded-3xl border-2 p-4 shadow-sm space-y-3.5",
                  meta.cardBorder
                )}
              >
                {/* En-tête Chambre + Badge Statut */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
                      <BedDouble className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base font-extrabold text-slate-900 leading-snug">
                        {room.name}
                      </h2>
                      <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                        <Users className="w-3.5 h-3.5" />
                        <span>Capacité {room.capacity} pers.</span>
                      </p>
                    </div>
                  </div>

                  <span
                    className={cn(
                      "inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[11px] font-extrabold shrink-0",
                      meta.badgeClass
                    )}
                  >
                    <StatusIcon className="w-3.5 h-3.5" />
                    <span>{meta.shortLabel}</span>
                  </span>
                </div>

                {/* Description compacte du statut */}
                <div className="px-3 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700">
                  Statut actuel : <span className="text-slate-900">{meta.label}</span>
                </div>

                {/* Blocages ResourceBlock actifs */}
                {room.blocks.length > 0 && (
                  <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-1">
                    <p className="font-extrabold flex items-center gap-1.5">
                      <CalendarOff className="w-4 h-4 text-red-600 shrink-0" />
                      <span>Blocage maintenance actif :</span>
                    </p>
                    {room.blocks.map((blk) => (
                      <p key={blk.id} className="text-[11px] text-red-800">
                        • <strong>{blk.reason}</strong> (jusqu&apos;au{" "}
                        {new Date(blk.endDate).toLocaleDateString("fr-FR")})
                      </p>
                    ))}
                  </div>
                )}

                {/* Gros boutons tactiles selon le statut */}
                {!isReportingThisRoom && (
                  <div className="space-y-2.5 pt-1">
                    {room.status === "CLEANING" && (
                      <button
                        type="button"
                        disabled={isRoomPending}
                        onClick={() => handleCompleteCleaning(room)}
                        className="w-full min-h-[56px] px-4 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-50 text-white font-extrabold text-sm shadow-sm flex items-center justify-center gap-2 transition-all"
                      >
                        {isRoomPending ? (
                          <Loader2 className="w-5 h-5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-5 h-5" />
                        )}
                        <span>Ménage terminé → Passer Disponible</span>
                      </button>
                    )}

                    {room.status === "MAINTENANCE" && (
                      <button
                        type="button"
                        disabled={isRoomPending}
                        onClick={() => handleMoveToCleaning(room)}
                        className="w-full min-h-[54px] px-4 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] disabled:opacity-50 text-slate-950 font-extrabold text-sm shadow-sm flex items-center justify-center gap-2 transition-all"
                      >
                        {isRoomPending ? (
                          <Loader2 className="w-5 h-5 animate-spin" />
                        ) : (
                          <Sparkles className="w-5 h-5" />
                        )}
                        <span>Réparation terminée → Passer en Ménage</span>
                      </button>
                    )}

                    {(room.status === "OCCUPIED" ||
                      room.status === "AVAILABLE") && (
                      <button
                        type="button"
                        disabled={isRoomPending}
                        onClick={() => handleMoveToCleaning(room)}
                        className="w-full min-h-[50px] px-4 py-3 rounded-2xl bg-amber-50 hover:bg-amber-100 active:scale-[0.98] disabled:opacity-50 border border-amber-300 text-amber-950 font-extrabold text-sm flex items-center justify-center gap-2 transition-all"
                      >
                        {isRoomPending ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Sparkles className="w-4 h-4 text-amber-700" />
                        )}
                        <span>Passer en Ménage (CLEANING)</span>
                      </button>
                    )}

                    {room.status !== "MAINTENANCE" && (
                      <button
                        type="button"
                        disabled={isRoomPending}
                        onClick={() => openIssuePanel(room)}
                        className="w-full min-h-[50px] px-4 py-3 rounded-2xl bg-red-50 hover:bg-red-100 active:scale-[0.98] disabled:opacity-50 border border-red-200 text-red-800 font-extrabold text-sm flex items-center justify-center gap-2 transition-all"
                      >
                        <Wrench className="w-4 h-4 text-red-600" />
                        <span>Signaler un problème technique</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Formulaire tactile rapide de signalement technique -> MAINTENANCE + ResourceBlock */}
                {isReportingThisRoom && (
                  <form
                    onSubmit={(e) => handleSubmitIssue(e, room)}
                    className="p-3.5 rounded-2xl bg-red-50/70 border-2 border-red-200 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-red-900 flex items-center gap-1.5">
                        <Wrench className="w-4 h-4 text-red-600" />
                        Signalement Technique (Maintenance)
                      </span>
                      <button
                        type="button"
                        onClick={() => setIssueRoomId(null)}
                        className="p-1.5 rounded-xl bg-white text-slate-600 border border-slate-200"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Raccourcis tactiles 1 clic */}
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_ISSUE_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setIssueReason(preset)}
                          className={cn(
                            "px-3 py-2 rounded-xl text-xs font-bold border transition-colors",
                            issueReason === preset
                              ? "bg-red-600 text-white border-red-600"
                              : "bg-white text-slate-700 border-slate-200"
                          )}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>

                    <input
                      type="text"
                      required
                      value={issueReason}
                      onChange={(e) => setIssueReason(e.target.value)}
                      placeholder="Décrivez le problème constaté..."
                      className="w-full px-3.5 py-3 rounded-2xl border border-red-200 bg-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-red-500"
                    />

                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-red-900 block">
                        Durée estimée du blocage (ResourceBlock)
                      </span>
                      <div className="grid grid-cols-4 gap-1.5">
                        {[1, 2, 3, 7].map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setIssueDays(d)}
                            className={cn(
                              "py-2.5 rounded-xl text-xs font-extrabold border transition-colors",
                              issueDays === d
                                ? "bg-slate-900 text-amber-400 border-slate-900"
                                : "bg-white text-slate-700 border-slate-200"
                            )}
                          >
                            {d} {d > 1 ? "jours" : "jour"}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isRoomPending}
                      className="w-full min-h-[52px] px-4 py-3 rounded-2xl bg-red-600 hover:bg-red-700 active:scale-[0.98] disabled:opacity-50 text-white font-extrabold text-sm shadow-sm flex items-center justify-center gap-2"
                    >
                      {isRoomPending ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : (
                        <AlertTriangle className="w-5 h-5" />
                      )}
                      <span>Confirmer Maintenance &amp; Bloquer</span>
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
