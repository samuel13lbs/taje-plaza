import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Complexe PLAZA — Terrain & ERP",
    short_name: "PLAZA Staff",
    description:
      "Application terrain installable pour pointage matériel, gestion des chambres et suivi événementiel du Complexe PLAZA.",
    start_url: "/staff",
    scope: "/",
    display: "standalone",
    background_color: "#0f172a",
    theme_color: "#0f172a",
    orientation: "portrait",
    icons: [
      {
        src: "/icons/plaza-icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
