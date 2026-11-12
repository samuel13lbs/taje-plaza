import { getAdminSession } from "@/lib/auth";
import { StaffMobileShell } from "@/components/staff/StaffMobileShell";

export default async function StaffLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getAdminSession();

  return <StaffMobileShell session={session}>{children}</StaffMobileShell>;
}
