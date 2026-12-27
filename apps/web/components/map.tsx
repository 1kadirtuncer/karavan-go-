"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Campsite } from "@karavan/shared";
import { useEffect, useRef } from "react";

// Canlıda kullanım koşulları uygun bir karo sağlayıcısı yazılmalıdır.
const TILES = process.env.NEXT_PUBLIC_MAP_TILES ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

export function CampsiteMap({ sites }: { sites: Pick<Campsite, "id" | "name" | "latitude" | "longitude" | "discountPercent">[] }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let remove = () => {};
    let gone = false;
    void import("maplibre-gl").then(({ LngLatBounds, Map, Marker, NavigationControl, Popup, setWorkerUrl }) => {
      if (gone || !box.current) return;
      setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
      const map = new Map({
        container: box.current,
        style: {
          version: 8,
          sources: { osm: { type: "raster", tiles: [TILES], tileSize: 256, attribution: "© OpenStreetMap katkıcıları" } },
          layers: [{ id: "osm", type: "raster", source: "osm" }],
        },
        center: [32.8, 39],
        zoom: 4.6,
        cooperativeGestures: true,
        locale: {
          "CooperativeGesturesHandler.WindowsHelpText": "Yakınlaştırmak için Ctrl tuşuyla kaydırın",
          "CooperativeGesturesHandler.MacHelpText": "Yakınlaştırmak için ⌘ tuşuyla kaydırın",
          "CooperativeGesturesHandler.MobileHelpText": "Haritayı iki parmakla kaydırın",
          "NavigationControl.ZoomIn": "Yakınlaştır",
          "NavigationControl.ZoomOut": "Uzaklaştır",
        },
      });
      remove = () => map.remove();
      map.addControl(new NavigationControl({ showCompass: false }));
      const bounds = new LngLatBounds();
      for (const site of sites) {
        const link = document.createElement("a");
        link.href = `/kamp-alanlari/${site.id}`;
        link.textContent = `${site.name} · %${site.discountPercent} indirim`;
        new Marker({ color: "#1f5c45" }).setLngLat([site.longitude, site.latitude]).setPopup(new Popup().setDOMContent(link)).addTo(map);
        bounds.extend([site.longitude, site.latitude]);
      }
      if (sites.length) map.fitBounds(bounds, { padding: 50, maxZoom: 11, duration: 0 });
    });
    return () => {
      gone = true;
      remove();
    };
  }, [sites]);

  return <div ref={box} className="map" role="region" aria-label="Kamp alanları haritası" />;
}
