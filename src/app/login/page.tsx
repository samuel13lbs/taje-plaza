import { redirect } from "next/navigation";
import { getAdminSession, sanitizeAdminCallbackUrl } from "@/lib/auth";
import {
  LoginFormClient,
  DevTestAccount,
} from "@/components/auth/LoginFormClient";

export const dynamic = "force-dynamic";

interface LoginPageProps {
  searchParams?: {
    callbackUrl?: string;
  };
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const session = await getAdminSession();
  if (session) {
    redirect(sanitizeAdminCallbackUrl(searchParams?.callbackUrl, session.role));
  }

  const isDevelopment = process.env.NODE_ENV === "development";

  // Les identifiants de test ne sont exposés au client QU'EN mode développement
  const devAccounts: DevTestAccount[] = isDevelopment
    ? [
        {
          role: "ADMIN",
          label: "Jean-Marc Kouassi (Admin)",
          email: "admin@complexe-plaza.com",
          password: process.env.ADMIN_PASSWORD || "PlazaAdmin!2026",
          permissions:
            "Accès total : création/modification des prix, suppressions, tableau de bord financier (/admin/billing), ajustement des cautions, stocks et /staff.",
        },
        {
          role: "RECEPTIONIST",
          label: "Awa Diallo (Réceptionniste)",
          email: "reception@complexe-plaza.com",
          password: process.env.RECEPTION_PASSWORD || "PlazaReception!2026",
          permissions:
            "Calendrier, création de réservations, encaissement d'acomptes et gestion du statut des chambres (sans modification des tarifs ni suppression de paiements).",
        },
        {
          role: "STOCK_MANAGER",
          label: "Moussa Traoré (Gestionnaire Stock)",
          email: "stock@complexe-plaza.com",
          password: process.env.STOCK_PASSWORD || "PlazaStock!2026",
          permissions:
            "Accès uniquement à l'inventaire (vaisselle, chaises, boissons), aux fiches de sortie matériel et à l'interface mobile /staff.",
        },
      ]
    : [];

  return (
    <LoginFormClient isDevelopment={isDevelopment} devAccounts={devAccounts} />
  );
}
