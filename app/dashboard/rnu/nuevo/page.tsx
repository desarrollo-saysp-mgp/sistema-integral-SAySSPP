"use client";

import Link from "next/link";
import {
  useRef,
  useState,
  useTransition,
} from "react";
import {
  ArrowLeft,
  AlertCircle,
  Bike,
  Car,
  CheckCircle2,
  Footprints,
  Minus,
  Plus,
  Save,
  Users,
} from "lucide-react";

import { createGeneralRnuEntry } from "../actions";
import LocalidadSelector from "@/components/rnu/LocalidadSelector";

const TRANSPORT_OPTIONS = [
  {
    value: "AUTO",
    label: "Auto",
    icon: Car,
  },
  {
    value: "MOTO",
    label: "Moto",
    icon: Bike,
  },
  {
    value: "BICICLETA",
    label: "Bicicleta",
    icon: Bike,
  },
  {
    value: "CAMINANDO_CORRIENDO",
    label: "Caminando / corriendo",
    icon: Footprints,
  },
];

const REASON_OPTIONS = [
  {
    value: "PESCA",
    label: "Pesca",
  },
  {
    value: "RECREACION",
    label: "Recreación",
  },
  {
    value: "PAMPA_WAKE",
    label: "Pampa Wake",
  },
  {
    value: "ACTIVIDAD_PROGRAMADA",
    label: "Actividad programada",
  },
  {
    value: "FOTOGRAFIA_AVISTAJE",
    label: "Fotografía / avistaje de aves",
  },
  {
    value: "KAYAK",
    label: "Kayak",
  },
  {
    value: "ACAMPE",
    label: "Acampe",
  },
  {
    value: "DEPORTE",
    label: "Deporte",
  },
];

const FACILITY_OPTIONS = [
  {
    value: "SUM",
    label: "SUM",
  },
  {
    value: "CENTRO_INTERPRETATIVO",
    label: "Centro Interpretativo",
  },
];

const QUICK_VISITOR_COUNTS = [1, 2, 3, 4, 5];

// Períodos aproximados: sin necesidad de pedir una fecha exacta.
const LAST_VISIT_OPTIONS = [
  { value: "ULTIMO_MES", label: "En el último mes" },
  { value: "ENTRE_1_Y_6_MESES", label: "Hace 1 a 6 meses" },
  { value: "ENTRE_6_Y_12_MESES", label: "Hace 6 a 12 meses" },
  { value: "MAS_DE_1_ANIO", label: "Hace más de 1 año" },
  { value: "NO_RECUERDA", label: "No recuerda" },
];

type DogSize = "CHICO" | "MEDIANO" | "GRANDE";
type DogCounters = Record<DogSize, number> & { CAZA: number };

const DOG_SIZE_OPTIONS: { value: DogSize; label: string }[] = [
  { value: "CHICO", label: "Chicos" },
  { value: "MEDIANO", label: "Medianos" },
  { value: "GRANDE", label: "Grandes" },
];

function emptyDogCounters(): DogCounters {
  return { CHICO: 0, MEDIANO: 0, GRANDE: 0, CAZA: 0 };
}

// Evita guardar valores vacíos o respuestas genéricas que no permiten
// identificar la procedencia real en el mapa de visitantes.
function isMissingOrigin(value: string): boolean {
  const normalized = value
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ");

  return (
    !normalized ||
    [
      "sin especificar",
      "sin especificacion",
      "sin dato",
      "sin datos",
      "no especificado",
      "no especificada",
      "no recuerda",
      "s/d",
      "sd",
      "-",
      "—",
    ].includes(normalized)
  );
}

function getCurrentDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function getCurrentTime() {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());
}

export default function NuevoIngresoRnuPage() {
  const [entryDate, setEntryDate] = useState(getCurrentDate());
  const [entryTime, setEntryTime] = useState(getCurrentTime());
  const [visitorCount, setVisitorCount] = useState(1);

  const [provinceLocality, setProvinceLocality] = useState("");
  const originFieldRef = useRef<HTMLDivElement>(null);
  const [showOriginAlert, setShowOriginAlert] = useState(false);
  const [transportType, setTransportType] = useState("");

  const [firstVisit, setFirstVisit] = useState<boolean | null>(
    null,
  );

  const [lastVisitPeriod, setLastVisitPeriod] = useState("");
  const [hasDogs, setHasDogs] = useState<boolean | null>(null);
  // Una sola fuente de verdad: las mascotas son el total menos los de caza.
  const [dogCounters, setDogCounters] = useState<DogCounters>(emptyDogCounters);
  const totalDogs = dogCounters.CHICO + dogCounters.MEDIANO + dogCounters.GRANDE;
  const petDogs = totalDogs - dogCounters.CAZA;

  const [entryReasons, setEntryReasons] = useState<string[]>([]);
  const [facilities, setFacilities] = useState<string[]>([]);
  const [observations, setObservations] = useState("");

  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [isPending, startTransition] = useTransition();

  function toggleTransport(value: string) {
    setTransportType((current) =>
      current === value ? "" : value,
    );
  }

  function toggleFirstVisit(value: boolean) {
    setFirstVisit((current) =>
      current === value ? null : value,
    );
    // La respuesta anterior nunca debe quedar asociada a una primera visita.
    setLastVisitPeriod("");
  }

  function toggleDogs(value: boolean) {
    setHasDogs((current) => (current === value ? null : value));
    setDogCounters(emptyDogCounters());
  }

  function changeDogSize(size: DogSize, delta: number) {
    setDogCounters((current) => {
      const nextSize = Math.max(0, current[size] + delta);
      const nextTotal = current.CHICO + current.MEDIANO + current.GRANDE
        - current[size] + nextSize;
      return {
        ...current,
        [size]: nextSize,
        // Reducir el total nunca puede dejar más perros de caza que perros.
        CAZA: Math.min(current.CAZA, nextTotal),
      };
    });
  }

  function changeHuntingDogs(delta: number) {
    setDogCounters((current) => {
      const currentTotal = current.CHICO + current.MEDIANO + current.GRANDE;
      return {
        ...current,
        CAZA: Math.min(currentTotal, Math.max(0, current.CAZA + delta)),
      };
    });
  }

  function toggleReason(value: string) {
    setEntryReasons((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    );
  }

  function toggleFacility(value: string) {
    setFacilities((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    );
  }

  function decreaseVisitors() {
    setVisitorCount((current) =>
      Math.max(1, current - 1),
    );
  }

  function increaseVisitors() {
    setVisitorCount((current) => current + 1);
  }

  function resetForNextEntry() {
    setEntryDate(getCurrentDate());
    setEntryTime(getCurrentTime());
    setVisitorCount(1);
    setProvinceLocality("");
    setTransportType("");
    setFirstVisit(null);
    setLastVisitPeriod("");
    setHasDogs(null);
    setDogCounters(emptyDogCounters());
    setEntryReasons([]);
    setFacilities([]);
    setObservations("");
    setErrorMessage("");
  }

  function showSuccessMessage() {
    setSuccessMessage("Ingreso registrado correctamente.");
  }

  function returnToOriginField() {
    setShowOriginAlert(false);
    window.requestAnimationFrame(() => {
      originFieldRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      originFieldRef.current
        ?.querySelector<HTMLInputElement>("input, [role='combobox']")
        ?.focus({ preventScroll: true });
    });
  }

  function handleSave() {
    if (isPending) {
      return;
    }

    setErrorMessage("");
    setSuccessMessage("");

    // Validación inmediata antes de llamar a Supabase.
    if (isMissingOrigin(provinceLocality)) {
      setShowOriginAlert(true);
      return;
    }

    if (hasDogs === true && totalDogs === 0) {
      setErrorMessage("Indicá al menos un perro por tamaño o seleccioná No.");
      return;
    }

    startTransition(async () => {
      try {
        const result = await createGeneralRnuEntry({
          entryDate,
          entryTime,
          visitorCount,
          provinceLocality,
          transportType,
          firstVisit,
          lastVisitPeriod,
          hasDogs,
          dogSizes: hasDogs === true
            ? DOG_SIZE_OPTIONS.filter((option) => dogCounters[option.value] > 0)
                .map((option) => option.value)
            : [],
          dogTypes: hasDogs === true
            ? [petDogs > 0 ? "MASCOTA" : "", dogCounters.CAZA > 0 ? "CAZA" : ""]
                .filter(Boolean)
            : [],
          dogCounts: hasDogs === true
            ? {
                CHICO: dogCounters.CHICO,
                MEDIANO: dogCounters.MEDIANO,
                GRANDE: dogCounters.GRANDE,
                MASCOTA: petDogs,
                CAZA: dogCounters.CAZA,
              }
            : undefined,
          entryReasons,
          facilities,
          observations,
        });

        if (result?.success) {
          resetForNextEntry();
          showSuccessMessage();

          window.scrollTo({
            top: 0,
            behavior: "smooth",
          });
        }
      } catch (error) {
        const message = error instanceof Error
          ? error.message
          : "No se pudo guardar el ingreso.";
        if (message.toLowerCase().includes("procedencia")) {
          setShowOriginAlert(true);
        } else {
          setErrorMessage(message);
        }
      }
    });
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-5 sm:px-6 lg:px-8">
      <div className="mb-5">
        <Link
          href="/dashboard/rnu"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border bg-background px-4 text-sm font-semibold transition-colors hover:bg-muted"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver
        </Link>
      </div>

      <section className="mb-6">
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
            <Users className="h-6 w-6" />
          </div>

          <div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Registrar ingreso general
            </h1>

            <p className="mt-1 text-sm text-muted-foreground sm:text-base">
              Registrá un ingreso y continuá inmediatamente con el siguiente.
            </p>
          </div>
        </div>
      </section>

      {showOriginAlert ? (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 px-4 backdrop-blur-sm"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="origin-alert-title"
          aria-describedby="origin-alert-description"
          onKeyDown={(event) => {
            if (event.key === "Escape") returnToOriginField();
          }}
        >
          <div className="w-full max-w-md rounded-3xl border border-amber-200 bg-background p-6 shadow-2xl sm:p-8">
            <div className="flex flex-col items-center text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                <AlertCircle className="h-11 w-11" />
              </div>
              <h2 id="origin-alert-title" className="mt-5 text-2xl font-bold tracking-tight">
                Seleccioná una procedencia válida
              </h2>
              <p id="origin-alert-description" className="mt-3 text-sm leading-6 text-muted-foreground sm:text-base">
                Escribí la localidad y elegí una opción del desplegable. Escribir el nombre sin seleccionarlo no confirma la procedencia y no permite guardar el ingreso.
              </p>
              <p className="mt-2 text-sm font-medium text-amber-700">
                Así guardamos una procedencia normalizada para el mapa.
              </p>
              <button
                type="button"
                autoFocus
                onClick={returnToOriginField}
                className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-emerald-600 px-5 text-base font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
              >
                Ir a seleccionar procedencia
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {successMessage ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 px-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="success-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setSuccessMessage("");
            }
          }}
        >
          <div className="w-full max-w-md rounded-3xl border border-emerald-200 bg-background p-6 shadow-2xl sm:p-8">
            <div className="flex flex-col items-center text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-11 w-11" />
              </div>

              <h2
                id="success-title"
                className="mt-5 text-2xl font-bold tracking-tight"
              >
                Ingreso registrado
              </h2>

              <p className="mt-2 text-base font-medium text-emerald-700">
                La carga se guardó correctamente.
              </p>

              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                El formulario ya fue limpiado y está listo para registrar el
                próximo ingreso.
              </p>

              <button
                type="button"
                onClick={() => setSuccessMessage("")}
                autoFocus
                className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-emerald-600 px-5 text-base font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
              >
                Cargar siguiente ingreso
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
          }
        }}
      >
        <section className="overflow-hidden rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold">
            Fecha y hora de ingreso
          </h2>

          <div className="mt-4 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor="entry-date"
                className="mb-2 block text-sm font-medium"
              >
                Fecha
              </label>

              <input
                id="entry-date"
                type="date"
                value={entryDate}
                onChange={(event) =>
                  setEntryDate(event.target.value)
                }
                className="block min-h-12 w-full min-w-0 max-w-full rounded-xl border bg-background px-4 text-base outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="entry-time"
                className="mb-2 block text-sm font-medium"
              >
                Hora
              </label>

              <input
                id="entry-time"
                type="time"
                value={entryTime}
                onChange={(event) =>
                  setEntryTime(event.target.value)
                }
                className="block min-h-12 w-full min-w-0 max-w-full rounded-xl border bg-background px-4 text-base outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>
          </div>
        </section>

        <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold">
            Cantidad de visitantes
          </h2>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            {QUICK_VISITOR_COUNTS.map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => setVisitorCount(count)}
                className={`flex h-14 min-w-14 items-center justify-center rounded-xl border px-4 text-lg font-bold transition active:scale-95 ${visitorCount === count
                    ? "border-emerald-600 bg-emerald-600 text-white ring-2 ring-emerald-600/20"
                    : "bg-background hover:bg-muted"
                  }`}
              >
                {count}
              </button>
            ))}

            <button
              type="button"
              onClick={() =>
                setVisitorCount((current) => current + 10)
              }
              className="flex h-14 min-w-20 items-center justify-center rounded-xl border bg-background px-4 text-base font-bold transition hover:bg-muted active:scale-95"
            >
              +10
            </button>
          </div>

          <div className="mt-4 flex items-center gap-4">
            <button
              type="button"
              onClick={decreaseVisitors}
              className="flex h-12 w-12 items-center justify-center rounded-xl border bg-background transition-colors hover:bg-muted active:scale-95"
              aria-label="Disminuir cantidad"
            >
              <Minus className="h-5 w-5" />
            </button>

            <div className="flex min-w-28 items-center justify-center rounded-xl border bg-muted/40 px-6 py-3">
              <span className="text-3xl font-bold">
                {visitorCount}
              </span>
            </div>

            <button
              type="button"
              onClick={increaseVisitors}
              className="flex h-12 w-12 items-center justify-center rounded-xl border bg-background transition-colors hover:bg-muted active:scale-95"
              aria-label="Aumentar cantidad"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
        </section>

        <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold">
            Medio de ingreso
          </h2>

          <p className="mt-1 text-sm text-muted-foreground">
            Tocá nuevamente una opción seleccionada para quitarla.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {TRANSPORT_OPTIONS.map((option) => {
              const Icon = option.icon;
              const isSelected =
                transportType === option.value;

              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() =>
                    toggleTransport(option.value)
                  }
                  className={`flex min-h-16 items-center gap-3 rounded-xl border px-4 py-3 text-left text-base font-medium transition ${isSelected
                      ? "border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-600/20"
                      : "bg-background hover:bg-muted"
                    }`}
                >
                  <Icon className="h-6 w-6 shrink-0" />
                  {option.label}
                </button>
              );
            })}
          </div>
        </section>

        <section
          ref={originFieldRef}
          className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6"
        >
          <h2 className="text-lg font-semibold">
            Procedencia <span className="text-red-600" aria-hidden="true">*</span>
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Obligatoria. Escribí para buscar y seleccioná la localidad en la lista; no se acepta texto libre.
          </p>

          <div className="mt-4">
            <label className="mb-2 block text-sm font-medium">
              Provincia / localidad <span className="text-red-600">(obligatorio)</span>
            </label>

            <LocalidadSelector
              value={provinceLocality}
              onChange={setProvinceLocality}
              placeholder="Escribí una localidad..."
              accent="emerald"
            />
          </div>
        </section>

        <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold">
            ¿Es la primera vez que visita la reserva?
          </h2>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => toggleFirstVisit(true)}
              className={`min-h-14 rounded-xl border px-4 text-base font-semibold transition ${firstVisit === true
                  ? "border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-600/20"
                  : "bg-background hover:bg-muted"
                }`}
            >
              Sí
            </button>

            <button
              type="button"
              onClick={() => toggleFirstVisit(false)}
              className={`min-h-14 rounded-xl border px-4 text-base font-semibold transition ${firstVisit === false
                  ? "border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-600/20"
                  : "bg-background hover:bg-muted"
                }`}
            >
              No
            </button>
          </div>
          {firstVisit === false ? (
            <div className="mt-5 border-t pt-5">
              <h3 className="text-base font-semibold">
                ¿Cuándo fue la última vez que visitó la reserva?
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Seleccioná un período aproximado con un toque.
              </p>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {LAST_VISIT_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={lastVisitPeriod === option.value}
                    onClick={() => setLastVisitPeriod((current) =>
                      current === option.value ? "" : option.value
                    )}
                    className={`min-h-14 rounded-xl border px-4 py-3 text-left text-base font-medium transition ${lastVisitPeriod === option.value
                      ? "border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-600/20"
                      : "bg-background hover:bg-muted"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </section>

        <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold">
            Motivo de ingreso
          </h2>

          <p className="mt-1 text-sm text-muted-foreground">
            Podés seleccionar ninguna, una o varias opciones.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {REASON_OPTIONS.map((option) => {
              const isSelected =
                entryReasons.includes(option.value);

              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() =>
                    toggleReason(option.value)
                  }
                  className={`min-h-14 rounded-xl border px-4 py-3 text-left text-base font-medium transition ${isSelected
                      ? "border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-600/20"
                      : "bg-background hover:bg-muted"
                    }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold">
            ¿Ingresa con perros?
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              aria-pressed={hasDogs === true}
              onClick={() => toggleDogs(true)}
              className={`min-h-14 rounded-xl border px-4 text-base font-semibold transition ${hasDogs === true
                ? "border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-600/20"
                : "bg-background hover:bg-muted"
              }`}
            >
              Sí
            </button>
            <button
              type="button"
              aria-pressed={hasDogs === false}
              onClick={() => toggleDogs(false)}
              className={`min-h-14 rounded-xl border px-4 text-base font-semibold transition ${hasDogs === false
                ? "border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-600/20"
                : "bg-background hover:bg-muted"
              }`}
            >
              No
            </button>
          </div>

          {hasDogs === true ? (
            <div className="mt-5 space-y-5 border-t pt-5">
              <div>
                <h3 className="text-base font-semibold">Cantidad de perros por tamaño</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Sumá o restá cada tamaño con un toque.
                </p>
                <div className="mt-3 space-y-2">
                  {DOG_SIZE_OPTIONS.map((option) => (
                    <div key={option.value} className="flex items-center justify-between gap-3 rounded-xl border bg-background p-3 sm:px-4">
                      <span className="text-base font-medium">{option.label}</span>
                      <div className="flex items-center gap-2 sm:gap-3">
                        <button type="button" aria-label={`Restar perros ${option.label.toLowerCase()}`}
                          disabled={dogCounters[option.value] === 0}
                          onClick={() => changeDogSize(option.value, -1)}
                          className="flex h-11 w-11 items-center justify-center rounded-xl border transition hover:bg-muted disabled:opacity-40">
                          <Minus className="h-5 w-5" />
                        </button>
                        <span aria-live="polite" className="min-w-8 text-center text-xl font-bold tabular-nums">
                          {dogCounters[option.value]}
                        </span>
                        <button type="button" aria-label={`Agregar perros ${option.label.toLowerCase()}`}
                          onClick={() => changeDogSize(option.value, 1)}
                          className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-600 bg-emerald-600 text-white transition hover:bg-emerald-700">
                          <Plus className="h-5 w-5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
                <span className="font-semibold">Total de perros</span>
                <strong className="text-2xl tabular-nums">{totalDogs}</strong>
              </div>

              <div>
                <h3 className="text-base font-semibold">Tipo de perros</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Indicá cuántos son perros de caza. El resto se cuenta automáticamente como mascota.
                </p>
                <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border bg-background p-3 sm:px-4">
                  <span className="font-medium">Perros de caza</span>
                  <div className="flex items-center gap-2 sm:gap-3">
                    <button type="button" aria-label="Restar perro de caza"
                      disabled={dogCounters.CAZA === 0}
                      onClick={() => changeHuntingDogs(-1)}
                      className="flex h-11 w-11 items-center justify-center rounded-xl border hover:bg-muted disabled:opacity-40">
                      <Minus className="h-5 w-5" />
                    </button>
                    <span aria-live="polite" className="min-w-8 text-center text-xl font-bold tabular-nums">
                      {dogCounters.CAZA}
                    </span>
                    <button type="button" aria-label="Agregar perro de caza"
                      disabled={dogCounters.CAZA >= totalDogs}
                      onClick={() => changeHuntingDogs(1)}
                      className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40">
                      <Plus className="h-5 w-5" />
                    </button>
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between rounded-xl border bg-muted/30 px-4 py-3">
                  <span className="font-medium">Mascotas</span>
                  <strong className="text-xl tabular-nums">{petDogs}</strong>
                </div>
              </div>
            </div>
          ) : null}
        </section>

        <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold">
            Instalaciones que utilizará
          </h2>

          <p className="mt-1 text-sm text-muted-foreground">
            Podés seleccionar ninguna, una o varias opciones.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {FACILITY_OPTIONS.map((option) => {
              const isSelected =
                facilities.includes(option.value);

              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() =>
                    toggleFacility(option.value)
                  }
                  className={`min-h-14 rounded-xl border px-4 py-3 text-left text-base font-medium transition ${isSelected
                      ? "border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-600/20"
                      : "bg-background hover:bg-muted"
                    }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold">
            Observaciones
          </h2>

          <div className="mt-4">
            <textarea
              id="observations"
              value={observations}
              onChange={(event) =>
                setObservations(event.target.value)
              }
              placeholder="Escribí una observación si es necesario..."
              rows={5}
              className="w-full resize-y rounded-xl border bg-background px-4 py-3 text-base outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>
        </section>

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
          >
            {errorMessage}
          </div>
        ) : null}

        <div className="sticky bottom-0 z-10 -mx-4 border-t bg-background/95 px-4 py-4 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:py-0">
          <button
            type="button"
            onClick={handleSave}
            disabled={isPending}
            className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-base font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Save className="h-5 w-5" />

            {isPending
              ? "Guardando ingreso..."
              : "Guardar ingreso"}
          </button>
        </div>
      </form>
    </main>
  );
}