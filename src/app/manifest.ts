import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Bhatkanti",
    short_name: "Bhatkanti",
    description: "Day plans for Pune and PCMC.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#b4431c",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
