import { ClientTrackingPortal } from "@/components/public/ClientTrackingPortal";

export const dynamic = "force-dynamic";

export default async function ClientTrackingPage(props: {
  searchParams?: Promise<{ ref?: string }> | { ref?: string };
}) {
  const sp = (await props.searchParams) ?? {};
  const initialRef = typeof sp.ref === "string" ? sp.ref.trim().toUpperCase() : "";

  return <ClientTrackingPortal initialReference={initialRef} />;
}
