"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  BedDouble,
  Users,
  CheckCircle2,
  Sparkles,
  Wrench,
  DoorClosed,
  Plus,
  CalendarOff,
  X,
  AlertTriangle,
  Pencil,
  Trash2,
  Lock,
  ImagePlus,
  Images,
  ArrowLeft,
  ArrowRight,
  Upload,
} from "lucide-react";
import { ResourceStatus } from "@prisma/client";
import { SerializedResource } from "@/lib/fallback-data";
import {
  updateResourceStatus,
  createResource,
  createResourceBlock,
  updateResourcePricingAction,
  updateResourceImagesAction,
  deleteResourceAction,
} from "@/app/admin/resources/actions";
import { getRoleCapabilities, StaffRole } from "@/lib/rbac";
import { useAdminToast } from "@/components/admin/AdminToastContext";
import { cn, formatCurrency } from "@/lib/utils";

interface ResourcesManagerProps {
  initialResources: SerializedResource[];
  usingFallbackData?: boolean;
  userRole?: StaffRole;
}

const STATUS_CONFIG: Record<
  ResourceStatus,
  {
    label: string;
    badgeClass: string;
    dotClass: string;
    icon: typeof CheckCircle2;
  }
> = {
  AVAILABLE: {
    label: "Disponible",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
    dotClass: "bg-emerald-500",
    icon: CheckCircle2,
  },
  OCCUPIED: {
    label: "Occupée",
    badgeClass: "bg-blue-100 text-blue-800 border-blue-200",
    dotClass: "bg-blue-600",
    icon: DoorClosed,
  },
  CLEANING: {
    label: "En nettoyage",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-200",
    dotClass: "bg-amber-500",
    icon: Sparkles,
  },
  MAINTENANCE: {
    label: "En maintenance",
    badgeClass: "bg-red-100 text-red-800 border-red-200",
    dotClass: "bg-red-600",
    icon: Wrench,
  },
};

const ALL_STATUSES: ResourceStatus[] = [
  "AVAILABLE",
  "OCCUPIED",
  "CLEANING",
  "MAINTENANCE",
];

export function ResourcesManager({
  initialResources,
  usingFallbackData = false,
  userRole = "ADMIN",
}: ResourcesManagerProps) {
  const router = useRouter();
  const caps = getRoleCapabilities(userRole);
  const [resources, setResources] =
    useState<SerializedResource[]>(initialResources);
  useEffect(() => {
    setResources(initialResources);
  }, [initialResources]);

  const [typeFilter, setTypeFilter] = useState<"ALL" | "VENUE" | "ROOM">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | ResourceStatus>(
    "ALL"
  );

  // Modales
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<SerializedResource | null>(null);
  const [blockTarget, setBlockTarget] = useState<SerializedResource | null>(
    null
  );
  const [galleryTarget, setGalleryTarget] =
    useState<SerializedResource | null>(null);
  const [galleryImages, setGalleryImages] = useState<string[]>([]);
  const [manualImageUrl, setManualImageUrl] = useState<string>("");
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  const { showToast } = useAdminToast();
  const [feedback, setFeedbackState] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  function setFeedback(
    next: { type: "success" | "error"; text: string } | null
  ) {
    setFeedbackState(next);
    if (next) {
      showToast(next.type, next.text);
    }
  }

  const [isPending, startTransition] = useTransition();

  function openGalleryModal(resource: SerializedResource) {
    setGalleryTarget(resource);
    setGalleryImages(resource.images ?? []);
    setManualImageUrl("");
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setIsUploadingImage(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      const res = await fetch("/api/admin/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.url) {
        showToast("error", data.message || "Échec de l'upload de l'image.");
        return;
      }
      setGalleryImages((prev) =>
        prev.includes(data.url) ? prev : [...prev, data.url]
      );
      showToast("success", "Image téléversée avec succès.");
    } catch {
      showToast("error", "Erreur réseau lors du téléversement de l'image.");
    } finally {
      setIsUploadingImage(false);
    }
  }

  function handleAddManualUrl() {
    const clean = manualImageUrl.trim();
    if (!clean) return;
    if (
      !clean.startsWith("https://") &&
      !clean.startsWith("http://") &&
      !clean.startsWith("/uploads/")
    ) {
      showToast(
        "error",
        "L'URL doit commencer par https://, http:// ou /uploads/."
      );
      return;
    }
    setGalleryImages((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
    setManualImageUrl("");
  }

  function moveGalleryImage(index: number, delta: -1 | 1) {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= galleryImages.length) return;
    setGalleryImages((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[targetIdx];
      copy[targetIdx] = temp;
      return copy;
    });
  }

  function handleSaveGallery() {
    if (!galleryTarget) return;
    const targetId = galleryTarget.id;
    const targetName = galleryTarget.name;
    const nextImages = [...galleryImages];
    const fd = new FormData();
    fd.set("resourceId", targetId);
    fd.set("imagesJson", JSON.stringify(nextImages));
    setFeedback(null);

    startTransition(async () => {
      const result = await updateResourceImagesAction(fd);
      if (result.success) {
        setResources((prev) =>
          prev.map((r) => (r.id === targetId ? { ...r, images: nextImages } : r))
        );
        setFeedback({ type: "success", text: result.message });
        setGalleryTarget(null);
        router.refresh();
        return;
      }
      if (
        usingFallbackData &&
        !result.message.startsWith("Accès refusé") &&
        !result.message.startsWith("Session expirée")
      ) {
        setResources((prev) =>
          prev.map((r) => (r.id === targetId ? { ...r, images: nextImages } : r))
        );
        setFeedback({
          type: "success",
          text: `Galerie de "${targetName}" mise à jour (${nextImages.length} photo(s) - Mode Démo).`,
        });
        setGalleryTarget(null);
        return;
      }
      setFeedback({ type: "error", text: result.message });
    });
  }

  const venuesCount = resources.filter((r) => r.type === "VENUE").length;
  const roomsCount = resources.filter((r) => r.type === "ROOM").length;

  const filteredResources = resources
    .filter((r) => (typeFilter === "ALL" ? true : r.type === typeFilter))
    .filter((r) => (statusFilter === "ALL" ? true : r.status === statusFilter));

  function handleStatusChange(resourceId: string, newStatus: ResourceStatus) {
    setFeedback(null);
    startTransition(async () => {
      const result = await updateResourceStatus(resourceId, newStatus);
      if (result.success) {
        setFeedback({ type: "success", text: result.message });
      } else {
        setFeedback({ type: "error", text: result.message });
      }
    });
  }

  function handleCreateResource(formData: FormData) {
    setFeedback(null);
    startTransition(async () => {
      const result = await createResource(formData);
      if (result.success) {
        setFeedback({ type: "success", text: result.message });
        setIsAddModalOpen(false);
      } else {
        setFeedback({ type: "error", text: result.message });
      }
    });
  }

  function handleCreateBlock(formData: FormData) {
    setFeedback(null);
    startTransition(async () => {
      const result = await createResourceBlock(formData);
      if (result.success) {
        setFeedback({ type: "success", text: result.message });
        setBlockTarget(null);
      } else {
        setFeedback({ type: "error", text: result.message });
      }
    });
  }

  function handleUpdatePricing(formData: FormData) {
    setFeedback(null);
    startTransition(async () => {
      const result = await updateResourcePricingAction(formData);
      if (result.success) {
        setFeedback({ type: "success", text: result.message });
        setEditTarget(null);
      } else {
        setFeedback({ type: "error", text: result.message });
      }
    });
  }

  function handleDeleteResource(resourceId: string) {
    setFeedback(null);
    startTransition(async () => {
      const result = await deleteResourceAction(resourceId);
      if (result.success) {
        setFeedback({ type: "success", text: result.message });
      } else {
        setFeedback({ type: "error", text: result.message });
      }
    });
  }

  return (
    <div className="space-y-6">
      {usingFallbackData && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          <span className="font-semibold">Mode Aperçu (Données Seed) :</span>{" "}
          Connectez PostgreSQL et lancez{" "}
          <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono">
            npx prisma db push &amp;&amp; npm run db:seed
          </code>{" "}
          pour persister les changements de statut.
        </div>
      )}

      {/* Compteurs synthétiques par statut */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {ALL_STATUSES.map((status) => {
          const cfg = STATUS_CONFIG[status];
          const Icon = cfg.icon;
          const count = resources.filter((r) => r.status === status).length;

          return (
            <button
              key={status}
              type="button"
              onClick={() =>
                setStatusFilter((prev) => (prev === status ? "ALL" : status))
              }
              className={cn(
                "p-4 rounded-2xl border text-left transition-all flex items-center justify-between bg-white",
                statusFilter === status
                  ? "ring-2 ring-slate-900 border-slate-900"
                  : "border-slate-200 hover:border-slate-300"
              )}
            >
              <div>
                <p className="text-xs font-medium text-slate-500">
                  {cfg.label}
                </p>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {count}
                </p>
              </div>
              <div
                className={cn(
                  "w-10 h-10 rounded-xl border flex items-center justify-center",
                  cfg.badgeClass
                )}
              >
                <Icon className="w-5 h-5" />
              </div>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={cn(
            "p-4 rounded-xl border flex items-center justify-between text-sm",
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          )}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
            )}
            <span className="font-medium">{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-slate-600"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Barre de filtres + Ajout */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTypeFilter("ALL")}
            className={cn(
              "px-4 py-2 rounded-xl text-sm font-semibold transition-all",
              typeFilter === "ALL"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
            )}
          >
            Tous ({initialResources.length})
          </button>
          <button
            type="button"
            onClick={() => setTypeFilter("VENUE")}
            className={cn(
              "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all",
              typeFilter === "VENUE"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
            )}
          >
            <Building2 className="w-4 h-4" />
            <span>Salle des Fêtes ({venuesCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setTypeFilter("ROOM")}
            className={cn(
              "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all",
              typeFilter === "ROOM"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
            )}
          >
            <BedDouble className="w-4 h-4" />
            <span>Chambres &amp; Suites ({roomsCount})</span>
          </button>
        </div>

        {caps.canManagePricing ? (
          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm transition-colors shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Nouvelle Salle / Chambre</span>
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 text-xs font-semibold">
            <Lock className="w-3.5 h-3.5 text-amber-600" />
            <span>Tarifs de base verrouillés (Réservé ADMIN)</span>
          </span>
        )}
      </div>

      {/* Grille des Cartes de Ressources */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {filteredResources.map((resource) => {
          const statusCfg = STATUS_CONFIG[resource.status];
          const StatusIcon = statusCfg.icon;

          return (
            <div
              key={resource.id}
              className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col justify-between"
            >
              <div>
                {/* Bandeau visuel supérieur */}
                <div className="h-48 bg-slate-900 relative overflow-hidden">
                  {resource.images[0] && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={resource.images[0]}
                      alt={resource.name}
                      className="w-full h-full object-cover opacity-85"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />

                  <div className="absolute top-4 left-4 flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-900/90 text-white backdrop-blur-sm">
                      {resource.type === "VENUE" ? (
                        <>
                          <Building2 className="w-3.5 h-3.5 text-amber-400" />
                          Salle Événementielle
                        </>
                      ) : (
                        <>
                          <BedDouble className="w-3.5 h-3.5 text-amber-400" />
                          Suite (Chambre, Salon &amp; Douche)
                        </>
                      )}
                    </span>
                  </div>

                  {/* Badge Statut Actuel */}
                  <div className="absolute top-4 right-4">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border shadow-sm",
                        statusCfg.badgeClass
                      )}
                    >
                      <StatusIcon className="w-3.5 h-3.5" />
                      {statusCfg.label}
                    </span>
                  </div>

                  <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between text-white">
                    <div>
                      <h3 className="text-lg font-bold leading-snug">
                        {resource.name}
                      </h3>
                      <p className="text-xs text-slate-200 flex items-center gap-1.5 mt-0.5">
                        <Users className="w-3.5 h-3.5 text-amber-400" />
                        Capacité max : {resource.capacity}{" "}
                        {resource.type === "VENUE" ? "convives" : "personnes"}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-[11px] uppercase tracking-wider text-slate-300 block">
                        Tarif de base
                      </span>
                      <span className="text-base font-bold text-amber-400">
                        {formatCurrency(resource.basePrice)}
                        <span className="text-xs font-normal text-slate-300">
                          {resource.type === "VENUE" ? " / événement" : " / nuit"}
                        </span>
                      </span>
                      {resource.weekendPrice !== null && (
                        <span className="block text-[11px] font-semibold text-amber-200 mt-0.5">
                          Week-end (Ven–Dim) :{" "}
                          {formatCurrency(resource.weekendPrice)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Description */}
                <div className="p-6 space-y-4">
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {resource.description}
                  </p>

                  {/* Blocages de maintenance programmés */}
                  {resource.blocks.length > 0 && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 space-y-1.5">
                      <p className="text-xs font-bold text-red-900 flex items-center gap-1.5">
                        <CalendarOff className="w-3.5 h-3.5" />
                        Indisponibilités &amp; Maintenances programmées :
                      </p>
                      {resource.blocks.map((block) => (
                        <p key={block.id} className="text-xs text-red-700">
                          • Du{" "}
                          {new Date(block.startDate).toLocaleDateString("fr-FR")}{" "}
                          au{" "}
                          {new Date(block.endDate).toLocaleDateString("fr-FR")} :{" "}
                          <span className="font-medium">{block.reason}</span>
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Sélecteur rapide des 4 Statuts + Bouton Maintenance + Actions ADMIN */}
              <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Changer le statut opérationnel :
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    {caps.canManagePricing && (
                      <button
                        type="button"
                        onClick={() => openGalleryModal(resource)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 hover:text-amber-700"
                      >
                        <Images className="w-3.5 h-3.5 text-amber-600" />
                        <span>Photos ({resource.images?.length || 0})</span>
                      </button>
                    )}
                    {caps.canManagePricing && (
                      <button
                        type="button"
                        onClick={() => setEditTarget(resource)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 hover:text-amber-800"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Modifier tarif</span>
                      </button>
                    )}
                    {caps.canDeleteRecords && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleDeleteResource(resource.id)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-red-600 hover:text-red-700 disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Supprimer</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setBlockTarget(resource)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
                    >
                      <CalendarOff className="w-3.5 h-3.5 text-red-600" />
                      <span>Bloquer des dates</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {ALL_STATUSES.map((statusOption) => {
                    const optCfg = STATUS_CONFIG[statusOption];
                    const isCurrent = resource.status === statusOption;

                    return (
                      <button
                        key={statusOption}
                        type="button"
                        disabled={isPending || isCurrent}
                        onClick={() =>
                          handleStatusChange(resource.id, statusOption)
                        }
                        className={cn(
                          "px-2.5 py-2 rounded-xl text-xs font-semibold border transition-all flex items-center justify-center gap-1.5",
                          isCurrent
                            ? cn(optCfg.badgeClass, "ring-2 ring-slate-900/15")
                            : "bg-white border-slate-200 text-slate-600 hover:bg-slate-100"
                        )}
                      >
                        <span
                          className={cn(
                            "w-2 h-2 rounded-full shrink-0",
                            optCfg.dotClass
                          )}
                        />
                        <span className="truncate">{optCfg.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ===================================================================== */}
      {/* MODALE 1 : AJOUTER UNE NOUVELLE SALLE OU CHAMBRE */}
      {/* ===================================================================== */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Ajouter une Salle ou une Chambre
                </h3>
                <p className="text-xs text-slate-500">
                  Enregistre un nouvel espace réservable dans le complexe PLAZA.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form action={handleCreateResource} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    Type d&apos;espace
                  </label>
                  <select
                    name="type"
                    defaultValue="ROOM"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-medium"
                  >
                    <option value="ROOM">
                      Chambre / Suite (Chambre, Salon, Douche)
                    </option>
                    <option value="VENUE">
                      Salle Événementielle / Mariage
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    Statut initial
                  </label>
                  <select
                    name="status"
                    defaultValue="AVAILABLE"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-medium"
                  >
                    <option value="AVAILABLE">Disponible</option>
                    <option value="OCCUPIED">Occupée</option>
                    <option value="CLEANING">En nettoyage</option>
                    <option value="MAINTENANCE">En maintenance</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                  Nom de la salle ou de la suite
                </label>
                <input
                  type="text"
                  name="name"
                  required
                  placeholder="Ex: Suite Exécutive 103 - Rubis"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                  Description &amp; Équipements inclus
                </label>
                <textarea
                  name="description"
                  rows={3}
                  required
                  placeholder="Chambre climatisée avec salon privé, coin repas et salle de douche avec eau chaude..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    Capacité max (pers.)
                  </label>
                  <input
                    type="number"
                    name="capacity"
                    required
                    min={1}
                    defaultValue={2}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    Tarif Semaine (FCFA)
                  </label>
                  <input
                    type="number"
                    name="basePrice"
                    required
                    min={0}
                    step="1000"
                    defaultValue={65000}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    Tarif Week-end Ven–Dim
                  </label>
                  <input
                    type="number"
                    name="weekendPrice"
                    min={0}
                    step="1000"
                    placeholder="Optionnel (FCFA)"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                  URL Photo (Optionnel)
                </label>
                <input
                  type="url"
                  name="imageUrl"
                  placeholder="https://images.unsplash.com/..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-semibold text-sm transition-colors"
                >
                  {isPending ? "Création..." : "Enregistrer la ressource"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALE 2 : PROGRAMMER UN BLOCAGE DE MAINTENANCE (RESOURCEBLOCK) */}
      {/* ===================================================================== */}
      {blockTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-red-50">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-red-700">
                  Protection Anti-Surbooking (ResourceBlock)
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  {blockTarget.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBlockTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form action={handleCreateBlock} className="p-6 space-y-4">
              <input type="hidden" name="resourceId" value={blockTarget.id} />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    Date de début
                  </label>
                  <input
                    type="date"
                    name="startDate"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    Date de fin
                  </label>
                  <input
                    type="date"
                    name="endDate"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                  Motif du blocage / travaux
                </label>
                <input
                  type="text"
                  name="reason"
                  required
                  placeholder="Ex: Révision climatisation centrale & lustres"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setBlockTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-semibold text-sm transition-colors"
                >
                  {isPending ? "Vérification..." : "Bloquer la période"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALE 3 : MODIFIER TARIF DE BASE & FICHE (ADMIN UNIQUEMENT) */}
      {/* ===================================================================== */}
      {editTarget && caps.canManagePricing && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-amber-50">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                  Prérogative ADMIN • Modification Tarif de Base
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  {editTarget.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form action={handleUpdatePricing} className="p-6 space-y-4">
              <input type="hidden" name="resourceId" value={editTarget.id} />

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                  Nom de l&apos;espace
                </label>
                <input
                  type="text"
                  name="name"
                  required
                  defaultValue={editTarget.name}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                  Description
                </label>
                <textarea
                  name="description"
                  rows={3}
                  required
                  defaultValue={editTarget.description}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    Capacité max
                  </label>
                  <input
                    type="number"
                    name="capacity"
                    required
                    min={1}
                    defaultValue={editTarget.capacity}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    Tarif Semaine (FCFA)
                  </label>
                  <input
                    type="number"
                    name="basePrice"
                    required
                    min={0}
                    step="500"
                    defaultValue={editTarget.basePrice}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold text-amber-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    Tarif Week-end (Ven–Dim)
                  </label>
                  <input
                    type="number"
                    name="weekendPrice"
                    min={0}
                    step="500"
                    defaultValue={editTarget.weekendPrice ?? ""}
                    placeholder="Optionnel"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold text-slate-900"
                  />
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold text-sm transition-colors"
                >
                  {isPending
                    ? "Enregistrement..."
                    : "Mettre à jour le tarif"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALE 4 : GALERIE PHOTOS MULTI-IMAGES (ADMIN) */}
      {/* ===================================================================== */}
      {galleryTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full border border-slate-200 shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                  Médias &amp; Vitrine • ADMIN
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  Galerie Photos : {galleryTarget.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setGalleryTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto">
              {/* Upload fichier local + ajout URL */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-amber-300 bg-amber-50/50 hover:bg-amber-50 cursor-pointer text-center transition-colors">
                  <Upload className="w-5 h-5 text-amber-700" />
                  <span className="text-xs font-bold text-slate-900">
                    {isUploadingImage
                      ? "Téléversement en cours..."
                      : "Téléverser une image (JPEG, PNG, WebP ≤ 5 Mo)"}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    disabled={isUploadingImage || galleryImages.length >= 12}
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>

                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                  <label className="block text-[11px] font-bold uppercase text-slate-600">
                    Ou coller une URL externe
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={manualImageUrl}
                      onChange={(e) => setManualImageUrl(e.target.value)}
                      placeholder="https://images.unsplash.com/..."
                      className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                    <button
                      type="button"
                      disabled={galleryImages.length >= 12}
                      onClick={handleAddManualUrl}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                    >
                      <ImagePlus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {galleryImages.length === 0 ? (
                <div className="p-6 rounded-2xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
                  Aucune photo enregistrée pour cette ressource. Ajoutez au moins
                  une image de couverture.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {galleryImages.map((url, idx) => (
                    <div
                      key={`${url}-${idx}`}
                      className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50 flex flex-col"
                    >
                      <div className="relative h-28 bg-slate-200">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={url}
                          alt={`Aperçu ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        {idx === 0 && (
                          <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-extrabold">
                            Couverture
                          </span>
                        )}
                      </div>
                      <div className="p-2 flex items-center justify-between gap-1 bg-white">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveGalleryImage(idx, -1)}
                            className="p-1 rounded-md border border-slate-200 hover:bg-slate-100 disabled:opacity-30"
                            title="Déplacer à gauche"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === galleryImages.length - 1}
                            onClick={() => moveGalleryImage(idx, 1)}
                            className="p-1 rounded-md border border-slate-200 hover:bg-slate-100 disabled:opacity-30"
                            title="Déplacer à droite"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setGalleryImages((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="p-1 rounded-md text-red-600 hover:bg-red-50"
                          title="Retirer de la galerie"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                {galleryImages.length} / 12 photo(s)
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setGalleryTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium hover:bg-white"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={isPending || isUploadingImage}
                  onClick={handleSaveGallery}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-bold text-sm"
                >
                  {isPending ? "Enregistrement..." : "Enregistrer la galerie"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
