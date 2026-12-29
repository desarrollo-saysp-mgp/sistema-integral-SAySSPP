import Link from "next/link";
import { MapPinned } from "lucide-react";

/** Agregar <MapaProcedenciasCard /> debajo de Estadísticas en dashboard/rnu/page.tsx */
export default function MapaProcedenciasCard() {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
          <MapPinned className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="font-semibold">Mapa de procedencias</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Descubrí desde qué provincias llegan los visitantes de la reserva.
          </p>
        </div>
      </div>
      <Link
        href="/dashboard/rnu/mapa-procedencias"
        className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border bg-background px-5 text-sm font-medium transition hover:bg-muted"
      >
        Ver mapa
      </Link>
    </section>
  );
}
