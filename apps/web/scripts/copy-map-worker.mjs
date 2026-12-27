// MapLibre'nin iş parçacığı dosyaları paketleyiciden geçemediği için public/ altından sunulur.
import { cp, mkdir } from "node:fs/promises";

const source = new URL("../node_modules/maplibre-gl/dist/", import.meta.url);
const target = new URL("../public/maplibre/", import.meta.url);
await mkdir(target, { recursive: true });
for (const file of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) await cp(new URL(file, source), new URL(file, target));
