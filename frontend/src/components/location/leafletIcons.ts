import L from "leaflet";

export function createClinicPinIcon(selected = false): L.DivIcon {
  const ring = selected ? "rgba(34, 211, 238, 0.35)" : "rgba(56, 189, 248, 0.2)";
  const fill = selected ? "#22d3ee" : "#38bdf8";
  const border = selected ? "#ecfeff" : "#082f49";
  const size = selected ? 34 : 28;
  return L.divIcon({
    className: "locdoct-pin-icon",
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size + 4],
    html: `<div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;border-radius:9999px;background:${ring};border:2px solid ${fill};box-shadow:0 6px 18px rgba(8,145,178,0.45);">
      <span style="width:${selected ? 12 : 10}px;height:${selected ? 12 : 10}px;border-radius:9999px;background:${border};border:2px solid ${fill};display:block;"></span>
    </div>`,
  });
}

export function createUserOriginIcon(): L.DivIcon {
  return L.divIcon({
    className: "locdoct-origin-icon",
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    popupAnchor: [0, -12],
    html: `<div style="width:24px;height:24px;display:flex;align-items:center;justify-content:center;border-radius:9999px;background:rgba(244,63,94,0.28);border:2px solid #fb7185;box-shadow:0 0 14px rgba(244,63,94,0.5);">
      <span style="width:8px;height:8px;border-radius:9999px;background:#fff1f2;display:block;"></span>
    </div>`,
  });
}
