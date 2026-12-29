import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * RNU / Geocodificación V5.
 * - Combina las localidades de BAHRA y las localidades censales de INDEC.
 * - Nunca modifica rnu_entries ni usa coordenadas de visitantes.
 * - Si un nombre es ambiguo entre lugares distantes, no inventa un punto.
 * - Mantiene GET y POST compatibles con el mapa V3.
 */
export const runtime = "nodejs";

const LUCAS_BELLIARDO_EMAIL = "arqbelliardolucas@gmail.com";
const PROVINCIAS = [
  "Buenos Aires", "Catamarca", "Chaco", "Chubut", "Córdoba", "Corrientes",
  "Entre Ríos", "Formosa", "Jujuy", "La Pampa", "La Rioja", "Mendoza",
  "Misiones", "Neuquén", "Río Negro", "Salta", "San Juan", "San Luis",
  "Santa Cruz", "Santa Fe", "Santiago del Estero", "Tucumán",
  "Tierra del Fuego", "Ciudad Autónoma de Buenos Aires",
] as const;

const VERSION = "rnu-georef-v6-villa-maza-20261229";
const PAGE_SIZE = 5000;
const COMPLETE_CACHE_MS = 7 * 24 * 60 * 60 * 1000;
const PARTIAL_CACHE_MS = 60 * 1000;
const MAX_PAGES = 3;

function normalizar(value: unknown) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function normalizarRol(value: unknown) { return normalizar(value).replace(/\s+/g, ""); }
function validarProvincia(value: unknown): string | null {
  return typeof value === "string" ? PROVINCIAS.find(p => p === value) ?? null : null;
}

type Point = { nombre: string; lat: number; lon: number; fuente?: "INDEC" | "BAHRA" | "WIKIMEDIA" };
type OfficialRecord = {
  nombre?: string;
  centroide?: { lat?: number; lon?: number };
  provincia?: { nombre?: string };
  localidad_censal?: { nombre?: string };
};
type OfficialResponse = {
  total?: number;
  localidades?: OfficialRecord[];
  localidades_censales?: OfficialRecord[];
};
type FullCatalog = {
  puntos: Point[];
  completo: boolean;
  fuentes: { indec: boolean; bahra: boolean };
  ambiguas: string[];
};

const memoryCache = new Map<string, { until: number; data: FullCatalog }>();
const pendingCache = new Map<string, Promise<FullCatalog>>();

async function verificarAcceso(): Promise<NextResponse | null> {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });
  const { data: profile, error: profileError } = await supabase.from("users")
    .select("role, email").eq("id", user.id).single();
  if (profileError || !profile) return NextResponse.json({ error: "Sin permisos" }, { status: 403 });
  const email = String(profile.email || user.email || "").trim().toLowerCase();
  if (!["admin", "adminlectura", "rnu"].includes(normalizarRol(profile.role)) &&
      email !== LUCAS_BELLIARDO_EMAIL) {
    return NextResponse.json({ error: "Sin permisos" }, { status: 403 });
  }
  return null;
}

/**
 * IMPORTANTE: Georef usa rutas distintas para sus consultas y sus descargas.
 * Consultas: /localidades-censales (CON GUIÓN).
 * Descarga completa: /localidades_censales.json (CON GUION BAJO).
 * La V4 usaba por error el guion bajo para consultas: por eso INDEC fallaba.
 * v2.0 es la fuente preferida; v1 queda como respaldo oficial.
 */
function urlsDeConsulta(recurso: "localidades" | "localidades_censales") {
  const ruta = recurso === "localidades_censales" ? "localidades-censales" : "localidades";
  return [
    `https://apis.datos.gob.ar/georef/api/v2.0/${ruta}`,
    `https://apis.datos.gob.ar/georef/api/${ruta}`,
  ];
}

async function descargarRecurso(
  provincia: string,
  recurso: "localidades" | "localidades_censales",
): Promise<OfficialRecord[]> {
  const resultado: OfficialRecord[] = [];
  let totalEsperado = Number.POSITIVE_INFINITY;
  let urlSeleccionada: string | null = null;
  const urls = urlsDeConsulta(recurso);

  for (let page = 0; page < MAX_PAGES && page * PAGE_SIZE < totalEsperado; page++) {
    const inicio = page * PAGE_SIZE;
    let ultimoError: unknown = null;
    let json: OfficialResponse | null = null;
    const fuentes: string[] = urlSeleccionada !== null
      ? [urlSeleccionada]
      : urls;

    for (const baseUrl of fuentes) {
      try {
        const url = new URL(baseUrl);
        url.searchParams.set("provincia", provincia);
        url.searchParams.set("max", String(PAGE_SIZE));
        url.searchParams.set("inicio", String(inicio));
        const response = await fetch(url.toString(), {
          next: { revalidate: 30 * 24 * 60 * 60 },
          signal: AbortSignal.timeout(12000),
        });
        if (!response.ok) throw new Error(`${recurso}: HTTP ${response.status}`);
        const contenido = await response.json() as OfficialResponse;
        const registros = recurso === "localidades" ? contenido.localidades : contenido.localidades_censales;
        if (!Array.isArray(registros)) throw new Error(`${recurso}: formato de respuesta inesperado`);
        json = contenido;
        urlSeleccionada = baseUrl;
        break;
      } catch (error) {
        ultimoError = error;
      }
    }
    if (!json) throw new Error(`${recurso}: ninguna ruta de Georef respondió correctamente (${String(ultimoError)})`);
    const rows = recurso === "localidades" ? json.localidades! : json.localidades_censales!;
    resultado.push(...rows);

    const total = Number(json.total);
    if (Number.isFinite(total) && total >= 0) totalEsperado = total;
    else if (rows.length < PAGE_SIZE) totalEsperado = resultado.length;
    if (rows.length === 0) break;
  }
  if (resultado.length === 0) throw new Error(`Sin localidades en ${recurso}`);
  if (Number.isFinite(totalEsperado) && resultado.length < totalEsperado) {
    throw new Error(`Catálogo incompleto: ${recurso}`);
  }
  return resultado;
}

function validarPunto(row: OfficialRecord, provincia: string, nombre: string): Point | null {
  if (row.provincia?.nombre && normalizar(row.provincia.nombre) !== normalizar(provincia)) return null;
  const { lat, lon } = row.centroide || {};
  if (typeof lat !== "number" || typeof lon !== "number" ||
      !Number.isFinite(lat) || !Number.isFinite(lon) ||
      lat < -57 || lat > -20 || lon < -76 || lon > -52) return null;
  return { nombre, lat, lon };
}

// Distancia aproximada en kilómetros para decidir si varios registros oficiales
// del mismo nombre corresponden a una misma aglomeración urbana.
function distanciaKm(a: Point, b: Point): number {
  const latRad = ((a.lat + b.lat) / 2) * Math.PI / 180;
  const dx = (a.lon - b.lon) * 111.32 * Math.cos(latRad);
  const dy = (a.lat - b.lat) * 111.32;
  return Math.hypot(dx, dy);
}

/**
 * Si hay varios centroides con igual nombre:
 * - dentro de 12 km, usar el punto oficial más central (medoide);
 * - a distancias mayores, tratar como homónimos ambiguos, sin punto.
 * No se promedian coordenadas: siempre se devuelve un centroide oficial real.
 */
function resolverCoincidencia(opciones: Point[]): Point | null {
  if (!opciones.length) return null;
  if (opciones.length === 1) return opciones[0];
  const maxDistance = Math.max(...opciones.flatMap((a, i) =>
    opciones.slice(i + 1).map(b => distanciaKm(a, b))));
  if (maxDistance > 12) return null;
  return [...opciones].sort((a, b) =>
    opciones.reduce((sum, x) => sum + distanciaKm(a, x), 0) -
    opciones.reduce((sum, x) => sum + distanciaKm(b, x), 0))[0];
}

function agruparPorNombre(rows: OfficialRecord[], provincia: string, fuente: "INDEC" | "BAHRA") {
  const grupos = new Map<string, Point[]>();
  function agregar(name: unknown, row: OfficialRecord) {
    const nombre = String(name || "").trim();
    const key = normalizar(nombre);
    if (!key) return;
    const p = validarPunto(row, provincia, nombre);
    if (!p) return;
    const list = grupos.get(key) || [];
    // Un registro con exactamente las mismas coordenadas no crea ambigüedad.
    if (!list.some(prev => distanciaKm(prev, p) < 0.03)) {
      list.push({ ...p, fuente });
    }
    grupos.set(key, list);
  }
  for (const row of rows) {
    agregar(row.nombre, row);
    // BAHRA puede referirse a una localidad censal con otro nombre.
    // Si la censal tiene su propia entrada, prevalecerá siempre esa fuente.
    if (fuente === "BAHRA" && row.localidad_censal?.nombre) {
      agregar(row.localidad_censal.nombre, row);
    }
  }
  return grupos;
}

function combinarCatalogos(provincia: string, indec: OfficialRecord[], bahra: OfficialRecord[]): FullCatalog {
  const censales = agruparPorNombre(indec, provincia, "INDEC");
  const localidades = agruparPorNombre(bahra, provincia, "BAHRA");
  const claves = new Set([...censales.keys(), ...localidades.keys()]);
  const puntos: Point[] = [], ambiguas: string[] = [];
  for (const key of claves) {
    const censal = resolverCoincidencia(censales.get(key) || []);
    const bahraPoint = resolverCoincidencia(localidades.get(key) || []);
    // Preferimos la referencia censal oficial cuando da una ubicación unívoca.
    // Si la censal es ambigua, no tomamos arbitrariamente otro centroide.
    const hadAmbiguousCensus = (censales.get(key) || []).length > 0 && !censal;
    const chosen = hadAmbiguousCensus ? null : censal || bahraPoint;
    if (chosen) puntos.push(chosen);
    else if ((censales.get(key)?.length || 0) + (localidades.get(key)?.length || 0) > 0) {
      ambiguas.push(key);
    }
  }
  puntos.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  return { puntos, completo: true, fuentes: { indec: indec.length > 0, bahra: bahra.length > 0 }, ambiguas };
}

/**
 * Equivalencia puntual, validada por ubicación:
 * Villa Maza = Maza, partido de Adolfo Alsina (Buenos Aires).
 *
 * Referencia geográfica de Villa Maza (Wikimedia Commons / Wikidata Q9093839):
 * 36°47'59.53" S, 63°20'21.68" O.
 * https://commons.wikimedia.org/wiki/Category:Villa_Maza
 *
 * Prioridad:
 * 1) Mantener intacto cualquier punto oficial "Villa Maza" ya recuperado.
 * 2) Reutilizar las coordenadas oficiales de "Maza" SI están a <= 12 km
 *    de la ubicación documentada, para evitar emparejar otro homónimo.
 * 3) Si no existe ese punto en los catálogos, usar exclusivamente la
 *    referencia geográfica documentada de Villa Maza.
 *
 * No modifica rnu_entries ni normaliza registros de otras provincias.
 */
function aplicarEquivalenciaVillaMaza(provincia: string, catalogo: FullCatalog): FullCatalog {
  if (provincia !== "Buenos Aires") return catalogo;
  if (catalogo.puntos.some(p => normalizar(p.nombre) === "villa maza")) return catalogo;

  const referencia: Point = {
    nombre: "Villa Maza",
    lat: -36.79986944444444,
    lon: -63.33935555555556,
    fuente: "WIKIMEDIA",
  };
  const maza = catalogo.puntos.find(p => normalizar(p.nombre) === "maza");
  const punto: Point = maza && distanciaKm(maza, referencia) <= 12
    ? { ...maza, nombre: "Villa Maza" }
    : referencia;

  return {
    ...catalogo,
    puntos: [...catalogo.puntos, punto].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    ambiguas: catalogo.ambiguas.filter(nombre => normalizar(nombre) !== "villa maza"),
  };
}

async function crearCatalogo(provincia: string): Promise<FullCatalog> {
  // Las dos fuentes se descargan simultáneamente, nunca una consulta por localidad.
  const [indec, bahra] = await Promise.allSettled([
    descargarRecurso(provincia, "localidades_censales"),
    descargarRecurso(provincia, "localidades"),
  ]);
  if (indec.status === "rejected" && bahra.status === "rejected") {
    throw new Error("Ninguno de los dos catálogos oficiales está disponible");
  }
  if (indec.status === "rejected") console.warn("Georef INDEC temporalmente no disponible:", indec.reason);
  if (bahra.status === "rejected") console.warn("Georef BAHRA temporalmente no disponible:", bahra.reason);
  const result = aplicarEquivalenciaVillaMaza(provincia, combinarCatalogos(provincia,
    indec.status === "fulfilled" ? indec.value : [],
    bahra.status === "fulfilled" ? bahra.value : []));
  result.completo = indec.status === "fulfilled" && bahra.status === "fulfilled";
  if (!result.puntos.length) throw new Error("Sin puntos verificables");
  return result;
}

async function catalogoProvincia(provincia: string): Promise<FullCatalog> {
  const hit = memoryCache.get(provincia);
  if (hit && hit.until > Date.now()) return hit.data;
  const pending = pendingCache.get(provincia);
  if (pending) return pending;
  const promise = crearCatalogo(provincia);
  pendingCache.set(provincia, promise);
  try {
    const data = await promise;
    memoryCache.set(provincia, {
      until: Date.now() + (data.completo ? COMPLETE_CACHE_MS : PARTIAL_CACHE_MS), data,
    });
    return data;
  } finally {
    pendingCache.delete(provincia);
  }
}

export async function GET(request: Request) {
  const error = await verificarAcceso();
  if (error) return error;
  const provincia = validarProvincia(new URL(request.url).searchParams.get("provincia"));
  if (!provincia) return NextResponse.json({ error: "Provincia inválida" }, { status: 400 });
  try {
    const data = await catalogoProvincia(provincia);
    return NextResponse.json({ provincia, version: VERSION, ...data,
      totalCatalogo: data.puntos.length }, {
      headers: { "Cache-Control": data.completo ? "private, max-age=3600" : "private, no-store" },
    });
  } catch (cause) {
    console.error("Error en Georef RNU V5:", cause);
    return NextResponse.json({ error: "No se pudieron recuperar los catálogos oficiales." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const error = await verificarAcceso();
  if (error) return error;
  let input: unknown;
  try { input = await request.json(); } catch {
    return NextResponse.json({ error: "Solicitud incorrecta" }, { status: 400 });
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return NextResponse.json({ error: "Solicitud incorrecta" }, { status: 400 });
  }
  const body = input as { provincia?: unknown; localidades?: unknown };
  const provincia = validarProvincia(body.provincia);
  if (!provincia || !Array.isArray(body.localidades) || body.localidades.length > 5000 ||
      body.localidades.some(v => typeof v !== "string" || !v.trim() || v.length > 80)) {
    return NextResponse.json({ error: "Provincia o localidades inválidas" }, { status: 400 });
  }
  try {
    const data = await catalogoProvincia(provincia);
    const wanted = new Set((body.localidades as string[]).map(normalizar));
    return NextResponse.json({ puntos: data.puntos.filter(p => wanted.has(normalizar(p.nombre))) });
  } catch (cause) {
    console.error("Error de geocodificación RNU:", cause);
    return NextResponse.json({ error: "No se obtuvieron las coordenadas oficiales" }, { status: 503 });
  }
}
