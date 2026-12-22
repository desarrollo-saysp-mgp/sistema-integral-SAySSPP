"use client";

import { useEffect, useMemo, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  BarChart3,
  Clock3,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FilterX,
  Loader2,
  MousePointerClick,
  RefreshCcw,
  TrendingUp,
  X,
} from "lucide-react";
import { toast } from "sonner";
import jsPDF from "jspdf";
import { useUser } from "@/hooks/useUser";

type StatItem = {
  name: string;
  count: number;
};

type ComplaintTrendPoint = {
  date: string;
  received: number;
  resolved: number;
  pending: number;
};

type ServiceComplaintTrendPoint = {
  date: string;
  service: string;
  count: number;
};

type ComplaintTrendMeta = {
  futureIntakeCount: number;
  invalidIntakeCount: number;
  futureResolutionCount: number;
  invalidResolutionCount: number;
  pendingWithoutValidIntakeCount: number;
};

type TrendPeriodView = "auto" | "daily" | "monthly" | "quarterly" | "yearly";

type TrendChartPoint = ComplaintTrendPoint & {
  key: string;
  label: string;
  start: string;
  end: string;
};

type ResolutionTimeStat = {
  name: string;
  averageDays: number;
  count: number;
};

type ResolutionTimes = {
  overallAverageDays: number | null;
  medianDays?: number | null;
  resolvedWithValidDates: number;
  totalComplaints?: number;
  resolvedCount?: number;
  resolvedWithoutValidDates?: number;
  notResolvedCount?: number;
  byStreet: ResolutionTimeStat[];
  byDirection: ResolutionTimeStat[];
  byService: ResolutionTimeStat[];
};

type DetailComplaintItem = {
  id: number;
  complaint_number: number | string | null;
  complaint_date: string | null;
  address: string | null;
  street_number?: string | number | null;
  zone: string;
  status: string;
  service: string;
  cause: string;
  delay_days?: number;
};

type StatsData = {
  total: number;
  groupBy: string;
  grouped: StatItem[];
  byStreet: StatItem[];
  byService: StatItem[];
  byCause: StatItem[];
  byStatus: StatItem[];
  byZone: StatItem[];
  byContactMethod: StatItem[];
  byDirection: StatItem[];
  resolvedCount: number;
  openCount: number;
  resolvedPercentage: number;
  oldestInProgress: DetailComplaintItem[];
  resolutionTimes?: ResolutionTimes;
  trend?: ComplaintTrendPoint[];
  trendMeta?: ComplaintTrendMeta;
  serviceTrend?: ServiceComplaintTrendPoint[];
  detail?: {
    group: string | null;
    value: string | null;
    total: number;
    items: DetailComplaintItem[];
  };
};

type Service = {
  id: number;
  name: string;
  active?: boolean;
};

type CurrentUser = {
  id?: string;
  full_name?: string;
  email?: string;
  role?: string;
  default_module?: string;
  module?: string;
};

type DetailGroup =
  | "street"
  | "service"
  | "cause"
  | "zone"
  | "status"
  | "contact_method"
  | "direction"
  | "delay";

const SERVICIOS_PUBLICOS_EMAILS = [
  "adm.serviciospublicos.mgp@gmail.com",
  "martincornejo.gp@gmail.com",
  "waldaquin84@gmail.com",
];
const GIRSU_EMAIL = "direccióngirsupico@gmail.com";
const DETAIL_PAGE_SIZE = 20;
const STATS_RETURN_STATE_KEY = "stats-detail-return-state";

const DIRECTION_OPTIONS = [
  "Servicios Públicos",
  "GIRSU",
  "Arbolado y Parques Urbanos",
  "Zoonosis y Vectores",
] as const;

const getServiceDirectionName = (serviceName?: string | null) => {
  const name = normalizeText(serviceName);

  if (
    name.includes("barrido") ||
    name.includes("riego") ||
    name.includes("motonivelacion") ||
    name.includes("canales y desagues") ||
    name.includes("jornadas integrales")
  ) {
    return "Servicios Públicos";
  }

  if (
    name.includes("rec. domiciliaria") ||
    name.includes("rec domiciliaria") ||
    name.includes("rec. especial") ||
    name.includes("rec especial") ||
    name.includes("inspeccion") ||
    name.includes("rec. contenedores") ||
    name.includes("rec contenedores") ||
    name.includes("rec. escuelas y jardines") ||
    name.includes("rec escuelas y jardines")
  ) {
    return "GIRSU";
  }

  if (name.includes("arbol")) return "Arbolado y Parques Urbanos";
  if (name.includes("zoonosis") || name.includes("vectores")) {
    return "Zoonosis y Vectores";
  }

  return "Sin dirección";
};

const getResolvedPalette = (percentage: number) => {
  if (percentage >= 85) {
    return {
      card: "border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-emerald-100 dark:border-emerald-900/50 dark:from-emerald-950/40 dark:via-card dark:to-emerald-950/30",
      text: "text-emerald-700 dark:text-emerald-400",
      icon: "text-emerald-600 dark:text-emerald-400",
      chip: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
      bar: "bg-emerald-500",
    };
  }

  if (percentage >= 65) {
    return {
      card: "border-amber-200 bg-gradient-to-br from-amber-50 via-white to-amber-100 dark:border-amber-900/50 dark:from-amber-950/40 dark:via-card dark:to-amber-950/30",
      text: "text-amber-700 dark:text-amber-400",
      icon: "text-amber-600 dark:text-amber-400",
      chip: "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
      bar: "bg-amber-500",
    };
  }

  return {
    card: "border-red-200 bg-gradient-to-br from-red-50 via-white to-red-100 dark:border-red-900/50 dark:from-red-950/40 dark:via-card dark:to-red-950/30",
    text: "text-red-700 dark:text-red-400",
    icon: "text-red-600 dark:text-red-400",
    chip: "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300",
    bar: "bg-red-500",
  };
};

const getStatPalette = (name: string, index = 0) => {
  const normalized = normalizeText(name);

  if (normalized.includes("servicios publicos")) {
    return {
      bar: "bg-rose-500",
      text: "text-rose-700 dark:text-rose-400",
      soft: "bg-rose-50 dark:bg-rose-950/30",
      border: "border-rose-200 dark:border-rose-900/50",
      hover: "group-hover:bg-rose-500",
    };
  }

  if (normalized.includes("girsu")) {
    return {
      bar: "bg-orange-400",
      text: "text-orange-700 dark:text-orange-400",
      soft: "bg-orange-50 dark:bg-orange-950/30",
      border: "border-orange-200 dark:border-orange-900/50",
      hover: "group-hover:bg-orange-400",
    };
  }

  if (normalized.includes("arbolado")) {
    return {
      bar: "bg-emerald-500",
      text: "text-emerald-700 dark:text-emerald-400",
      soft: "bg-emerald-50 dark:bg-emerald-950/30",
      border: "border-emerald-200 dark:border-emerald-900/50",
      hover: "group-hover:bg-emerald-500",
    };
  }

  if (normalized.includes("zoonosis") || normalized.includes("vectores")) {
    return {
      bar: "bg-sky-500",
      text: "text-sky-700 dark:text-sky-400",
      soft: "bg-sky-50 dark:bg-sky-950/30",
      border: "border-sky-200 dark:border-sky-900/50",
      hover: "group-hover:bg-sky-500",
    };
  }

  if (normalized.includes("resuelto") && !normalized.includes("no resuelto")) {
    return {
      bar: "bg-emerald-500",
      text: "text-emerald-700 dark:text-emerald-400",
      soft: "bg-emerald-50 dark:bg-emerald-950/30",
      border: "border-emerald-200 dark:border-emerald-900/50",
      hover: "group-hover:bg-emerald-500",
    };
  }

  if (normalized.includes("proceso")) {
    return {
      bar: "bg-amber-500",
      text: "text-amber-700 dark:text-amber-400",
      soft: "bg-amber-50 dark:bg-amber-950/30",
      border: "border-amber-200 dark:border-amber-900/50",
      hover: "group-hover:bg-amber-500",
    };
  }

  const palettes = [
    { bar: "bg-[#00A27F]", text: "text-[#00A27F] dark:text-emerald-400", soft: "bg-[#00A27F]/10 dark:bg-[#00A27F]/15", border: "border-[#00A27F]/20 dark:border-[#00A27F]/30", hover: "group-hover:bg-[#008568]" },
    { bar: "bg-violet-500", text: "text-violet-700 dark:text-violet-400", soft: "bg-violet-50 dark:bg-violet-950/30", border: "border-violet-200 dark:border-violet-900/50", hover: "group-hover:bg-violet-500" },
    { bar: "bg-cyan-500", text: "text-cyan-700 dark:text-cyan-400", soft: "bg-cyan-50 dark:bg-cyan-950/30", border: "border-cyan-200 dark:border-cyan-900/50", hover: "group-hover:bg-cyan-500" },
    { bar: "bg-pink-500", text: "text-pink-700 dark:text-pink-400", soft: "bg-pink-50 dark:bg-pink-950/30", border: "border-pink-200 dark:border-pink-900/50", hover: "group-hover:bg-pink-500" },
    { bar: "bg-lime-500", text: "text-lime-700 dark:text-lime-400", soft: "bg-lime-50 dark:bg-lime-950/30", border: "border-lime-200 dark:border-lime-900/50", hover: "group-hover:bg-lime-500" },
  ];

  return palettes[index % palettes.length];
};

const normalizeText = (value?: string | null) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const formatDate = (value?: string | null) => {
  if (!value) return "-";

  const [year, month, day] = value.split("-").map(Number);

  if (year && month && day) {
    return `${String(day).padStart(2, "0")}/${String(month).padStart(
      2,
      "0",
    )}/${year}`;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
};

const formatComplaintAddress = (complaint: {
  address?: string | null;
  street_number?: string | number | null;
}) => {
  const address = String(complaint.address || "").trim();
  const streetNumber = String(complaint.street_number || "").trim();

  if (!address && !streetNumber) return "-";

  if (address && streetNumber) {
    const normalizedAddress = normalizeText(address);
    const normalizedStreetNumber = normalizeText(streetNumber);

    if (normalizedAddress.includes(normalizedStreetNumber)) {
      return address;
    }

    return `${address} ${streetNumber}`;
  }

  return address || streetNumber;
};

const getFilterLabel = ({
  dateFrom,
  dateTo,
  status,
  serviceName,
  zone,
  direction,
  isArbolado = false,
}: {
  dateFrom: string;
  dateTo: string;
  status: string;
  serviceName: string;
  zone: string;
  direction: string;
  isArbolado?: boolean;
}) => {
  const filters: string[] = [];

  if (dateFrom) filters.push(`Desde: ${formatDate(dateFrom)}`);
  if (dateTo) filters.push(`Hasta: ${formatDate(dateTo)}`);
  if (status !== "all") filters.push(`Estado: ${status}`);
  if (direction !== "all") filters.push(`Dirección: ${direction}`);
  if (serviceName !== "Todos") filters.push(`Servicio: ${serviceName}`);
  if (!isArbolado && zone !== "all") filters.push(`Zona: ${zone}`);

  return filters.length > 0 ? filters.join(" · ") : "Sin filtros aplicados";
};

const getDetailGroupLabel = (
  group: DetailGroup,
  isArbolado = false,
) => {
  if (group === "street") return "calle";
  if (group === "service") return "servicio";
  if (group === "cause") return isArbolado ? "descripción" : "causa";
  if (group === "zone") return "zona";
  if (group === "contact_method") return "medio de contacto";
  if (group === "direction") return "dirección";
  if (group === "delay") return "demora";
  return "estado";
};

function StatBars({
  title,
  data,
  emptyText = "Sin datos",
  group,
  onItemClick,
}: {
  title: string;
  data: StatItem[];
  emptyText?: string;
  group: DetailGroup;
  onItemClick: (group: DetailGroup, item: StatItem) => void;
}) {
  const max = useMemo(
    () => Math.max(...data.map((item) => item.count), 1),
    [data],
  );

  return (
    <Card className="overflow-hidden rounded-2xl border-border bg-card text-card-foreground shadow-sm">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="text-base font-bold text-foreground">
            {title}
          </CardTitle>

          {data.length > 0 && (
            <div className="hidden items-center gap-1 rounded-full bg-[#00A27F]/10 px-2.5 py-1 text-xs font-medium text-[#00A27F] sm:flex">
              <MousePointerClick className="h-3.5 w-3.5" />
              Click para ver
            </div>
          )}
        </div>
      </CardHeader>

      <CardContent>
        {data.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {emptyText}
          </p>
        ) : (
          <div className="space-y-3">
            {data.map((item) => {
              const percentage = Math.max((item.count / max) * 100, 4);
              const palette = getStatPalette(item.name, data.indexOf(item));

              return (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => onItemClick(group, item)}
                  className={`group w-full rounded-xl border p-2.5 text-left transition hover:-translate-y-0.5 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-[#00A27F]/25 ${palette.soft} ${palette.border}`}
                  title={`Ver reclamos de ${item.name}`}
                >
                  <div className="mb-1 flex items-center justify-between gap-4 text-sm">
                    <span className="truncate font-semibold text-foreground">
                      {item.name}
                    </span>

                    <span className={`shrink-0 font-bold ${palette.text}`}>
                      {item.count}
                    </span>
                  </div>

                  <div className="h-3 overflow-hidden rounded-full bg-white/80 shadow-inner dark:bg-white/10">
                    <div
                      className={`h-full rounded-full transition-all ${palette.bar} ${palette.hover}`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ResolutionTimeBars({
  title,
  data,
  wide = false,
  description = "Promedio de días desde el alta hasta la resolución",
}: {
  title: string;
  data: ResolutionTimeStat[];
  wide?: boolean;
  description?: string;
}) {
  const max = Math.max(...data.map((item) => item.averageDays), 1);

  return (
    <Card className="min-w-0 overflow-hidden rounded-2xl border-border bg-card text-card-foreground shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-bold text-foreground">
          {title}
        </CardTitle>
        <p className="text-xs text-muted-foreground">{description}</p>
      </CardHeader>

      <CardContent>
        {data.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No hay suficientes reclamos resueltos con fechas válidas para mostrar esta comparación.
          </p>
        ) : (
          <div className={wide ? "grid grid-cols-1 gap-3 sm:grid-cols-2" : "space-y-3"}>
            {data.map((item) => (
              <div
                key={item.name}
                className="min-w-0 rounded-xl border border-border bg-muted/20 p-3"
              >
                <div className="mb-2 flex min-w-0 items-start justify-between gap-3">
                  <span className="min-w-0 break-words text-sm font-semibold text-foreground">
                    {item.name}
                  </span>
                  <span className="shrink-0 text-sm font-bold tabular-nums text-[#008F70] dark:text-emerald-400">
                    {item.averageDays.toLocaleString("es-AR", {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    })}{" "}
                    días
                  </span>
                </div>

                <div
                  className="h-2.5 overflow-hidden rounded-full bg-muted"
                  role="img"
                  aria-label={`${item.averageDays} días promedio`}
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
                    style={{
                      width: `${Math.max((item.averageDays / max) * 100, 2)}%`,
                    }}
                  />
                </div>

                <p className="mt-2 text-xs text-muted-foreground">
                  Calculado sobre{" "}
                  <span className="font-semibold text-foreground">
                    {item.count}
                  </span>{" "}
                  reclamo{item.count === 1 ? "" : "s"} resuelto
                  {item.count === 1 ? "" : "s"} con fechas válidas
                </p>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}


const TREND_MONTH_NAMES = [
  "ene", "feb", "mar", "abr", "may", "jun",
  "jul", "ago", "sep", "oct", "nov", "dic",
];

const formatTrendPeriodLabel = (
  date: string,
  view: Exclude<TrendPeriodView, "auto">,
) => {
  const [year, month, day] = date.split("-").map(Number);

  if (view === "yearly") return String(year);
  if (view === "quarterly") {
    return `T${Math.floor((month - 1) / 3) + 1} ${year}`;
  }
  if (view === "monthly") {
    return `${TREND_MONTH_NAMES[month - 1]} ${year}`;
  }

  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}`;
};

// Construye una curva suave a partir de puntos reales, sin alterar sus valores.
const buildSmoothPath = (points: { x: number; y: number }[]) => {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let path = `M ${points[0].x} ${points[0].y}`;

  for (let index = 0; index < points.length - 1; index += 1) {
    const previous = points[index - 1] ?? points[index];
    const current = points[index];
    const next = points[index + 1];
    const following = points[index + 2] ?? next;

    const control1X = current.x + (next.x - previous.x) / 6;
    const lowY = Math.min(current.y, next.y);
    const highY = Math.max(current.y, next.y);
    const control1Y = Math.min(
      highY,
      Math.max(lowY, current.y + (next.y - previous.y) / 6),
    );
    const control2X = next.x - (following.x - current.x) / 6;
    const control2Y = Math.min(
      highY,
      Math.max(lowY, next.y - (following.y - current.y) / 6),
    );

    path += ` C ${control1X} ${control1Y}, ${control2X} ${control2Y}, ${next.x} ${next.y}`;
  }

  return path;
};

// Tooltip flotante compartido: queda junto al punto tocado, sin añadir una
// tarjeta debajo del gráfico ni modificar sus valores o filtros.
type ChartPopupPosition = {
  key: string;
  x: number;
  y: number;
  side: "left" | "right";
};

const getChartPressPosition = (
  event: ReactMouseEvent<SVGGElement>,
  chartWidth: number,
  chartHeight: number,
): { x: number; y: number } | null => {
  const svg = event.currentTarget.ownerSVGElement;
  const bounds = svg?.getBoundingClientRect();
  if (!bounds || bounds.width === 0 || bounds.height === 0) return null;
  return {
    x: Math.max(0, Math.min(chartWidth, ((event.clientX - bounds.left) / bounds.width) * chartWidth)),
    y: Math.max(0, Math.min(chartHeight, ((event.clientY - bounds.top) / bounds.height) * chartHeight)),
  };
};

function ChartPointPopup({
  position,
  chartWidth,
  chartHeight,
  mobile = false,
  onClose,
  children,
}: {
  position: ChartPopupPosition;
  chartWidth: number;
  chartHeight: number;
  mobile?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  // Se mantiene visible dentro de la altura del gráfico, también en móvil.
  const leftPercent = (position.x / chartWidth) * 100;
  const topPercent = Math.max(40, Math.min(60, (position.y / chartHeight) * 100));

  return (
    <div className="pointer-events-none absolute inset-0 z-30">
      <div
        role="dialog"
        aria-label="Detalle del punto seleccionado"
        className="pointer-events-auto absolute w-[288px] max-h-[260px] overflow-y-auto rounded-2xl border border-[#00A27F]/40 bg-background/95 p-3.5 text-foreground shadow-2xl ring-1 ring-black/5 backdrop-blur-md"
        style={{
          left: mobile
            ? `clamp(128px, ${leftPercent}%, calc(100% - 128px))`
            : `${leftPercent}%`,
          top: `${topPercent}%`,
          width: mobile ? "min(248px, calc(100% - 12px))" : undefined,
          transform: mobile
            ? "translate(-50%, -50%)"
            : position.side === "left"
              ? "translate(calc(-100% - 12px), -50%)"
              : "translate(12px, -50%)",
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar detalle del gráfico"
          className="absolute right-2 top-2 rounded-lg p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A27F]"
        >
          <X className="h-4 w-4" />
        </button>
        {children}
      </div>
    </div>
  );
}

// En móvil mostramos bloques legibles de períodos, sin scroll horizontal.
// Se preservan los datos originales y todas las vistas de escritorio.
const useCompactChartLayout = () => {
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 639px)");
    const update = () => setCompact(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  return compact;
};

function ChartMobilePager({
  label,
  canGoBack,
  canGoForward,
  onBack,
  onForward,
}: {
  label: string;
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
}) {
  return (
    <div className="flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-1.5 py-2 sm:hidden">
      <button
        type="button"
        onClick={onBack}
        disabled={!canGoBack}
        aria-label="Ver meses anteriores"
        className="inline-flex shrink-0 items-center gap-0.5 rounded-lg px-2 py-2 text-[11px] font-semibold text-foreground transition hover:bg-background disabled:opacity-30"
      >
        <ChevronLeft className="h-4 w-4" />
        Anteriores
      </button>
      <span className="min-w-0 flex-1 text-center text-[11px] font-bold text-[#008568] dark:text-emerald-300">
        {label}
      </span>
      <button
        type="button"
        onClick={onForward}
        disabled={!canGoForward}
        aria-label="Ver meses siguientes"
        className="inline-flex shrink-0 items-center gap-0.5 rounded-lg px-2 py-2 text-[11px] font-semibold text-foreground transition hover:bg-background disabled:opacity-30"
      >
        Siguientes
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}

function ComplaintTrendChart({
  data,
  meta,
  resolvedCount,
}: {
  data: ComplaintTrendPoint[];
  meta?: ComplaintTrendMeta;
  resolvedCount: number;
}) {
  const [view, setView] = useState<TrendPeriodView>("auto");
  const isMobileChart = useCompactChartLayout();
  const [mobilePageOffset, setMobilePageOffset] = useState(0);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [popupPosition, setPopupPosition] = useState<ChartPopupPosition | null>(null);
  const [showReceived, setShowReceived] = useState(true);
  const [showResolved, setShowResolved] = useState(true);
  const [showResolutionTrend, setShowResolutionTrend] = useState(true);

  useEffect(() => {
    if (!popupPosition) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPopupPosition(null);
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [popupPosition]);

  const autoView = useMemo<Exclude<TrendPeriodView, "auto">>(() => {
    if (data.length <= 75) return "daily";

    const first = data[0]?.date;
    const last = data[data.length - 1]?.date;
    if (!first || !last) return "monthly";

    const [firstYear, firstMonth, firstDay] = first.split("-").map(Number);
    const [lastYear, lastMonth, lastDay] = last.split("-").map(Number);
    const firstUtc = Date.UTC(firstYear, firstMonth - 1, firstDay);
    const lastUtc = Date.UTC(lastYear, lastMonth - 1, lastDay);
    const daySpan = Math.max(
      1,
      Math.floor((lastUtc - firstUtc) / 86400000) + 1,
    );
    const monthSpan =
      (lastYear - firstYear) * 12 + lastMonth - firstMonth + 1;

    if (daySpan <= 75) return "daily";
    if (monthSpan <= 48) return "monthly";
    if (monthSpan <= 120) return "quarterly";
    return "yearly";
  }, [data]);

  const activeView = view === "auto" ? autoView : view;

  const chartData = useMemo<TrendChartPoint[]>(() => {
    const periods = new Map<string, TrendChartPoint>();

    data.forEach((point) => {
      const [year, month, day] = point.date.split("-").map(Number);
      let key = point.date;
      let startDate = point.date;
      let endDate = point.date;

      if (activeView === "monthly") {
        key = `${year}-${String(month).padStart(2, "0")}`;
        startDate = `${key}-01`;
        const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
        endDate = `${key}-${String(lastDay).padStart(2, "0")}`;
      } else if (activeView === "quarterly") {
        const quarter = Math.floor((month - 1) / 3) + 1;
        const firstMonth = (quarter - 1) * 3 + 1;
        const lastMonth = firstMonth + 2;
        key = `${year}-T${quarter}`;
        startDate = `${year}-${String(firstMonth).padStart(2, "0")}-01`;
        const lastDay = new Date(Date.UTC(year, lastMonth, 0)).getUTCDate();
        endDate = `${year}-${String(lastMonth).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
      } else if (activeView === "yearly") {
        key = String(year);
        startDate = `${year}-01-01`;
        endDate = `${year}-12-31`;
      }

      const current = periods.get(key) ?? {
        key,
        date: startDate,
        start: startDate,
        end: endDate,
        label: formatTrendPeriodLabel(startDate, activeView),
        received: 0,
        resolved: 0,
        pending: 0,
      };

      current.received += point.received;
      current.resolved += point.resolved;
      // Cuenta los reclamos que siguen abiertos hoy, agrupados por su fecha de alta.
      current.pending += point.pending;
      periods.set(key, current);
    });

    return Array.from(periods.values()).sort((a, b) =>
      a.start.localeCompare(b.start),
    );
  }, [data, activeView]);

  // La serie completa sigue determinando las estadísticas y la media móvil.
  // Solo se divide la representación visual en móvil.
  const mobilePageSize = activeView === "daily" ? 7 : activeView === "quarterly" ? 4 : 6;
  const mobileMaxOffset = Math.max(0, Math.ceil(chartData.length / mobilePageSize) - 1);
  const safeMobileOffset = Math.min(mobilePageOffset, mobileMaxOffset);
  const visibleStartIndex = isMobileChart
    ? Math.max(0, chartData.length - (safeMobileOffset + 1) * mobilePageSize)
    : 0;
  const visibleEndIndex = isMobileChart
    ? Math.max(0, chartData.length - safeMobileOffset * mobilePageSize)
    : chartData.length;
  const visibleChartData = chartData.slice(visibleStartIndex, visibleEndIndex);
  const mobileRangeLabel = visibleChartData.length > 0
    ? `${visibleChartData[0].label} – ${visibleChartData[visibleChartData.length - 1].label}`
    : "Sin períodos";

  useEffect(() => {
    setMobilePageOffset(0);
    setPopupPosition(null);
  }, [chartData]);

  useEffect(() => {
    if (chartData.length === 0) {
      setSelectedKey(null);
      return;
    }

    setSelectedKey((current) => {
      if (current && chartData.some((point) => point.key === current)) {
        return current;
      }

      const latestWithActivity = [...chartData]
        .reverse()
        .find(
          (point) =>
            point.received > 0 || point.resolved > 0 || point.pending > 0,
        );

      return (latestWithActivity ?? chartData[chartData.length - 1]).key;
    });
  }, [chartData]);

  const defaultSelectedPoint = [...chartData]
    .reverse()
    .find(
      (point) =>
        point.received > 0 || point.resolved > 0 || point.pending > 0,
    );

  const selectedPoint =
    chartData.find((point) => point.key === selectedKey) ??
    defaultSelectedPoint ??
    chartData[chartData.length - 1] ??
    null;

  // Promedio móvil de tres períodos: período actual y los dos anteriores.
  const resolutionMovingAverage = useMemo(
    () =>
      chartData.map((point, index) => {
        const windowPoints = chartData.slice(Math.max(0, index - 2), index + 1);
        const total = windowPoints.reduce((sum, item) => sum + item.resolved, 0);
        return {
          key: point.key,
          value: total / Math.max(windowPoints.length, 1),
        };
      }),
    [chartData],
  );

  const selectedPointIndex = selectedPoint
    ? chartData.findIndex((point) => point.key === selectedPoint.key)
    : -1;
  const selectedMovingAverage =
    selectedPointIndex >= 0
      ? resolutionMovingAverage[selectedPointIndex]?.value ?? 0
      : 0;
  const previousPoint =
    selectedPointIndex > 0 ? chartData[selectedPointIndex - 1] : null;
  const receivedVariation =
    previousPoint && selectedPoint
      ? selectedPoint.received - previousPoint.received
      : null;

  const totalReceived = chartData.reduce(
    (sum, point) => sum + point.received,
    0,
  );
  const totalResolved = chartData.reduce(
    (sum, point) => sum + point.resolved,
    0,
  );
  // El total de reclamos Resueltos puede ser mayor que la cantidad que
  // tiene una fecha válida para representarse en el gráfico.
  const resolvedNotPlotted = Math.max(0, resolvedCount - totalResolved);
  const formatNumber = (value: number) =>
    value.toLocaleString("es-AR", { maximumFractionDigits: 0 });

  const formatDate = (value: string) => {
    const [year, month, day] = value.split("-").map(Number);
    return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
  };

  const periodRangeLabel = selectedPoint
    ? selectedPoint.start === selectedPoint.end
      ? formatDate(selectedPoint.start)
      : `${formatDate(selectedPoint.start)} al ${formatDate(selectedPoint.end)}`
    : "";

  // En móvil el gráfico completo ocupa el ancho disponible y muestra seis meses.
  const chartWidth = isMobileChart
    ? 320
    : activeView === "monthly"
      ? Math.max(1200, chartData.length * 58 + 100)
      : 1200;
  const chartHeight = isMobileChart ? 282 : 350;
  const margin = isMobileChart
    ? { top: 26, right: 7, bottom: 47, left: 44 }
    : { top: 30, right: 28, bottom: 58, left: 66 };
  const plotWidth = chartWidth - margin.left - margin.right;
  const plotHeight = chartHeight - margin.top - margin.bottom;
  const slotWidth = plotWidth / Math.max(visibleChartData.length, 1);
  const activeSeriesCount = Number(showReceived) + Number(showResolved);
  const barGap = activeSeriesCount > 1 ? 3 : 0;
  const barWidth =
    activeSeriesCount > 0
      ? Math.max(
          2,
          Math.min(20, (slotWidth * 0.72 - barGap) / activeSeriesCount),
        )
      : 0;

  const visibleMaximum = Math.max(
    0,
    ...visibleChartData.map((point) =>
      Math.max(
        showReceived ? point.received : 0,
        showResolved || showResolutionTrend ? point.resolved : 0,
      ),
    ),
  );
  const axisMax = Math.max(4, Math.ceil(visibleMaximum / 4) * 4);
  const yMain = (value: number) =>
    margin.top + plotHeight - (value / axisMax) * plotHeight;

  const selectChartPeriod = (
    key: string,
    fallbackX: number,
    fallbackY: number,
    event?: ReactMouseEvent<SVGGElement>,
  ) => {
    const pressed = event ? getChartPressPosition(event, chartWidth, chartHeight) : null;
    setSelectedKey(key);
    setPopupPosition({
      key,
      x: pressed?.x ?? fallbackX,
      y: pressed?.y ?? fallbackY,
      side: event && event.clientX > window.innerWidth * 0.62 ? "left" : "right",
    });
  };

  const labelStep = activeView === "monthly" ? 1 : Math.max(1, Math.ceil(visibleChartData.length / 9));

  const resolutionTrendPoints = visibleChartData.map((point, index) => ({
    key: point.key,
    label: point.label,
    value: resolutionMovingAverage[visibleStartIndex + index]?.value ?? 0,
    x: margin.left + slotWidth * (index + 0.5),
    y: yMain(resolutionMovingAverage[visibleStartIndex + index]?.value ?? 0),
  }));
  const resolutionTrendPath =
    showResolutionTrend && totalResolved > 0
      ? buildSmoothPath(resolutionTrendPoints)
      : "";
  const hasVisibleSeries =
    activeSeriesCount > 0 || (showResolutionTrend && totalResolved > 0);

  const warningParts: string[] = [];
  if ((meta?.futureIntakeCount ?? 0) > 0) {
    warningParts.push(
      `${formatNumber(meta?.futureIntakeCount ?? 0)} con fecha de ingreso posterior a hoy`,
    );
  }
  if ((meta?.invalidIntakeCount ?? 0) > 0) {
    warningParts.push(
      `${formatNumber(meta?.invalidIntakeCount ?? 0)} con fecha de ingreso inválida`,
    );
  }
  if ((meta?.futureResolutionCount ?? 0) > 0) {
    warningParts.push(
      `${formatNumber(meta?.futureResolutionCount ?? 0)} con fecha de resolución posterior a hoy`,
    );
  }
  if ((meta?.invalidResolutionCount ?? 0) > 0) {
    warningParts.push(
      `${formatNumber(meta?.invalidResolutionCount ?? 0)} sin fecha de resolución válida o anterior al ingreso`,
    );
  }

  const periodOptions: { value: TrendPeriodView; label: string }[] = [
    { value: "auto", label: "Automático" },
    { value: "daily", label: "Día" },
    { value: "monthly", label: "Mes" },
    { value: "quarterly", label: "Trimestre" },
    { value: "yearly", label: "Año" },
  ];

  const periodUnitLabel =
    activeView === "daily"
      ? "diarios"
      : activeView === "monthly"
        ? "mensuales"
        : activeView === "quarterly"
          ? "trimestrales"
          : "anuales";

  return (
    <Card className="min-w-0 overflow-hidden rounded-2xl border-border bg-card text-card-foreground shadow-sm">
      <CardHeader className="gap-4 pb-3">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
          <div>
            <CardTitle className="text-base font-bold text-foreground">
              Evolución de reclamos
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Compará cuándo ingresan y cuándo se resuelven. Tocá una barra o punto para ver los valores en un detalle flotante.
            </p>
          </div>

          <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-muted/40 p-1">
            {periodOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => { setView(option.value); setPopupPosition(null); }}
                disabled={option.value === "daily" && data.length > 366}
                aria-pressed={view === option.value}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-35 ${
                  view === option.value
                    ? "bg-[#00A27F] text-white shadow-sm"
                    : "text-muted-foreground hover:bg-background hover:text-foreground"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowReceived((value) => !value)}
            aria-pressed={showReceived}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              showReceived
                ? "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300"
                : "border-border bg-muted/30 text-muted-foreground opacity-60"
            }`}
          >
            <span className="h-2.5 w-2.5 rounded-sm bg-blue-500" />
            Ingresados
            <span className="font-bold">{formatNumber(totalReceived)}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowResolved((value) => !value)}
            aria-pressed={showResolved}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              showResolved
                ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
                : "border-border bg-muted/30 text-muted-foreground opacity-60"
            }`}
          >
            <span className="h-0.5 w-4 rounded bg-emerald-500" />
            Resueltos totales
            <span className="font-bold">{formatNumber(resolvedCount)}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowResolutionTrend((value) => !value)}
            aria-pressed={showResolutionTrend}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              showResolutionTrend
                ? "border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-300"
                : "border-border bg-muted/30 text-muted-foreground opacity-60"
            }`}
          >
            <span className="h-0.5 w-4 rounded bg-teal-700 dark:bg-teal-400" />
            Tendencia de resolución · media móvil 3 períodos
          </button>

          <span className="ml-auto text-xs text-muted-foreground">
            {chartData.length} períodos · {periodUnitLabel}
          </span>
        </div>
        <div className="space-y-1 text-[11px] leading-relaxed text-muted-foreground sm:text-xs">
          <p>
            <strong className="font-semibold text-foreground">{formatNumber(totalResolved)}</strong> resueltos con fecha válida se muestran en el gráfico.
            {resolvedNotPlotted > 0 && (
              <> <strong className="font-semibold text-foreground">{formatNumber(resolvedNotPlotted)}</strong> no se grafican por fechas faltantes o inconsistentes, pero siguen contando como Resueltos.</>
            )}
          </p>
          <p>Media móvil (3 períodos): promedio del actual y los dos anteriores; suaviza las variaciones.</p>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {chartData.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            No hay fechas válidas para construir la evolución con los filtros seleccionados.
          </p>
        ) : (
          <>
            {isMobileChart && (
              <ChartMobilePager
                label={mobileRangeLabel}
                canGoBack={safeMobileOffset < mobileMaxOffset}
                canGoForward={safeMobileOffset > 0}
                onBack={() => { setMobilePageOffset((page) => Math.min(mobileMaxOffset, page + 1)); setPopupPosition(null); }}
                onForward={() => { setMobilePageOffset((page) => Math.max(0, page - 1)); setPopupPosition(null); }}
              />
            )}
            <div className="w-full min-w-0 overflow-visible pb-2 sm:overflow-x-auto">
              {!hasVisibleSeries ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Activá alguna serie para mostrar el gráfico.
                </p>
              ) : (
                <div className="relative w-full" style={isMobileChart ? undefined : { minWidth: `${chartWidth}px` }}>
                  <svg
                  viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                  role="group"
                  aria-label="Gráfico interactivo de reclamos ingresados, resueltos y tendencia de resolución. Hacé clic en un período o punto de la curva para ver sus valores."
                  className="block h-auto w-full"
                >
                  {Array.from({ length: 5 }, (_, index) => {
                    const ratio = index / 4;
                    const value = Math.round(axisMax * (1 - ratio));
                    const y = margin.top + ratio * plotHeight;

                    return (
                      <g key={`main-grid-${index}`}>
                        <line
                          x1={margin.left}
                          y1={y}
                          x2={chartWidth - margin.right}
                          y2={y}
                          stroke="currentColor"
                          strokeOpacity="0.13"
                          strokeDasharray="4 5"
                        />
                        <text
                          x={margin.left - 12}
                          y={y + 4}
                          textAnchor="end"
                          fontSize="11"
                          fill="currentColor"
                          opacity="0.7"
                        >
                          {formatNumber(value)}
                        </text>
                      </g>
                    );
                  })}

                  <text
                    x={margin.left}
                    y={15}
                    fontSize="11"
                    fill="currentColor"
                    opacity="0.7"
                  >
                    Cantidad de reclamos
                  </text>

                  {visibleChartData.map((point, index) => {
                    const centerX = margin.left + slotWidth * (index + 0.5);
                    const groupWidth =
                      activeSeriesCount * barWidth +
                      Math.max(0, activeSeriesCount - 1) * barGap;
                    const firstX = centerX - groupWidth / 2;
                    const receivedX = firstX;
                    const resolvedX =
                      firstX + (showReceived ? barWidth + barGap : 0);
                    const isSelected = point.key === selectedPoint?.key;

                    return (
                      <g
                        key={point.key}
                        role="button"
                        tabIndex={0}
                        aria-label={`${point.label}: ${formatNumber(point.received)} ingresados y ${formatNumber(point.resolved)} resueltos. Seleccionar período.`}
                        onClick={(event) =>
                          selectChartPeriod(point.key, centerX, yMain(Math.max(point.received, point.resolved)), event)
                        }
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            selectChartPeriod(point.key, centerX, yMain(Math.max(point.received, point.resolved)));
                          }
                        }}
                        className="cursor-pointer outline-none"
                      >
                        <title>
                          {`${point.label} · Ingresados: ${formatNumber(point.received)} · Resueltos: ${formatNumber(point.resolved)}`}
                        </title>
                        {isSelected && (
                          <rect
                            x={margin.left + slotWidth * index + 1}
                            y={margin.top}
                            width={Math.max(0, slotWidth - 2)}
                            height={plotHeight}
                            rx="5"
                            fill="#00A27F"
                            fillOpacity="0.09"
                            pointerEvents="none"
                          />
                        )}

                        <rect
                          x={margin.left + slotWidth * index}
                          y={margin.top}
                          width={slotWidth}
                          height={plotHeight}
                          fill="transparent"
                        />

                        {showReceived && (
                          <rect
                            x={receivedX}
                            y={yMain(point.received)}
                            width={barWidth}
                            height={Math.max(
                              0,
                              margin.top + plotHeight - yMain(point.received),
                            )}
                            rx="3"
                            fill="#3B82F6"
                            fillOpacity={isSelected ? 1 : 0.82}
                            stroke={isSelected ? "#1D4ED8" : "none"}
                            strokeWidth="1"
                          >
                            <title>{`${point.label} · Ingresados: ${formatNumber(point.received)}`}</title>
                          </rect>
                        )}

                        {showResolved && (
                          <rect
                            x={resolvedX}
                            y={yMain(point.resolved)}
                            width={barWidth}
                            height={Math.max(
                              0,
                              margin.top + plotHeight - yMain(point.resolved),
                            )}
                            rx="3"
                            fill="#10B981"
                            fillOpacity={isSelected ? 1 : 0.86}
                            stroke={isSelected ? "#047857" : "none"}
                            strokeWidth="1"
                          >
                            <title>{`${point.label} · Resueltos: ${formatNumber(point.resolved)}`}</title>
                          </rect>
                        )}

                        {activeView !== "monthly" && visibleChartData.length <= 18 && (
                          <text
                            x={centerX}
                            y={margin.top + plotHeight + 18}
                            textAnchor="middle"
                            fontSize="10"
                            fill="currentColor"
                            opacity="0.65"
                            pointerEvents="none"
                          >
                            {point.label}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {showResolutionTrend && totalResolved > 0 && (
                    <>
                      <path
                        d={resolutionTrendPath}
                        fill="none"
                        stroke="#0F766E"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        pointerEvents="none"
                      />
                      {resolutionTrendPoints.map((point) => {
                        const isSelected = point.key === selectedPoint?.key;
                        return (
                          <g
                            key={`resolution-average-${point.key}`}
                            role="button"
                            tabIndex={0}
                            aria-label={`${point.label}: promedio móvil de resoluciones ${point.value.toLocaleString("es-AR", { maximumFractionDigits: 1 })}. Seleccionar período.`}
                            onClick={(event) => selectChartPeriod(point.key, point.x, point.y, event)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                selectChartPeriod(point.key, point.x, point.y);
                              }
                            }}
                            className="cursor-pointer outline-none"
                          >
                            <title>{`${point.label} · Tendencia de resolución (promedio móvil de 3 períodos): ${point.value.toLocaleString("es-AR", { maximumFractionDigits: 1 })}`}</title>
                            <circle
                              cx={point.x}
                              cy={point.y}
                              r={isSelected ? 5.5 : 3.5}
                              fill="#FFFFFF"
                              stroke="#0F766E"
                              strokeWidth={isSelected ? 3 : 2}
                            />
                          </g>
                        );
                      })}
                    </>
                  )}

                  {(activeView === "monthly" || visibleChartData.length > 18) &&
                    visibleChartData.map((point, index) => {
                      if (index % labelStep !== 0 && index !== visibleChartData.length - 1) return null;
                      const monthLabel = activeView === "monthly"
                        ? TREND_MONTH_NAMES[Number(point.start.slice(5, 7)) - 1]
                        : point.label;
                      const showYear = activeView === "monthly" &&
                        (index === 0 || point.start.slice(0, 4) !== visibleChartData[index - 1]?.start.slice(0, 4));
                      return (
                        <g key={`main-label-${point.key}`} pointerEvents="none">
                          <text
                            x={margin.left + slotWidth * (index + 0.5)}
                            y={activeView === "monthly" ? chartHeight - 32 : chartHeight - 22}
                            textAnchor="middle"
                            fontSize="11"
                            fontWeight={activeView === "monthly" ? 500 : 400}
                            fill="currentColor"
                            opacity="0.85"
                          >
                            {monthLabel}
                          </text>
                          {showYear && (
                            <text
                              x={margin.left + slotWidth * (index + 0.5)}
                              y={chartHeight - 13}
                              textAnchor="middle"
                              fontSize="10"
                              fontWeight="700"
                              fill="currentColor"
                              opacity="0.78"
                            >
                              {point.start.slice(0, 4)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                </svg>
                  {popupPosition && selectedPoint && popupPosition.key === selectedPoint.key && (
                    <ChartPointPopup
                      position={popupPosition}
                      chartWidth={chartWidth}
                      chartHeight={chartHeight}
                      mobile={isMobileChart}
                      onClose={() => setPopupPosition(null)}
                    >
                      <p className="pr-7 text-sm font-bold text-foreground">{selectedPoint.label}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{periodRangeLabel}</p>
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <div className="rounded-xl bg-blue-50 p-2 dark:bg-blue-950/40">
                          <p className="text-[11px] text-blue-800 dark:text-blue-200">Ingresados</p>
                          <p className="text-xl font-bold tabular-nums text-blue-600 dark:text-blue-300">{formatNumber(selectedPoint.received)}</p>
                        </div>
                        <div className="rounded-xl bg-emerald-50 p-2 dark:bg-emerald-950/40">
                          <p className="text-[11px] text-emerald-800 dark:text-emerald-200">Resueltos</p>
                          <p className="text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-300">{formatNumber(selectedPoint.resolved)}</p>
                        </div>
                      </div>
                      <div className="mt-2 space-y-1 text-xs">
                        <p className="flex items-center justify-between gap-2">
                          <span className="text-muted-foreground">Tendencia (3 períodos)</span>
                          <strong className="tabular-nums text-teal-700 dark:text-teal-300">{selectedMovingAverage.toLocaleString("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</strong>
                        </p>
                        <p className="flex items-center justify-between gap-2">
                          <span className="text-muted-foreground">Variación de ingresos</span>
                          <strong className="tabular-nums">{receivedVariation === null ? "—" : `${receivedVariation > 0 ? "+" : ""}${formatNumber(receivedVariation)}`}</strong>
                        </p>
                      </div>
                    </ChartPointPopup>
                  )}
                </div>
              )}
            </div>

            <p className="mt-1 text-xs text-muted-foreground sm:hidden">
              Consultá los meses con «Anteriores» y «Siguientes». Tocá una barra o punto para ver el detalle, sin desplazamiento horizontal.
            </p>

          </>
        )}

        {warningParts.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
            <p className="font-semibold">
              Hay fechas que no se pueden representar en la evolución.
            </p>
            <p className="mt-1">
              Se excluyeron {warningParts.join("; ")}. Los registros originales no se modificaron y siguen formando parte de los demás indicadores.
            </p>
          </div>
        )}

        <p className="text-xs leading-relaxed text-muted-foreground">
          Barras azules: reclamos ingresados. Barras verdes: reclamos resueltos con fecha válida.
        </p>
      </CardContent>
    </Card>
  );
}


const SERVICE_TREND_COLORS = [
  "#2563EB",
  "#059669",
  "#F97316",
  "#8B5CF6",
  "#DB2777",
  "#0891B2",
  "#CA8A04",
  "#4F46E5",
  "#EA580C",
  "#0D9488",
  "#A855F7",
  "#DC2626",
  "#64748B",
  "#65A30D",
  "#C026D3",
];

type ServiceTrendChartPeriod = {
  key: string;
  label: string;
  start: string;
  end: string;
  values: Record<string, number>;
};

const addUtcDayToKey = (dateKey: string) => {
  const [year, month, day] = dateKey.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return [
    next.getUTCFullYear(),
    String(next.getUTCMonth() + 1).padStart(2, "0"),
    String(next.getUTCDate()).padStart(2, "0"),
  ].join("-");
};

function ServiceComplaintTrendChart({
  data,
}: {
  data: ServiceComplaintTrendPoint[];
}) {
  const [view, setView] = useState<TrendPeriodView>("auto");
  const isMobileChart = useCompactChartLayout();
  const [mobilePageOffset, setMobilePageOffset] = useState(0);
  const [showAllServiceLegend, setShowAllServiceLegend] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [popupPosition, setPopupPosition] = useState<ChartPopupPosition | null>(null);
  const [selectedService, setSelectedService] = useState<string | null>(null);
  const [visibleServices, setVisibleServices] = useState<string[]>([]);

  useEffect(() => {
    if (!popupPosition) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPopupPosition(null);
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [popupPosition]);

  const sortedDates = useMemo(
    () => data.map((point) => point.date).filter(Boolean).sort(),
    [data],
  );

  const dateSpanDays = useMemo(() => {
    if (sortedDates.length === 0) return 0;
    const first = sortedDates[0].split("-").map(Number);
    const last = sortedDates[sortedDates.length - 1].split("-").map(Number);
    const firstUtc = Date.UTC(first[0], first[1] - 1, first[2]);
    const lastUtc = Date.UTC(last[0], last[1] - 1, last[2]);
    return Math.max(1, Math.floor((lastUtc - firstUtc) / 86400000) + 1);
  }, [sortedDates]);

  const autoView = useMemo<Exclude<TrendPeriodView, "auto">>(() => {
    if (sortedDates.length === 0) return "monthly";

    const first = sortedDates[0];
    const last = sortedDates[sortedDates.length - 1];
    const [firstYear, firstMonth, firstDay] = first.split("-").map(Number);
    const [lastYear, lastMonth, lastDay] = last.split("-").map(Number);
    const firstUtc = Date.UTC(firstYear, firstMonth - 1, firstDay);
    const lastUtc = Date.UTC(lastYear, lastMonth - 1, lastDay);
    const daySpan = Math.max(
      1,
      Math.floor((lastUtc - firstUtc) / 86400000) + 1,
    );
    const monthSpan =
      (lastYear - firstYear) * 12 + lastMonth - firstMonth + 1;

    if (daySpan <= 75) return "daily";
    if (monthSpan <= 48) return "monthly";
    if (monthSpan <= 120) return "quarterly";
    return "yearly";
  }, [sortedDates]);

  const activeView = view === "auto" ? autoView : view;

  const serviceTotals = useMemo(() => {
    const totals = new Map<string, number>();
    data.forEach((point) => {
      totals.set(point.service, (totals.get(point.service) ?? 0) + point.count);
    });

    return Array.from(totals.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "es"));
  }, [data]);

  const serviceNames = useMemo(
    () => serviceTotals.map((item) => item.name),
    [serviceTotals],
  );

  useEffect(() => {
    setVisibleServices((current) => {
      if (current.length === 0) return serviceNames.slice(0, 8);
      const retained = current.filter((name) => serviceNames.includes(name));
      return retained.length > 0 ? retained : serviceNames.slice(0, 8);
    });

    setSelectedService((current) =>
      current && serviceNames.includes(current)
        ? current
        : serviceNames[0] ?? null,
    );
  }, [serviceNames]);

  const chartData = useMemo<ServiceTrendChartPeriod[]>(() => {
    if (data.length === 0 || sortedDates.length === 0) return [];

    const periods = new Map<string, ServiceTrendChartPeriod>();

    const ensurePeriod = (date: string) => {
      const [year, month, day] = date.split("-").map(Number);
      let key = date;
      let start = date;
      let end = date;

      if (activeView === "monthly") {
        key = `${year}-${String(month).padStart(2, "0")}`;
        start = `${key}-01`;
        const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
        end = `${key}-${String(lastDay).padStart(2, "0")}`;
      } else if (activeView === "quarterly") {
        const quarter = Math.floor((month - 1) / 3) + 1;
        const firstMonth = (quarter - 1) * 3 + 1;
        const lastMonth = firstMonth + 2;
        key = `${year}-T${quarter}`;
        start = `${year}-${String(firstMonth).padStart(2, "0")}-01`;
        const lastDay = new Date(Date.UTC(year, lastMonth, 0)).getUTCDate();
        end = `${year}-${String(lastMonth).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
      } else if (activeView === "yearly") {
        key = String(year);
        start = `${year}-01-01`;
        end = `${year}-12-31`;
      }

      let period = periods.get(key);
      if (!period) {
        period = {
          key,
          label: formatTrendPeriodLabel(start, activeView),
          start,
          end,
          values: Object.fromEntries(serviceNames.map((name) => [name, 0])),
        };
        periods.set(key, period);
      }

      return period;
    };

    data.forEach((point) => {
      const period = ensurePeriod(point.date);
      period.values[point.service] =
        (period.values[point.service] ?? 0) + point.count;
    });

    // Completa los períodos sin ingresos con cero para que las curvas no salten
    // directamente de un mes con actividad al siguiente mes con actividad.
    let cursor = sortedDates[0];
    const lastDate = sortedDates[sortedDates.length - 1];

    while (cursor <= lastDate) {
      ensurePeriod(cursor);
      cursor = addUtcDayToKey(cursor);
    }

    return Array.from(periods.values()).sort((a, b) =>
      a.start.localeCompare(b.start),
    );
  }, [data, sortedDates, activeView, serviceNames]);

  const mobilePageSize = activeView === "daily" ? 7 : activeView === "quarterly" ? 4 : 6;
  const mobileMaxOffset = Math.max(0, Math.ceil(chartData.length / mobilePageSize) - 1);
  const safeMobileOffset = Math.min(mobilePageOffset, mobileMaxOffset);
  const visibleStartIndex = isMobileChart
    ? Math.max(0, chartData.length - (safeMobileOffset + 1) * mobilePageSize)
    : 0;
  const visibleEndIndex = isMobileChart
    ? Math.max(0, chartData.length - safeMobileOffset * mobilePageSize)
    : chartData.length;
  const visibleChartData = chartData.slice(visibleStartIndex, visibleEndIndex);
  const mobileRangeLabel = visibleChartData.length > 0
    ? `${visibleChartData[0].label} – ${visibleChartData[visibleChartData.length - 1].label}`
    : "Sin períodos";

  useEffect(() => {
    setMobilePageOffset(0);
    setPopupPosition(null);
  }, [chartData]);

  useEffect(() => {
    if (chartData.length === 0) {
      setSelectedKey(null);
      return;
    }

    setSelectedKey((current) => {
      if (current && chartData.some((point) => point.key === current)) {
        return current;
      }

      const latestWithActivity = [...chartData]
        .reverse()
        .find((point) =>
          Object.values(point.values).some((value) => value > 0),
        );

      return (latestWithActivity ?? chartData[chartData.length - 1]).key;
    });
  }, [chartData]);

  const defaultSelectedPoint = [...chartData]
    .reverse()
    .find((point) => Object.values(point.values).some((value) => value > 0));

  const selectedPoint =
    chartData.find((point) => point.key === selectedKey) ??
    defaultSelectedPoint ??
    chartData[chartData.length - 1] ??
    null;

  const activeServices =
    visibleServices.length > 0 ? visibleServices : serviceNames.slice(0, 8);

  const formatNumber = (value: number) =>
    value.toLocaleString("es-AR", { maximumFractionDigits: 0 });

  const totalComplaints = chartData.reduce(
    (total, period) =>
      total +
      serviceNames.reduce(
        (sum, service) => sum + (period.values[service] ?? 0),
        0,
      ),
    0,
  );

  const maxValue = Math.max(
    0,
    ...visibleChartData.flatMap((period) =>
      activeServices.map((service) => period.values[service] ?? 0),
    ),
  );
  const axisMax = Math.max(4, Math.ceil(maxValue / 4) * 4);

  const chartWidth = isMobileChart
    ? 320
    : activeView === "monthly"
      ? Math.max(1200, chartData.length * 58 + 100)
      : 1200;
  const chartHeight = isMobileChart ? 282 : 390;
  const margin = isMobileChart
    ? { top: 26, right: 7, bottom: 47, left: 44 }
    : { top: 28, right: 30, bottom: 58, left: 68 };
  const plotWidth = chartWidth - margin.left - margin.right;
  const plotHeight = chartHeight - margin.top - margin.bottom;
  const slotWidth = plotWidth / Math.max(visibleChartData.length, 1);
  const y = (value: number) =>
    margin.top + plotHeight - (value / axisMax) * plotHeight;

  const selectServicePoint = (
    key: string,
    service: string,
    fallbackX: number,
    fallbackY: number,
    event?: ReactMouseEvent<SVGGElement>,
  ) => {
    const pressed = event ? getChartPressPosition(event, chartWidth, chartHeight) : null;
    setSelectedKey(key);
    setSelectedService(service);
    setPopupPosition({
      key,
      x: pressed?.x ?? fallbackX,
      y: pressed?.y ?? fallbackY,
      side: event && event.clientX > window.innerWidth * 0.62 ? "left" : "right",
    });
  };

  const labelStep = activeView === "monthly" ? 1 : Math.max(1, Math.ceil(visibleChartData.length / 10));

  const selectedServiceValue =
    selectedPoint && selectedService
      ? selectedPoint.values[selectedService] ?? 0
      : 0;

  const selectedPeriodTotal = selectedPoint
    ? serviceNames.reduce(
        (sum, service) => sum + (selectedPoint.values[service] ?? 0),
        0,
      )
    : 0;

  const selectedServiceDetails = selectedPoint
    ? serviceNames
        .map((name) => ({
          name,
          count: selectedPoint.values[name] ?? 0,
          color: SERVICE_TREND_COLORS[
            serviceNames.indexOf(name) % SERVICE_TREND_COLORS.length
          ],
        }))
        .filter((item) => item.count > 0)
        .sort((a, b) => b.count - a.count)
    : [];

  const periodOptions: { value: TrendPeriodView; label: string }[] = [
    { value: "auto", label: "Automático" },
    { value: "daily", label: "Día" },
    { value: "monthly", label: "Mes" },
    { value: "quarterly", label: "Trimestre" },
    { value: "yearly", label: "Año" },
  ];

  const periodUnitLabel =
    activeView === "daily"
      ? "diarios"
      : activeView === "monthly"
        ? "mensuales"
        : activeView === "quarterly"
          ? "trimestrales"
          : "anuales";

  const toggleService = (service: string) => {
    setVisibleServices((current) => {
      const base = current.length > 0 ? current : serviceNames.slice(0, 8);

      if (base.includes(service)) {
        return base.length > 1
          ? base.filter((name) => name !== service)
          : base;
      }

      return [...base, service];
    });
  };

  return (
    <Card className="min-w-0 overflow-hidden rounded-2xl border-border bg-card text-card-foreground shadow-sm">
      <CardHeader className="gap-4 pb-3">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
          <div>
            <CardTitle className="text-base font-bold text-foreground">
              Evolución de ingresos por servicio
            </CardTitle>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Cada curva representa los reclamos ingresados por servicio según su fecha de alta. Tocá un punto para consultar allí mismo los ingresos exactos del servicio.
            </p>
          </div>

          <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-muted/40 p-1">
            {periodOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => { setView(option.value); setPopupPosition(null); }}
                disabled={option.value === "daily" && dateSpanDays > 366}
                aria-pressed={view === option.value}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-35 ${
                  view === option.value
                    ? "bg-[#00A27F] text-white shadow-sm"
                    : "text-muted-foreground hover:bg-background hover:text-foreground"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-border bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground">
            {formatNumber(totalComplaints)} ingresos en el período filtrado
          </span>
          <span className="ml-auto text-xs text-muted-foreground">
            {chartData.length} períodos · {periodUnitLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(isMobileChart && !showAllServiceLegend ? serviceTotals.slice(0, 6) : serviceTotals).map((service) => {
            const index = serviceNames.indexOf(service.name);
            const color = SERVICE_TREND_COLORS[index % SERVICE_TREND_COLORS.length];
            const active = activeServices.includes(service.name);

            return (
              <button
                key={service.name}
                type="button"
                onClick={() => toggleService(service.name)}
                aria-pressed={active}
                title={`${active ? "Ocultar" : "Mostrar"} ${service.name} · ${formatNumber(service.count)} reclamos`}
                className={`inline-flex max-w-full items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "border-border bg-background text-foreground shadow-sm"
                    : "border-border bg-muted/30 text-muted-foreground opacity-55"
                }`}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: color }}
                />
                <span className="max-w-[190px] truncate">{service.name}</span>
                <span className="font-bold tabular-nums">{formatNumber(service.count)}</span>
              </button>
            );
          })}

          {isMobileChart && serviceTotals.length > 6 && (
            <button
              type="button"
              onClick={() => setShowAllServiceLegend((value) => !value)}
              className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-foreground sm:hidden"
            >
              {showAllServiceLegend ? "Ver menos servicios" : "Ver más servicios"}
            </button>
          )}

          {serviceNames.length > 8 && (
            <button
              type="button"
              onClick={() =>
                setVisibleServices(
                  activeServices.length === serviceNames.length
                    ? serviceNames.slice(0, 8)
                    : serviceNames,
                )
              }
              className="rounded-full border border-[#00A27F]/30 bg-[#00A27F]/5 px-3 py-1.5 text-xs font-semibold text-[#008568] transition hover:bg-[#00A27F]/10 dark:text-emerald-300"
            >
              {activeServices.length === serviceNames.length
                ? "Mostrar principales"
                : "Mostrar todos"}
            </button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {chartData.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            No hay ingresos con fechas válidas para los filtros seleccionados.
          </p>
        ) : activeServices.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Activá al menos un servicio en la leyenda para mostrar su curva.
          </p>
        ) : (
          <>
            {isMobileChart && (
              <ChartMobilePager
                label={mobileRangeLabel}
                canGoBack={safeMobileOffset < mobileMaxOffset}
                canGoForward={safeMobileOffset > 0}
                onBack={() => { setMobilePageOffset((page) => Math.min(mobileMaxOffset, page + 1)); setPopupPosition(null); }}
                onForward={() => { setMobilePageOffset((page) => Math.max(0, page - 1)); setPopupPosition(null); }}
              />
            )}
            <div className="w-full min-w-0 overflow-visible pb-2 sm:overflow-x-auto">
              <div className="relative w-full" style={isMobileChart ? undefined : { minWidth: `${chartWidth}px` }}>
                <svg
                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                role="group"
                aria-label="Gráfico interactivo de curvas de ingresos por servicio. Hacé clic en un punto para ver la cantidad exacta del período."
                className="block h-auto w-full"
              >
                {Array.from({ length: 5 }, (_, index) => {
                  const ratio = index / 4;
                  const value = Math.round(axisMax * (1 - ratio));
                  const yPosition = margin.top + ratio * plotHeight;

                  return (
                    <g key={`service-grid-${index}`}>
                      <line
                        x1={margin.left}
                        y1={yPosition}
                        x2={chartWidth - margin.right}
                        y2={yPosition}
                        stroke="currentColor"
                        strokeOpacity="0.13"
                        strokeDasharray="4 5"
                      />
                      <text
                        x={margin.left - 12}
                        y={yPosition + 4}
                        textAnchor="end"
                        fontSize="11"
                        fill="currentColor"
                        opacity="0.7"
                      >
                        {formatNumber(value)}
                      </text>
                    </g>
                  );
                })}

                <text
                  x={margin.left}
                  y={15}
                  fontSize="11"
                  fill="currentColor"
                  opacity="0.7"
                >
                  Reclamos ingresados
                </text>

                {selectedPoint && visibleChartData.some((point) => point.key === selectedPoint.key) && (
                  <rect
                    x={
                      margin.left +
                      slotWidth * visibleChartData.findIndex(
                        (point) => point.key === selectedPoint.key,
                      ) +
                      1
                    }
                    y={margin.top}
                    width={Math.max(0, slotWidth - 2)}
                    height={plotHeight}
                    rx="5"
                    fill="#00A27F"
                    fillOpacity="0.07"
                    pointerEvents="none"
                  />
                )}

                {activeServices.map((service) => {
                  const serviceIndex = serviceNames.indexOf(service);
                  const color =
                    SERVICE_TREND_COLORS[
                      serviceIndex % SERVICE_TREND_COLORS.length
                    ];
                  const points = visibleChartData.map((period, index) => ({
                    key: period.key,
                    label: period.label,
                    value: period.values[service] ?? 0,
                    x: margin.left + slotWidth * (index + 0.5),
                    y: y(period.values[service] ?? 0),
                  }));
                  const path = buildSmoothPath(points);

                  return (
                    <g key={`service-series-${service}`}>
                      <path
                        d={path}
                        fill="none"
                        stroke={color}
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity="0.95"
                        pointerEvents="none"
                      />
                      {points.map((point) => {
                        const isSelected =
                          point.key === selectedPoint?.key &&
                          service === selectedService;

                        return (
                          <g
                            key={`${service}-${point.key}`}
                            role="button"
                            tabIndex={0}
                            aria-label={`${service}, ${point.label}: ${formatNumber(point.value)} reclamos ingresados. Seleccionar punto.`}
                            onClick={(event) => selectServicePoint(point.key, service, point.x, point.y, event)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                selectServicePoint(point.key, service, point.x, point.y);
                              }
                            }}
                            className="cursor-pointer outline-none"
                          >
                            <title>{`${service} · ${point.label}: ${formatNumber(point.value)} reclamos`}</title>
                            <circle
                              cx={point.x}
                              cy={point.y}
                              r={isSelected ? 6 : 3.5}
                              fill={color}
                              stroke="#FFFFFF"
                              strokeWidth={isSelected ? 2.5 : 1.5}
                            />
                            <circle cx={point.x} cy={point.y} r="12" fill="transparent" />
                          </g>
                        );
                      })}
                    </g>
                  );
                })}

                {visibleChartData.map((point, index) => {
                  if (visibleChartData.length > 14 && index % labelStep !== 0 && index !== visibleChartData.length - 1) return null;
                  const monthLabel = activeView === "monthly"
                    ? TREND_MONTH_NAMES[Number(point.start.slice(5, 7)) - 1]
                    : point.label;
                  const showYear = activeView === "monthly" &&
                    (index === 0 || point.start.slice(0, 4) !== visibleChartData[index - 1]?.start.slice(0, 4));
                  return (
                    <g key={`service-label-${point.key}`} pointerEvents="none">
                      <text
                        x={margin.left + slotWidth * (index + 0.5)}
                        y={activeView === "monthly" ? chartHeight - 32 : chartHeight - 22}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight={activeView === "monthly" ? 500 : 400}
                        fill="currentColor"
                        opacity="0.85"
                      >
                        {monthLabel}
                      </text>
                      {showYear && (
                        <text
                          x={margin.left + slotWidth * (index + 0.5)}
                          y={chartHeight - 13}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="700"
                          fill="currentColor"
                          opacity="0.78"
                        >
                          {point.start.slice(0, 4)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
                {popupPosition && selectedPoint && popupPosition.key === selectedPoint.key && (
                  <ChartPointPopup
                    position={popupPosition}
                    chartWidth={chartWidth}
                    chartHeight={chartHeight}
                    mobile={isMobileChart}
                    onClose={() => setPopupPosition(null)}
                  >
                    <p className="pr-7 text-sm font-bold text-foreground">{selectedPoint.label}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {selectedPoint.start === selectedPoint.end
                        ? selectedPoint.start.split("-").reverse().join("/")
                        : `${selectedPoint.start.split("-").reverse().join("/")} al ${selectedPoint.end.split("-").reverse().join("/")}`}
                    </p>
                    {selectedService && (
                      <div className="mt-3 rounded-xl bg-[#00A27F]/10 p-2.5">
                        <p className="flex items-center gap-2 text-xs font-semibold text-foreground">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: SERVICE_TREND_COLORS[serviceNames.indexOf(selectedService) % SERVICE_TREND_COLORS.length] }}
                          />
                          <span className="min-w-0 break-words">{selectedService}</span>
                        </p>
                        <p className="mt-1 text-2xl font-bold tabular-nums text-[#008568] dark:text-emerald-300">
                          {formatNumber(selectedServiceValue)} <span className="text-xs font-normal text-muted-foreground">ingresos</span>
                        </p>
                      </div>
                    )}
                    <p className="mt-2 flex items-center justify-between gap-2 text-xs">
                      <span className="text-muted-foreground">Total del período</span>
                      <strong className="tabular-nums">{formatNumber(selectedPeriodTotal)}</strong>
                    </p>
                    {selectedServiceDetails.length > 0 && (
                      <div className="mt-2 max-h-24 space-y-1 overflow-y-auto border-t border-border pt-2">
                        {selectedServiceDetails.map((item) => (
                          <button
                            key={item.name}
                            type="button"
                            onClick={() => {
                              setSelectedService(item.name);
                              if (!activeServices.includes(item.name)) {
                                setVisibleServices((current) => [...current, item.name]);
                              }
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-md px-1 py-1 text-left text-[11px] transition hover:bg-muted"
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                              <span className="truncate">{item.name}</span>
                            </span>
                            <strong className="shrink-0 tabular-nums">{formatNumber(item.count)}</strong>
                          </button>
                        ))}
                      </div>
                    )}
                  </ChartPointPopup>
                )}
              </div>
            </div>

            <p className="mt-1 text-xs text-muted-foreground sm:hidden">
              Consultá cada grupo de meses con «Anteriores» y «Siguientes», y tocá un punto para ver los ingresos por servicio.
            </p>

          </>
        )}

        <p className="text-xs leading-relaxed text-muted-foreground">
          Cada línea corresponde a un servicio y cuenta reclamos por su fecha de alta. Los meses o períodos sin ingresos se representan con cero. Se respetan los filtros seleccionados y los permisos del usuario.
        </p>
      </CardContent>
    </Card>
  );
}

export default function StatsPage() {
  const router = useRouter();
  const { profile } = useUser();

  const [stats, setStats] = useState<StatsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [services, setServices] = useState<Service[]>([]);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [status, setStatus] = useState("all");
  const [direction, setDirection] = useState("all");
  const [serviceId, setServiceId] = useState("all");
  const [zone, setZone] = useState("all");

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailGroup, setDetailGroup] = useState<DetailGroup | null>(null);
  const [detailValue, setDetailValue] = useState("");
  const [detailItems, setDetailItems] = useState<DetailComplaintItem[]>([]);
  const [detailTotal, setDetailTotal] = useState(0);
  const [detailPage, setDetailPage] = useState(1);
  const [pendingRestoreDetail, setPendingRestoreDetail] = useState<{
    group: DetailGroup;
    value: string;
    page: number;
    scrollY: number;
  } | null>(null);

  const isArboladoAccount = useMemo(() => {
    const role = normalizeText(profile?.role || currentUser?.role);
    const defaultModule = normalizeText(currentUser?.default_module);
    const module = normalizeText(currentUser?.module);

    return (
      role.includes("arbolado") ||
      defaultModule.includes("arbolado") ||
      module.includes("arbolado")
    );
  }, [profile, currentUser]);

  const effectiveDirection = isArboladoAccount
    ? "Arbolado y Parques Urbanos"
    : direction;

  const isZyvAccount = useMemo(() => {
    const role = normalizeText(profile?.role || currentUser?.role);
    const defaultModule = normalizeText(currentUser?.default_module);
    const module = normalizeText(currentUser?.module);

    return (
      role.includes("reclamoszyv") ||
      role.includes("zyv") ||
      role.includes("zoonosis") ||
      role.includes("vectores") ||
      defaultModule.includes("zyv") ||
      defaultModule.includes("zoonosis") ||
      defaultModule.includes("vectores") ||
      module.includes("zyv") ||
      module.includes("zoonosis") ||
      module.includes("vectores")
    );
  }, [profile, currentUser]);

  const isServiciosPublicosAccount = useMemo(() => {
    const email = normalizeText(profile?.email || currentUser?.email);

    return SERVICIOS_PUBLICOS_EMAILS
      .map(normalizeText)
      .includes(email);
  }, [profile?.email, currentUser?.email]);

  const isGirsuAccount = useMemo(() => {
    const email = normalizeText(profile?.email || currentUser?.email);

    return email === normalizeText(GIRSU_EMAIL);
  }, [profile?.email, currentUser?.email]);

  const arboladoService = useMemo(() => {
    return services.find((service) =>
      normalizeText(service.name).includes("arbol"),
    );
  }, [services]);

  const zyvServices = useMemo(() => {
    return services.filter((service) => {
      const name = normalizeText(service.name);
      return name.includes("zoonosis") || name.includes("vectores");
    });
  }, [services]);

  const serviciosPublicosServices = useMemo(() => {
    return services.filter((service) => {
      const name = normalizeText(service.name);

      return (
        name.includes("barrido") ||
        name.includes("riego") ||
        name.includes("motonivelacion") ||
        name.includes("canales y desagues") ||
        name.includes("jornadas integrales")
      );
    });
  }, [services]);

  const girsuServices = useMemo(() => {
    return services.filter((service) => {
      const name = normalizeText(service.name);

      return (
        name.includes("rec. domiciliaria") ||
        name.includes("rec domiciliaria") ||
        name.includes("rec. especial") ||
        name.includes("rec especial") ||
        name.includes("inspeccion") ||
        name.includes("rec. contenedores") ||
        name.includes("rec contenedores") ||
        name.includes("rec. escuelas y jardines") ||
        name.includes("rec escuelas y jardines")
      );
    });
  }, [services]);

  const visibleServices = useMemo(() => {
    if (isArboladoAccount) {
      return arboladoService ? [arboladoService] : [];
    }

    if (isServiciosPublicosAccount) {
      return serviciosPublicosServices;
    }

    if (isZyvAccount) {
      return zyvServices;
    }

    if (isGirsuAccount) {
      return girsuServices;
    }

    if (direction !== "all") {
      return services.filter(
        (service) => getServiceDirectionName(service.name) === direction,
      );
    }

    return services;
  }, [
    direction,
    isArboladoAccount,
    isServiciosPublicosAccount,
    isZyvAccount,
    isGirsuAccount,
    arboladoService,
    serviciosPublicosServices,
    zyvServices,
    girsuServices,
    services,
  ]);

  useEffect(() => {
    if (serviceId === "all") return;

    const selectedStillVisible = visibleServices.some(
      (service) => String(service.id) === serviceId,
    );

    if (!selectedStillVisible) {
      setServiceId("all");
    }
  }, [serviceId, visibleServices]);

  const effectiveServiceId = useMemo(() => {
    if (isArboladoAccount && arboladoService) {
      return String(arboladoService.id);
    }

    return serviceId;
  }, [isArboladoAccount, arboladoService, serviceId]);

  const selectedServiceName = useMemo(() => {
    if (isArboladoAccount) return "Arbolado";

    if (isServiciosPublicosAccount && serviceId === "all") {
      return "Servicios Públicos";
    }

    if (isZyvAccount && serviceId === "all") {
      return "Zoonosis y Vectores";
    }

    if (isGirsuAccount && serviceId === "all") {
      return "GIRSU";
    }

    if (effectiveServiceId === "all") return "Todos";

    return (
      services.find((service) => String(service.id) === effectiveServiceId)
        ?.name ?? "Todos"
    );
  }, [
    effectiveServiceId,
    services,
    isArboladoAccount,
    isServiciosPublicosAccount,
    isZyvAccount,
    isGirsuAccount,
    serviceId,
  ]);

  const filterLabel = getFilterLabel({
    dateFrom,
    dateTo,
    status,
    serviceName: selectedServiceName,
    zone,
    direction: effectiveDirection,
    isArbolado: isArboladoAccount,
  });

  const mainStat = stats?.byStreet?.[0];
  const mostDelayedComplaint = stats?.oldestInProgress?.[0];

  /*
   * Los contadores principales se derivan de byStatus porque esa colección
   * ya viene con todos los filtros aplicados (dirección, servicio, zona,
   * fechas, etc.). Así evitamos inconsistencias si openCount/resolvedCount
   * del backend llegan calculados antes de alguno de esos filtros.
   */
  const filteredResolvedCount = useMemo(() => {
    if (!stats) return 0;

    const resolvedItem = stats.byStatus?.find(
      (item) => normalizeText(item.name) === "resuelto",
    );

    /*
     * Si byStatus existe pero no trae "Resuelto", dentro del filtro
     * actual significa que hay 0 reclamos resueltos.
     * No debemos volver a stats.resolvedCount porque ese valor puede
     * corresponder al total global sin el filtro de Dirección.
     */
    if (Array.isArray(stats.byStatus)) {
      return resolvedItem?.count ?? 0;
    }

    return stats.resolvedCount ?? 0;
  }, [stats]);

  const filteredOpenCount = useMemo(() => {
    if (!stats) return 0;

    const openItem = stats.byStatus?.find(
      (item) => normalizeText(item.name) === "en proceso",
    );

    /*
     * Si byStatus existe pero no contiene "En proceso", el valor correcto
     * para el filtro actual es 0. Antes caíamos a stats.openCount y por eso
     * Arbolado mostraba 43 aunque sus 423 reclamos estaban resueltos.
     */
    if (Array.isArray(stats.byStatus)) {
      return openItem?.count ?? 0;
    }

    return stats.openCount ?? 0;
  }, [stats]);

  const filteredResolvedPercentage = useMemo(() => {
    if (!stats || stats.total <= 0) return 0;

    return Math.round((filteredResolvedCount / stats.total) * 1000) / 10;
  }, [stats, filteredResolvedCount]);

  const detailPageCount = Math.max(
    Math.ceil(detailItems.length / DETAIL_PAGE_SIZE),
    1,
  );

  const currentDetailPage = Math.min(detailPage, detailPageCount);

  const paginatedDetailItems = useMemo(() => {
    const start = (currentDetailPage - 1) * DETAIL_PAGE_SIZE;
    return detailItems.slice(start, start + DETAIL_PAGE_SIZE);
  }, [detailItems, currentDetailPage]);

  const detailShowingFrom =
    detailItems.length === 0 ? 0 : (currentDetailPage - 1) * DETAIL_PAGE_SIZE + 1;

  const detailShowingTo = Math.min(
    currentDetailPage * DETAIL_PAGE_SIZE,
    detailItems.length,
  );

  const buildStatsParams = ({
    detailGroupParam,
    detailValueParam,
  }: {
    detailGroupParam?: DetailGroup;
    detailValueParam?: string;
  } = {}) => {
    const params = new URLSearchParams();

    params.append("group_by", "street");

    if (dateFrom) params.append("date_from", dateFrom);
    if (dateTo) params.append("date_to", dateTo);
    if (status !== "all") params.append("status", status);

    if (isServiciosPublicosAccount && serviceId === "all") {
      params.append(
        "service_ids",
        serviciosPublicosServices.map((service) => service.id).join(","),
      );
    } else if (isZyvAccount && serviceId === "all") {
      params.append(
        "service_ids",
        zyvServices.map((service) => service.id).join(","),
      );
    } else if (isGirsuAccount && serviceId === "all") {
      params.append(
        "service_ids",
        girsuServices.map((service) => service.id).join(","),
      );
    } else if (!isArboladoAccount && effectiveServiceId !== "all") {
      // La API ya restringe Arbolado por rol (variante O servicio).
      // Enviar service_id excluiría reclamos Arbolado con service_id=null.
      params.append("service_id", effectiveServiceId);
    }

    if (!isArboladoAccount && zone !== "all") params.append("zone", zone);
    if (effectiveDirection !== "all") params.append("direction", effectiveDirection);

    if (
      detailGroupParam &&
      detailValueParam &&
      detailGroupParam !== "delay"
    ) {
      params.append("detail_group", detailGroupParam);
      params.append("detail_value", detailValueParam);
    }

    return params;
  };

  const fetchCurrentUser = async () => {
    try {
      const response = await fetch("/api/auth/me", {
        cache: "no-store",
      });

      if (response.ok) {
        const data = await response.json();
        const user = data.user ?? data.data ?? data;

        if (user) {
          setCurrentUser(user);
          return;
        }
      }
    } catch (error) {
      console.error("No se pudo obtener el usuario desde /api/auth/me:", error);
    }

    try {
      const possibleKeys = ["user", "currentUser", "authUser", "sessionUser"];

      for (const key of possibleKeys) {
        const rawValue = localStorage.getItem(key);

        if (!rawValue) continue;

        const parsedValue = JSON.parse(rawValue);
        const user = parsedValue.user ?? parsedValue.data ?? parsedValue;

        if (user) {
          setCurrentUser(user);
          return;
        }
      }
    } catch (error) {
      console.error("No se pudo leer el usuario desde localStorage:", error);
    }
  };

  const fetchServices = async () => {
    try {
      const response = await fetch("/api/services", {
        cache: "no-store",
      });

      const data = await response.json();

      if (!response.ok) return;

      if (data.data) {
        setServices(data.data.filter((service: Service) => service.active));
      }
    } catch (error) {
      console.error("Error fetching services:", error);
    }
  };

  const fetchStats = async () => {
    setLoading(true);

    try {
      const params = buildStatsParams();

      const response = await fetch(`/api/complaints/stats?${params}`, {
        cache: "no-store",
      });

      const data = await response.json();

      if (!response.ok) {
        toast.error(data.error || "Error al cargar estadísticas");
        return;
      }

      setStats(data.data);
    } catch (error) {
      console.error("Error fetching stats:", error);
      toast.error("Error al cargar estadísticas");
    } finally {
      setLoading(false);
    }
  };

  const openDetailModal = async (
    group: DetailGroup,
    item: StatItem,
    pageToOpen = 1,
  ) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailGroup(group);
    setDetailValue(item.name);
    setDetailItems([]);
    setDetailTotal(0);
    setDetailPage(pageToOpen);

    try {
      const params = buildStatsParams({
        detailGroupParam: group,
        detailValueParam: item.name,
      });

      const response = await fetch(`/api/complaints/stats?${params}`, {
        cache: "no-store",
      });

      const data = await response.json();

      if (!response.ok) {
        toast.error(data.error || "Error al cargar detalle");
        return;
      }

      const items = data.data?.detail?.items ?? [];
      setDetailItems(items);
      setDetailTotal(data.data?.detail?.total ?? items.length);
      setDetailPage(pageToOpen);
    } catch (error) {
      console.error("Error fetching stat detail:", error);
      toast.error("Error al cargar detalle de estadística");
    } finally {
      setDetailLoading(false);
    }
  };

  const openDelayDetailModal = (pageToOpen = 1) => {
    const items = stats?.oldestInProgress ?? [];

    setDetailOpen(true);
    setDetailLoading(false);
    setDetailGroup("delay");
    setDetailValue("Reclamos en proceso con mayor demora");
    setDetailItems(items);
    setDetailTotal(items.length);
    setDetailPage(pageToOpen);
  };

  const closeDetailModal = () => {
    setDetailOpen(false);
    setDetailLoading(false);
    setDetailGroup(null);
    setDetailValue("");
    setDetailItems([]);
    setDetailTotal(0);
    setDetailPage(1);
  };

  const saveReturnStateAndOpenComplaint = (complaintId: number) => {
    try {
      sessionStorage.setItem(
        STATS_RETURN_STATE_KEY,
        JSON.stringify({
          dateFrom,
          dateTo,
          status,
          direction,
          serviceId,
          zone,
          detailGroup,
          detailValue,
          detailPage: currentDetailPage,
          scrollY: window.scrollY,
        }),
      );
    } catch (error) {
      console.error("No se pudo guardar el estado de estadísticas:", error);
    }

    router.push(`/dashboard/complaints/${complaintId}/view`);
  };

  const exportDetailPdf = () => {
    if (!detailGroup || !detailValue || detailItems.length === 0) {
      toast.error("No hay detalle para exportar");
      return;
    }

    try {
      const doc = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
      });

      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();

      const marginX = 12;
      const contentWidth = pageWidth - marginX * 2;
      const footerY = pageHeight - 8;
      const tableStartY = 76;
      const rowHeight = 8;
      const bottomLimit = pageHeight - 18;

      const exportedAt = new Date().toLocaleString("es-AR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });

      const totalText = `${detailTotal || detailItems.length} reclamos`;
      const title = `Detalle por ${getDetailGroupLabel(detailGroup, isArboladoAccount)}: ${detailValue}`;

      const getStatusPdfColors = (itemStatus: string) => {
        if (itemStatus === "Resuelto") {
          return {
            bg: [220, 252, 231] as [number, number, number],
            text: [22, 101, 52] as [number, number, number],
            border: [187, 247, 208] as [number, number, number],
          };
        }

        if (itemStatus === "En proceso") {
          return {
            bg: [254, 249, 195] as [number, number, number],
            text: [133, 77, 14] as [number, number, number],
            border: [253, 224, 71] as [number, number, number],
          };
        }

        if (itemStatus === "No resuelto") {
          return {
            bg: [254, 226, 226] as [number, number, number],
            text: [153, 27, 27] as [number, number, number],
            border: [252, 165, 165] as [number, number, number],
          };
        }

        return {
          bg: [243, 244, 246] as [number, number, number],
          text: [55, 65, 81] as [number, number, number],
          border: [229, 231, 235] as [number, number, number],
        };
      };

      const drawTopHeader = () => {
        doc.setFillColor(0, 162, 127);
        doc.roundedRect(marginX, 10, contentWidth, 19, 3, 3, "F");

        doc.setFontSize(14);
        doc.setTextColor(255, 255, 255);
        doc.text("Sistema Integral SAySSPP", marginX + 5, 18);

        doc.setFontSize(8);
        doc.setTextColor(219, 255, 246);
        doc.text("Gestión de Reclamos · Estadísticas", marginX + 5, 24);

        doc.setFontSize(8);
        doc.setTextColor(255, 255, 255);
        doc.text(`Exportado: ${exportedAt}`, pageWidth - marginX - 5, 18, {
          align: "right",
        });
      };

      const drawTitleAndSummary = () => {
        doc.setFontSize(15);
        doc.setTextColor(15, 23, 42);
        doc.text(title, marginX, 40);

        doc.setFontSize(8.5);
        doc.setTextColor(100, 116, 139);
        doc.text(filterLabel, marginX, 46);

        doc.setDrawColor(226, 232, 240);
        doc.line(marginX, 49, pageWidth - marginX, 49);

        const cardY = 52;
        const cardH = 13;
        const cardGap = 4;
        const cardW = (contentWidth - cardGap * 2) / 3;

        const cards = [
          { label: "Total", value: totalText },
          {
            label: "Tipo de detalle",
            value: getDetailGroupLabel(detailGroup, isArboladoAccount).toUpperCase(),
          },
          { label: "Elemento seleccionado", value: detailValue },
        ];

        cards.forEach((card, index) => {
          const x = marginX + index * (cardW + cardGap);

          doc.setFillColor(248, 250, 252);
          doc.setDrawColor(226, 232, 240);
          doc.roundedRect(x, cardY, cardW, cardH, 2.5, 2.5, "FD");

          doc.setFontSize(7);
          doc.setTextColor(100, 116, 139);
          doc.text(card.label, x + 3, cardY + 4);

          doc.setFontSize(8.5);
          doc.setTextColor(15, 23, 42);
          doc.text(
            doc.splitTextToSize(card.value, cardW - 6)[0] ?? "-",
            x + 3,
            cardY + 9.5,
          );
        });
      };

      const columns = isArboladoAccount
        ? [
            { title: "N°", x: marginX + 2, width: 16 },
            { title: "Fecha", x: marginX + 22, width: 24 },
            { title: "Dirección", x: marginX + 50, width: 65 },
            { title: "Servicio", x: marginX + 119, width: 43 },
            { title: "Descripción", x: marginX + 166, width: 72 },
            { title: "Estado", x: marginX + 244, width: 30 },
          ]
        : [
            { title: "N°", x: marginX + 2, width: 16 },
            { title: "Fecha", x: marginX + 22, width: 24 },
            { title: "Dirección", x: marginX + 50, width: 54 },
            { title: "Servicio", x: marginX + 108, width: 38 },
            { title: "Causa", x: marginX + 150, width: 58 },
            { title: "Zona", x: marginX + 212, width: 30 },
            { title: "Estado", x: marginX + 246, width: 30 },
          ];

      const drawTableHeader = (y: number) => {
        doc.setFillColor(236, 253, 245);
        doc.setDrawColor(167, 243, 208);
        doc.roundedRect(marginX, y - 5, contentWidth, 9, 2, 2, "FD");

        doc.setFontSize(7.8);
        doc.setTextColor(6, 95, 70);

        columns.forEach((column) => {
          doc.text(column.title, column.x, y);
        });
      };

      const drawFooter = () => {
        const pageCount = doc.getNumberOfPages();

        for (let i = 1; i <= pageCount; i += 1) {
          doc.setPage(i);

          doc.setDrawColor(226, 232, 240);
          doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);

          doc.setFontSize(7.5);
          doc.setTextColor(100, 116, 139);
          doc.text(
            "Municipalidad de General Pico · Sistema de Gestión de Reclamos",
            marginX,
            footerY,
          );

          doc.text(`Página ${i} de ${pageCount}`, pageWidth - marginX, footerY, {
            align: "right",
          });
        }
      };

      const drawPageBase = () => {
        drawTopHeader();
        drawTitleAndSummary();
        drawTableHeader(tableStartY);
      };

      drawPageBase();

      let y = tableStartY + 8;

      detailItems.forEach((item, index) => {
        if (y > bottomLimit) {
          doc.addPage();
          drawPageBase();
          y = tableStartY + 8;
        }

        if (index % 2 === 0) {
          doc.setFillColor(248, 250, 252);
          doc.rect(marginX, y - 5.3, contentWidth, rowHeight, "F");
        }

        doc.setDrawColor(241, 245, 249);
        doc.line(marginX, y + 2.6, pageWidth - marginX, y + 2.6);

        doc.setFontSize(7.5);
        doc.setTextColor(30, 41, 59);

        const rowValues = isArboladoAccount
          ? [
              String(item.complaint_number ?? item.id),
              formatDate(item.complaint_date),
              formatComplaintAddress(item),
              item.service || "-",
              item.cause || "-",
            ]
          : [
              String(item.complaint_number ?? item.id),
              formatDate(item.complaint_date),
              formatComplaintAddress(item),
              item.service || "-",
              item.cause || "-",
              item.zone || "-",
            ];

        rowValues.forEach((value, columnIndex) => {
          const column = columns[columnIndex];
          doc.text(
            doc.splitTextToSize(value, column.width)[0] ?? "-",
            column.x,
            y,
          );
        });

        const statusColors = getStatusPdfColors(item.status);
        const statusColumn = columns[columns.length - 1];

        doc.setFillColor(...statusColors.bg);
        doc.setDrawColor(...statusColors.border);
        doc.roundedRect(statusColumn.x - 1, y - 4.2, 27, 5.5, 2.5, 2.5, "FD");

        doc.setFontSize(7);
        doc.setTextColor(...statusColors.text);
        doc.text(
          doc.splitTextToSize(item.status || "-", 24)[0] ?? "-",
          statusColumn.x + 12.5,
          y - 0.6,
          { align: "center" },
        );

        y += rowHeight;
      });

      drawFooter();

      const safeValue = detailValue
        .replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .toLowerCase();

      doc.save(`detalle_estadistica_${safeValue || "reclamos"}.pdf`);
      toast.success("PDF del detalle exportado correctamente");
    } catch (error) {
      console.error("Error exporting detail PDF:", error);
      toast.error("Error al exportar PDF del detalle");
    }
  };

  useEffect(() => {
    try {
      const rawState = sessionStorage.getItem(STATS_RETURN_STATE_KEY);

      if (!rawState) return;

      const savedState = JSON.parse(rawState);

      setDateFrom(savedState.dateFrom || "");
      setDateTo(savedState.dateTo || "");
      setStatus(savedState.status || "all");
      setDirection(savedState.direction || "all");
      setServiceId(savedState.serviceId || "all");
      setZone(savedState.zone || "all");

      if (savedState.detailGroup && savedState.detailValue) {
        setPendingRestoreDetail({
          group: savedState.detailGroup,
          value: savedState.detailValue,
          page: Number(savedState.detailPage || 1),
          scrollY: Number(savedState.scrollY || 0),
        });
      }
    } catch (error) {
      console.error("No se pudo restaurar el estado de estadísticas:", error);
      sessionStorage.removeItem(STATS_RETURN_STATE_KEY);
    }
  }, []);

  useEffect(() => {
    fetchCurrentUser();
    fetchServices();
  }, []);

  useEffect(() => {
    if (isArboladoAccount && arboladoService) {
      setServiceId(String(arboladoService.id));
      return;
    }

    if (isServiciosPublicosAccount || isZyvAccount || isGirsuAccount) {
      setServiceId("all");
    }
  }, [
    isArboladoAccount,
    isServiciosPublicosAccount,
    isZyvAccount,
    isGirsuAccount,
    arboladoService,
  ]);

  useEffect(() => {
    if (isArboladoAccount && !arboladoService) return;
    if (isServiciosPublicosAccount && serviciosPublicosServices.length === 0) {
      setStats({
        total: 0,
        groupBy: "street",
        grouped: [],
        byStreet: [],
        byService: [],
        byCause: [],
        byStatus: [],
        byZone: [],
        byContactMethod: [],
        byDirection: [],
        resolvedCount: 0,
        openCount: 0,
        resolvedPercentage: 0,
        oldestInProgress: [],
      });
      setLoading(false);
      return;
    }
    if (isZyvAccount && zyvServices.length === 0) return;
    if (isGirsuAccount && girsuServices.length === 0) {
      setStats({
        total: 0,
        groupBy: "street",
        grouped: [],
        byStreet: [],
        byService: [],
        byCause: [],
        byStatus: [],
        byZone: [],
        byContactMethod: [],
        byDirection: [],
        resolvedCount: 0,
        openCount: 0,
        resolvedPercentage: 0,
        oldestInProgress: [],
      });
      setLoading(false);
      return;
    }

    const timeout = setTimeout(() => {
      fetchStats();
    }, 350);

    return () => clearTimeout(timeout);
  }, [
    dateFrom,
    dateTo,
    status,
    effectiveDirection,
    serviceId,
    zone,
    effectiveServiceId,
    isArboladoAccount,
    isServiciosPublicosAccount,
    isZyvAccount,
    isGirsuAccount,
    arboladoService,
    serviciosPublicosServices,
    zyvServices,
  ]);

  useEffect(() => {
    if (!pendingRestoreDetail || loading) return;

    const restorePromise =
      pendingRestoreDetail.group === "delay"
        ? Promise.resolve(openDelayDetailModal(pendingRestoreDetail.page))
        : openDetailModal(
            pendingRestoreDetail.group,
            { name: pendingRestoreDetail.value, count: 0 },
            pendingRestoreDetail.page,
          );

    void restorePromise.then(() => {
      window.scrollTo({ top: pendingRestoreDetail.scrollY, behavior: "auto" });
      sessionStorage.removeItem(STATS_RETURN_STATE_KEY);
      setPendingRestoreDetail(null);
    });
  }, [pendingRestoreDetail, loading]);

  const clearFilters = () => {
    setDateFrom("");
    setDateTo("");
    setStatus("all");
    setDirection(isArboladoAccount ? "Arbolado y Parques Urbanos" : "all");
    setZone("all");

    if (isArboladoAccount && arboladoService) {
      setServiceId(String(arboladoService.id));
      return;
    }

    setServiceId("all");
  };

  const addChartToPdf = ({
    doc,
    title,
    data,
    startY,
  }: {
    doc: jsPDF;
    title: string;
    data: StatItem[];
    startY: number;
  }) => {
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    let y = startY;
    const max = Math.max(...data.map((item) => item.count), 1);

    const left = 14;
    const right = pageWidth - 14;
    const labelWidth = 70;
    const valueWidth = 16;
    const barLeft = left + labelWidth;
    const barMaxWidth = right - barLeft - valueWidth;
    const rowHeight = 11;

    if (y + 18 > pageHeight - 16) {
      doc.addPage();
      y = 18;
    }

    doc.setFontSize(13);
    doc.setTextColor(30, 41, 59);
    doc.text(title, left, y);

    y += 10;

    data.forEach((item) => {
      if (y + rowHeight > pageHeight - 16) {
        doc.addPage();
        y = 18;

        doc.setFontSize(13);
        doc.setTextColor(30, 41, 59);
        doc.text(title, left, y);

        y += 10;
      }

      const percentage = item.count / max;
      const barWidth = Math.max(barMaxWidth * percentage, 3);
      const labelLines = doc.splitTextToSize(item.name, labelWidth - 3).slice(0, 2);

      doc.setFontSize(7.2);
      doc.setTextColor(30, 41, 59);
      doc.text(labelLines, left, y + 3.2);

      doc.setFillColor(234, 243, 240);
      doc.roundedRect(barLeft, y, barMaxWidth, 5, 2, 2, "F");

      doc.setFillColor(0, 162, 127);
      doc.roundedRect(barLeft, y, barWidth, 5, 2, 2, "F");

      doc.setFontSize(8);
      doc.setTextColor(0, 162, 127);
      doc.text(String(item.count), right, y + 4, {
        align: "right",
      });

      y += rowHeight;
    });

    return y + 8;
  };

  // Informe independiente para compartir con las direcciones municipales.
  // Usa exactamente las estadísticas y los filtros ya aplicados en pantalla.
  const exportResolutionTimesPdf = () => {
    const resolution = stats?.resolutionTimes;
    if (!stats || !resolution) {
      toast.error("No hay tiempos de resolución para exportar");
      return;
    }

    try {
      const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 15;
      const contentWidth = pageWidth - margin * 2;
      const exportDate = new Date().toLocaleString("es-AR", {
        day: "2-digit", month: "2-digit", year: "numeric",
        hour: "2-digit", minute: "2-digit",
      });
      const fmt = (value: number, digits = 1) => value.toLocaleString("es-AR", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
      const fmtInt = (value: number) => value.toLocaleString("es-AR");
      const validCount = resolution.resolvedWithValidDates;
      const resolvedCount = resolution.resolvedCount ?? filteredResolvedCount;
      const missingCount = resolution.resolvedWithoutValidDates ?? Math.max(resolvedCount - validCount, 0);
      const pendingCount = resolution.notResolvedCount ?? Math.max(stats.total - resolvedCount, 0);

      const drawPage = (sectionTitle: string, subtitle: string) => {
        doc.setFillColor(0, 151, 116);
        doc.rect(0, 0, pageWidth, 26, "F");
        doc.setTextColor(255, 255, 255);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(16);
        doc.text("TIEMPOS DE RESOLUCIÓN DE RECLAMOS", margin, 11);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        doc.text("Sistema Integral SAySSPP | Municipalidad de General Pico", margin, 18);
        doc.text(`Emitido: ${exportDate}`, pageWidth - margin, 18, { align: "right" });

        doc.setFont("helvetica", "bold");
        doc.setTextColor(22, 42, 52);
        doc.setFontSize(14);
        doc.text(sectionTitle, margin, 38);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        doc.setTextColor(86, 101, 113);
        doc.text(subtitle, margin, 45);

        const filterLines = doc.splitTextToSize(`Filtros aplicados: ${filterLabel}`, contentWidth);
        doc.setFontSize(8);
        doc.setTextColor(76, 90, 104);
        doc.text(filterLines, margin, 52);
        const contentY = 55 + filterLines.length * 3.5;
        return contentY;
      };

      const drawBarRows = (
        items: ResolutionTimeStat[],
        startY: number,
        rowHeight = 14,
      ) => {
        const max = Math.max(1, ...items.map((item) => item.averageDays));
        const left = margin + 2;
        const barX = margin + 87;
        const barWidth = contentWidth - 126;
        items.forEach((item, index) => {
          const y = startY + index * rowHeight;
          if (index % 2 === 0) {
            doc.setFillColor(246, 249, 249);
            doc.roundedRect(margin, y - 4, contentWidth, rowHeight - 1, 2, 2, "F");
          }
          doc.setFont("helvetica", "bold");
          doc.setFontSize(9);
          doc.setTextColor(30, 49, 58);
          const name = doc.splitTextToSize(item.name, 82)[0] ?? item.name;
          doc.text(name, left, y + 1.5);
          doc.setFont("helvetica", "normal");
          doc.setFontSize(7.5);
          doc.setTextColor(97, 109, 120);
          doc.text(`${fmtInt(item.count)} reclamos con fechas válidas`, left, y + 5.7);
          doc.setFillColor(229, 237, 235);
          doc.roundedRect(barX, y - 0.5, barWidth, 6, 2, 2, "F");
          doc.setFillColor(0, 173, 137);
          const w = Math.min(barWidth, Math.max(0, barWidth * item.averageDays / max));
          if (w > 0) doc.roundedRect(barX, y - 0.5, w, 6, 2, 2, "F");
          doc.setFont("helvetica", "bold");
          doc.setFontSize(10);
          doc.setTextColor(0, 123, 94);
          doc.text(`${fmt(item.averageDays)} días`, pageWidth - margin - 2, y + 3.5, { align: "right" });
        });
      };

      // Página 1: indicadores y comparación por dirección.
      let startY = drawPage(
        "Resumen ejecutivo",
        "Tiempo transcurrido desde el ingreso hasta la resolución registrada",
      );
      const indicatorY = Math.max(startY + 3, 66);
      const indicators = [
        { label: "Promedio general", value: resolution.overallAverageDays == null ? "Sin datos" : `${fmt(resolution.overallAverageDays)} días` },
        { label: "Mediana", value: resolution.medianDays == null ? "Sin datos" : `${fmt(resolution.medianDays)} días` },
        { label: "Resueltos con fechas válidas", value: fmtInt(validCount) },
        { label: "Resueltos sin fechas válidas", value: fmtInt(missingCount) },
      ];
      const gap = 4;
      const cardWidth = (contentWidth - gap * 3) / 4;
      indicators.forEach((card, index) => {
        const x = margin + index * (cardWidth + gap);
        doc.setFillColor(237, 249, 245);
        doc.setDrawColor(195, 232, 221);
        doc.roundedRect(x, indicatorY, cardWidth, 22, 3, 3, "FD");
        doc.setFont("helvetica", "normal");
        doc.setTextColor(80, 99, 107);
        doc.setFontSize(8);
        doc.text(card.label, x + 4, indicatorY + 7);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(0, 119, 91);
        doc.setFontSize(15);
        doc.text(card.value, x + 4, indicatorY + 17);
      });
      doc.setFont("helvetica", "bold");
      doc.setTextColor(31, 51, 60);
      doc.setFontSize(11);
      doc.text("Promedio de resolución por dirección", margin, indicatorY + 33);
      drawBarRows(resolution.byDirection, indicatorY + 43, 15);
      const noteY = Math.max(indicatorY + 43 + resolution.byDirection.length * 15 + 3, 173);
      if (noteY < pageHeight - 13) {
        doc.setFont("helvetica", "normal");
        doc.setTextColor(90, 103, 114);
        doc.setFontSize(8);
        doc.text(`Alcance: ${fmtInt(stats.total)} reclamos bajo los filtros | ${fmtInt(resolvedCount)} resueltos | ${fmtInt(pendingCount)} pendientes/no resueltos.`, margin, noteY);
      }

      // Páginas siguientes: servicio por servicio, paginados sin recortes.
      const perPage = 9;
      const services = [...resolution.byService].sort((a, b) => b.averageDays - a.averageDays);
      for (let i = 0; i < services.length; i += perPage) {
        doc.addPage();
        startY = drawPage(
          `Tiempo promedio por servicio${services.length > perPage ? ` (${Math.floor(i / perPage) + 1}/${Math.ceil(services.length / perPage)})` : ""}`,
          "Comparación en días calendario; la barra se escala respecto del mayor promedio de esta página.",
        );
        drawBarRows(services.slice(i, i + perPage), Math.max(startY + 8, 70), 14);
      }

      // Si no hay servicios, mantener el reporte legible igualmente.
      if (services.length === 0) {
        doc.addPage();
        startY = drawPage("Tiempo promedio por servicio", "Comparación de servicios municipales");
        doc.setFontSize(11);
        doc.setTextColor(90, 103, 114);
        doc.text("No hay servicios con fechas válidas para los filtros elegidos.", margin, startY + 12);
      }

      const pages = doc.getNumberOfPages();
      for (let page = 1; page <= pages; page++) {
        doc.setPage(page);
        doc.setDrawColor(221, 230, 230);
        doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(98, 110, 120);
        doc.text("Base: reclamos en estado Resuelto con fecha de ingreso y resolución válidas. Promedios en días calendario.", margin, pageHeight - 7);
        doc.text(`Página ${page} de ${pages}`, pageWidth - margin, pageHeight - 7, { align: "right" });
      }

      const suffix = dateFrom || dateTo ? `_${dateFrom || "inicio"}_${dateTo || "hoy"}` : "";
      doc.save(`informe_tiempos_resolucion${suffix}.pdf`);
      toast.success("Informe de tiempos de resolución exportado correctamente");
    } catch (error) {
      console.error("Error al exportar tiempos de resolución:", error);
      toast.error("No se pudo exportar el informe de tiempos de resolución");
    }
  };

  const exportPdf = () => {
    if (!stats) {
      toast.error("No hay estadísticas para exportar");
      return;
    }

    try {
      const doc = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
      });

      doc.setFontSize(18);
      doc.setTextColor(30, 41, 59);
      doc.text("Estadísticas de reclamos", 14, 18);

      doc.setFontSize(10);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `Fecha de exportación: ${new Date().toLocaleString("es-AR")}`,
        14,
        26,
      );
      doc.text(
        `Total analizado: ${stats.total} · Resueltos: ${filteredResolvedCount} · Abiertos: ${filteredOpenCount} · % resueltos: ${filteredResolvedPercentage}%`,
        14,
        32,
      );

      doc.text(
        isArboladoAccount
          ? "Vista: Reclamos Arbolado"
          : isServiciosPublicosAccount
            ? "Vista: Servicios Públicos"
            : isZyvAccount
              ? "Vista: Reclamos Zoonosis y Vectores"
              : isGirsuAccount
                ? "Vista: GIRSU"
                : "Vista: General",
        14,
        38,
      );

      const splitFilters = doc.splitTextToSize(`Filtros: ${filterLabel}`, 180);
      doc.text(splitFilters, 14, 44);

      let currentY = 54 + splitFilters.length * 4;

      const resolutionTimes = stats.resolutionTimes;
      if (resolutionTimes) {
        doc.setFontSize(9);
        doc.setTextColor(71, 85, 105);
        doc.text(
          `Tiempo promedio desde el alta hasta la resolución: ${
            resolutionTimes.overallAverageDays === null
              ? "Sin datos"
              : `${resolutionTimes.overallAverageDays.toLocaleString("es-AR")} días`
          } (${resolutionTimes.resolvedWithValidDates} reclamos con fechas válidas)`,
          14,
          currentY,
        );
        currentY += 8;

        
        currentY = addChartToPdf({
          doc,
          title: "Tiempo promedio de resolución por dirección (días)",
          data: resolutionTimes.byDirection.map((item) => ({
            name: `${item.name} (${item.count} reclamos)`,
            count: item.averageDays,
          })),
          startY: currentY,
        });

        currentY = addChartToPdf({
          doc,
          title: "Mayor tiempo promedio de resolución por servicio (días)",
          data: resolutionTimes.byService.map((item) => ({
            name: `${item.name} (${item.count} reclamos)`,
            count: item.averageDays,
          })),
          startY: currentY,
        });
      }

      currentY = addChartToPdf({
        doc,
        title: "Reclamos por dirección",
        data: stats.byDirection ?? [],
        startY: currentY,
      });

      currentY = addChartToPdf({
        doc,
        title: "Calles con más reclamos",
        data: stats.byStreet,
        startY: currentY,
      });

      currentY = addChartToPdf({
        doc,
        title: "Reclamos por servicio",
        data: stats.byService,
        startY: currentY,
      });

      currentY = addChartToPdf({
        doc,
        title: isArboladoAccount
          ? "Descripciones más frecuentes"
          : "Causas más frecuentes",
        data: stats.byCause,
        startY: currentY,
      });

      if (!isArboladoAccount) {
        currentY = addChartToPdf({
          doc,
          title: "Reclamos por zona",
          data: stats.byZone,
          startY: currentY,
        });
      }

      currentY = addChartToPdf({
        doc,
        title: "Reclamos por medio de contacto",
        data: stats.byContactMethod ?? [],
        startY: currentY,
      });

      currentY = addChartToPdf({
        doc,
        title: "Reclamos en proceso con mayor demora",
        data: stats.oldestInProgress.map((item) => {
          const address = formatComplaintAddress(item)
            .replace(/general pico,?\s*la pampa/gi, "")
            .replace(/\s+/g, " ")
            .trim();

          return {
            name: `Reclamo ${item.complaint_number ?? item.id} · ${address}`,
            count: item.delay_days ?? 0,
          };
        }),
        startY: currentY,
      });

      addChartToPdf({
        doc,
        title: "Reclamos por estado",
        data: stats.byStatus,
        startY: currentY,
      });

      const pageCount = doc.getNumberOfPages();

      for (let i = 1; i <= pageCount; i += 1) {
        doc.setPage(i);
        doc.setFontSize(9);
        doc.setTextColor(100);
        doc.text(
          `Página ${i} de ${pageCount}`,
          doc.internal.pageSize.getWidth() - 34,
          doc.internal.pageSize.getHeight() - 8,
        );
      }

      doc.save(
        isArboladoAccount
          ? "estadisticas_reclamos_arbolado.pdf"
          : isServiciosPublicosAccount
            ? "estadisticas_reclamos_servicios_publicos.pdf"
            : isZyvAccount
              ? "estadisticas_reclamos_zyv.pdf"
              : isGirsuAccount
                ? "estadisticas_reclamos_girsu.pdf"
                : "estadisticas_reclamos_general.pdf",
      );

      toast.success("PDF exportado correctamente");
    } catch (error) {
      console.error("Error exporting PDF:", error);
      toast.error("Error al exportar PDF");
    }
  };

  return (
    <>
      <div className="space-y-4 text-foreground">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Estadísticas</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Los filtros se aplican automáticamente. Hacé click en una barra
              para ver los reclamos incluidos.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={exportPdf}
              disabled={loading || !stats}
              className="h-11 rounded-xl border-border bg-card px-5 text-foreground hover:bg-accent hover:text-accent-foreground"
            >
              <Download className="mr-2 h-4 w-4" />
              Exportar PDF
            </Button>

            <Button
              onClick={fetchStats}
              className="h-11 rounded-xl bg-[#00A27F] px-5 font-semibold text-white hover:bg-[#008568]"
              disabled={loading}
            >
              {loading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <RefreshCcw className="mr-2 h-4 w-4" />
              )}
              Actualizar
            </Button>
          </div>
        </div>

        <Card className="rounded-2xl border-border bg-card text-card-foreground shadow-sm">
          <CardContent className="p-5">
            <div
              className={`grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 ${
                isArboladoAccount ? "xl:grid-cols-5" : "xl:grid-cols-6"
              }`}
            >
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Desde
                </label>
                <Input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="h-12 w-full rounded-xl text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Hasta
                </label>
                <Input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="h-12 w-full rounded-xl text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Estado
                </label>
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger className="h-12 w-full rounded-xl text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    <SelectItem value="En proceso">En proceso</SelectItem>
                    <SelectItem value="Resuelto">Resuelto</SelectItem>
                    <SelectItem value="No resuelto">No resuelto</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Dirección
                </label>
                <Select
                  value={effectiveDirection}
                  disabled={isArboladoAccount}
                  onValueChange={(value) => {
                    if (isArboladoAccount) return;
                    setDirection(value);
                    setServiceId("all");
                  }}
                >
                  <SelectTrigger className="h-12 w-full rounded-xl text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {isArboladoAccount ? (
                      <SelectItem value="Arbolado y Parques Urbanos">
                        Arbolado y Parques Urbanos
                      </SelectItem>
                    ) : (
                      <>
                        <SelectItem value="all">Todas</SelectItem>
                        {DIRECTION_OPTIONS.map((option) => (
                          <SelectItem key={option} value={option}>
                            {option}
                          </SelectItem>
                        ))}
                      </>
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Servicio
                </label>

                {isArboladoAccount ? (
                  <Select value={effectiveServiceId} disabled>
                    <SelectTrigger className="h-12 w-full rounded-xl text-sm">
                      <SelectValue placeholder="Arbolado" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={effectiveServiceId}>Arbolado</SelectItem>
                    </SelectContent>
                  </Select>
                ) : (
                  <Select value={serviceId} onValueChange={setServiceId}>
                    <SelectTrigger className="h-12 w-full rounded-xl text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">
                        {isServiciosPublicosAccount
                          ? "Todos Servicios Públicos"
                          : isZyvAccount
                            ? "Todos ZyV"
                            : isGirsuAccount
                              ? "Todos GIRSU"
                              : "Todos"}
                      </SelectItem>

                      {visibleServices.map((service) => (
                        <SelectItem key={service.id} value={String(service.id)}>
                          {service.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              {!isArboladoAccount && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    Zona
                  </label>
                  <Select value={zone} onValueChange={setZone}>
                    <SelectTrigger className="h-12 w-full rounded-xl text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todas</SelectItem>
                      {Array.from({ length: 16 }, (_, i) => String(i + 1)).map(
                        (z) => (
                          <SelectItem key={z} value={z}>
                            Zona {z}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <p className="text-xs text-muted-foreground">
                {loading ? "Aplicando filtros..." : filterLabel}
              </p>

              <Button
                variant="outline"
                onClick={clearFilters}
                className="h-11 rounded-xl border-border bg-card px-5 text-foreground hover:bg-accent hover:text-accent-foreground"
                disabled={loading}
              >
                <FilterX className="mr-2 h-4 w-4" />
                Limpiar
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
          <Card className="rounded-2xl border-sky-200 bg-gradient-to-br from-sky-50 via-white to-cyan-50 text-card-foreground shadow-sm dark:border-sky-900/50 dark:from-sky-950/40 dark:via-card dark:to-cyan-950/30">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-bold text-sky-900 dark:text-sky-200">
                Total analizado
              </CardTitle>
              <BarChart3 className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            </CardHeader>

            <CardContent>
              <div className="text-4xl font-bold text-foreground">
                {loading ? "..." : stats?.total ?? 0}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Reclamos con filtros aplicados
              </p>
            </CardContent>
          </Card>

          <button
            type="button"
            disabled={loading}
            onClick={() =>
              openDetailModal("status", {
                name: "Resuelto",
                count: filteredResolvedCount,
              })
            }
            className="text-left disabled:cursor-default"
          >
            <Card className="h-full rounded-2xl border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-emerald-100 text-card-foreground shadow-sm transition hover:border-emerald-400 hover:shadow-md dark:border-emerald-900/50 dark:from-emerald-950/40 dark:via-card dark:to-emerald-950/30 dark:hover:border-emerald-700">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                  Reclamos resueltos
                </CardTitle>
                <TrendingUp className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              </CardHeader>

              <CardContent>
                <div className="text-4xl font-bold text-foreground">
                  {loading ? "..." : filteredResolvedCount}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  Cerrados dentro del filtro
                </p>
              </CardContent>
            </Card>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() =>
              openDetailModal("status", {
                name: "En proceso",
                count: filteredOpenCount,
              })
            }
            className="text-left disabled:cursor-default"
          >
            <Card className="h-full rounded-2xl border-amber-200 bg-gradient-to-br from-amber-50 via-white to-yellow-50 text-card-foreground shadow-sm transition hover:border-amber-400 hover:shadow-md dark:border-amber-900/50 dark:from-amber-950/40 dark:via-card dark:to-yellow-950/30 dark:hover:border-amber-700">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-bold text-amber-900 dark:text-amber-200">
                  Reclamos abiertos
                </CardTitle>
                <Clock3 className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              </CardHeader>

              <CardContent>
                <div className="text-4xl font-bold text-foreground">
                  {loading ? "..." : filteredOpenCount}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  En proceso dentro del filtro
                </p>
              </CardContent>
            </Card>
          </button>

          <Card
            className={`rounded-2xl text-card-foreground shadow-sm ${getResolvedPalette(
              filteredResolvedPercentage,
            ).card}`}
          >
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-bold text-foreground">
                % reclamos resueltos
              </CardTitle>
              <TrendingUp
                className={`h-5 w-5 ${getResolvedPalette(
                  filteredResolvedPercentage,
                ).icon}`}
              />
            </CardHeader>

            <CardContent>
              <div
                className={`text-4xl font-black ${getResolvedPalette(
                  filteredResolvedPercentage,
                ).text}`}
              >
                {loading ? "..." : `${filteredResolvedPercentage}%`}
              </div>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/80 shadow-inner dark:bg-white/10">
                <div
                  className={`h-full rounded-full ${getResolvedPalette(
                    stats?.resolvedPercentage ?? 0,
                  ).bar}`}
                  style={{
                    width: `${Math.min(stats?.resolvedPercentage ?? 0, 100)}%`,
                  }}
                />
              </div>
              <p
                className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${getResolvedPalette(
                  stats?.resolvedPercentage ?? 0,
                ).chip}`}
              >
                {(stats?.resolvedPercentage ?? 0) >= 85
                  ? "Muy alto"
                  : (stats?.resolvedPercentage ?? 0) >= 65
                    ? "Medio"
                    : "Bajo"}
              </p>
            </CardContent>
          </Card>

          <button
            type="button"
            disabled={loading || !mostDelayedComplaint}
            onClick={() =>
              mostDelayedComplaint ? openDelayDetailModal() : undefined
            }
            className="text-left disabled:cursor-default"
          >
            <Card className="h-full rounded-2xl border-violet-200 bg-gradient-to-br from-violet-50 via-white to-fuchsia-50 text-card-foreground shadow-sm transition hover:border-violet-400 hover:shadow-md dark:border-violet-900/50 dark:from-violet-950/40 dark:via-card dark:to-fuchsia-950/30 dark:hover:border-violet-700">
              <CardHeader className="flex flex-row items-center gap-2 pb-2">
                <Clock3 className="h-5 w-5 text-[#00A27F]" />
                <CardTitle className="text-sm font-bold text-foreground">
                  Reclamo más demorado
                </CardTitle>
              </CardHeader>

              <CardContent>
                <div className="text-2xl font-bold text-foreground">
                  {loading
                    ? "..."
                    : mostDelayedComplaint
                      ? `Reclamo ${
                          mostDelayedComplaint.complaint_number ??
                          mostDelayedComplaint.id
                        }`
                      : "Sin datos"}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {mostDelayedComplaint
                    ? `${mostDelayedComplaint.delay_days ?? 0} días en proceso · ${formatDate(
                        mostDelayedComplaint.complaint_date,
                      )} · Click para ver`
                    : "No hay reclamos actualmente en proceso"}
                </p>
              </CardContent>
            </Card>
          </button>
        </div>

        {!loading && stats && (
          <>
            <ComplaintTrendChart
              data={stats.trend ?? []}
              meta={stats.trendMeta}
              resolvedCount={filteredResolvedCount}
            />
            <ServiceComplaintTrendChart data={stats.serviceTrend ?? []} />
          </>
        )}

        {loading ? (
          <Card className="rounded-2xl border-border bg-card text-card-foreground shadow-sm">
            <CardContent className="flex items-center justify-center gap-2 py-14 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
              Cargando estadísticas...
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {/* Indicadores prioritarios: calles y reclamos demorados */}
            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
              <StatBars
                title="Calles con más reclamos"
                data={stats?.byStreet ?? []}
                group="street"
                onItemClick={openDetailModal}
              />

              <Card className="self-start rounded-2xl border-border bg-card text-card-foreground shadow-sm">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-3">
                    <CardTitle className="text-base font-bold text-foreground">
                      Reclamos con mayor demora
                    </CardTitle>

                    {(stats?.oldestInProgress?.length ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => openDelayDetailModal()}
                        className="inline-flex items-center gap-1 rounded-full bg-[#00A27F]/10 px-2.5 py-1 text-xs font-medium text-[#00A27F]"
                      >
                        <MousePointerClick className="h-3.5 w-3.5" />
                        Click para ver
                      </button>
                    )}
                  </div>
                </CardHeader>

                <CardContent>
                  {(stats?.oldestInProgress?.length ?? 0) === 0 ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">
                      No hay reclamos en proceso
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {stats?.oldestInProgress.slice(0, 10).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => saveReturnStateAndOpenComplaint(item.id)}
                          className="flex w-full items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5 text-left transition hover:border-[#00A27F] hover:bg-muted/60"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-foreground">
                              Reclamo {item.complaint_number ?? item.id}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {formatDate(item.complaint_date)} · {formatComplaintAddress(item)} · {item.service}
                            </p>
                          </div>

                          <div className="shrink-0 text-right">
                            <p className="text-sm font-bold text-[#00A27F]">
                              {item.delay_days ?? 0} días
                            </p>
                            <p className="text-xs text-muted-foreground">
                              En proceso
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Estadísticas complementarias: cada tarjeta conserva su altura natural */}
            <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
              <StatBars
                title="Reclamos por dirección"
                data={stats?.byDirection ?? []}
                group="direction"
                onItemClick={openDetailModal}
              />

              <StatBars
                title="Reclamos por servicio"
                data={stats?.byService ?? []}
                group="service"
                onItemClick={openDetailModal}
              />

              <StatBars
                title={isArboladoAccount
                  ? "Descripciones más frecuentes"
                  : "Causas más frecuentes"}
                data={stats?.byCause ?? []}
                group="cause"
                onItemClick={openDetailModal}
              />

              {!isArboladoAccount && (
                <StatBars
                  title="Reclamos por zona"
                  data={stats?.byZone ?? []}
                  group="zone"
                  onItemClick={openDetailModal}
                />
              )}

              <StatBars
                title="Reclamos por estado"
                data={stats?.byStatus ?? []}
                group="status"
                onItemClick={openDetailModal}
              />

              <StatBars
                title="Reclamos por medio de contacto"
                data={stats?.byContactMethod ?? []}
                group="contact_method"
                onItemClick={openDetailModal}
              />
            </div>
          </div>
        )}
      </div>

      {!loading && stats?.resolutionTimes && (
        <section className="min-w-0 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-xl font-bold text-foreground">
                Tiempos de resolución
              </h2>
              <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
                Mide cuántos días calendario pasan entre la fecha de ingreso y
                la fecha en que el reclamo queda resuelto. Se respetan los
                filtros seleccionados.
              </p>
            </div>
            <span className="inline-flex w-fit items-center rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
              Solo reclamos resueltos con fechas válidas
            </span>
          </div>

          {/* Exportación específica de esta sección, separada del PDF general. */}
          <div className="flex flex-col gap-3 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4 shadow-sm dark:border-emerald-800 dark:bg-emerald-950/30 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                Informe de gestión para directores
              </p>
              <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-300">
                PDF independiente: resumen, tiempos por dirección y gráficos por servicio, con los filtros actuales.
              </p>
            </div>
            <Button
              type="button"
              onClick={exportResolutionTimesPdf}
              className="h-11 shrink-0 bg-emerald-700 px-5 font-bold text-white shadow-sm hover:bg-emerald-800"
            >
              <Download className="mr-2 h-4 w-4" />
              Exportar PDF de tiempos
            </Button>
          </div>

          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="min-w-0 rounded-2xl border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-teal-50 text-card-foreground shadow-sm dark:border-emerald-900/50 dark:from-emerald-950/40 dark:via-card dark:to-teal-950/30">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                  Tiempo promedio
                </CardTitle>
                <Clock3 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-black tabular-nums text-foreground sm:text-4xl">
                  {stats.resolutionTimes.overallAverageDays === null
                    ? "—"
                    : stats.resolutionTimes.overallAverageDays.toLocaleString(
                        "es-AR",
                        { minimumFractionDigits: 1, maximumFractionDigits: 1 },
                      )}
                  {stats.resolutionTimes.overallAverageDays !== null && (
                    <span className="ml-1 text-base font-semibold text-muted-foreground">
                      días
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Promedio de todos los tiempos válidos
                </p>
              </CardContent>
            </Card>

            <Card className="min-w-0 rounded-2xl border-sky-200 bg-gradient-to-br from-sky-50 via-white to-cyan-50 text-card-foreground shadow-sm dark:border-sky-900/50 dark:from-sky-950/40 dark:via-card dark:to-cyan-950/30">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-bold text-sky-900 dark:text-sky-200">
                  Tiempo habitual (mediana)
                </CardTitle>
                <BarChart3 className="h-5 w-5 text-sky-600 dark:text-sky-400" />
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-black tabular-nums text-foreground sm:text-4xl">
                  {stats.resolutionTimes.medianDays == null
                    ? "—"
                    : stats.resolutionTimes.medianDays.toLocaleString("es-AR", {
                        minimumFractionDigits: 1,
                        maximumFractionDigits: 1,
                      })}
                  {stats.resolutionTimes.medianDays != null && (
                    <span className="ml-1 text-base font-semibold text-muted-foreground">
                      días
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  La mitad se resolvió en este tiempo o menos
                </p>
              </CardContent>
            </Card>

            <Card className="min-w-0 rounded-2xl border-teal-200 bg-gradient-to-br from-teal-50 via-white to-emerald-50 text-card-foreground shadow-sm dark:border-teal-900/50 dark:from-teal-950/40 dark:via-card dark:to-emerald-950/30">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-bold text-teal-900 dark:text-teal-200">
                  Reclamos incluidos
                </CardTitle>
                <TrendingUp className="h-5 w-5 text-teal-600 dark:text-teal-400" />
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-black tabular-nums text-foreground sm:text-4xl">
                  {stats.resolutionTimes.resolvedWithValidDates.toLocaleString("es-AR")}
                  <span className="ml-1 text-base font-semibold text-muted-foreground">
                    / {(stats.resolutionTimes.resolvedCount ?? stats.resolvedCount).toLocaleString("es-AR")}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Con fechas válidas / total de resueltos
                </p>
              </CardContent>
            </Card>

            <Card className="min-w-0 rounded-2xl border-amber-200 bg-gradient-to-br from-amber-50 via-white to-yellow-50 text-card-foreground shadow-sm dark:border-amber-900/50 dark:from-amber-950/40 dark:via-card dark:to-yellow-950/30">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-bold text-amber-900 dark:text-amber-200">
                  Fuera del cálculo
                </CardTitle>
                <Clock3 className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-black tabular-nums text-foreground sm:text-4xl">
                  {(
                    (stats.resolutionTimes.resolvedWithoutValidDates ?? 0) +
                    (stats.resolutionTimes.notResolvedCount ?? 0)
                  ).toLocaleString("es-AR")}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {(stats.resolutionTimes.notResolvedCount ?? 0).toLocaleString("es-AR")}{" "}
                  pendientes/no resueltos ·{" "}
                  {(stats.resolutionTimes.resolvedWithoutValidDates ?? 0).toLocaleString("es-AR")}{" "}
                  resueltos sin fechas válidas
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="rounded-xl border border-sky-200 bg-sky-50/80 px-4 py-3 text-sm text-sky-950 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-100">
            <p className="font-semibold">¿Cómo se interpreta esta estadística?</p>
            <p className="mt-1 leading-relaxed">
              El cálculo no incluye todos los reclamos registrados: utiliza
              únicamente los que están en estado <strong>Resuelto</strong> y
              tienen fecha de ingreso y fecha de resolución válidas. Los que
              siguen pendientes todavía no tienen un tiempo final; los resueltos
              sin alguna de esas fechas tampoco se pueden medir.
            </p>
          </div>

          <div className="grid min-w-0 grid-cols-1 items-start gap-4 xl:grid-cols-2">
            <ResolutionTimeBars
              title="Tiempo promedio por dirección"
              data={stats.resolutionTimes.byDirection}
            />

            <ResolutionTimeBars
              title="Tiempo promedio por servicio"
              data={stats.resolutionTimes.byService}
            />

          </div>
        </section>
      )}

      {detailOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 py-6">
          <div className="flex max-h-[88vh] w-full max-w-6xl flex-col rounded-2xl border border-border bg-background shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
              <div>
                <h2 className="text-xl font-bold text-foreground">
                  Detalle por{" "}
                  {detailGroup
                    ? getDetailGroupLabel(detailGroup, isArboladoAccount)
                    : "estadística"}
                </h2>

                <p className="mt-1 text-sm text-muted-foreground">
                  {detailValue || "-"} · {detailTotal || detailItems.length} reclamo
                  {(detailTotal || detailItems.length) !== 1 ? "s" : ""} encontrado
                  {(detailTotal || detailItems.length) !== 1 ? "s" : ""}
                </p>

                <p className="mt-1 text-xs text-muted-foreground">
                  {filterLabel}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={exportDetailPdf}
                  disabled={detailLoading || detailItems.length === 0}
                  className="gap-2"
                >
                  <Download className="h-4 w-4" />
                  Exportar PDF
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={closeDetailModal}
                  className="h-9 w-9 p-0"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-auto p-5">
              {detailLoading ? (
                <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Cargando detalle...
                </div>
              ) : detailItems.length === 0 ? (
                <div className="rounded-xl border border-border bg-card p-8 text-center text-muted-foreground">
                  No se encontraron reclamos para esta estadística.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-border bg-card">
                  <table
                    className={`w-full text-sm ${
                      isArboladoAccount ? "min-w-[760px]" : "min-w-[900px]"
                    }`}
                  >
                    <thead className="bg-muted/60 text-left">
                      <tr>
                        <th className="px-4 py-3 font-semibold">N°</th>
                        <th className="px-4 py-3 font-semibold">Fecha</th>
                        <th className="px-4 py-3 font-semibold">Dirección</th>
                        <th className="px-4 py-3 font-semibold">Servicio</th>
                        <th className="px-4 py-3 font-semibold">
                          {isArboladoAccount ? "Descripción" : "Causa"}
                        </th>
                        {!isArboladoAccount && (
                          <th className="px-4 py-3 font-semibold">Zona</th>
                        )}
                        <th className="px-4 py-3 font-semibold">Estado</th>
                        {detailGroup === "delay" && (
                          <th className="px-4 py-3 font-semibold">
                            Días en proceso
                          </th>
                        )}
                        <th className="px-4 py-3 text-center font-semibold">
                          Acción
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-border">
                      {paginatedDetailItems.map((item) => (
                        <tr key={item.id} className="hover:bg-muted/40">
                          <td className="px-4 py-3 font-medium">
                            {item.complaint_number ?? item.id}
                          </td>
                          <td className="px-4 py-3">
                            {formatDate(item.complaint_date)}
                          </td>
                          <td className="px-4 py-3">{formatComplaintAddress(item)}</td>
                          <td className="px-4 py-3">{item.service}</td>
                          <td className="px-4 py-3">{item.cause}</td>
                          {!isArboladoAccount && (
                            <td className="px-4 py-3">{item.zone}</td>
                          )}
                          <td className="px-4 py-3">
                            <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold">
                              {item.status}
                            </span>
                          </td>
                          {detailGroup === "delay" && (
                            <td className="px-4 py-3 font-bold text-[#00A27F]">
                              {item.delay_days ?? 0} días
                            </td>
                          )}
                          <td className="px-4 py-3 text-center">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                saveReturnStateAndOpenComplaint(item.id)
                              }
                              className="gap-1"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              Ver
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3 border-t border-border px-5 py-4 md:flex-row md:items-center md:justify-between">
              <p className="text-sm text-muted-foreground">
                {detailItems.length > 0
                  ? `Mostrando ${detailShowingFrom}-${detailShowingTo} de ${detailTotal || detailItems.length
                  } reclamos`
                  : "Sin reclamos para mostrar"}
              </p>

              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setDetailPage((page) => Math.max(page - 1, 1))}
                  disabled={detailLoading || currentDetailPage <= 1}
                >
                  Anterior
                </Button>

                <span className="min-w-[92px] text-center text-sm text-muted-foreground">
                  Página {currentDetailPage} de {detailPageCount}
                </span>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setDetailPage((page) => Math.min(page + 1, detailPageCount))
                  }
                  disabled={detailLoading || currentDetailPage >= detailPageCount}
                >
                  Siguiente
                </Button>

                <Button type="button" variant="outline" onClick={closeDetailModal}>
                  Cerrar
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
