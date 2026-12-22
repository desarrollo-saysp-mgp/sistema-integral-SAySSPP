import { createClient } from "@/lib/supabase/server";

import { NextRequest, NextResponse } from "next/server";



type RelatedItem = {

  id: number;

  name: string;

};



type ComplaintRow = {

  id: number;

  complaint_number: number | null;

  arbolado_number: number | null;

  address: string | null;

  street_number: string | number | null;

  zone: string | null;

  status: string;

  complaint_date: string;

  resolution_date?: string | null;

  contact_method: string | null;

  form_variant: string | null;

  service_id?: number | null;

  service: RelatedItem | RelatedItem[] | null;

  cause: RelatedItem | RelatedItem[] | null;

  extra_data?: Record<string, unknown> | null;

};



const PAGE_SIZE = 1000;



const SERVICIOS_PUBLICOS_EMAILS = [
  "adm.serviciospublicos.mgp@gmail.com",
  "martincornejo.gp@gmail.com",
  "waldaquin84@gmail.com",
];

const GIRSU_EMAIL = "direccióngirsupico@gmail.com";



const normalizeText = (value?: string | null) =>

  String(value ?? "")

    .normalize("NFD")

    .replace(/[\u0300-\u036f]/g, "")

    .toLowerCase()

    .trim();



const normalizeValue = (value?: string | null) => {

  const clean = value?.trim();

  return clean ? clean : "Sin dato";

};



const getDelayDays = (complaintDate?: string | null) => {

  if (!complaintDate) return 0;



  const start = new Date(`${complaintDate}T00:00:00`);

  const today = new Date();

  today.setHours(0, 0, 0, 0);



  if (Number.isNaN(start.getTime())) return 0;



  return Math.max(

    0,

    Math.floor((today.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)),

  );

};



const getRelatedName = (

  value: RelatedItem | RelatedItem[] | null,

): string | null => {

  if (Array.isArray(value)) return value[0]?.name ?? null;

  return value?.name ?? null;

};





// Usa la fecha principal de la base como fuente de verdad para las estadísticas.
// extra_data.resolution_date puede conservar valores históricos anteriores a
// correcciones manuales de resolution_date; no debe sobrescribirlos aquí.
const getComplaintResolutionDate = (complaint: ComplaintRow): string | null => {
  const value = complaint.resolution_date;
  return typeof value === "string" && value.trim() ? value.trim() : null;
};

// Calcula días calendario entre el ingreso y la resolución registrada.
// Solo incluye reclamos Resueltos con fechas reales válidas y no futuras.
// Se utiliza UTC para evitar diferencias de días por huso horario o DST.
const getResolutionDays = (complaint: ComplaintRow): number | null => {
  if (normalizeText(complaint.status) !== "resuelto") return null;

  const intakeDate = getDateKey(complaint.complaint_date);
  const resolutionDate = getDateKey(getComplaintResolutionDate(complaint));
  const today = getTodayDateKey();

  if (
    !intakeDate ||
    !resolutionDate ||
    intakeDate > today ||
    resolutionDate < intakeDate ||
    resolutionDate > today
  ) {
    return null;
  }

  const toUtcMs = (dateKey: string): number => {
    const [year, month, day] = dateKey.split("-").map(Number);
    return Date.UTC(year, month - 1, day);
  };

  return Math.round((toUtcMs(resolutionDate) - toUtcMs(intakeDate)) / 86400000);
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

// Normaliza fechas a YYYY-MM-DD y descarta valores imposibles.
const getDateKey = (value?: string | null): string | null => {
  if (!value) return null;

  const dateKey = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;

  const [year, month, day] = dateKey.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));

  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }

  return dateKey;
};

const addUtcDay = (dateKey: string): string => {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + 1));

  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
};

// La serie usa el mismo conjunto de reclamos que las estadísticas y filtros.
// "pending" cuenta los reclamos que hoy siguen En proceso, agrupados por su
// fecha de ingreso. No es un saldo histórico acumulado.
const getTodayDateKey = (): string => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year = parts.find((part) => part.type === "year")?.value ?? "0000";
  const month = parts.find((part) => part.type === "month")?.value ?? "00";
  const day = parts.find((part) => part.type === "day")?.value ?? "00";

  return `${year}-${month}-${day}`;
};

// Construye la evolución con fechas reales y excluye fechas futuras o inválidas.
// Los reclamos actuales En proceso se agrupan por fecha de ingreso, pero se
// informan como pendientes actuales (no como saldo histórico de cada período).
const getComplaintTrend = (
  complaints: ComplaintRow[],
): { points: ComplaintTrendPoint[]; meta: ComplaintTrendMeta } => {
  const today = getTodayDateKey();
  const receivedByDate = new Map<string, number>();
  const resolvedByDate = new Map<string, number>();
  const pendingByIntakeDate = new Map<string, number>();

  const meta: ComplaintTrendMeta = {
    futureIntakeCount: 0,
    invalidIntakeCount: 0,
    futureResolutionCount: 0,
    invalidResolutionCount: 0,
    pendingWithoutValidIntakeCount: 0,
  };

  let firstDate = "";
  let lastDate = "";

  const increment = (map: Map<string, number>, date: string) => {
    map.set(date, (map.get(date) ?? 0) + 1);
  };

  const includeDate = (date: string) => {
    if (!firstDate || date < firstDate) firstDate = date;
    if (!lastDate || date > lastDate) lastDate = date;
  };

  complaints.forEach((complaint) => {
    const status = normalizeText(complaint.status);
    const intakeDate = getDateKey(complaint.complaint_date);

    if (!intakeDate) {
      meta.invalidIntakeCount += 1;
      if (status === "en proceso") {
        meta.pendingWithoutValidIntakeCount += 1;
      }
      return;
    }

    if (intakeDate > today) {
      meta.futureIntakeCount += 1;
      if (status === "en proceso") {
        meta.pendingWithoutValidIntakeCount += 1;
      }
      return;
    }

    increment(receivedByDate, intakeDate);
    includeDate(intakeDate);

    if (status === "en proceso") {
      increment(pendingByIntakeDate, intakeDate);
    }

    if (status !== "resuelto") return;

    const resolutionDate = getDateKey(getComplaintResolutionDate(complaint));

    if (!resolutionDate || resolutionDate < intakeDate) {
      meta.invalidResolutionCount += 1;
      return;
    }

    if (resolutionDate > today) {
      meta.futureResolutionCount += 1;
      return;
    }

    increment(resolvedByDate, resolutionDate);
    includeDate(resolutionDate);
  });

  if (!firstDate || !lastDate) {
    return { points: [], meta };
  }

  const points: ComplaintTrendPoint[] = [];
  let currentDate = firstDate;

  while (currentDate <= lastDate) {
    points.push({
      date: currentDate,
      received: receivedByDate.get(currentDate) ?? 0,
      resolved: resolvedByDate.get(currentDate) ?? 0,
      pending: pendingByIntakeDate.get(currentDate) ?? 0,
    });

    currentDate = addUtcDay(currentDate);
  }

  return { points, meta };
};

type ResolutionTimeStat = {
  name: string;
  averageDays: number;
  count: number;
};

const getResolutionTimeStats = (
  complaints: ComplaintRow[],
  getKey: (complaint: ComplaintRow) => string,
  limit?: number,
  minimumCount = 1,
): ResolutionTimeStat[] => {
  const groups = new Map<string, { totalDays: number; count: number }>();

  complaints.forEach((complaint) => {
    const days = getResolutionDays(complaint);
    if (days === null) return;

    const name = getKey(complaint);
    if (!name || name === "Sin dato") return;

    const current = groups.get(name) ?? { totalDays: 0, count: 0 };
    current.totalDays += days;
    current.count += 1;
    groups.set(name, current);
  });

  const result = Array.from(groups.entries())
    .filter(([, values]) => values.count >= minimumCount)
    .map(([name, values]) => ({
      name,
      averageDays: Number((values.totalDays / values.count).toFixed(1)),
      count: values.count,
    }))
    .sort((a, b) => b.averageDays - a.averageDays);

  return typeof limit === "number" ? result.slice(0, limit) : result;
};

// Mediana: valor central de los tiempos ordenados.
// Es menos sensible que el promedio a reclamos excepcionalmente demorados.
const getMedian = (values: number[]): number | null => {
  if (values.length === 0) return null;

  const ordered = [...values].sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  const median =
    ordered.length % 2 === 0
      ? (ordered[middle - 1] + ordered[middle]) / 2
      : ordered[middle];

  return Number(median.toFixed(1));
};

// Mantiene el mismo criterio del listado de Reclamos:
// Arbolado se identifica por form_variant o por el nombre del servicio.
const isArboladoComplaint = (complaint: ComplaintRow) =>

  normalizeText(complaint.form_variant) === "arbolado" ||

  isArboladoService(getRelatedName(complaint.service));



type ComplaintExtraData = {
  description_type?: unknown;
  descripcion?: unknown;
};

const getArboladoDescription = (complaint: ComplaintRow): string | null => {
  const extra = complaint.extra_data;

  if (!extra || typeof extra !== "object" || Array.isArray(extra)) {
    return null;
  }

  const data = extra as ComplaintExtraData;

  if (typeof data.description_type === "string" && data.description_type.trim()) {
    return data.description_type.trim();
  }

  if (typeof data.descripcion === "string" && data.descripcion.trim()) {
    return data.descripcion.trim();
  }

  return null;
};

const getComplaintCauseOrDescription = (complaint: ComplaintRow) => {
  if (isArboladoComplaint(complaint)) {
    return getArboladoDescription(complaint) ?? "Sin dato";
  }

  return normalizeValue(getRelatedName(complaint.cause));
};



const getComplaintDisplayNumber = (complaint: ComplaintRow) => {

  if (isArboladoComplaint(complaint) && complaint.arbolado_number != null) {

    return complaint.arbolado_number;

  }



  return complaint.complaint_number;

};



const getComplaintServiceName = (complaint: ComplaintRow) => {

  const serviceName = getRelatedName(complaint.service);



  // Los formularios de Arbolado pueden guardarse legítimamente sin service_id.

  if (isArboladoComplaint(complaint) && !serviceName) {

    return "Arbolado";

  }



  return serviceName;

};


// Serie temporal de ingresos por servicio.
// Solo utiliza fechas de alta válidas y no futuras. La consulta ya llega
// filtrada por permisos, dirección, servicio, estado, zona y rango de fechas.
const getServiceComplaintTrend = (
  complaints: ComplaintRow[],
): ServiceComplaintTrendPoint[] => {
  const today = getTodayDateKey();
  const counts = new Map<string, ServiceComplaintTrendPoint>();

  complaints.forEach((complaint) => {
    const date = getDateKey(complaint.complaint_date);
    if (!date || date > today) return;

    const service = normalizeValue(getComplaintServiceName(complaint));
    const key = `${date}::${service}`;
    const current = counts.get(key);

    if (current) {
      current.count += 1;
    } else {
      counts.set(key, { date, service, count: 1 });
    }
  });

  return Array.from(counts.values()).sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.service.localeCompare(b.service, "es"),
  );
};



const isServiciosPublicosService = (serviceName?: string | null) => {

  const name = normalizeText(serviceName);



  return (

    name.includes("barrido") ||

    name.includes("riego") ||

    name.includes("motonivelacion") ||

    name.includes("canales y desagues") ||

    name.includes("jornadas integrales")

  );

};



const isGirsuService = (serviceName?: string | null) => {

  const name = normalizeText(serviceName);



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

};



const isArboladoService = (serviceName?: string | null) => {

  const name = normalizeText(serviceName);

  return name.includes("arbol");

};



const isZyvService = (serviceName?: string | null) => {

  const name = normalizeText(serviceName);

  return name.includes("zoonosis") || name.includes("vectores");

};



const getServiceDirectionName = (serviceName?: string | null) => {

  if (isServiciosPublicosService(serviceName)) return "Servicios Públicos";

  if (isGirsuService(serviceName)) return "GIRSU";

  if (isArboladoService(serviceName)) return "Arbolado y Parques Urbanos";

  if (isZyvService(serviceName)) return "Zoonosis y Vectores";

  return "Sin dirección";

};



const getComplaintDirection = (complaint: ComplaintRow) => {

  const formVariant = normalizeText(complaint.form_variant);



  if (formVariant === "arbolado") {

    return "Arbolado y Parques Urbanos";

  }



  if (formVariant === "zyv") {

    return "Zoonosis y Vectores";

  }



  return getServiceDirectionName(getRelatedName(complaint.service));

};



const getGroupKey = (complaint: ComplaintRow, groupByParam: string) => {

  switch (groupByParam) {

    case "street":

      return normalizeValue(complaint.address);



    case "service":

      return normalizeValue(getComplaintServiceName(complaint));



    case "direction":

      return getComplaintDirection(complaint);



    case "cause":

      return getComplaintCauseOrDescription(complaint);



    case "zone":

      return normalizeValue(complaint.zone);



    case "status":

      return normalizeValue(complaint.status);



    case "contact_method":

      return normalizeValue(complaint.contact_method);



    default:

      return normalizeValue(complaint.address);

  }

};



const groupBy = (

  complaints: ComplaintRow[],

  getKey: (complaint: ComplaintRow) => string,

) => {

  const map = new Map<string, number>();



  complaints.forEach((complaint) => {

    const key = getKey(complaint);

    map.set(key, (map.get(key) || 0) + 1);

  });



  return Array.from(map.entries())

    .map(([name, count]) => ({ name, count }))

    .sort((a, b) => b.count - a.count);

};



const getGroupedStats = (

  complaints: ComplaintRow[],

  groupByParam: string,

) => {

  switch (groupByParam) {

    case "street":

      return groupBy(complaints, (item) =>

        getGroupKey(item, "street"),

      ).slice(0, 15);



    case "service":

      return groupBy(complaints, (item) =>

        getGroupKey(item, "service"),

      ).slice(0, 15);



    case "direction":

      return groupBy(complaints, (item) =>

        getGroupKey(item, "direction"),

      );



    case "cause":

      return groupBy(complaints, (item) =>

        getGroupKey(item, "cause"),

      ).slice(0, 15);



    case "zone":

      return groupBy(complaints, (item) =>

        getGroupKey(item, "zone"),

      ).slice(0, 16);



    case "status":

      return groupBy(complaints, (item) =>

        getGroupKey(item, "status"),

      );



    case "contact_method":

      return groupBy(complaints, (item) =>

        getGroupKey(item, "contact_method"),

      );



    default:

      return groupBy(complaints, (item) =>

        getGroupKey(item, "street"),

      ).slice(0, 15);

  }

};



export async function GET(request: NextRequest) {

  try {

    const supabase = await createClient();



    const {

      data: { user: authUser },

      error: authError,

    } = await supabase.auth.getUser();



    if (authError || !authUser) {

      return NextResponse.json(

        { error: "No autenticado" },

        { status: 401 },

      );

    }



    const { data: currentUser, error: userError } = await supabase

      .from("users")

      .select("role, email")

      .eq("id", authUser.id)

      .single();



    if (userError || !currentUser) {

      return NextResponse.json(

        { error: "No se pudo validar el usuario" },

        { status: 500 },

      );

    }



    const currentUserEmail = normalizeText(currentUser.email);



    const isServiciosPublicosAccount =

      SERVICIOS_PUBLICOS_EMAILS.map(normalizeText).includes(currentUserEmail);



    const isGirsuAccount =

      currentUserEmail === normalizeText(GIRSU_EMAIL);



    const { searchParams } = new URL(request.url);



    const dateFrom = searchParams.get("date_from");

    const dateTo = searchParams.get("date_to");

    const status = searchParams.get("status");

    const serviceId = searchParams.get("service_id");

    const serviceIdsParam = searchParams.get("service_ids");

    const zone = searchParams.get("zone");

    const groupByParam = searchParams.get("group_by") || "street";

    const direction = searchParams.get("direction");



    const detailGroup = searchParams.get("detail_group");

    const detailValue = searchParams.get("detail_value");



    const serviceIds = serviceIdsParam

      ? serviceIdsParam

          .split(",")

          .map((id) => Number(id.trim()))

          .filter((id) => Number.isFinite(id))

      : [];



    let zyvServiceIds: number[] = [];

    let arboladoServiceIds: number[] = [];

    let serviciosPublicosServiceIds: number[] = [];

    let girsuServiceIds: number[] = [];



    if (

      currentUser.role === "ReclamosZyV" ||

      currentUser.role === "ReclamosArbolado" ||

      isServiciosPublicosAccount ||

      isGirsuAccount

    ) {

      const { data: roleServices, error: roleServicesError } =

        await supabase

          .from("services")

          .select("id, name");



      if (roleServicesError) {

        console.error(

          "Error fetching role services:",

          roleServicesError,

        );



        return NextResponse.json(

          { error: "Error al cargar servicios" },

          { status: 500 },

        );

      }



      zyvServiceIds =

        roleServices

          ?.filter((service) => isZyvService(service.name))

          .map((service) => service.id) ?? [];



      arboladoServiceIds =

        roleServices

          ?.filter((service) => isArboladoService(service.name))

          .map((service) => service.id) ?? [];



      serviciosPublicosServiceIds =

        roleServices

          ?.filter((service) =>

            isServiciosPublicosService(service.name),

          )

          .map((service) => service.id) ?? [];



      girsuServiceIds =

        roleServices

          ?.filter((service) => isGirsuService(service.name))

          .map((service) => service.id) ?? [];

    }



    const allComplaints: ComplaintRow[] = [];

    let from = 0;

    let hasMore = true;



    while (hasMore) {

      let query = supabase

        .from("complaints")

        .select(

          `

          id,

          complaint_number,

          arbolado_number,

          address,

          street_number,

          zone,

          status,

          complaint_date,

          resolution_date,

          contact_method,

          form_variant,

          service_id,

          service:services(id, name),

          cause:causes(id, name),
          extra_data

        `,

        )

        .order("id", { ascending: true })

        .range(from, from + PAGE_SIZE - 1);



      if (isServiciosPublicosAccount) {

        if (serviciosPublicosServiceIds.length > 0) {

          query = query.in(

            "service_id",

            serviciosPublicosServiceIds,

          );

        } else {

          query = query.eq("service_id", -999999);

        }

      } else if (isGirsuAccount) {

        if (girsuServiceIds.length > 0) {

          query = query.in("service_id", girsuServiceIds);

        } else {

          query = query.eq("service_id", -999999);

        }

      } else if (currentUser.role === "ReclamosArbolado") {

        if (arboladoServiceIds.length > 0) {

          query = query.or(

            `form_variant.eq.arbolado,service_id.in.(${arboladoServiceIds.join(

              ",",

            )})`,

          );

        } else {

          query = query.eq("form_variant", "arbolado");

        }

      } else if (currentUser.role === "ReclamosZyV") {

        if (zyvServiceIds.length > 0) {

          query = query.or(

            `form_variant.eq.zyv,service_id.in.(${zyvServiceIds.join(

              ",",

            )})`,

          );

        } else {

          query = query.eq("form_variant", "zyv");

        }

      } else if (currentUser.role === "Reclamos") {

        query = query.in("form_variant", [

          "general",

          "import_excel",

        ]);

      }



      if (dateFrom) {

        query = query.gte("complaint_date", dateFrom);

      }



      if (dateTo) {

        query = query.lte("complaint_date", dateTo);

      }



      if (status && status !== "all") {

        query = query.eq("status", status);

      }



      // Arbolado se define por form_variant O por un servicio de Arbolado.
      // No aplicar otro service_id porque los formularios de Arbolado
      // se almacenan legítimamente con service_id = null.
      if (currentUser.role !== "ReclamosArbolado") {
        if (serviceId && serviceId !== "all") {
          query = query.eq("service_id", Number(serviceId));
        } else if (serviceIds.length > 0) {
          query = query.in("service_id", serviceIds);
        }
      }



      if (currentUser.role !== "ReclamosArbolado" && zone && zone !== "all") {

        query = query.eq("zone", zone);

      }



      const { data, error } = await query;



      if (error) {

        console.error("Error fetching complaint stats:", error);



        return NextResponse.json(

          { error: "Error al cargar estadísticas" },

          { status: 500 },

        );

      }



      const page =

        (data || []) as unknown as ComplaintRow[];



      allComplaints.push(...page);



      if (page.length < PAGE_SIZE) {

        hasMore = false;

      } else {

        from += PAGE_SIZE;

      }

    }



    // El servidor impone la dirección según el rol, incluso si el cliente
    // omite el filtro o intenta solicitar otra dirección.
    const effectiveDirection =
      currentUser.role === "ReclamosArbolado"
        ? "Arbolado y Parques Urbanos"
        : direction;

    const filteredComplaints =
      effectiveDirection && effectiveDirection !== "all"
        ? allComplaints.filter(
            (complaint) =>
              getComplaintDirection(complaint) === effectiveDirection,
          )
        : allComplaints;



    const trendResult = detailGroup
      ? {
          points: [] as ComplaintTrendPoint[],
          meta: {
            futureIntakeCount: 0,
            invalidIntakeCount: 0,
            futureResolutionCount: 0,
            invalidResolutionCount: 0,
            pendingWithoutValidIntakeCount: 0,
          } satisfies ComplaintTrendMeta,
        }
      : getComplaintTrend(filteredComplaints);

    const trend = trendResult.points;
    const serviceTrend = detailGroup
      ? []
      : getServiceComplaintTrend(filteredComplaints);

    const resolvedCount = filteredComplaints.filter(

      (complaint) =>

        normalizeText(complaint.status) === "resuelto",

    ).length;



    const openCount = filteredComplaints.filter(

      (complaint) =>

        normalizeText(complaint.status) === "en proceso",

    ).length;



    const resolvedPercentage =

      filteredComplaints.length > 0

        ? Number(

            (

              (resolvedCount / filteredComplaints.length) *

              100

            ).toFixed(1),

          )

        : 0;



    const byDirection = groupBy(

      filteredComplaints,

      (item) => getGroupKey(item, "direction"),

    );



    const byStreet = groupBy(

      filteredComplaints,

      (item) => getGroupKey(item, "street"),

    ).slice(0, 15);



    const byService = groupBy(

      filteredComplaints,

      (item) => getGroupKey(item, "service"),

    ).slice(0, 15);



    const byCause = groupBy(

      filteredComplaints,

      (item) => getGroupKey(item, "cause"),

    ).slice(0, 15);



    const byStatus = groupBy(

      filteredComplaints,

      (item) => getGroupKey(item, "status"),

    );



    const byZone = groupBy(

      filteredComplaints,

      (item) => getGroupKey(item, "zone"),

    ).slice(0, 16);



    const byContactMethod = groupBy(

      filteredComplaints,

      (item) => getGroupKey(item, "contact_method"),

    );



    const grouped = getGroupedStats(

      filteredComplaints,

      groupByParam,

    );



    // Solo se consideran reclamos resueltos con ambas fechas válidas.
    // Los filtros activos y las restricciones de permisos ya están aplicados.
    const resolvedWithValidDates = filteredComplaints
      .map((complaint) => getResolutionDays(complaint))
      .filter((days): days is number => days !== null);

    const resolutionTimes = {
      // El promedio y la mediana solo consideran reclamos resueltos
      // con fecha de alta y fecha de resolución válidas.
      overallAverageDays:
        resolvedWithValidDates.length > 0
          ? Number(
              (
                resolvedWithValidDates.reduce((total, days) => total + days, 0) /
                resolvedWithValidDates.length
              ).toFixed(1),
            )
          : null,
      medianDays: getMedian(resolvedWithValidDates),
      resolvedWithValidDates: resolvedWithValidDates.length,
      totalComplaints: filteredComplaints.length,
      resolvedCount,
      resolvedWithoutValidDates: Math.max(
        resolvedCount - resolvedWithValidDates.length,
        0,
      ),
      notResolvedCount: Math.max(
        filteredComplaints.length - resolvedCount,
        0,
      ),
      // Para evitar promedios engañosos, una calle debe tener
      // al menos tres reclamos resueltos con fechas válidas.
      byStreet: getResolutionTimeStats(
        filteredComplaints,
        (item) => getGroupKey(item, "street"),
        10,
        3,
      ),
      byDirection: getResolutionTimeStats(
        filteredComplaints,
        (item) => getGroupKey(item, "direction"),
      ),
      byService: getResolutionTimeStats(
        filteredComplaints,
        (item) => getGroupKey(item, "service"),
        10,
      ),
    };

    const oldestInProgress = filteredComplaints

      .filter(

        (complaint) =>

          normalizeText(complaint.status) === "en proceso",

      )

      .map((complaint) => ({

        id: complaint.id,

        complaint_number: getComplaintDisplayNumber(complaint),

        complaint_date: complaint.complaint_date,

        address: normalizeValue(complaint.address),

        street_number: complaint.street_number ?? null,

        zone: normalizeValue(complaint.zone),

        status: normalizeValue(complaint.status),

        service: normalizeValue(

          getComplaintServiceName(complaint),

        ),

        cause: getComplaintCauseOrDescription(complaint),

        delay_days: getDelayDays(

          complaint.complaint_date,

        ),

      }))

      .sort((a, b) => {

        if (a.delay_days !== b.delay_days) {

          return b.delay_days - a.delay_days;

        }



        const dateA =

          new Date(a.complaint_date).getTime();

        const dateB =

          new Date(b.complaint_date).getTime();



        if (dateA !== dateB) {

          return dateA - dateB;

        }



        return (

          (a.complaint_number ?? a.id) -

          (b.complaint_number ?? b.id)

        );

      })

      .slice(0, 20);



    const detailRows =

      detailGroup && detailValue

        ? filteredComplaints

            .filter(

              (complaint) =>

                getGroupKey(

                  complaint,

                  detailGroup,

                ) ===

                normalizeValue(detailValue),

            )

            .sort((a, b) => {

              const dateA =

                new Date(

                  a.complaint_date,

                ).getTime();



              const dateB =

                new Date(

                  b.complaint_date,

                ).getTime();



              if (dateA !== dateB) {

                return dateB - dateA;

              }



              const numberA =

                getComplaintDisplayNumber(a) ?? a.id;



              const numberB =

                getComplaintDisplayNumber(b) ?? b.id;



              return numberB - numberA;

            })

        : [];



    const detailItems = detailRows.map(

      (complaint) => ({

        id: complaint.id,

        complaint_number:

          getComplaintDisplayNumber(complaint),

        complaint_date:

          complaint.complaint_date,

        address: normalizeValue(

          complaint.address,

        ),

        street_number:

          complaint.street_number ?? null,

        zone: normalizeValue(

          complaint.zone,

        ),

        status: normalizeValue(

          complaint.status,

        ),

        service: normalizeValue(

          getComplaintServiceName(complaint),

        ),

        cause: getComplaintCauseOrDescription(complaint),

      }),

    );



    return NextResponse.json({

      data: {

        total: filteredComplaints.length,

        resolvedCount,

        openCount,

        resolvedPercentage,

        groupBy: groupByParam,

        grouped,

        byDirection,

        byStreet,

        byService,

        byCause,

        byStatus,

        byZone,

        byContactMethod,

        oldestInProgress,

        resolutionTimes,

        trend,

        trendMeta: trendResult.meta,

        serviceTrend,

        detail: {

          group: detailGroup,

          value: detailValue,

          total: detailRows.length,

          items: detailItems,

        },

      },

    });

  } catch (error) {

    console.error(

      "Unexpected error in GET /api/complaints/stats:",

      error,

    );



    return NextResponse.json(

      { error: "Error interno del servidor" },

      { status: 500 },

    );

  }

}