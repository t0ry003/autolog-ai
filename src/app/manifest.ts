import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Miracol AutoLog AI — Family Garage, ITP, RCA & Service Vault",
    short_name: "Miracol AutoLog",
    description:
      "AI-powered car maintenance, ITP, RCA, Rovinietă & service history tracker for our 3 family cars.",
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
