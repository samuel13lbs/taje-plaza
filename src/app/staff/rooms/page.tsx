import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth";
import { getRoleCapabilities } from "@/lib/rbac";
import { isDemoFallbackEnabled } from "@/lib/runtime-config";
import { FALLBACK_RESOURCES, SerializedResource } from "@/lib/fallback-data";
import { StaffRoomsClient } from "@/components/staff/StaffRoomsClient";

export const dynamic = "force-dynamic";

export default async function StaffRoomsPage() {
  const session = await getAdminSession();
  const caps = getRoleCapabilities(session?.role);
  if (!session || !caps.canAccessStaffRooms) {
    redirect("/forbidden?from=/staff/rooms");
  }

  let rooms: SerializedResource[] = [];
  let usingFallbackData = false;

  try {
    const dbRooms = await prisma.resource.findMany({
      where: { type: "ROOM" },
      include: {
        blocks: {
          where: {
            endDate: { gte: new Date() },
          },
          orderBy: { startDate: "asc" },
        },
      },
      orderBy: { name: "asc" },
    });

    rooms = dbRooms.map((r) => ({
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
    rooms = FALLBACK_RESOURCES.filter((r) => r.type === "ROOM");
    usingFallbackData = true;
  }

  return (
    <StaffRoomsClient
      initialRooms={rooms}
      usingFallbackData={usingFallbackData}
    />
  );
}
