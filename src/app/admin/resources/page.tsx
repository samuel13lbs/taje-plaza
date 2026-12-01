import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth";
import { isDemoFallbackEnabled } from "@/lib/runtime-config";
import { FALLBACK_RESOURCES, SerializedResource } from "@/lib/fallback-data";
import { ResourcesManager } from "@/components/admin/ResourcesManager";

export const dynamic = "force-dynamic";

export default async function AdminResourcesPage() {
  const session = await getAdminSession();
  if (!session || (session.role !== "ADMIN" && session.role !== "RECEPTIONIST")) {
    redirect("/forbidden?from=/admin/resources");
  }

  let resources: SerializedResource[] = [];
  let usingFallbackData = false;

  try {
    const dbResources = await prisma.resource.findMany({
      include: {
        blocks: {
          where: {
            endDate: { gte: new Date() },
          },
          orderBy: { startDate: "asc" },
        },
      },
      orderBy: [{ type: "asc" }, { name: "asc" }],
    });

    resources = dbResources.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      description: r.description,
      capacity: r.capacity,
      basePrice: Number(r.basePrice),
      weekendPrice: r.weekendPrice ? Number(r.weekendPrice) : null,
      status: r.status,
      images: r.images,
      blocks: r.blocks.map((b) => ({
        id: b.id,
        resourceId: b.resourceId,
        startDate: b.startDate.toISOString(),
        endDate: b.endDate.toISOString(),
        reason: b.reason,
      })),
    }));
  } catch (error) {
    if (!isDemoFallbackEnabled()) {
      throw error;
    }
    resources = FALLBACK_RESOURCES;
    usingFallbackData = true;
  }

  return (
    <div className="space-y-6">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-amber-600">
          Patrimoine &amp; Disponibilités
        </span>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
          Gestion de la Salle des Fêtes &amp; des Chambres
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Pilotez en temps réel l&apos;état opérationnel de la Grande Salle de
          Mariage et des Suites équipées (Disponible, Occupée, En nettoyage, En
          maintenance).
        </p>
      </div>

      <ResourcesManager
        initialResources={resources}
        usingFallbackData={usingFallbackData}
        userRole={session.role}
      />
    </div>
  );
}
