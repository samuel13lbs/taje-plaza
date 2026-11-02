import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Complexe PLAZA | Événementiel, Hébergement & ERP",
  description:
    "Plateforme vitrine et ERP de gestion intégrée : Grande Salle de Mariage, Suites équipées, Location de matériel et Gestion des boissons.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body className="min-h-screen flex flex-col">{children}</body>
    </html>
  );
}
