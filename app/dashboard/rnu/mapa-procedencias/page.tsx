import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import MapaProcedenciasClient, { type OriginSummary } from "./mapa-client";

type PageProps = {
  searchParams: Promise<{ desde?: string; hasta?: string; tipo?: string }>;
};

// Se mantienen los mismos permisos que los demás módulos RNU.
const LUCAS_BELLIARDO_EMAIL = "arqbelliardolucas@gmail.com";

function normalizeRole(value: unknown) {
  return String(value ?? "").trim().toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "");
}

function validDate(input: unknown): string {
  if (typeof input !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input)) return "";
  const d = new Date(`${input}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === input ? input : "";
}

export default async function RnuMapaProcedenciasPage({ searchParams }: PageProps) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("users").select("role, email").eq("id", user.id).single();
  if (profileError || !profile) redirect("/login");

  const role = normalizeRole(profile.role);
  const email = String(profile.email || user.email || "").trim().toLowerCase();
  if (!["admin", "adminlectura", "rnu"].includes(role) && email !== LUCAS_BELLIARDO_EMAIL) {
    redirect("/dashboard/accesos");
  }

  const params = await searchParams;
  const desde = validDate(params.desde);
  const hasta = validDate(params.hasta);
  const tipo: "" | "GENERAL" | "INSTITUCION" =
    params.tipo === "GENERAL" || params.tipo === "INSTITUCION" ? params.tipo : "";

  // Un solo agregado SQL, con RLS del usuario. La salida agrupa TEXTOS de procedencia,
  // no envía los ingresos individuales ni se corta tras 1.000 resultados.
  const { data, error } = await supabase.rpc("rnu_mapa_procedencias_origenes_v2", {
    p_desde: desde || null,
    p_hasta: hasta || null,
    p_tipo: tipo || null,
  });

  if (error || !Array.isArray(data)) {
    console.error("Error al cargar procedencias RNU V2:", error);
    return (
      <main className="mx-auto max-w-5xl px-4 py-10">
        <h1 className="text-2xl font-bold">Mapa de procedencias</h1>
        <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          No se pudieron cargar las procedencias. Verificá que se haya ejecutado
          el SQL 02_mapa_procedencias_v2.sql y que el usuario tenga permisos de lectura RNU.
          Los registros existentes no fueron modificados.
        </p>
      </main>
    );
  }

  const rows: OriginSummary[] = data
    .filter((item: unknown): item is Record<string, unknown> =>
      Boolean(item) && typeof item === "object" && !Array.isArray(item))
    .map(item => ({
      procedencia: String(item.procedencia ?? ""),
      ingresos: Math.max(0, Number(item.ingresos) || 0),
      visitantes: Math.max(0, Number(item.visitantes) || 0),
    }));

  return (
    <MapaProcedenciasClient
      rows={rows}
      initialFrom={desde}
      initialTo={hasta}
      initialType={tipo}
    />
  );
}
