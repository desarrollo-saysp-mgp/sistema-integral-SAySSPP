import { NextResponse } from "next/server";

// Fuente cartográfica: servicio oficial Georef Argentina (Datos Argentina / IGN).
// Se sirve desde nuestro servidor para evitar CORS y se cachea 30 días.
export const runtime = "nodejs";

const GEOREF_SOURCES = [
  "https://apis.datos.gob.ar/georef/api/v2.0/provincias.geojson",
  "https://apis.datos.gob.ar/georef/api/provincias.geojson",
];

type Feature = {
  type: "Feature";
  properties?: Record<string, unknown>;
  geometry?: { type: string; coordinates: unknown } | null;
};

export async function GET() {
  for (const url of GEOREF_SOURCES) {
    try {
      const res = await fetch(url, { next: { revalidate: 60 * 60 * 24 * 30 } });
      if (!res.ok) continue;
      const geo = await res.json() as {
        type?: string;
        features?: Feature[];
      };
      if (geo.type !== "FeatureCollection" || !Array.isArray(geo.features)) continue;
      const features = geo.features.filter(feature =>
        feature?.type === "Feature" &&
        (feature.geometry?.type === "Polygon" || feature.geometry?.type === "MultiPolygon")
      );
      if (features.length === 0) continue;
      return NextResponse.json(
        { type: "FeatureCollection", features },
        { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } }
      );
    } catch (error) {
      console.warn("No se pudo descargar una fuente cartográfica RNU:", error);
    }
  }
  return NextResponse.json(
    { error: "No está disponible la cartografía oficial en este momento." },
    { status: 503 }
  );
}
