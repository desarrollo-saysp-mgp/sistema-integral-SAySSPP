"use client";

import { AlertCircle, Check, Loader2, MapPin, Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

export type LocalidadOption = {
  id: string;
  nombre: string;
  provincia: string;
  label: string;
};

type Props = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  accent?: "emerald" | "sky";
};

const DEFAULT_LOCALITY: LocalidadOption = {
  id: "general-pico-la-pampa",
  nombre: "General Pico",
  provincia: "La Pampa",
  label: "General Pico, La Pampa",
};

const RECENT_KEY = "rnu_localidades_recientes_v2";
const MAX_RECENT = 5;
const MAX_RESULTS = 10;
const SEARCH_DELAY_MS = 230;
const CACHE_MS = 10 * 60 * 1000;

// Caché de la sesión: evita repetir búsquedas cuando se agrega o quita la provincia.
const searchCache = new Map<string, { until: number; items: LocalidadOption[] }>();

const PROVINCES: Array<{ name: string; aliases: string[] }> = [
  { name: "Ciudad Autónoma de Buenos Aires", aliases: ["caba", "capital federal", "ciudad autonoma buenos aires", "ciudad de buenos aires"] },
  { name: "Tierra del Fuego", aliases: ["tierra del fuego", "tdf"] },
  { name: "Santiago del Estero", aliases: ["santiago del estero"] },
  { name: "Buenos Aires", aliases: ["buenos aires", "bs as", "bsas", "pcia de buenos aires", "provincia de buenos aires", "provincia buenos aires"] },
  { name: "Entre Ríos", aliases: ["entre rios"] },
  { name: "La Pampa", aliases: ["la pampa", "pampa"] },
  { name: "La Rioja", aliases: ["la rioja"] },
  { name: "Río Negro", aliases: ["rio negro"] },
  { name: "San Juan", aliases: ["san juan"] },
  { name: "San Luis", aliases: ["san luis"] },
  { name: "Santa Cruz", aliases: ["santa cruz"] },
  { name: "Santa Fe", aliases: ["santa fe"] },
  { name: "Catamarca", aliases: ["catamarca"] },
  { name: "Chaco", aliases: ["chaco"] },
  { name: "Chubut", aliases: ["chubut"] },
  { name: "Córdoba", aliases: ["cordoba"] },
  { name: "Corrientes", aliases: ["corrientes"] },
  { name: "Formosa", aliases: ["formosa"] },
  { name: "Jujuy", aliases: ["jujuy"] },
  { name: "Mendoza", aliases: ["mendoza"] },
  { name: "Misiones", aliases: ["misiones"] },
  { name: "Neuquén", aliases: ["neuquen"] },
  { name: "Salta", aliases: ["salta"] },
  { name: "Tucumán", aliases: ["tucuman"] },
];

function normalize(value: string): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Admite "Buenos Aires Banderaló" y "Banderaló Buenos Aires".
 * La API sigue buscando solamente el nombre de la LOCALIDAD.
 */
function parseSearch(raw: string): { city: string; province: string | null } {
  const normalized = normalize(raw);
  const candidates = PROVINCES.flatMap((province) =>
    province.aliases.map((alias) => ({
      province: province.name,
      alias: normalize(alias),
    })),
  ).sort((a, b) => b.alias.length - a.alias.length);

  for (const { province, alias } of candidates) {
    for (const prefix of [alias + " ", alias + " de "]) {
      if (normalized.startsWith(prefix)) {
        const city = normalized.slice(prefix.length).trim();
        if (city) return { city, province };
      }
    }
    for (const suffix of [" " + alias, " de " + alias]) {
      if (normalized.endsWith(suffix)) {
        const city = normalized.slice(0, -suffix.length).trim();
        if (city) return { city, province };
      }
    }
  }
  return { city: normalized, province: null };
}

function matchWords(text: string, query: string): boolean {
  const words = normalize(text).split(" ").filter(Boolean);
  const terms = normalize(query).split(" ").filter(Boolean);
  return terms.length > 0 && terms.every((term) => words.some((word) => word.startsWith(term)));
}

function rankOptions(
  items: LocalidadOption[],
  cityQuery: string,
  requestedProvince: string | null,
  recent: LocalidadOption[],
): LocalidadOption[] {
  const city = normalize(cityQuery);
  const province = requestedProvince ? normalize(requestedProvince) : null;
  const recentKeys = new Set(recent.map((item) => normalize(item.label)));
  const seen = new Set<string>();

  return items
    .filter((item) => {
      if (!item?.nombre || !item?.provincia) return false;
      if (province && normalize(item.provincia) !== province) return false;
      if (!matchWords(item.nombre, city)) return false;
      const key = normalize(item.nombre) + "|" + normalize(item.provincia);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((item) => {
      const name = normalize(item.nombre);
      const score =
        (name === city ? 1000 : 0) +
        (name.startsWith(city) ? 250 : 0) +
        (recentKeys.has(normalize(item.label)) ? 30 : 0) +
        (normalize(item.label) === normalize(DEFAULT_LOCALITY.label) ? 15 : 0);
      return { item, score };
    })
    .sort((a, b) =>
      b.score - a.score ||
      a.item.nombre.localeCompare(b.item.nombre, "es") ||
      a.item.provincia.localeCompare(b.item.provincia, "es"),
    )
    .slice(0, MAX_RESULTS)
    .map(({ item }) => item);
}

function readRecents(): LocalidadOption[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const data: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(data)) return [];
    return data
      .filter((v): v is LocalidadOption =>
        typeof v === "object" && v !== null &&
        typeof v.id === "string" && typeof v.nombre === "string" &&
        typeof v.provincia === "string" && typeof v.label === "string",
      )
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

function saveRecent(option: LocalidadOption, recents: LocalidadOption[]): LocalidadOption[] {
  const key = normalize(option.label);
  const result = [option, ...recents.filter((item) => normalize(item.label) !== key)].slice(0, MAX_RECENT);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(result));
  } catch {
    // Si el navegador bloquea localStorage, el selector sigue funcionando.
  }
  return result;
}

export default function LocalidadSelector({
  value,
  onChange,
  placeholder = "Buscar localidad...",
  accent = "emerald",
}: Props) {
  const [inputValue, setInputValue] = useState(value);
  const [selectedValue, setSelectedValue] = useState(value);
  const [options, setOptions] = useState<LocalidadOption[]>([]);
  const [recents, setRecents] = useState<LocalidadOption[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [retry, setRetry] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const selectionStatusId = useId();

  const isSelected = Boolean(selectedValue) && selectedValue === inputValue;
  const parsed = useMemo(() => parseSearch(inputValue), [inputValue]);
  const showSuggestions = open && !isSelected;

  const quickOptions = useMemo(() => {
    const all = [DEFAULT_LOCALITY, ...recents];
    return all.filter((item, index) =>
      all.findIndex((other) => normalize(other.label) === normalize(item.label)) === index,
    ).slice(0, MAX_RECENT + 1);
  }, [recents]);

  const listOptions = inputValue.trim() ? options : quickOptions;

  useEffect(() => {
    setInputValue(value);
    setSelectedValue(value);
  }, [value]);

  useEffect(() => {
    setRecents(readRecents());
  }, []);

  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  useEffect(() => {
    const cityQuery = parsed.city;
    if (isSelected || cityQuery.length < 2) {
      setOptions([]);
      setLoading(false);
      setSearchError(false);
      return;
    }

    let active = true;
    const cacheKey = normalize(cityQuery);
    const cached = searchCache.get(cacheKey);
    if (cached && cached.until > Date.now()) {
      setOptions(rankOptions(cached.items, cityQuery, parsed.province, recents));
      setLoading(false);
      setSearchError(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setSearchError(false);
    const timeout = window.setTimeout(async () => {
      try {
        // Conservamos la ruta original. No se cambia Supabase ni la API.
        const response = await fetch(
          `/api/georef/localidades?q=${encodeURIComponent(cityQuery)}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error(`Error HTTP ${response.status}`);
        const json: unknown = await response.json();
        const data = json as { localidades?: unknown };
        // Aceptamos ID numérico o de texto; el componente guarda el label oficial.
        const found: LocalidadOption[] = Array.isArray(data.localidades)
          ? data.localidades.flatMap((raw: unknown) => {
              if (!raw || typeof raw !== "object") return [];
              const item = raw as Partial<LocalidadOption> & { id?: string | number };
              if (typeof item.nombre !== "string" || typeof item.provincia !== "string") return [];
              return [{
                id: String(item.id ?? `${item.nombre}-${item.provincia}`),
                nombre: item.nombre,
                provincia: item.provincia,
                // El valor guardado siempre usa nombre y provincia del catálogo.
                label: `${item.nombre.trim()}, ${item.provincia.trim()}`,
              }];
            })
          : [];

        // Cacheamos por nombre de localidad. Cambiar la provincia usa los mismos resultados.
        if (searchCache.size >= 80) searchCache.delete(searchCache.keys().next().value ?? "");
        searchCache.set(cacheKey, { items: found, until: Date.now() + CACHE_MS });
        if (!active) return;
        setOptions(rankOptions(found, cityQuery, parsed.province, recents));
        setSearchError(false);
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        console.error("Error buscando localidades:", error);
        setOptions([]);
        setSearchError(true);
      } finally {
        if (active) setLoading(false);
      }
    }, SEARCH_DELAY_MS);

    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [parsed.city, parsed.province, isSelected, retry, recents]);

  function handleChange(nextValue: string) {
    setInputValue(nextValue);
    setOptions([]);
    setOpen(true);
    setActiveIndex(0);
    if (nextValue !== selectedValue) {
      setSelectedValue("");
      onChange(""); // El formulario NO recibe texto libre: solo una opción confirmada.
    }
  }

  function handleSelect(option: LocalidadOption) {
    setInputValue(option.label);
    setSelectedValue(option.label);
    setOpen(false);
    setOptions([]);
    setActiveIndex(0);
    setRecents((current) => saveRecent(option, current));
    onChange(option.label);
  }

  function clearSelection() {
    setInputValue("");
    setSelectedValue("");
    setOptions([]);
    setActiveIndex(0);
    setOpen(true);
    onChange("");
    inputRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      const length = listOptions.length;
      if (length) setActiveIndex((current) => (current + (event.key === "ArrowDown" ? 1 : -1) + length) % length);
    }
    if (event.key === "Enter" && showSuggestions && listOptions.length > 0 && !loading) {
      event.preventDefault();
      handleSelect(listOptions[Math.min(activeIndex, listOptions.length - 1)]);
    }
  }

  const focusClasses = accent === "sky"
    ? "focus-within:border-sky-600 focus-within:ring-sky-600/20"
    : "focus-within:border-emerald-600 focus-within:ring-emerald-600/20";
  const selectedClasses = accent === "sky"
    ? "border-sky-200 bg-sky-50 text-sky-900"
    : "border-emerald-200 bg-emerald-50 text-emerald-900";
  const selectedIcon = accent === "sky" ? "text-sky-700" : "text-emerald-700";

  return (
    <div ref={containerRef} className="relative">
      <div className={`flex min-h-12 items-center rounded-xl border bg-background transition focus-within:ring-2 ${focusClasses}`}>
        <Search className="ml-4 h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showSuggestions}
          aria-controls={listboxId}
          aria-describedby={selectionStatusId}
          aria-invalid={Boolean(inputValue.trim()) && !isSelected && !open && !loading}
          value={inputValue}
          onChange={(event) => handleChange(event.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => { if (!isSelected) setOpen(true); }}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          className="min-h-12 min-w-0 flex-1 bg-transparent px-3 text-base outline-none"
        />
        {loading ? (
          <Loader2 className="mr-4 h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
        ) : isSelected ? (
          <Check className={`mr-4 h-4 w-4 shrink-0 ${selectedIcon}`} />
        ) : inputValue ? (
          <button type="button" onClick={clearSelection} aria-label="Limpiar localidad"
            className="mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {!inputValue && !isSelected && !open && (
        <button type="button" onClick={() => handleSelect(DEFAULT_LOCALITY)}
          className={`mt-2 flex min-h-11 w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors hover:opacity-80 ${selectedClasses}`}>
          <MapPin className={`h-4 w-4 shrink-0 ${selectedIcon}`} />
          <span className="text-sm font-semibold">General Pico, La Pampa</span>
          <span className="ml-auto text-xs opacity-80">Opción frecuente</span>
        </button>
      )}

      {/* Escribir no confirma nada. El valor se guarda solo al tocar una sugerencia. */}
      <div id={selectionStatusId} className="mt-2" aria-live="polite">
        {isSelected ? (
          <div className={`flex items-start gap-2 text-sm ${selectedIcon}`}>
            <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span><strong>Procedencia confirmada.</strong> Se guardará {selectedValue}.</span>
          </div>
        ) : inputValue.trim() ? (
          <div className="flex items-start gap-2 text-sm text-amber-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>Sin confirmar.</strong> Tocá una localidad del desplegable
              (o seleccioná con las flechas y Enter). El texto escrito a mano no se guarda.
            </span>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Escribí para buscar y <strong>seleccioná una opción</strong> de la lista.
          </p>
        )}
      </div>

      {showSuggestions && (
        <div id={listboxId} role="listbox" aria-label="Localidades disponibles"
          className="absolute z-50 mt-2 max-h-72 w-full overflow-y-auto rounded-xl border bg-background shadow-lg">
          {!inputValue.trim() && (
            <p className="px-4 pb-2 pt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {recents.length ? "Frecuentes y usadas recientemente" : "Opción frecuente"}
            </p>
          )}
          {loading ? (
            <div className="flex items-center gap-2 px-4 py-4 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Buscando localidades...
            </div>
          ) : searchError ? (
            <div className="space-y-2 px-4 py-4 text-sm text-muted-foreground">
              <p>No se pudo consultar el listado de localidades.</p>
              <button type="button" onClick={() => setRetry((n) => n + 1)}
                className="rounded-lg border px-3 py-2 font-medium text-foreground hover:bg-muted">Reintentar</button>
            </div>
          ) : inputValue.trim() && parsed.city.length < 2 ? (
            <div className="px-4 py-4 text-sm text-muted-foreground">Escribí al menos 2 letras de la localidad.</div>
          ) : listOptions.length === 0 ? (
            <div className="px-4 py-4 text-sm text-muted-foreground">
              No se encontraron localidades. Probá escribiendo solo el nombre de la ciudad.
            </div>
          ) : (
            <div className="p-1.5">
              {listOptions.map((option, index) => (
                <button key={`${option.id}-${option.provincia}`} type="button" role="option"
                  aria-selected={index === activeIndex}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => handleSelect(option)}
                  className={`flex w-full items-start gap-3 rounded-lg px-3 py-3 text-left transition-colors ${
                    index === activeIndex ? selectedClasses : "hover:bg-muted"
                  }`}>
                  <MapPin className={`mt-0.5 h-4 w-4 shrink-0 ${index === activeIndex ? selectedIcon : "text-muted-foreground"}`} />
                  <span className="min-w-0">
                    <span className="block font-medium">{option.nombre}</span>
                    <span className="block text-sm text-muted-foreground">{option.provincia}</span>
                  </span>
                  {index === activeIndex && <Check className={`ml-auto h-4 w-4 shrink-0 ${selectedIcon}`} />}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
