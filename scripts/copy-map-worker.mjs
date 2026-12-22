// MapLibre loads its worker from a URL, so serve our own copy rather than a CDN.
import { copyFile, mkdir } from "node:fs/promises";

await mkdir("public/maplibre", { recursive: true });
for (const file of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) {
  await copyFile(`node_modules/maplibre-gl/dist/${file}`, `public/maplibre/${file}`);
}
