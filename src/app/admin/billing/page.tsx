import Link from "next/link";
import {
  Receipt,
  CreditCard,
  CheckCircle2,
  Clock,
  ArrowRight,
  ShieldAlert,
} from "lucide-react";
import { getReservationsAndResources } from "@/lib/reservations-queries";
import { cn, formatCurrency } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminBillingPage() {
  const { reservations } = await getReservationsAndResources();

  const totalInvoiced = reservations.reduce((s, r) => s + r.totalAmount, 0);
  const totalCollected = reservations.reduce((s, r) => s + r.depositPaid, 0);
  const totalOutstanding = Math.max(0, totalInvoiced - totalCollected);

  return (
    <div className="space-y-6">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-amber-600">
          Trésorerie &amp; Règlements Multiples
        </span>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
          Facturation, Acomptes &amp; Cautions Matériel
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Suivi centralisé des factures (<code className="font-mono">Invoice</code>),
          des paiements échelonnés (<code className="font-mono">Payment</code>) et
          des retenues sur caution (<code className="font-mono">DamageReport</code>).
        </p>
      </div>

      {/* KPIs financiers */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <span className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
            <Receipt className="w-4 h-4 text-amber-600" />
            Total Facturé
          </span>
          <p className="text-2xl font-extrabold text-slate-900">
            {formatCurrency(totalInvoiced)}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-emerald-200 shadow-sm space-y-1">
          <span className="text-xs font-bold uppercase text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Total Encaissé (Acomptes &amp; Soldes)
          </span>
          <p className="text-2xl font-extrabold text-emerald-700">
            {formatCurrency(totalCollected)}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-amber-200 shadow-sm space-y-1">
          <span className="text-xs font-bold uppercase text-amber-700 flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-amber-600" />
            Reste à Recouvrer
          </span>
          <p className="text-2xl font-extrabold text-amber-700">
            {formatCurrency(totalOutstanding)}
          </p>
        </div>
      </div>

      {/* Tableau des factures */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-6">N° Facture / Dossier</th>
                <th className="py-3.5 px-4">Client</th>
                <th className="py-3.5 px-4">Montant Dû</th>
                <th className="py-3.5 px-4">Montant Payé</th>
                <th className="py-3.5 px-4">Caution &amp; Casse</th>
                <th className="py-3.5 px-4">Statut Paiement</th>
                <th className="py-3.5 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {reservations.map((res) => {
                const inv = res.invoices[0];
                const damageSum = res.damageReports.reduce(
                  (s, d) => s + d.deductedAmount,
                  0
                );

                return (
                  <tr key={res.id} className="hover:bg-slate-50/80">
                    <td className="py-4 px-6">
                      <p className="font-mono font-bold text-slate-900">
                        {inv ? inv.invoiceNumber : `FAC-${res.reference}`}
                      </p>
                      <p className="text-xs text-slate-500">
                        Réf: {res.reference}
                      </p>
                    </td>
                    <td className="py-4 px-4">
                      <p className="font-semibold text-slate-900">
                        {res.user.firstName} {res.user.lastName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {res.user.companyName || res.user.phone}
                      </p>
                    </td>
                    <td className="py-4 px-4 font-bold text-slate-900">
                      {formatCurrency(res.totalAmount)}
                    </td>
                    <td className="py-4 px-4 font-bold text-emerald-700">
                      {formatCurrency(res.depositPaid)}
                    </td>
                    <td className="py-4 px-4 text-xs">
                      <span className="block text-slate-700">
                        Caution : <strong>{formatCurrency(res.cautionPaid)}</strong>
                      </span>
                      {damageSum > 0 && (
                        <span className="text-red-600 font-bold flex items-center gap-1 mt-0.5">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          Retenue casse : -{formatCurrency(damageSum)}
                        </span>
                      )}
                    </td>
                    <td className="py-4 px-4">
                      <span
                        className={cn(
                          "px-2.5 py-1 rounded-full text-xs font-bold",
                          inv?.paymentStatus === "PAID"
                            ? "bg-emerald-100 text-emerald-800"
                            : inv?.paymentStatus === "PARTIALLY_PAID"
                            ? "bg-amber-100 text-amber-900"
                            : "bg-red-100 text-red-800"
                        )}
                      >
                        {inv ? inv.paymentStatus : "UNPAID"}
                      </span>
                    </td>
                    <td className="py-4 px-6 text-right">
                      <Link
                        href={`/admin/reservations/${res.id}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                      >
                        <CreditCard className="w-3.5 h-3.5 text-amber-400" />
                        <span>Encaisser / Détail</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
