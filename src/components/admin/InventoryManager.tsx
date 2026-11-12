"use client";

import { useState, useTransition } from "react";
import {
  UtensilsCrossed,
  Wine,
  Plus,
  PackagePlus,
  AlertTriangle,
  Search,
  History,
  ArrowUpRight,
  ArrowDownRight,
  CheckCircle2,
  X,
  MinusCircle,
  Pencil,
  Trash2,
  Lock,
} from "lucide-react";
import { SerializedInventoryItem } from "@/lib/fallback-data";
import {
  createInventoryItem,
  restockInventoryItem,
  recordStockOut,
  updateInventoryPricingAction,
  deleteInventoryItemAction,
} from "@/app/admin/inventory/actions";
import { getRoleCapabilities, StaffRole } from "@/lib/rbac";
import { useAdminToast } from "@/components/admin/AdminToastContext";
import { cn, formatCurrency } from "@/lib/utils";

interface InventoryManagerProps {
  initialItems: SerializedInventoryItem[];
  usingFallbackData?: boolean;
  userRole?: StaffRole;
}

export function InventoryManager({
  initialItems,
  usingFallbackData = false,
  userRole = "STOCK_MANAGER",
}: InventoryManagerProps) {
  const caps = getRoleCapabilities(userRole);
  const [activeTab, setActiveTab] = useState<"EQUIPMENT" | "CONSUMABLE">(
    "EQUIPMENT"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [onlyLowStock, setOnlyLowStock] = useState(false);

  // États des modales
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newCategory, setNewCategory] = useState<"EQUIPMENT" | "CONSUMABLE">(
    "EQUIPMENT"
  );
  const [restockTarget, setRestockTarget] =
    useState<SerializedInventoryItem | null>(null);
  const [stockOutTarget, setStockOutTarget] =
    useState<SerializedInventoryItem | null>(null);
  const [historyTarget, setHistoryTarget] =
    useState<SerializedInventoryItem | null>(null);
  const [pricingTarget, setPricingTarget] =
    useState<SerializedInventoryItem | null>(null);

  // Notifications de retour d'action (+ Toasts globaux)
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

  const equipmentItems = initialItems.filter((i) => i.category === "EQUIPMENT");
  const consumableItems = initialItems.filter(
    (i) => i.category === "CONSUMABLE"
  );

  const lowStockEquipmentCount = equipmentItems.filter(
    (i) => i.availableQty <= i.minStockAlert
  ).length;
  const lowStockConsumableCount = consumableItems.filter(
    (i) => i.availableQty <= i.minStockAlert
  ).length;
  const totalLowStockCount = lowStockEquipmentCount + lowStockConsumableCount;

  const filteredItems = initialItems
    .filter((item) => item.category === activeTab)
    .filter((item) =>
      item.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
    )
    .filter((item) =>
      onlyLowStock ? item.availableQty <= item.minStockAlert : true
    );

  function handleOpenAddModal() {
    setNewCategory(activeTab);
    setIsAddModalOpen(true);
  }

  function handleCreateItem(formData: FormData) {
    setFeedback(null);
    startTransition(async () => {
      const result = await createInventoryItem(formData);
      if (result.success) {
        setFeedback({ type: "success", text: result.message });
        setIsAddModalOpen(false);
      } else {
        setFeedback({ type: "error", text: result.message });
      }
    });
  }

  function handleRestock(formData: FormData) {
    setFeedback(null);
    startTransition(async () => {
      const result = await restockInventoryItem(formData);
      if (result.success) {
        setFeedback({ type: "success", text: result.message });
        setRestockTarget(null);
      } else {
        setFeedback({ type: "error", text: result.message });
      }
    });
  }

  function handleStockOut(formData: FormData) {
    setFeedback(null);
    startTransition(async () => {
      const result = await recordStockOut(formData);
      if (result.success) {
        setFeedback({ type: "success", text: result.message });
        setStockOutTarget(null);
      } else {
        setFeedback({ type: "error", text: result.message });
      }
    });
  }

  function handleUpdatePricing(formData: FormData) {
    setFeedback(null);
    startTransition(async () => {
      const result = await updateInventoryPricingAction(formData);
      if (result.success) {
        setFeedback({ type: "success", text: result.message });
        setPricingTarget(null);
      } else {
        setFeedback({ type: "error", text: result.message });
      }
    });
  }

  function handleDeleteItem(item: SerializedInventoryItem) {
    if (
      !window.confirm(
        `Confirmer la suppression définitive de "${item.name}" ?`
      )
    ) {
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const result = await deleteInventoryItemAction(item.id);
      if (result.success) {
        setFeedback({ type: "success", text: result.message });
      } else {
        setFeedback({ type: "error", text: result.message });
      }
    });
  }

  return (
    <div className="space-y-6">
      {/* Bannière d'avertissement si base de données non connectée */}
      {usingFallbackData && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center justify-between">
          <div>
            <span className="font-semibold">Mode Aperçu (Données Seed) :</span>{" "}
            Connectez PostgreSQL et exécutez{" "}
            <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono">
              npx prisma db push &amp;&amp; npm run db:seed
            </code>{" "}
            pour persister vos opérations en base.
          </div>
        </div>
      )}

      {/* Bannière d'alerte globale si des articles sont sous le seuil critique */}
      {totalLowStockCount > 0 && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-red-900">
                Alerte de Stock Critique ({totalLowStockCount}{" "}
                {totalLowStockCount > 1 ? "articles concernés" : "article concerné"})
              </h3>
              <p className="text-xs text-red-700 mt-0.5">
                Un ou plusieurs articles ont un stock disponible inférieur ou
                égal à leur seuil minimal d&apos;alerte (
                <code className="font-mono">minStockAlert</code>). Réapprovisionnez
                rapidement pour éviter toute rupture lors des prochains événements.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOnlyLowStock((prev) => !prev)}
            className={cn(
              "px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors shrink-0",
              onlyLowStock
                ? "bg-red-600 text-white border-red-600"
                : "bg-white text-red-700 border-red-300 hover:bg-red-100"
            )}
          >
            {onlyLowStock ? "Afficher tout le catalogue" : "Filtrer les stocks critiques"}
          </button>
        </div>
      )}

      {/* Message de feedback suite à une Server Action */}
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

      {/* Barre des 2 Onglets + Bouton d'ajout */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("EQUIPMENT")}
            className={cn(
              "flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all",
              activeTab === "EQUIPMENT"
                ? "bg-slate-900 text-white shadow-sm"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
            )}
          >
            <UtensilsCrossed className="w-4 h-4" />
            <span>Matériel (Vaisselle &amp; Mobilier)</span>
            <span
              className={cn(
                "px-2 py-0.5 rounded-full text-xs",
                activeTab === "EQUIPMENT"
                  ? "bg-slate-700 text-slate-100"
                  : "bg-slate-200 text-slate-700"
              )}
            >
              {equipmentItems.length}
            </span>
            {lowStockEquipmentCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-red-600 text-white">
                {lowStockEquipmentCount} alerte{lowStockEquipmentCount > 1 ? "s" : ""}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("CONSUMABLE")}
            className={cn(
              "flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all",
              activeTab === "CONSUMABLE"
                ? "bg-slate-900 text-white shadow-sm"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
            )}
          >
            <Wine className="w-4 h-4" />
            <span>Consommables (Boissons &amp; Liqueurs)</span>
            <span
              className={cn(
                "px-2 py-0.5 rounded-full text-xs",
                activeTab === "CONSUMABLE"
                  ? "bg-slate-700 text-slate-100"
                  : "bg-slate-200 text-slate-700"
              )}
            >
              {consumableItems.length}
            </span>
            {lowStockConsumableCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-red-600 text-white">
                {lowStockConsumableCount} alerte{lowStockConsumableCount > 1 ? "s" : ""}
              </span>
            )}
          </button>
        </div>

        {/* Recherche & Ajout */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un article..."
              className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!caps.canManagePricing && (
              <span
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-600"
                title="Seul un Administrateur peut modifier les tarifs unitaires ou supprimer un article."
              >
                <Lock className="w-3.5 h-3.5 text-slate-500" />
                <span>Prix unitaires & suppressions réservés ADMIN</span>
              </span>
            )}
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm transition-colors shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Ajouter un article</span>
            </button>
          </div>
        </div>
      </div>

      {/* Tableau d'inventaire de l'onglet actif */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-6">Désignation de l&apos;article</th>
                <th className="py-3.5 px-4">
                  {activeTab === "EQUIPMENT"
                    ? "Prix Location / Unité"
                    : "Prix de Vente / Unité"}
                </th>
                {activeTab === "EQUIPMENT" && (
                  <th className="py-3.5 px-4">Coût Remplacement (Casse)</th>
                )}
                <th className="py-3.5 px-4 text-center">Stock Total</th>
                <th className="py-3.5 px-4 text-center">Stock Disponible</th>
                <th className="py-3.5 px-4 text-center">Seuil Alerte</th>
                <th className="py-3.5 px-4 text-center">État du Stock</th>
                <th className="py-3.5 px-6 text-right">Actions Stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={activeTab === "EQUIPMENT" ? 8 : 7}
                    className="py-12 text-center text-slate-500"
                  >
                    Aucun article trouvé pour ce filtre.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const isLowStock = item.availableQty <= item.minStockAlert;

                  return (
                    <tr
                      key={item.id}
                      className={cn(
                        "transition-colors",
                        isLowStock
                          ? "bg-red-50/40 hover:bg-red-50/70"
                          : "hover:bg-slate-50/80"
                      )}
                    >
                      <td className="py-4 px-6">
                        <div className="flex items-center gap-3">
                          <div
                            className={cn(
                              "w-9 h-9 rounded-xl flex items-center justify-center shrink-0",
                              isLowStock
                                ? "bg-red-100 text-red-700"
                                : "bg-slate-100 text-slate-700"
                            )}
                          >
                            {item.category === "EQUIPMENT" ? (
                              <UtensilsCrossed className="w-4 h-4" />
                            ) : (
                              <Wine className="w-4 h-4" />
                            )}
                          </div>
                          <div>
                            <p className="font-semibold text-slate-900">
                              {item.name}
                            </p>
                            <p className="text-xs text-slate-500">
                              {item.category === "EQUIPMENT"
                                ? "Matériel réutilisable"
                                : "Consommable / Boisson"}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-4 font-medium text-slate-800">
                        {formatCurrency(item.unitPrice)}
                      </td>

                      {activeTab === "EQUIPMENT" && (
                        <td className="py-4 px-4 text-slate-600">
                          {item.replacementCost
                            ? formatCurrency(item.replacementCost)
                            : "—"}
                        </td>
                      )}

                      <td className="py-4 px-4 text-center font-medium text-slate-700">
                        {item.totalQuantity}
                      </td>

                      <td className="py-4 px-4 text-center">
                        <span
                          className={cn(
                            "text-base font-bold",
                            isLowStock ? "text-red-600" : "text-slate-900"
                          )}
                        >
                          {item.availableQty}
                        </span>
                      </td>

                      <td className="py-4 px-4 text-center text-xs font-medium text-slate-500">
                        ≤ {item.minStockAlert}
                      </td>

                      {/* Badge Rouge si availableQty <= minStockAlert */}
                      <td className="py-4 px-4 text-center">
                        {isLowStock ? (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-red-600 text-white shadow-sm">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Stock Critique
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Stock Normal
                          </span>
                        )}
                      </td>

                      <td className="py-4 px-6 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setRestockTarget(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors shadow-sm"
                            title="Réapprovisionner le stock"
                          >
                            <PackagePlus className="w-3.5 h-3.5" />
                            <span>Réapprovisionner</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setStockOutTarget(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors"
                            title="Enregistrer une sortie / consommation"
                          >
                            <MinusCircle className="w-3.5 h-3.5 text-slate-600" />
                            <span>Sortie</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setHistoryTarget(item)}
                            className="p-1.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 transition-colors"
                            title="Historique des mouvements (StockMovement)"
                          >
                            <History className="w-4 h-4" />
                          </button>
                          {caps.canManagePricing && (
                            <button
                              type="button"
                              onClick={() => setPricingTarget(item)}
                              disabled={isPending}
                              className="p-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 transition-colors disabled:opacity-50"
                              title="Modifier tarifs & seuil d'alerte (ADMIN)"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {caps.canDeleteRecords && (
                            <button
                              type="button"
                              onClick={() => handleDeleteItem(item)}
                              disabled={isPending}
                              className="p-1.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 transition-colors disabled:opacity-50"
                              title="Supprimer l'article (ADMIN)"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MODALE 1 : AJOUTER UN NOUVEL ARTICLE */}
      {/* ===================================================================== */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Ajouter un nouvel article d&apos;inventaire
                </h3>
                <p className="text-xs text-slate-500">
                  Crée l&apos;article et génère l&apos;entrée initiale dans StockMovement.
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

            <form action={handleCreateItem} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                  Catégorie d&apos;article
                </label>
                <select
                  name="category"
                  value={newCategory}
                  onChange={(e) =>
                    setNewCategory(e.target.value as "EQUIPMENT" | "CONSUMABLE")
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="EQUIPMENT">
                    Matériel (Vaisselle, Mobilier, Couverts)
                  </option>
                  <option value="CONSUMABLE">
                    Consommable (Boissons, Eau, Liqueurs)
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                  Désignation complète
                </label>
                <input
                  type="text"
                  name="name"
                  required
                  placeholder={
                    newCategory === "EQUIPMENT"
                      ? "Ex: Chaise Napoléon Cristal"
                      : "Ex: Jus d'Ananas Naturel 1L"
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    {newCategory === "EQUIPMENT"
                      ? "Prix de location unitaire (FCFA)"
                      : "Prix de vente unitaire (FCFA)"}
                  </label>
                  <input
                    type="number"
                    name="unitPrice"
                    required
                    min={0}
                    step="50"
                    placeholder="1500"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                {newCategory === "EQUIPMENT" && (
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                      Coût de remplacement casse (FCFA)
                    </label>
                    <input
                      type="number"
                      name="replacementCost"
                      required
                      min={0}
                      step="100"
                      placeholder="15000"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    Quantité initiale en stock
                  </label>
                  <input
                    type="number"
                    name="totalQuantity"
                    required
                    min={0}
                    defaultValue={100}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    Seuil d&apos;alerte rouge (minStockAlert)
                  </label>
                  <input
                    type="number"
                    name="minStockAlert"
                    required
                    min={1}
                    defaultValue={20}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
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
                  {isPending ? "Enregistrement..." : "Créer l'article"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALE 2 : RÉAPPROVISIONNER LE STOCK (AVEC STOCKMOVEMENT AUTOMATIQUE) */}
      {/* ===================================================================== */}
      {restockTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-emerald-50/70">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                  Entrée de Stock (RESTOCK)
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  {restockTarget.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form action={handleRestock} className="p-6 space-y-4">
              <input
                type="hidden"
                name="inventoryItemId"
                value={restockTarget.id}
              />

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                <span className="text-slate-600">Stock disponible actuel :</span>
                <span className="font-bold text-sm text-slate-900">
                  {restockTarget.availableQty} unités (Seuil :{" "}
                  {restockTarget.minStockAlert})
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                  Quantité reçue à ajouter (+)
                </label>
                <input
                  type="number"
                  name="quantity"
                  required
                  min={1}
                  defaultValue={50}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                  Motif / Bon de livraison (StockMovement)
                </label>
                <input
                  type="text"
                  name="description"
                  required
                  defaultValue="Livraison fournisseur - Réapprovisionnement"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setRestockTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-sm transition-colors"
                >
                  {isPending
                    ? "Mise à jour..."
                    : "Valider le réapprovisionnement"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALE 3 : SORTIE DE STOCK (CONSOMMATION OU CASSE) */}
      {/* ===================================================================== */}
      {stockOutTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-amber-50">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                  Sortie de Stock (StockMovement Négatif)
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  {stockOutTarget.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setStockOutTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form action={handleStockOut} className="p-6 space-y-4">
              <input
                type="hidden"
                name="inventoryItemId"
                value={stockOutTarget.id}
              />

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                <span className="text-slate-600">Disponible en stock :</span>
                <span className="font-bold text-sm text-slate-900">
                  {stockOutTarget.availableQty} unités
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                  Type de mouvement
                </label>
                <select
                  name="type"
                  defaultValue={
                    stockOutTarget.category === "CONSUMABLE"
                      ? "CONSUMPTION"
                      : "DAMAGE"
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                >
                  <option value="CONSUMPTION">
                    CONSUMPTION (Vente / Sortie événement ou séjour)
                  </option>
                  <option value="DAMAGE">DAMAGE (Casse ou perte constatée)</option>
                  <option value="CORRECTION">
                    CORRECTION (Ajustement d&apos;inventaire)
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                  Quantité sortie (-)
                </label>
                <input
                  type="number"
                  name="quantity"
                  required
                  min={1}
                  max={stockOutTarget.availableQty}
                  defaultValue={10}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                  Description / Référence événement
                </label>
                <input
                  type="text"
                  name="description"
                  required
                  defaultValue="Sortie bar / réception événementielle"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setStockOutTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold text-sm transition-colors"
                >
                  {isPending ? "Enregistrement..." : "Confirmer la sortie"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALE 4 : HISTORIQUE DES MOUVEMENTS DE STOCK (STOCKMOVEMENT) */}
      {/* ===================================================================== */}
      {historyTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Journal StockMovement
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  {historyTarget.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 max-h-96 overflow-y-auto space-y-3">
              {historyTarget.stockMovements.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-6">
                  Aucun mouvement de stock récent pour cet article.
                </p>
              ) : (
                historyTarget.stockMovements.map((mov) => {
                  const isPositive = mov.quantity > 0;
                  return (
                    <div
                      key={mov.id}
                      className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-4 bg-slate-50/60"
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={cn(
                            "w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5",
                            isPositive
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-red-100 text-red-700"
                          )}
                        >
                          {isPositive ? (
                            <ArrowUpRight className="w-4 h-4" />
                          ) : (
                            <ArrowDownRight className="w-4 h-4" />
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold uppercase px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                              {mov.type}
                            </span>
                            <span className="text-xs text-slate-400">
                              {new Date(mov.createdAt).toLocaleDateString(
                                "fr-FR",
                                {
                                  day: "2-digit",
                                  month: "short",
                                  year: "numeric",
                                }
                              )}
                            </span>
                          </div>
                          <p className="text-xs text-slate-700 mt-1">
                            {mov.description || "Mouvement de stock"}
                          </p>
                        </div>
                      </div>
                      <span
                        className={cn(
                          "text-sm font-bold shrink-0",
                          isPositive ? "text-emerald-600" : "text-red-600"
                        )}
                      >
                        {isPositive ? `+${mov.quantity}` : mov.quantity}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL : Modifier tarifs & seuil (ADMIN uniquement) */}
      {pricingTarget && caps.canManagePricing && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-amber-50/70">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Modifier tarifs (ADMIN)
                </h3>
                <p className="text-xs text-slate-600">
                  Tarif de base, remplacement & seuil critique
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPricingTarget(null)}
                className="p-2 rounded-xl text-slate-400 hover:bg-white hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form action={handleUpdatePricing} className="p-6 space-y-4">
              <input
                type="hidden"
                name="inventoryItemId"
                value={pricingTarget.id}
              />

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Désignation de l&apos;article *
                </label>
                <input
                  type="text"
                  name="name"
                  required
                  defaultValue={pricingTarget.name}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Prix unitaire (FCFA) *
                  </label>
                  <input
                    type="number"
                    name="unitPrice"
                    min={0}
                    step="50"
                    required
                    defaultValue={pricingTarget.unitPrice}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Seuil d&apos;alerte stock
                  </label>
                  <input
                    type="number"
                    name="minStockAlert"
                    min={0}
                    defaultValue={pricingTarget.minStockAlert}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              {pricingTarget.category === "EQUIPMENT" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Coût de remplacement casse/perte (FCFA)
                  </label>
                  <input
                    type="number"
                    name="replacementCost"
                    min={0}
                    step="100"
                    defaultValue={pricingTarget.replacementCost ?? ""}
                    placeholder="Laisser vide pour défaut ×5"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPricingTarget(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-bold disabled:opacity-50"
                >
                  {isPending ? "Enregistrement..." : "Valider les tarifs"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
