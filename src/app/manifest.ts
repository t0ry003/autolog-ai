import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Miracol AutoLog AI — 3-Car Service, ITP & RCA Vault",
    short_name: "Miracol AutoLog",
    description:
      "Private AI-powered car maintenance, ITP, RCA, Rovinietă & service history tracker for Rareș, Claudiu, and Mirela.",
    start_url: "/",
    display: "standalone",
    background_color: "#09090b",
    theme_color: "#09090b",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
