import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Loader2, MapPin, Search, X } from "lucide-react";
import { searchPlaces } from "../../services/locationService";
import type { LocationSuggestion } from "../../types/api";

interface PhotonAutocompleteInputProps {
  id?: string;
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  onSelect: (place: LocationSuggestion) => void;
  biasCoords?: { lat: number; lng: number } | null;
  hint?: string;
}

export function PhotonAutocompleteInput({
  id,
  label,
  placeholder = "Type clinic, street, area, city, or PIN code...",
  value,
  onChange,
  onSelect,
  biasCoords,
  hint,
}: PhotonAutocompleteInputProps) {
  const autoId = useId();
  const inputId = id ?? `photon-search-${autoId}`;
  const listboxId = `${inputId}-listbox`;

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [degraded, setDegraded] = useState(false);
  const [items, setItems] = useState<LocationSuggestion[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const skipNextFetchRef = useRef(false);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  useEffect(() => {
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }
    const trimmed = value.trim();
    const seq = ++requestSeqRef.current;
    if (trimmed.length < 2) {
      setItems([]);
      setDegraded(false);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const response = await searchPlaces(trimmed, {
          limit: 7,
          lat: biasCoords?.lat,
          lng: biasCoords?.lng,
          signal: controller.signal,
        });
        if (!controller.signal.aborted && seq === requestSeqRef.current) {
          setItems(response.items);
          setDegraded(response.degraded);
          setActiveIndex(-1);
          setOpen(true);
          setLoading(false);
        }
      } catch {
        if (!controller.signal.aborted && seq === requestSeqRef.current) {
          setItems([]);
          setDegraded(true);
          setLoading(false);
          setOpen(true);
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [value, biasCoords?.lat, biasCoords?.lng]);

  const handleChoose = (place: LocationSuggestion) => {
    skipNextFetchRef.current = true;
    onChange(place.formatted_address);
    onSelect(place);
    setOpen(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!open || items.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % items.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? items.length - 1 : prev - 1));
    } else if (event.key === "Enter" && activeIndex >= 0 && items[activeIndex]) {
      event.preventDefault();
      handleChoose(items[activeIndex]);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <label htmlFor={inputId} className="block text-xs font-medium text-slate-300">
        {label}
      </label>
      <div className="relative mt-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            if (items.length > 0 || degraded) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          className="w-full rounded-xl border border-white/15 bg-slate-900/80 py-2.5 pl-9 pr-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-400/20"
        />
        {loading ? (
          <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-cyan-300" />
        ) : value ? (
          <button
            type="button"
            aria-label="Clear address search"
            onClick={() => {
              skipNextFetchRef.current = true;
              onChange("");
              setItems([]);
              setOpen(false);
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {hint && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}

      {open && (loading || items.length > 0 || degraded || value.trim().length >= 2) && (
        <div
          id={listboxId}
          role="listbox"
          className="glass-dark absolute z-30 mt-1.5 max-h-64 w-full overflow-y-auto rounded-xl border border-white/15 bg-slate-950/95 p-1.5 shadow-2xl"
        >
          {loading && items.length === 0 && (
            <div className="px-3 py-2 text-xs text-slate-400">Searching OpenStreetMap addresses...</div>
          )}

          {!loading && degraded && (
            <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              OpenStreetMap autocomplete is temporarily unavailable. You can still type your
              address manually or place a pin directly on the map.
            </div>
          )}

          {!loading && !degraded && items.length === 0 && value.trim().length >= 2 && (
            <div className="px-3 py-2 text-xs text-slate-400">
              No matching addresses found. Try adding your city or PIN code, or enter details
              manually.
            </div>
          )}

          {items.map((item, idx) => {
            const subParts = [item.locality, item.city, item.state, item.postal_code].filter(
              Boolean,
            );
            return (
              <button
                key={`${item.osm_place_id ?? item.label}-${idx}`}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleChoose(item)}
                className={`flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left text-xs transition ${
                  idx === activeIndex
                    ? "bg-cyan-500/20 text-cyan-100"
                    : "text-slate-200 hover:bg-white/10"
                }`}
              >
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-white">{item.label}</p>
                  <p className="truncate text-[11px] text-slate-400">
                    {subParts.length > 0 ? subParts.join(" · ") : item.formatted_address}
                  </p>
                </div>
              </button>
            );
          })}

          {items.length > 0 && (
            <div className="border-t border-white/10 px-3 pt-1.5 pb-1 text-[10px] text-slate-500">
              Suggestions powered by OpenStreetMap via Photon
            </div>
          )}
        </div>
      )}
    </div>
  );
}
