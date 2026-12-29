"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type PointerEvent as ReactPointerEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, CalendarDays, ChevronLeft, Compass, Globe2, Layers3,
  Loader2, MapPin, MapPinned, RotateCcw, Users, ZoomIn, ZoomOut,
  Maximize2, Minimize2, Move, LocateFixed, X,
} from "lucide-react";

export type OriginSummary = {
  procedencia: string;
  ingresos: number;
  visitantes: number;
};

type Props = {
  rows: OriginSummary[];
  initialFrom: string;
  initialTo: string;
  initialType: "" | "GENERAL" | "INSTITUCION";
};

type GeoFeature = {
  type: "Feature";
  properties?: Record<string, unknown>;
  geometry?: { type: "Polygon" | "MultiPolygon"; coordinates: unknown } | null;
};
type GeoJson = { type: "FeatureCollection"; features: GeoFeature[] };
type GeoProvince = { name: string; path: string };
type Pair = [number, number];
type Ring = Pair[];
type Polygon = Ring[];

type OriginClassification =
  | { scope: "ARGENTINA"; provincia: string; localidad: string | null }
  | { scope: "EXTERIOR"; pais: string; ciudad: string | null }
  | { scope: "SIN_IDENTIFICAR" };

type PlaceCount = { nombre: string; ingresos: number; visitantes: number };
type ProvinceCount = PlaceCount & {
  localidades: PlaceCount[];
  sinLocalidad: PlaceCount;
  procedencias_distintas: number;
};
type CountryCount = PlaceCount & { ciudades: PlaceCount[] };
type GeocodedPoint = { nombre: string; lat: number; lon: number };
type LocalityPoint = GeocodedPoint & { provincia: string; visitantes: number; ingresos: number };
type CatalogResult = {
  puntos: GeocodedPoint[];
  completo: boolean;
  fuentes: { indec: boolean; bahra: boolean } | null;
};
type LoadProgress = { done: number; total: number; failed: number; partial: number };
type ViewTransform = { x: number; y: number; scale: number };
type ScreenPoint = { x: number; y: number };
type PopupAnchor = { x: number; y: number; below: boolean };
const BASE_WIDTH = 530;
const BASE_HEIGHT = 830;
const MAX_ZOOM = 24;
const GEO_CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
const GEO_CACHE_PREFIX = "rnu_georef_provincia_v6_villamaza:";
function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
function clampTransform(next: ViewTransform): ViewTransform {
  const { scale } = next;
  const marginX = 120, marginY = 160;
  return {
    scale,
    x: clamp(next.x, marginX - BASE_WIDTH * scale, BASE_WIDTH - marginX),
    y: clamp(next.y, marginY - BASE_HEIGHT * scale, BASE_HEIGHT - marginY),
  };
}
function readGeorefCache(province: string): GeocodedPoint[] | null {
  try {
    const raw = sessionStorage.getItem(GEO_CACHE_PREFIX + province);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { until?: number; puntos?: GeocodedPoint[] };
    if (!saved.until || saved.until < Date.now() || !Array.isArray(saved.puntos)) return null;
    return saved.puntos;
  } catch { return null; }
}
function saveGeorefCache(province: string, puntos: GeocodedPoint[]) {
  try { sessionStorage.setItem(GEO_CACHE_PREFIX + province,
    JSON.stringify({ until: Date.now() + GEO_CACHE_TTL, puntos })); }
  catch { /* El mapa funciona igualmente si el navegador impide guardar caché. */ }
}

const PROVINCES = [
  "Buenos Aires", "Catamarca", "Chaco", "Chubut", "Córdoba", "Corrientes",
  "Entre Ríos", "Formosa", "Jujuy", "La Pampa", "La Rioja", "Mendoza",
  "Misiones", "Neuquén", "Río Negro", "Salta", "San Juan", "San Luis",
  "Santa Cruz", "Santa Fe", "Santiago del Estero", "Tucumán",
  "Tierra del Fuego", "Ciudad Autónoma de Buenos Aires",
];

// Los países se reconocen SOLO si están identificados explícitamente en el texto.
// Una ciudad suelta como "Santiago" no se adjudica a ningún país.
const COUNTRIES: Record<string, string> = {
  brasil: "Brasil", brazil: "Brasil", uruguay: "Uruguay", chile: "Chile",
  paraguay: "Paraguay", bolivia: "Bolivia", peru: "Perú", colombia: "Colombia",
  ecuador: "Ecuador", venezuela: "Venezuela", guyana: "Guyana", surinam: "Surinam",
  mexico: "México", "estados unidos": "Estados Unidos", eeuu: "Estados Unidos",
  usa: "Estados Unidos", canada: "Canadá", espana: "España", portugal: "Portugal",
  italia: "Italia", francia: "Francia", alemania: "Alemania", reino_unido: "Reino Unido",
  "reino unido": "Reino Unido", inglaterra: "Reino Unido", suiza: "Suiza",
  holanda: "Países Bajos", "paises bajos": "Países Bajos", belgica: "Bélgica",
  austria: "Austria", suecia: "Suecia", noruega: "Noruega", dinamarca: "Dinamarca",
  irlanda: "Irlanda", polonia: "Polonia", rusia: "Rusia", ucrania: "Ucrania",
  china: "China", japon: "Japón", corea: "Corea", "corea del sur": "Corea del Sur",
  india: "India", israel: "Israel", turquia: "Turquía", australia: "Australia",
  "nueva zelanda": "Nueva Zelanda", sudafrica: "Sudáfrica", egipto: "Egipto",
  costa_rica: "Costa Rica", "costa rica": "Costa Rica", panama: "Panamá",
  cuba: "Cuba", "republica dominicana": "República Dominicana", guatemala: "Guatemala",
};

function normalize(s: unknown) {
  return String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function canonicalProvince(name: unknown): string | null {
  const s = normalize(name);
  if (["caba", "capital federal", "ciudad de buenos aires", "ciudad autonoma de buenos aires", "c a b a"].includes(s)) {
    return "Ciudad Autónoma de Buenos Aires";
  }
  if (s === "bs as" || s === "pcia de buenos aires" || s === "provincia de buenos aires") return "Buenos Aires";
  if (s.startsWith("tierra del fuego")) return "Tierra del Fuego";
  const withoutProvincia = s.replace(/^provincia (de |del )?/, "");
  return PROVINCES.find(p => normalize(p) === s || normalize(p) === withoutProvincia) || null;
}

function classifyOrigin(input: unknown): OriginClassification {
  const raw = String(input ?? "").trim();
  if (!raw) return { scope: "SIN_IDENTIFICAR" };
  // Separadores muy comunes de las procedencias; no se parte "General Pico".
  const fragments = raw.split(/\s*[,;|/]\s*|\s+-\s+/).map(x => x.trim()).filter(Boolean);
  if (!fragments.length) return { scope: "SIN_IDENTIFICAR" };
  if (normalize(fragments[fragments.length - 1]) === "argentina") fragments.pop();
  if (!fragments.length) return { scope: "SIN_IDENTIFICAR" };
  const suffix = normalize(fragments[fragments.length - 1]);
  const foreign = COUNTRIES[suffix] || COUNTRIES[suffix.replace(/ /g, "_")];
  if (foreign) {
    return { scope: "EXTERIOR", pais: foreign, ciudad: fragments.length > 1 ? fragments.slice(0, -1).join(", ") : null };
  }
  const province = canonicalProvince(fragments[fragments.length - 1]);
  if (province) {
    return { scope: "ARGENTINA", provincia: province, localidad: fragments.length > 1 ? fragments.slice(0, -1).join(", ") : null };
  }
  return { scope: "SIN_IDENTIFICAR" };
}

function place(map: Map<string, PlaceCount>, key: string, display: string, row: OriginSummary) {
  const old = map.get(key);
  if (old) { old.ingresos += row.ingresos; old.visitantes += row.visitantes; }
  else map.set(key, { nombre: display, ingresos: row.ingresos, visitantes: row.visitantes });
}

function aggregate(rows: OriginSummary[]) {
  type InternalProvince = {
    ingresos: number; visitantes: number;
    localities: Map<string, PlaceCount>; without: PlaceCount; origins: Set<string>;
  };
  type InternalCountry = { ingresos: number; visitantes: number; cities: Map<string, PlaceCount> };
  const provinceMap = new Map<string, InternalProvince>();
  const countryMap = new Map<string, InternalCountry>();
  const unknownMap = new Map<string, PlaceCount>();
  let totalVisitors = 0, totalRecords = 0, unknownVisitors = 0, unknownRecords = 0;
  let foreignVisitors = 0, foreignRecords = 0;
  for (const row of rows) {
    totalVisitors += row.visitantes;
    totalRecords += row.ingresos;
    const cls = classifyOrigin(row.procedencia);
    if (cls.scope === "ARGENTINA") {
      let province = provinceMap.get(cls.provincia);
      if (!province) {
        province = { ingresos: 0, visitantes: 0, localities: new Map(),
          without: { nombre: "Localidad sin especificar", ingresos: 0, visitantes: 0 }, origins: new Set() };
        provinceMap.set(cls.provincia, province);
      }
      province.ingresos += row.ingresos; province.visitantes += row.visitantes;
      province.origins.add(normalize(row.procedencia));
      if (cls.localidad) place(province.localities, normalize(cls.localidad), cls.localidad, row);
      else { province.without.ingresos += row.ingresos; province.without.visitantes += row.visitantes; }
    } else if (cls.scope === "EXTERIOR") {
      foreignVisitors += row.visitantes; foreignRecords += row.ingresos;
      let country = countryMap.get(cls.pais);
      if (!country) { country = { ingresos: 0, visitantes: 0, cities: new Map() }; countryMap.set(cls.pais, country); }
      country.ingresos += row.ingresos; country.visitantes += row.visitantes;
      place(country.cities, normalize(cls.ciudad || "sin ciudad"), cls.ciudad || "Ciudad sin especificar", row);
    } else {
      unknownVisitors += row.visitantes; unknownRecords += row.ingresos;
      place(unknownMap, normalize(row.procedencia) || "sin especificar", row.procedencia.trim() || "Sin especificar", row);
    }
  }
  const byVisitors = (a: PlaceCount, b: PlaceCount) => b.visitantes - a.visitantes || a.nombre.localeCompare(b.nombre, "es");
  const provinces: ProvinceCount[] = [...provinceMap].map(([nombre, p]) => ({
    nombre, ingresos: p.ingresos, visitantes: p.visitantes,
    localidades: [...p.localities.values()].sort(byVisitors),
    sinLocalidad: p.without, procedencias_distintas: p.origins.size,
  })).sort(byVisitors);
  const countries: CountryCount[] = [...countryMap].map(([nombre, c]) => ({
    nombre, ingresos: c.ingresos, visitantes: c.visitantes,
    ciudades: [...c.cities.values()].sort(byVisitors),
  })).sort(byVisitors);
  const unknowns = [...unknownMap.values()].sort(byVisitors);
  return { provinces, countries, unknowns, totalVisitors, totalRecords,
    unknownVisitors, unknownRecords, foreignVisitors, foreignRecords };
}

function nameFromFeature(feature: GeoFeature): string | null {
  const p = feature.properties || {};
  const candidates = [p.nombre, p.NOMBRE, p.name, p.NAME, p.provincia,
    p.provincia_nombre, p.nombre_provincia, p.nom_prov,
    p.NAM, p.NOM_PROV, p.nombre_completo];
  for (const item of candidates) {
    if (typeof item === "string") {
      const canonical = canonicalProvince(item);
      if (canonical) return canonical;
    }
    if (item && typeof item === "object" && "nombre" in item) {
      const canonical = canonicalProvince((item as { nombre?: string }).nombre);
      if (canonical) return canonical;
    }
  }
  return null;
}

function xy([longitude, latitude]: Pair): [number, number] {
  // Mantener la misma proyección que V1 para superponer los puntos verificados.
  return [(longitude + 75) * 22, (-latitude - 20) * 22];
}
function buildFeaturePath(feature: GeoFeature): string {
  if (!feature.geometry) return "";
  const coords = feature.geometry.coordinates as Polygon | Polygon[];
  const polygons: Polygon[] = feature.geometry.type === "Polygon" ? [coords as Polygon] : coords as Polygon[];
  return polygons.flatMap(polygon => polygon.map(ring => {
    if (!Array.isArray(ring) || ring.length < 3) return "";
    const valid = ring.filter((pt): pt is Pair => Array.isArray(pt) && pt.length >= 2 &&
      Number.isFinite(pt[0]) && Number.isFinite(pt[1]));
    if (valid.length < 3) return "";
    if (valid.some(([, lat]) => lat < -60) && !valid.some(([, lat]) => lat > -57)) return "";
    const mainland = valid.filter(([lon, lat]) => lon >= -76 && lon <= -52 && lat >= -57 && lat <= -20);
    if (mainland.length < 3 || mainland.length < valid.length * 0.5) return "";
    const points: Pair[] = [mainland[0]];
    for (let i = 1; i < mainland.length - 1; i++) {
      const [px, py] = points[points.length - 1];
      const [x, y] = mainland[i];
      if ((x - px) ** 2 + (y - py) ** 2 > 0.0016) points.push(mainland[i]);
    }
    points.push(mainland[mainland.length - 1]);
    return points.map((p, i) => {
      const [x, y] = xy(p);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(" ") + " Z";
  })).filter(Boolean).join(" ");
}
function prepareGeoJson(geo: GeoJson): GeoProvince[] {
  const paths = new Map<string, string[]>();
  for (const feature of geo.features || []) {
    const name = nameFromFeature(feature);
    if (!name || !feature.geometry) continue;
    const path = buildFeaturePath(feature);
    if (!path) continue;
    paths.set(name, [...(paths.get(name) || []), path]);
  }
  return [...paths.entries()].map(([name, p]) => ({ name, path: p.join(" ") }));
}
function argentinaDate(date: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
function fmt(num: number) { return num.toLocaleString("es-AR"); }
function intensity(visitors: number, max: number) {
  if (!visitors || max <= 0) return "#edf2ee";
  const value = Math.log1p(visitors) / Math.log1p(max);
  if (value < 0.18) return "#bbf7d0";
  if (value < 0.36) return "#86efac";
  if (value < 0.55) return "#4ade80";
  if (value < 0.75) return "#16a34a";
  return "#047857";
}

export default function MapaProcedenciasClient({ rows, initialFrom, initialTo, initialType }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [desde, setDesde] = useState(initialFrom);
  const [hasta, setHasta] = useState(initialTo);
  const [tipo, setTipo] = useState(initialType);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedLocality, setSelectedLocality] = useState<string | null>(null);
  const [selectedLocalityProvince, setSelectedLocalityProvince] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [geometry, setGeometry] = useState<GeoProvince[]>([]);
  const [mapError, setMapError] = useState("");
  const [mapLoading, setMapLoading] = useState(true);
  // Desmarcado al abrir: se conserva la vista nacional original sin puntos.
  // Marcado: se muestran los puntos de TODAS las provincias.
  // Desmarcado + provincia seleccionada: se muestran los puntos solo de esa provincia.
  const [showPoints, setShowPoints] = useState(false);
  const [nationwideCatalogs, setNationwideCatalogs] = useState<Record<string, GeocodedPoint[]>>({});
  const [nationwideLoading, setNationwideLoading] = useState(false);
  // Los puntos nacionales se revelan juntos, nunca a medida que responde cada provincia.
  const [nationwideReady, setNationwideReady] = useState(false);
  const [nationwideProgress, setNationwideProgress] = useState<LoadProgress>({ done: 0, total: 0, failed: 0, partial: 0 });
  const [pointsLoading, setPointsLoading] = useState(false);
  const [points, setPoints] = useState<GeocodedPoint[]>([]);
  const [pointsProvince, setPointsProvince] = useState<string | null>(null);
  const [pointsError, setPointsError] = useState("");
  const [catalogIncomplete, setCatalogIncomplete] = useState(false);
  const [catalogSources, setCatalogSources] = useState<{ indec: boolean; bahra: boolean } | null>(null);
  const [showUnmapped, setShowUnmapped] = useState(false);
  const [view, setView] = useState<ViewTransform>({ x: 0, y: 0, scale: 1 });
  const [dragging, setDragging] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const fullMapRef = useRef<HTMLDivElement>(null);
  const pathRefs = useRef(new Map<string, SVGPathElement>());
  const markerRefs = useRef(new Map<string, SVGCircleElement>());
  const [popupAnchor, setPopupAnchor] = useState<PopupAnchor | null>(null);
  const activePointers = useRef(new Map<number, ScreenPoint>());
  const pointerStarts = useRef(new Map<number, ScreenPoint>());
  const pinchRef = useRef<{ distance: number; center: ScreenPoint } | null>(null);
  const dragStarted = useRef(false);
  const lastDragEndedAt = useRef(0);
  const [showAllUnknowns, setShowAllUnknowns] = useState(false);
  const [expandedCountry, setExpandedCountry] = useState<string | null>(null);
  const cache = useRef(new Map<string, GeocodedPoint[]>());
  // Una consulta por provincia como máximo, compartida entre el detalle y la vista nacional.
  const inflightCatalogs = useRef(new Map<string, Promise<CatalogResult>>());

  const fetchProvinceCatalog = useCallback((province: string): Promise<CatalogResult> => {
    const cached = cache.current.get(province) || readGeorefCache(province);
    if (cached) {
      cache.current.set(province, cached);
      return Promise.resolve({ puntos: cached, completo: true, fuentes: null });
    }
    const running = inflightCatalogs.current.get(province);
    if (running) return running;
    const task: Promise<CatalogResult> = (async () => {
      const response = await fetch(`/api/rnu/geocodificar?provincia=${encodeURIComponent(province)}&v=6`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`Error al obtener ${province}: HTTP ${response.status}`);
      const json = await response.json() as {
        puntos?: GeocodedPoint[];
        completo?: boolean;
        fuentes?: { indec: boolean; bahra: boolean };
      };
      if (!Array.isArray(json.puntos)) throw new Error(`Catálogo inválido: ${province}`);
      const valid = json.puntos.filter(p => typeof p.nombre === "string" &&
        Number.isFinite(p.lat) && Number.isFinite(p.lon));
      if (json.completo !== false) {
        cache.current.set(province, valid);
        saveGeorefCache(province, valid);
      }
      return { puntos: valid, completo: json.completo !== false, fuentes: json.fuentes || null };
    })().finally(() => { inflightCatalogs.current.delete(province); });
    inflightCatalogs.current.set(province, task);
    return task;
  }, []);

  useEffect(() => { setDesde(initialFrom); setHasta(initialTo); setTipo(initialType); },
    [initialFrom, initialTo, initialType]);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function load() {
      for (const source of ["/argentina-provincias.geojson", "/api/rnu/provincias"]) {
        try {
          const res = await fetch(source, { signal: controller.signal });
          if (!res.ok) continue;
          const geo = await res.json() as GeoJson;
          if (geo.type !== "FeatureCollection" || !Array.isArray(geo.features)) continue;
          const parsed = prepareGeoJson(geo);
          if (parsed.length < 10) continue;
          if (active) { setGeometry(parsed); setMapLoading(false); setMapError(""); }
          return;
        } catch { /* Intentar siguiente fuente cartográfica. */ }
      }
      if (active) {
        setMapError("No se pudo cargar el mapa provincial. Los rankings y las localidades siguen disponibles.");
        setMapLoading(false);
      }
    }
    void load();
    return () => { active = false; controller.abort(); };
  }, []);

  const stats = useMemo(() => aggregate(rows), [rows]);
  const byProvince = useMemo(() => new Map(stats.provinces.map(p => [p.nombre, p])), [stats.provinces]);
  const selectedRow = selected ? byProvince.get(selected) : undefined;
  const maxVisitors = stats.provinces[0]?.visitantes || 0;
  const locatedVisitors = stats.provinces.reduce((a, p) => a + p.visitantes, 0);
  // Detalle provincial: mantenemos la consulta existente, aun si el check nacional está apagado.
  useEffect(() => {
    if (!selected) {
      setPoints([]);
      setPointsProvince(null);
      setPointsError("");
      setCatalogIncomplete(false);
      setCatalogSources(null);
      setPointsLoading(false);
      return;
    }
    let active = true;
    const province = selected;
    const immediate = cache.current.get(province) || readGeorefCache(province);
    if (!immediate) {
      setPoints([]);
      setPointsProvince(null);
    }
    setPointsError("");
    setPointsLoading(!immediate);
    void fetchProvinceCatalog(province).then(result => {
      if (!active) return;
      setPoints(result.puntos);
      setPointsProvince(province);
      setCatalogIncomplete(!result.completo);
      setCatalogSources(result.fuentes);
      setPointsLoading(false);
    }).catch(() => {
      if (!active) return;
      setPointsError("No fue posible cargar las coordenadas oficiales. Podés seguir consultando la tabla.");
      setPoints([]);
      setPointsProvince(null);
      setPointsLoading(false);
    });
    return () => { active = false; };
  }, [selected, fetchProvinceCatalog]);

  // Capa nacional: una sola publicación de puntos cuando termina la carga.
  // Las consultas siguen limitadas a 3 provincias en paralelo y se reutiliza su caché.
  // El progreso se actualiza, pero no se dibujan resultados parciales.
  const provincesWithLocalities = useMemo(() => stats.provinces
    .filter(p => p.localidades.length > 0).map(p => p.nombre), [stats.provinces]);
  const provinceNamesKey = provincesWithLocalities.join("|");
  useEffect(() => {
    if (!showPoints) {
      setNationwideLoading(false);
      setNationwideReady(false);
      return;
    }
    let active = true;
    const names = provinceNamesKey ? provinceNamesKey.split("|") : [];
    let next = 0;
    let completed = 0;
    let failed = 0;
    let partial = 0;
    const collected: Record<string, GeocodedPoint[]> = {};
    setNationwideReady(false);
    setNationwideProgress({ done: 0, total: names.length, failed: 0, partial: 0 });
    setNationwideLoading(names.length > 0);
    const worker = async () => {
      while (active && next < names.length) {
        const province = names[next++];
        try {
          const result = await fetchProvinceCatalog(province);
          if (!active) return;
          collected[province] = result.puntos;
          if (!result.completo) partial += 1;
        } catch {
          if (!active) return;
          failed += 1;
        }
        completed += 1;
        if (active) setNationwideProgress({ done: completed, total: names.length, failed, partial });
      }
    };
    void Promise.all(Array.from({ length: Math.min(3, names.length) }, worker))
      .then(() => {
        if (!active) return;
        // Una actualización de datos y una sola aparición de puntos.
        setNationwideCatalogs(collected);
        setNationwideReady(true);
      })
      .finally(() => { if (active) setNationwideLoading(false); });
    return () => { active = false; };
  }, [showPoints, provinceNamesKey, fetchProvinceCatalog]);

  const pointsByName = useMemo(() => new Map((selected === pointsProvince ? points : [])
    .map(p => [normalize(p.nombre), p] as const)), [points, pointsProvince, selected]);
  const mappedLocalities = useMemo<LocalityPoint[]>(() => (selectedRow?.localidades || [])
    .flatMap(local => {
      const coordinate = pointsByName.get(normalize(local.nombre));
      return coordinate && selected ? [{ ...coordinate, nombre: local.nombre, provincia: selected,
        visitantes: local.visitantes, ingresos: local.ingresos }] : [];
    }), [selectedRow, pointsByName, selected]);

  const nationwidePoints = useMemo<LocalityPoint[]>(() => stats.provinces.flatMap(province => {
    const catalogue = nationwideCatalogs[province.nombre];
    if (!catalogue) return [];
    const coordinates = new Map(catalogue.map(p => [normalize(p.nombre), p] as const));
    return province.localidades.flatMap(local => {
      const match = coordinates.get(normalize(local.nombre));
      return match ? [{ ...match, provincia: province.nombre, nombre: local.nombre,
        visitantes: local.visitantes, ingresos: local.ingresos }] : [];
    });
  }), [stats.provinces, nationwideCatalogs]);
  // En modo nacional no aparecen puntos hasta que se procesaron todas las provincias.
  // En modo provincial sigue funcionando exactamente como antes.
  const visiblePoints = showPoints
    ? (nationwideReady ? nationwidePoints : [])
    : mappedLocalities;
  const maxDotVisitors = Math.max(1, ...visiblePoints.map(p => p.visitantes));
  const unmappedLocalities = useMemo(() => (selectedRow?.localidades || []).filter(
    local => !pointsByName.has(normalize(local.nombre))), [selectedRow, pointsByName]);

  // El detalle usa los mismos totales ya calculados para el listado.
  // No solicita datos nuevos ni vuelve a consultar Supabase/Georef.
  const popupLocality = selectedLocality && selectedLocalityProvince
    ? visiblePoints.find(p => p.provincia === selectedLocalityProvince &&
        normalize(p.nombre) === normalize(selectedLocality))
    : undefined;

  // Anclar el popup HTML sobre el punto real dibujado. getBoundingClientRect
  // contempla el zoom, el desplazamiento, el SVG responsive y pantalla completa.
  useLayoutEffect(() => {
    if (!popupLocality) {
      setPopupAnchor(null);
      return;
    }
    const container = fullMapRef.current;
    const marker = markerRefs.current.get(`${popupLocality.provincia}:${normalize(popupLocality.nombre)}`);
    if (!container || !marker) {
      setPopupAnchor(null);
      return;
    }

    const update = () => {
      const mapBox = container.getBoundingClientRect();
      const dotBox = marker.getBoundingClientRect();
      if (mapBox.width < 1 || mapBox.height < 1 || dotBox.width < 1) {
        setPopupAnchor(null);
        return;
      }
      const originalX = dotBox.left + dotBox.width / 2 - mapBox.left;
      const originalY = dotBox.top + dotBox.height / 2 - mapBox.top;
      // Si el usuario aleja o arrastra el mapa fuera del área visible,
      // ocultamos temporalmente el popup sin borrar la selección.
      if (originalX < -12 || originalX > mapBox.width + 12 ||
          originalY < -12 || originalY > mapBox.height + 12) {
        setPopupAnchor(null);
        return;
      }
      const halfWidth = Math.min(130, Math.max(0, mapBox.width / 2 - 10));
      const x = clamp(originalX, halfWidth, mapBox.width - halfWidth);
      const below = originalY < 164;
      const y = originalY + (below ? 17 : -17);
      setPopupAnchor(prev => prev && Math.abs(prev.x - x) < 0.5 &&
        Math.abs(prev.y - y) < 0.5 && prev.below === below
        ? prev : { x, y, below });
    };

    update();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    observer?.observe(container);
    window.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [popupLocality, view, isFullscreen]);


  // Navegación del mapa por coordenadas SVG reales: zoom sin deformar provincias.
  function screenToMap(clientX: number, clientY: number): ScreenPoint {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return { x: BASE_WIDTH / 2, y: BASE_HEIGHT / 2 };
    const point = svg.createSVGPoint();
    point.x = clientX; point.y = clientY;
    const result = point.matrixTransform(matrix.inverse());
    return { x: result.x, y: result.y };
  }
  function zoomAt(factor: number, center: ScreenPoint) {
    setView(current => {
      const scale = clamp(current.scale * factor, 1, MAX_ZOOM);
      const k = scale / current.scale;
      return clampTransform({
        scale,
        x: center.x - (center.x - current.x) * k,
        y: center.y - (center.y - current.y) * k,
      });
    });
  }
  function zoomButton(factor: number) {
    zoomAt(factor, { x: BASE_WIDTH / 2, y: BASE_HEIGHT / 2 });
  }
  function resetView() { setView({ x: 0, y: 0, scale: 1 }); }

  function toggleNationalPoints(enabled: boolean) {
    // La máscara comienza en el mismo clic, antes de lanzar las consultas.
    setNationwideReady(false);
    setNationwideProgress({ done: 0, total: 0, failed: 0, partial: 0 });
    setShowPoints(enabled);
    setSelectedLocality(null);
    setSelectedLocalityProvince(null);
    // El check nacional debe enseñar el país completo, incluso si antes
    // estábamos acercados a Buenos Aires, La Pampa u otra provincia.
    if (enabled) {
      setSelected(null);
      resetView();
    }
  }

  // Volver al mapa completo sin salir de pantalla completa ni cambiar filtros.
  // No usar chooseProvince(null): esa función alterna selecciones y tiene
  // protección contra arrastres que podría impedir restablecer el mapa.
  function resetMapToArgentina() {
    setSelected(null);
    setSelectedLocality(null);
    setSelectedLocalityProvince(null);
    setPopupAnchor(null);
    setShowPoints(false);
    setNationwideReady(false);
    setHovered(null);
    setShowUnmapped(false);
    setPointsError("");
    setPointsLoading(false);
    resetView();
  }

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    function handleWheel(event: WheelEvent) {
      event.preventDefault();
      zoomAt(event.deltaY < 0 ? 1.17 : 1 / 1.17, screenToMap(event.clientX, event.clientY));
    }
    svg.addEventListener("wheel", handleWheel, { passive: false });
    return () => svg.removeEventListener("wheel", handleWheel);
    // La raíz SVG aparece al terminar la carga inicial.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapLoading, mapError]);

  useEffect(() => {
    function onFullscreenChange() {
      setIsFullscreen(document.fullscreenElement === fullMapRef.current);
    }
    function onEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && !document.fullscreenElement) setIsFullscreen(false);
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("keydown", onEscape);
    };
  }, []);
  async function toggleFullscreen() {
    const element = fullMapRef.current;
    if (!element) return;
    if (document.fullscreenElement === element) {
      await document.exitFullscreen();
      return;
    }
    if (isFullscreen) { setIsFullscreen(false); return; }
    try {
      if (!element.requestFullscreen) throw new Error("Fullscreen no disponible");
      await element.requestFullscreen();
    } catch { setIsFullscreen(true); } // Modo pantalla completa visual en navegadores sin la API.
  }

  function pointerSnapshot(): { distance: number; center: ScreenPoint } | null {
    const two = Array.from(activePointers.current.values());
    if (two.length < 2) return null;
    const a = two[0], b = two[1];
    return {
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  }
  function handlePointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const location = { x: event.clientX, y: event.clientY };
    activePointers.current.set(event.pointerId, location);
    pointerStarts.current.set(event.pointerId, location);
    if (activePointers.current.size >= 2) {
      pinchRef.current = pointerSnapshot();
      dragStarted.current = true;
      setDragging(true);
    }
  }
  function handlePointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const previous = activePointers.current.get(event.pointerId);
    if (!previous) return;
    const current = { x: event.clientX, y: event.clientY };
    activePointers.current.set(event.pointerId, current);
    if (activePointers.current.size >= 2) {
      const next = pointerSnapshot(), prior = pinchRef.current;
      if (prior && next) {
        const before = screenToMap(prior.center.x, prior.center.y);
        const after = screenToMap(next.center.x, next.center.y);
        setView(view => {
          const scale = clamp(view.scale * next.distance / prior.distance, 1, MAX_ZOOM);
          const k = scale / view.scale;
          return clampTransform({
            scale,
            x: before.x - (before.x - view.x) * k + after.x - before.x,
            y: before.y - (before.y - view.y) * k + after.y - before.y,
          });
        });
      }
      pinchRef.current = next;
      return;
    }
    const start = pointerStarts.current.get(event.pointerId) || previous;
    if (Math.hypot(current.x - start.x, current.y - start.y) > 5) {
      if (!dragStarted.current) {
        dragStarted.current = true;
        setDragging(true);
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Opcional */ }
      }
    }
    if (dragStarted.current) {
      const oldPos = screenToMap(previous.x, previous.y);
      const newPos = screenToMap(current.x, current.y);
      setView(view => clampTransform({ ...view,
        x: view.x + newPos.x - oldPos.x,
        y: view.y + newPos.y - oldPos.y,
      }));
    }
  }
  function handlePointerEnd(event: ReactPointerEvent<SVGSVGElement>) {
    activePointers.current.delete(event.pointerId);
    pointerStarts.current.delete(event.pointerId);
    pinchRef.current = activePointers.current.size >= 2 ? pointerSnapshot() : null;
    if (dragStarted.current) lastDragEndedAt.current = Date.now();
    if (activePointers.current.size === 0) {
      dragStarted.current = false;
      setDragging(false);
    }
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch { /* Opcional */ }
  }
  function fitProvince(province: string) {
    const path = pathRefs.current.get(province);
    if (!path) return;
    try {
      const box = path.getBBox();
      if (!box.width || !box.height) return;
      const scale = clamp(Math.min(BASE_WIDTH / box.width, BASE_HEIGHT / box.height) * 0.79, 1.05, MAX_ZOOM);
      const centerX = box.x + box.width / 2, centerY = box.y + box.height / 2;
      setView(clampTransform({ scale,
        x: BASE_WIDTH / 2 - scale * centerX,
        y: BASE_HEIGHT / 2 - scale * centerY }));
    } catch { /* No bloquear selección por falta de geometría. */ }
  }
  useEffect(() => {
    if (selected && geometry.length) fitProvince(selected);
    // Al cargar geometría se ajusta la provincia seleccionada si ya existía.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, geometry]);
  function chooseProvince(province: string | null) {
    if (Date.now() - lastDragEndedAt.current < 180) return;
    const next = selected === province ? null : province;
    setSelected(next);
    setSelectedLocality(null);
    setSelectedLocalityProvince(null);
    setShowUnmapped(false);
    setPointsError("");
    setPointsLoading(Boolean(next && !cache.current.has(next) && !readGeorefCache(next)));
    if (!next) resetView();
  }
  function focusLocality(name: string, province: string | null = selected) {
    if (!province) return;
    const point = visiblePoints.find(p => p.provincia === province && normalize(p.nombre) === normalize(name));
    if (!point) return;
    setSelectedLocality(name);
    setSelectedLocalityProvince(province);
    const [cx, cy] = xy([point.lon, point.lat]);
    const scale = clamp(Math.max(view.scale, 9), 1, MAX_ZOOM);
    setView(clampTransform({ scale,
      x: BASE_WIDTH / 2 - cx * scale,
      y: BASE_HEIGHT / 2 - cy * scale }));
  }
  function navigate(from: string, to: string, type: string) {
    const params = new URLSearchParams();
    if (from) params.set("desde", from);
    if (to) params.set("hasta", to);
    if (type) params.set("tipo", type);
    const query = params.toString();
    startTransition(() => router.replace(`/dashboard/rnu/mapa-procedencias${query ? `?${query}` : ""}`, { scroll: false }));
  }
  function last30() {
    const d = new Date(); d.setDate(d.getDate() - 29);
    const from = argentinaDate(d), to = argentinaDate(new Date());
    setDesde(from); setHasta(to); navigate(from, to, tipo);
  }
  function allHistory() { setDesde(""); setHasta(""); navigate("", "", tipo); }
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/dashboard/rnu" className="mb-5 inline-flex min-h-11 items-center gap-2 rounded-xl border bg-background px-4 text-sm font-semibold hover:bg-muted">
            <ArrowLeft className="h-4 w-4" /> Volver
          </Link>
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-emerald-100 p-3 text-emerald-700"><MapPinned className="h-6 w-6" /></span>
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Mapa de procedencias</h1>
              <p className="mt-1 text-sm text-muted-foreground sm:text-base">De qué provincias, localidades y países llegan los visitantes de la reserva.</p>
            </div>
          </div>
        </div>
        {isPending && <span className="inline-flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Actualizando…</span>}
      </div>

      <section className="mb-5 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto_auto]">
          <label className="text-sm font-medium">Tipo de ingreso
            <select value={tipo} onChange={(e: { target: { value: string } }) => {
              const value = e.target.value as "" | "GENERAL" | "INSTITUCION";
              setTipo(value); navigate(desde, hasta, value);
            }} className="mt-2 min-h-11 w-full rounded-xl border bg-background px-3 text-sm">
              <option value="">Todos</option><option value="GENERAL">General</option><option value="INSTITUCION">Institución</option>
            </select>
          </label>
          <label className="text-sm font-medium">Desde
            <span className="relative mt-2 block"><CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input type="date" value={desde} onChange={(e: { target: { value: string } }) => { setDesde(e.target.value); navigate(e.target.value, hasta, tipo); }}
                className="min-h-11 w-full rounded-xl border bg-background pl-10 pr-2 text-sm" />
            </span>
          </label>
          <label className="text-sm font-medium">Hasta
            <span className="relative mt-2 block"><CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input type="date" value={hasta} onChange={(e: { target: { value: string } }) => { setHasta(e.target.value); navigate(desde, e.target.value, tipo); }}
                className="min-h-11 w-full rounded-xl border bg-background pl-10 pr-2 text-sm" />
            </span>
          </label>
          <button type="button" onClick={last30} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border bg-background px-4 text-sm font-semibold hover:bg-muted">
            <RotateCcw className="h-4 w-4" /> Últimos 30 días
          </button>
          <button type="button" onClick={allHistory} className="min-h-11 rounded-xl border bg-background px-4 text-sm font-semibold hover:bg-muted">Ver todo</button>
        </div>
      </section>

      <section className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { icon: Users, label: "Visitantes", value: fmt(stats.totalVisitors), detail: "Personas registradas" },
          { icon: Layers3, label: "Ingresos", value: fmt(stats.totalRecords), detail: "Registros de entrada" },
          { icon: Globe2, label: "Provincias con visitantes", value: fmt(stats.provinces.filter(p => p.visitantes > 0).length), detail: "Con procedencia identificada" },
          { icon: Compass, label: "Más frecuente", value: stats.provinces[0]?.nombre || "—", detail: stats.provinces[0] ? `${fmt(stats.provinces[0].visitantes)} visitantes` : "Sin datos" },
        ].map(({ icon: Icon, label, value, detail }) => (
          <article key={label} className="min-w-0 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
            <div className="mb-2 inline-flex rounded-xl bg-muted p-2"><Icon className="h-5 w-5" /></div>
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="mt-1 break-words text-xl font-bold sm:text-2xl">{value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
          </article>
        ))}
      </section>

      <section className="mb-5 flex flex-wrap gap-3 text-sm">
        <a href="#exterior" className="inline-flex items-center gap-2 rounded-xl border bg-card px-4 py-3 hover:bg-muted">
          <Globe2 className="h-4 w-4 text-sky-600" /><strong>Exterior:</strong> {fmt(stats.foreignVisitors)} personas · {fmt(stats.foreignRecords)} ingresos
        </a>
        <a href="#sin-identificar" className="inline-flex items-center gap-2 rounded-xl border bg-card px-4 py-3 hover:bg-muted">
          <MapPin className="h-4 w-4 text-amber-600" /><strong>Sin identificar:</strong> {fmt(stats.unknownVisitors)} personas · {fmt(stats.unknownRecords)} ingresos
        </a>
      </section>

      <section className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(330px,0.85fr)]">
        <article className="min-w-0 overflow-hidden rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-lg font-semibold">Argentina por provincia</h2>
              <p className="mt-1 text-sm text-muted-foreground">Más verde = más visitantes. Seleccioná una provincia para ver sus localidades.</p></div>
            {selected && <button type="button" onClick={() => chooseProvince(null)} className="rounded-xl border px-3 py-2 text-sm hover:bg-muted">Ver todas</button>}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
            <label className="inline-flex cursor-pointer items-center gap-2 font-medium">
              <input type="checkbox" checked={showPoints}
                onChange={e => toggleNationalPoints(e.target.checked)} className="h-4 w-4 accent-emerald-600" />
              Puntos por localidad <span className="text-xs font-normal text-muted-foreground">(toda Argentina)</span>
            </label>
            <span aria-live="polite" className="text-xs text-muted-foreground">
              {showPoints
                ? nationwideLoading
                  ? `${nationwideProgress.done}/${nationwideProgress.total} provincias consultadas · preparando localidades`
                  : `${nationwideReady ? nationwidePoints.length : 0} localidades ubicadas en Argentina${nationwideProgress.failed || nationwideProgress.partial ? " (carga parcial)" : ""}`
                : selected
                  ? pointsLoading ? "Cargando localidades de la provincia…"
                    : pointsError ? "No disponible temporalmente"
                    : `${mappedLocalities.length} de ${selectedRow?.localidades.length || 0} localidades ubicadas`
                  : "Marcá el check para ver todas las localidades"}
            </span>
          </div>
          {pointsError && selected && !showPoints && (
            <p role="alert" className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              {pointsError}
            </p>
          )}
          {catalogIncomplete && selected && !showPoints && !pointsLoading && (
            <p role="status" className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              No respondieron todas las fuentes de Georef{catalogSources ? ` (INDEC: ${catalogSources.indec ? "disponible" : "sin respuesta"}; BAHRA: ${catalogSources.bahra ? "disponible" : "sin respuesta"})` : ""}. Se muestran los puntos disponibles y podés recargar para reintentar.
            </p>
          )}
          {showPoints && !nationwideLoading && (nationwideProgress.failed > 0 || nationwideProgress.partial > 0) && (
            <p role="status" className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Algunas provincias no pudieron consultarse completamente ({nationwideProgress.failed} sin respuesta,
              {" "}{nationwideProgress.partial} con información parcial). Los puntos disponibles siguen visibles.
              Desmarcá y volvé a marcar para reintentar.
            </p>
          )}
          <div ref={fullMapRef} className={`relative mt-3 overflow-hidden rounded-2xl border bg-[#f8faf8] ${
            isFullscreen ? "fixed inset-0 z-[120] m-0 flex h-screen w-screen flex-col rounded-none border-0 bg-background" :
              "h-[500px] sm:h-[650px]"
          }`}>
            {isFullscreen && (
              <div className="absolute left-3 top-3 z-20 max-w-[45%] rounded-xl border bg-background/95 px-3 py-2 shadow-lg sm:left-5 sm:top-5">
                <p className="text-sm font-bold">Mapa de procedencias</p>
                <p className="text-xs text-muted-foreground">{showPoints ? "Toda Argentina" : selected || "Argentina"} · {showPoints && !nationwideReady ? "preparando localidades" : `${visiblePoints.length} puntos`}</p>
                <label className="mt-1.5 inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
                  <input type="checkbox" checked={showPoints}
                    onChange={event => toggleNationalPoints(event.target.checked)} className="h-4 w-4 accent-emerald-600" />
                  Puntos por localidad (todo el país)
                </label>
                {showPoints && nationwideLoading && (
                  <p className="mt-1 text-[11px] text-muted-foreground">Cargando {nationwideProgress.done} de {nationwideProgress.total} provincias…</p>
                )}
              </div>
            )}
            <div className="absolute right-3 top-3 z-30 flex flex-col gap-1.5 rounded-xl border bg-background/95 p-1.5 shadow-lg sm:right-4 sm:top-4">
              <button type="button" onClick={() => zoomButton(1.35)} aria-label="Acercar mapa" title="Acercar"
                className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-muted"><ZoomIn className="h-5 w-5" /></button>
              <button type="button" onClick={() => zoomButton(1 / 1.35)} aria-label="Alejar mapa" title="Alejar"
                className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-muted"><ZoomOut className="h-5 w-5" /></button>
              <button type="button" onClick={() => selected ? fitProvince(selected) : resetView()} aria-label="Centrar mapa" title="Centrar mapa"
                className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-muted"><LocateFixed className="h-5 w-5" /></button>
              {isFullscreen && (
                <>
                  <div className="my-1 h-px bg-border" />
                  <button type="button" onClick={resetMapToArgentina}
                    aria-label="Restablecer mapa: mostrar toda Argentina sin selecciones"
                    title="Volver a toda Argentina sin provincia ni localidad seleccionada"
                    className="flex min-h-10 items-center justify-center gap-2 rounded-lg bg-emerald-50 px-3 text-sm font-semibold text-emerald-900 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600">
                    <RotateCcw className="h-4 w-4 shrink-0" />
                    <span>Restablecer</span>
                  </button>
                </>
              )}
              <div className="my-1 h-px bg-border" />
              <button type="button" onClick={() => { void toggleFullscreen(); }} aria-label={isFullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
                title={isFullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
                className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-muted">
                {isFullscreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
              </button>
            </div>
            {mapLoading ? (
              <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Cargando mapa oficial…
              </div>
            ) : mapError ? (
              <p className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">{mapError}</p>
            ) : (
              <svg ref={svgRef} viewBox={`0 0 ${BASE_WIDTH} ${BASE_HEIGHT}`}
                onClick={() => setSelectedLocality(null)}
                aria-label="Mapa interactivo de provincias y localidades de Argentina"
                className={`h-full w-full select-none ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
                style={{ touchAction: "none" }}
                onPointerDown={handlePointerDown} onPointerMove={handlePointerMove}
                onPointerUp={handlePointerEnd} onPointerCancel={handlePointerEnd}
                onDoubleClick={event => { event.preventDefault(); zoomAt(1.65, screenToMap(event.clientX, event.clientY)); }}>
                <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
                  {geometry.map(item => {
                    const record = byProvince.get(item.name);
                    const isSelected = selected === item.name;
                    const dim = selected !== null && !isSelected;
                    return (
                      <path key={item.name} ref={node => {
                        if (node) pathRefs.current.set(item.name, node);
                        else pathRefs.current.delete(item.name);
                      }}
                        d={item.path} fill={intensity(record?.visitantes || 0, maxVisitors)}
                        fillRule="evenodd" stroke={isSelected ? "#064e3b" : "#ffffff"}
                        strokeWidth={isSelected ? 2.1 : 1.1} vectorEffect="non-scaling-stroke"
                        opacity={dim ? 0.33 : 1}
                        className="cursor-pointer transition-opacity hover:opacity-80"
                        onClick={() => { if (Date.now() - lastDragEndedAt.current > 180) chooseProvince(item.name); }}
                        onMouseEnter={() => setHovered(item.name)} onMouseLeave={() => setHovered(null)}
                        role="button" tabIndex={0}
                        onKeyDown={event => { if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault(); chooseProvince(item.name);
                        } }}>
                        <title>{`${item.name}: ${fmt(record?.visitantes || 0)} visitantes, ${fmt(record?.ingresos || 0)} ingresos`}</title>
                      </path>
                    );
                  })}
                  {visiblePoints.map(p => {
                    const [cx, cy] = xy([p.lon, p.lat]);
                    const selectedDot = selectedLocalityProvince === p.provincia &&
                      normalize(selectedLocality) === normalize(p.nombre) && Boolean(selectedLocality);
                    const circleRadius = ((showPoints ? 4.5 : 5) + (showPoints ? 5 : 6) * Math.sqrt(p.visitantes / maxDotVisitors)) / view.scale;
                    return (
                      <circle key={`${p.provincia}:${normalize(p.nombre)}`}
                        ref={node => {
                          const key = `${p.provincia}:${normalize(p.nombre)}`;
                          if (node) markerRefs.current.set(key, node);
                          else markerRefs.current.delete(key);
                        }}
                        cx={cx} cy={cy}
                        r={selectedDot ? circleRadius * 1.45 : circleRadius}
                        fill={selectedDot ? "#f59e0b" : "#0f766e"}
                        stroke="white" strokeWidth={2.3 / view.scale}
                        opacity="0.95" className="cursor-pointer hover:fill-amber-500"
                        role="button" tabIndex={0}
                        aria-label={`Ver datos de ${p.nombre}, ${p.provincia}`}
                        onClick={event => {
                          event.stopPropagation();
                          if (Date.now() - lastDragEndedAt.current > 180) {
                            focusLocality(p.nombre, p.provincia);
                          }
                        }}
                        onKeyDown={event => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            event.stopPropagation();
                            focusLocality(p.nombre, p.provincia);
                          }
                        }}>
                        <title>{`${p.nombre}, ${p.provincia}: ${fmt(p.visitantes)} personas · ${fmt(p.ingresos)} ingresos`}</title>
                      </circle>
                    );
                  })}
                </g>
              </svg>
            )}
            {/* La cartografía se mantiene de fondo, pero los puntos nacionales solo
                se muestran una vez completadas las consultas, nunca por tandas. */}
            {showPoints && !nationwideReady && (
              <div
                role="status"
                aria-live="polite"
                aria-label="Cargando localidades de Argentina"
                className="absolute inset-0 z-[25] flex items-center justify-center bg-[#f8faf8]/75 px-4 backdrop-blur-[2px]"
              >
                <div className="w-full max-w-[340px] rounded-2xl border border-emerald-200 bg-background/95 p-5 text-center shadow-xl sm:p-6">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                    <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
                  </div>
                  <p className="mt-4 text-base font-bold text-foreground">
                    Cargando localidades de Argentina
                  </p>
                  <p className="mt-1 text-sm leading-5 text-muted-foreground">
                    Estamos ubicando las localidades. Los puntos aparecerán todos juntos cuando termine la carga.
                  </p>
                  <div className="mt-5 flex items-center justify-between gap-3 text-xs font-medium text-muted-foreground">
                    <span>Provincias procesadas</span>
                    <span className="tabular-nums">{nationwideProgress.done} de {nationwideProgress.total || provincesWithLocalities.length}</span>
                  </div>
                  <div
                    className="mt-2 h-2.5 overflow-hidden rounded-full bg-emerald-100"
                    role="progressbar"
                    aria-label="Avance de carga de provincias"
                    aria-valuemin={0}
                    aria-valuemax={Math.max(1, nationwideProgress.total || provincesWithLocalities.length)}
                    aria-valuenow={nationwideProgress.done}
                  >
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-[width] duration-300 ease-out"
                      style={{ width: `${nationwideProgress.total ? (nationwideProgress.done / nationwideProgress.total) * 100 : 0}%` }}
                    />
                  </div>
                  <p className="mt-3 text-xs text-muted-foreground">
                    {nationwideProgress.failed || nationwideProgress.partial
                      ? "Algunas provincias podrían quedar con información parcial."
                      : "El mapa y las estadísticas permanecen disponibles."}
                  </p>
                </div>
              </div>
            )}
            {popupLocality && popupAnchor && (
              <div
                role="status"
                aria-label={`Detalle de ${popupLocality.nombre}`}
                className="absolute z-20 w-[248px] max-w-[calc(100%-20px)] rounded-xl border border-emerald-200 bg-background/95 p-3.5 text-foreground shadow-xl backdrop-blur-sm"
                style={{
                  left: popupAnchor.x,
                  top: popupAnchor.y,
                  transform: popupAnchor.below ? "translateX(-50%)" : "translate(-50%, -100%)",
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-bold leading-5">{popupLocality.nombre}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{popupLocality.provincia}</p>
                  </div>
                  <button type="button" aria-label="Cerrar detalle de localidad"
                    onClick={() => setSelectedLocality(null)}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg hover:bg-muted">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 border-t pt-3">
                  <div className="rounded-lg bg-emerald-50 px-2.5 py-2">
                    <div className="text-[11px] text-emerald-900">Personas</div>
                    <div className="mt-0.5 text-lg font-bold tabular-nums text-emerald-950">{fmt(popupLocality.visitantes)}</div>
                  </div>
                  <div className="rounded-lg bg-muted/60 px-2.5 py-2">
                    <div className="text-[11px] text-muted-foreground">Ingresos</div>
                    <div className="mt-0.5 text-lg font-bold tabular-nums">{fmt(popupLocality.ingresos)}</div>
                  </div>
                </div>
                <div aria-hidden="true" className={`absolute left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-emerald-200 bg-background ${
                  popupAnchor.below ? "-top-1.5 border-l border-t" : "-bottom-1.5 border-b border-r"
                }`} />
              </div>
            )}
            <div className="pointer-events-none absolute bottom-3 left-3 z-20 flex items-center gap-2 rounded-lg bg-background/90 px-3 py-2 text-xs text-muted-foreground shadow-sm sm:bottom-4 sm:left-4">
              <Move className="h-4 w-4" /> Arrastrá para mover · Rueda o +/− para zoom
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>Menor</span>
            {(["#edf2ee", "#bbf7d0", "#86efac", "#4ade80", "#16a34a", "#047857"]).map(color =>
              <span key={color} className="h-4 w-7 rounded" style={{ backgroundColor: color }} />)}
            <span>Mayor</span>
            <span className="ml-auto">{hovered ? `${hovered}: ${fmt(byProvince.get(hovered)?.visitantes || 0)} visitantes` : "Escala"}</span>
          </div>
          {selected && (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
              <strong>{selected}</strong> — {fmt(selectedRow?.visitantes || 0)} visitantes en {fmt(selectedRow?.ingresos || 0)} ingresos.
              <p className="mt-1 text-xs">Los puntos muestran ubicaciones de referencia de localidades, no domicilios de visitantes. Se prioriza Georef; Villa Maza usa una referencia documentada.
                Las localidades sin correspondencia exacta siguen en la tabla sin un punto inventado.</p>
            </div>
          )}
        </article>

        <article className="min-w-0 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
          {!selected ? (
            <>
              <h2 className="text-lg font-semibold">Procedencias por provincia</h2>
              <p className="mt-1 text-sm text-muted-foreground">Ranking por personas, no por registros.</p>
              {stats.provinces.length === 0 ? (
                <p className="mt-5 text-sm text-muted-foreground">No hay provincias identificadas con estos filtros.</p>
              ) : (
                <div className="mt-4 max-h-[760px] space-y-2 overflow-y-auto pr-1">
                  {stats.provinces.map((r, index) => (
                    <button type="button" key={r.nombre} onClick={() => chooseProvince(r.nombre)}
                      className="w-full rounded-xl border bg-background px-3 py-3 text-left transition hover:bg-muted">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="min-w-0 font-medium"><span className="mr-2 text-muted-foreground">{index + 1}.</span>{r.nombre}</span>
                        <strong className="shrink-0 tabular-nums">{fmt(r.visitantes)}</strong>
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-emerald-600" style={{ width: `${maxVisitors ? r.visitantes / maxVisitors * 100 : 0}%` }} />
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">{fmt(r.ingresos)} ingresos · {fmt(r.procedencias_distintas)} procedencias registradas</p>
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <button type="button" onClick={() => chooseProvince(null)}
                className="mb-3 inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-medium hover:bg-muted">
                <ChevronLeft className="h-4 w-4" /> Volver a provincias
              </button>
              <h2 className="text-lg font-semibold">Localidades de {selected}</h2>
              <p className="mt-1 text-sm text-muted-foreground">Personas e ingresos registrados por localidad.</p>
              {selectedRow ? (
                <>
                  <div className="mt-4 grid grid-cols-3 gap-2">
                    <div className="rounded-xl border bg-background p-3"><p className="text-xs text-muted-foreground">Personas</p><strong>{fmt(selectedRow.visitantes)}</strong></div>
                    <div className="rounded-xl border bg-background p-3"><p className="text-xs text-muted-foreground">Ingresos</p><strong>{fmt(selectedRow.ingresos)}</strong></div>
                    <div className="rounded-xl border bg-background p-3"><p className="text-xs text-muted-foreground">Localidades</p><strong>{fmt(selectedRow.localidades.length)}</strong></div>
                  </div>
                  <div className="mt-4 max-h-[660px] overflow-y-auto rounded-xl border">
                    <table className="w-full text-left text-sm">
                      <thead className="sticky top-0 z-10 border-b bg-muted"><tr>
                        <th className="px-3 py-3">Localidad</th>
                        <th className="px-2 py-3 text-right">Personas</th>
                        <th className="px-3 py-3 text-right">Ingresos</th>
                      </tr></thead>
                      <tbody>
                        {selectedRow.localidades.map(item => (
                          <tr key={normalize(item.nombre)}
                            className={`border-b last:border-0 ${normalize(item.nombre) === normalize(selectedLocality) && selectedLocalityProvince === selected && selectedLocality ? "bg-emerald-50" : ""}`}>
                            <td className="px-3 py-3 font-medium">
                              <button type="button" onClick={() => focusLocality(item.nombre)}
                                className="text-left hover:text-emerald-700 hover:underline" title="Ubicar localidad en el mapa">
                                {item.nombre}
                                {pointsByName.has(normalize(item.nombre)) &&
                                  <MapPin className="ml-1 inline h-3.5 w-3.5 text-emerald-700" aria-label="Localidad georreferenciada" />}
                              </button>
                            </td>
                            <td className="px-2 py-3 text-right tabular-nums">{fmt(item.visitantes)}</td>
                            <td className="px-3 py-3 text-right tabular-nums">{fmt(item.ingresos)}</td>
                          </tr>
                        ))}
                        {selectedRow.sinLocalidad.ingresos > 0 && (
                          <tr className="border-b last:border-0 bg-amber-50/50">
                            <td className="px-3 py-3 font-medium">Solo provincia (sin localidad)</td>
                            <td className="px-2 py-3 text-right">{fmt(selectedRow.sinLocalidad.visitantes)}</td>
                            <td className="px-3 py-3 text-right">{fmt(selectedRow.sinLocalidad.ingresos)}</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                    {selectedRow.localidades.length === 0 && selectedRow.sinLocalidad.ingresos === 0 &&
                      <p className="p-4 text-sm text-muted-foreground">No hay localidades registradas.</p>}
                  </div>
                  <p className="mt-3 text-xs text-muted-foreground">
                    {pointsLoading ? "Consultando una sola vez el catálogo geográfico oficial de esta provincia…" :
                      pointsError ? "No se pudieron cargar las coordenadas; el listado y sus cifras siguen completos." :
                      `${mappedLocalities.length} de ${selectedRow.localidades.length} localidades con coordenadas confirmadas. ${
                        selectedRow.localidades.length - mappedLocalities.length} sin correspondencia geográfica segura.`}
                    {" "}Tocá una localidad para centrarla en el mapa. No hay límite artificial de 12 puntos.
                  </p>
                  {!pointsLoading && !pointsError && unmappedLocalities.length > 0 && (
                    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-sm">
                      <button type="button" onClick={() => setShowUnmapped(open => !open)}
                        className="font-semibold text-amber-900 underline-offset-2 hover:underline"
                        aria-expanded={showUnmapped}>
                        {showUnmapped ? "Ocultar" : "Ver"} {unmappedLocalities.length} localidades sin punto
                      </button>
                      {showUnmapped && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {unmappedLocalities.map(local => (
                            <span key={normalize(local.nombre)}
                              className="rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-xs text-amber-950">
                              {local.nombre} · {fmt(local.visitantes)} personas
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="mt-2 text-xs text-amber-900">
                        Estas localidades siguen en la tabla y en los totales. No las ubicamos sin una coincidencia segura en los catálogos oficiales.
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <p className="mt-4 text-sm text-muted-foreground">No hay registros de esta provincia con los filtros actuales.</p>
              )}
            </>
          )}
        </article>
      </section>

      <section className="mt-5 grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <article id="exterior" className="min-w-0 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
          <div className="flex items-center gap-2"><Globe2 className="h-5 w-5 text-sky-600" />
            <h2 className="text-lg font-semibold">Procedencias del exterior</h2></div>
          <p className="mt-1 text-sm text-muted-foreground">{fmt(stats.foreignVisitors)} personas · {fmt(stats.foreignRecords)} ingresos. Se muestran los países expresamente indicados.</p>
          {stats.countries.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">No hay países del exterior identificados con los filtros actuales.</p>
          ) : (
            <div className="mt-4 max-h-[440px] space-y-2 overflow-y-auto pr-1">
              {stats.countries.map(country => (
                <div key={country.nombre} className="rounded-xl border bg-background">
                  <button type="button" onClick={() => setExpandedCountry(old => old === country.nombre ? null : country.nombre)}
                    className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left hover:bg-muted">
                    <span className="font-medium">{country.nombre}</span>
                    <span className="shrink-0 text-sm tabular-nums"><strong>{fmt(country.visitantes)}</strong> personas · {fmt(country.ingresos)} ingresos</span>
                  </button>
                  {expandedCountry === country.nombre && (
                    <div className="border-t px-4 py-2 text-sm">
                      {country.ciudades.map(city => (
                        <div key={normalize(city.nombre)} className="flex justify-between gap-3 py-2">
                          <span>{city.nombre}</span><span className="shrink-0 text-xs">{fmt(city.visitantes)} personas · {fmt(city.ingresos)} ingresos</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </article>

        <article id="sin-identificar" className="min-w-0 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
          <div className="flex items-center gap-2"><MapPin className="h-5 w-5 text-amber-600" />
            <h2 className="text-lg font-semibold">Procedencias sin identificar</h2></div>
          <p className="mt-1 text-sm text-muted-foreground">{fmt(stats.unknownVisitors)} personas · {fmt(stats.unknownRecords)} ingresos. Textos originales pendientes de normalización.</p>
          {stats.unknowns.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">No hay procedencias pendientes de identificar.</p>
          ) : (
            <>
              <div className="mt-4 max-h-[440px] overflow-y-auto rounded-xl border">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 z-10 border-b bg-muted"><tr>
                    <th className="px-3 py-3">Texto registrado</th>
                    <th className="px-2 py-3 text-right">Personas</th>
                    <th className="px-3 py-3 text-right">Ingresos</th>
                  </tr></thead>
                  <tbody>
                    {(showAllUnknowns ? stats.unknowns : stats.unknowns.slice(0, 15)).map(origin => (
                      <tr key={normalize(origin.nombre)} className="border-b last:border-0">
                        <td className="break-words px-3 py-3">{origin.nombre}</td>
                        <td className="px-2 py-3 text-right tabular-nums">{fmt(origin.visitantes)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{fmt(origin.ingresos)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {stats.unknowns.length > 15 && (
                <button type="button" onClick={() => setShowAllUnknowns(value => !value)}
                  className="mt-3 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted">
                  {showAllUnknowns ? "Mostrar menos" : `Ver todas (${fmt(stats.unknowns.length)} procedencias)`}
                </button>
              )}
            </>
          )}
          <p className="mt-3 text-xs text-muted-foreground">Un texto ambiguo no se asigna automáticamente a una localidad o país. Se conserva tal como fue cargado.</p>
        </article>
      </section>

      <p className="mt-4 text-xs text-muted-foreground">Visitantes clasificados por provincia argentina: {fmt(locatedVisitors)} de {fmt(stats.totalVisitors)}. Las categorías «Exterior» y «Sin identificar» quedan separadas. El mapa usa cartografía oficial Georef / IGN y no modifica ningún registro.</p>
    </main>
  );
}
