import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Karavan Go",
    short_name: "Karavan Go",
    start_url: "/",
    display: "standalone",
    background_color: "#fffaf0",
    theme_color: "#0e4a47",
    icons: [
      { src: "/logo-192.png", sizes: "192x192", type: "image/png" },
      { src: "/logo-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
