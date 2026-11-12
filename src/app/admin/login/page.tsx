import { redirect } from "next/navigation";

interface LegacyAdminLoginProps {
  searchParams?: {
    callbackUrl?: string;
  };
}

export default function LegacyAdminLoginRedirectPage({
  searchParams,
}: LegacyAdminLoginProps) {
  const target = searchParams?.callbackUrl
    ? `/login?callbackUrl=${encodeURIComponent(searchParams.callbackUrl)}`
    : "/login";
  redirect(target);
}
