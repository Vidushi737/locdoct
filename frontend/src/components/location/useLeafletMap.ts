import { useEffect, useRef, useState, type MutableRefObject } from "react";
import L from "leaflet";
import { APP_CONFIG } from "../../app/config";

interface UseLeafletMapOptions {
  center: [number, number];
  zoom: number;
  onMapClick?: (lat: number, lng: number) => void;
}

export function useLeafletMap(
  containerRef: MutableRefObject<HTMLDivElement | null>,
  { center, zoom, onMapClick }: UseLeafletMapOptions,
) {
  const mapRef = useRef<L.Map | null>(null);
  const clickHandlerRef = useRef(onMapClick);
  clickHandlerRef.current = onMapClick;
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let map: L.Map | null = null;
    try {
      map = L.map(container, {
        center,
        zoom,
        zoomControl: true,
        attributionControl: true,
      });

      L.tileLayer(APP_CONFIG.mapTileUrl, {
        attribution: APP_CONFIG.mapTileAttribution,
        maxZoom: 19,
      }).addTo(map);

      map.on("click", (event: L.LeafletMouseEvent) => {
        if (clickHandlerRef.current) {
          clickHandlerRef.current(
            Number(event.latlng.lat.toFixed(6)),
            Number(event.latlng.lng.toFixed(6)),
          );
        }
      });

      mapRef.current = map;
      setMapReady(true);
    } catch {
      mapRef.current = null;
      setMapReady(false);
    }

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && map) {
      observer = new ResizeObserver(() => {
        try {
          map?.invalidateSize();
        } catch {
          // ignore resize errors in headless DOM
        }
      });
      observer.observe(container);
    }

    return () => {
      observer?.disconnect();
      if (map) {
        try {
          map.remove();
        } catch {
          // ignore cleanup errors in headless DOM
        }
      }
      mapRef.current = null;
      setMapReady(false);
    };
    // Initialize map instance once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerRef]);

  return { mapRef, mapReady };
}
