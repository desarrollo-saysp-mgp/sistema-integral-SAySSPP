"use client";

import { useEffect, useMemo, useState } from "react";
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
