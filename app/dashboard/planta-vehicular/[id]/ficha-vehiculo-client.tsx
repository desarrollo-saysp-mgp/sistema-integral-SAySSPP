"use client";

import {
    useCallback,
    useEffect,
    useMemo,
    useState,
} from "react";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

import {
    Activity,
    AlertTriangle,
    ArrowLeft,
    CalendarDays,
    Camera,
    Car,
    ChevronLeft,
    ChevronRight,
    CircleOff,
    Clock3,
    Edit,
    FileDown,
    FilePenLine,
    Filter,
    Gauge,
    History,
    IdCard,
    Loader2,
    MapPin,
    PlusCircle,
    Radio,
    RotateCcw,
    Truck,
    Trash2,
    UserRound,
    UsersRound,
    Wrench,
    X,
} from "lucide-react";

import { toast } from "sonner";

import type { WorkOrder } from "@/types";

import { createClient } from "@/lib/supabase/client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageLoader } from "@/components/ui/page-loader";

import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";

import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

type PdfDocument = jsPDF & {
    lastAutoTable?: {
        finalY: number;
    };
};

const loadImageAsDataUrl = (
    src: string,
    maxWidth = 700,
    quality = 0.72,
): Promise<string> => {
    return new Promise((resolve, reject) => {
        const image = new Image();

        image.crossOrigin = "anonymous";

        image.onload = () => {
            const originalWidth =
                image.naturalWidth || image.width;

            const originalHeight =
                image.naturalHeight || image.height;

            const targetWidth = Math.min(
                originalWidth,
                maxWidth,
            );

            const scale =
                originalWidth > 0
                    ? targetWidth / originalWidth
                    : 1;

            const targetHeight = Math.max(
                1,
                Math.round(originalHeight * scale),
            );

            const canvas =
                document.createElement("canvas");

            canvas.width = Math.max(
                1,
                Math.round(targetWidth),
            );

            canvas.height = targetHeight;

            const context =
                canvas.getContext("2d");

            if (!context) {
                reject(
                    new Error(
                        "No se pudo procesar la imagen.",
                    ),
                );

                return;
            }

            context.fillStyle = "#ffffff";

            context.fillRect(
                0,
                0,
                canvas.width,
                canvas.height,
            );

            context.drawImage(
                image,
                0,
                0,
                canvas.width,
                canvas.height,
            );

            resolve(
                canvas.toDataURL(
                    "image/jpeg",
                    quality,
                ),
            );
        };

        image.onerror = () => {
            reject(
                new Error(
                    "No se pudo cargar la imagen.",
                ),
            );
        };

        image.src = src;
    });
};

/* =========================================================
   TYPES
========================================================= */

type Vehicle = {
    id: string;

    code: string;
    vehicle: string;
    license_plate: string | null;

    vehicle_type: string | null;
    year: number | null;
    department: string | null;

    operational_status: string | null;

    repair_reason: string | null;
    out_of_service_reason: string | null;
    observations: string | null;

    rfid_tag: string | null;

    has_alltrack: boolean;
    has_ibutton_reader: boolean;
    has_camera: boolean;

    utilization: string | null;
    schedule: string | null;

    primary_driver_1: string | null;
    primary_driver_2: string | null;
    backup_driver: string | null;

    image_path: string | null;
    image_thumb_path: string | null;

    active: boolean;

    deactivation_date: string | null;
    deactivation_reason: string | null;

    created_at: string;
    updated_at: string;

    created_by: string | null;
    updated_by: string | null;
};

type VehicleHistoryEventType =
    | "created"
    | "updated"
    | "status_change"
    | "deactivated"
    | "reactivated";

type VehicleHistory = {
    id: string;
    vehicle_id: string;

    event_type: VehicleHistoryEventType;

    title: string;
    description: string | null;

    metadata: {
        before?: Partial<Vehicle>;
        after?: Partial<Vehicle>;
    } | null;

    performed_by: string | null;

    created_at: string;
};

type FichaVehiculoClientProps = {
    vehicle: Vehicle;
    canManage: boolean;
    isReadonly: boolean;
};

type VehicleCriticalityStatus =
    | "BUENO"
    | "REGULAR"
    | "MALO"
    | "SIN DATOS"
    | "SIN CHECKLIST"
    | "FUERA DE SERVICIO"
    | "DADO DE BAJA";

type VehicleCriticalitySummary = {
    vehicle_code: string;
    vehicle: string;
    license_plate: string;
    work_orders_count: number;
    mechanical_reliability_score: number;
    service_criticality: number;
    replacement_score: number;
    security_score: number;
    has_checklist: boolean;
    is_retired: boolean;
    total_criticality: number | null;
    notes: string;
    status_label: VehicleCriticalityStatus;
    status_display: string;
};

type AlltrackLocationData = {
    vehicle: {
        id: string;
        code: string;
        name: string;
        license_plate: string | null;
        alltrack_vehicle_id:
            | string
            | number
            | null;
    };
    position: {
        latitude: number | null;
        longitude: number | null;
        status: string | null;
        speed: number | null;
        driver: string | null;
        date: string | null;
        time: string | null;
        address: string | null;
        odometer: string | number | null;
        hourmeter: string | number | null;
        heading: number | null;
        timeout: number | null;
    };
};

type AlltrackLocationResponse = {
    meta?: {
        alltrack_token_cache?: boolean;
    };
    data?: AlltrackLocationData;
    error?: string;
};


type AlltrackReportDailyActivity = {
    date: string;
    has_activity: boolean;
    sessions_count: number;
    session_seconds: number;
    session_time: string;
    idle_seconds: number;
    idle_time: string;
    movement_seconds: number;
    movement_time: string;
    distance_km: number;
    distance_meters: number;
};

type AlltrackReportRoutePoint = {
    lat: number;
    lon: number;
    date: string | null;
    time: string | null;
    timestamp: string | null;
    speed: number | null;
    odometer: string | number | null;
    driver: string | null;
};

type AlltrackReportData = {
    vehicle: {
        id: string;
        code: string;
        name: string;
        license_plate: string | null;
        department: string | null;
        primary_driver_1: string | null;
        primary_driver_2: string | null;
        backup_driver: string | null;
        alltrack_vehicle_id: string | null;
    };
    period: {
        from: string;
        to: string;
    };
    summary: {
        session_seconds: number;
        session_time: string;
        idle_seconds: number;
        idle_time: string;
        movement_seconds: number;
        movement_time: string;
        distance_km: number;
        distance_meters: number;
        movement_percent: number;
        idle_percent: number;
    };
    daily_activity: AlltrackReportDailyActivity[];
    route: {
        segments: number;
        points: AlltrackReportRoutePoint[];
        paths?: AlltrackReportRoutePoint[][];
    } | null;
};

type AlltrackReportResponse = {
    meta?: {
        alltrack_token_cache?: boolean;
        route_included?: boolean;
        range_days?: number;
        distance_unit?: string;
        route_points_sorted?: boolean;
        route_points_count?: number;
    };
    data?: AlltrackReportData;
    error?: string;
};


type AlltrackRoutePeriod = {
    key: string;
    label: string;
    from: string;
    to: string;
};

type AlltrackWeeklyRoute =
    AlltrackRoutePeriod & {
        loading: boolean;
        error: string | null;
        data: AlltrackReportData | null;
    };

type ChangedField = {
    key: keyof Vehicle;
    label: string;
    before: unknown;
    after: unknown;
    type?: "text" | "boolean" | "date" | "status";
};

/* =========================================================
   CONSTANTES
========================================================= */

const HISTORY_PAGE_SIZE = 10;

const HISTORY_ALL = "all";

const VEHICLE_FIELDS: Array<{
    key: keyof Vehicle;
    label: string;
    type?: "text" | "boolean" | "date" | "status";
}> = [
        {
            key: "code",
            label: "Código",
        },
        {
            key: "vehicle",
            label: "Vehículo",
        },
        {
            key: "license_plate",
            label: "Dominio",
        },
        {
            key: "vehicle_type",
            label: "Tipo de vehículo",
        },
        {
            key: "year",
            label: "Año",
        },
        {
            key: "department",
            label: "Dirección",
        },
        {
            key: "operational_status",
            label: "Estado operativo",
            type: "status",
        },
        {
            key: "repair_reason",
            label: "Motivo de reparación",
        },
        {
            key: "out_of_service_reason",
            label: "Motivo fuera de servicio",
        },
        {
            key: "observations",
            label: "Observaciones",
        },
        {
            key: "rfid_tag",
            label: "TAG RFID",
        },
        {
            key: "has_alltrack",
            label: "ALLTRACK",
            type: "boolean",
        },
        {
            key: "has_ibutton_reader",
            label: "Lector iButton",
            type: "boolean",
        },
        {
            key: "has_camera",
            label: "Cámara",
            type: "boolean",
        },
        {
            key: "utilization",
            label: "Utilización",
        },
        {
            key: "schedule",
            label: "Franja horaria",
        },
        {
            key: "primary_driver_1",
            label: "Chofer titular 1",
        },
        {
            key: "primary_driver_2",
            label: "Chofer titular 2",
        },
        {
            key: "backup_driver",
            label: "Chofer suplente",
        },
        {
            key: "active",
            label: "Situación",
            type: "boolean",
        },
        {
            key: "deactivation_date",
            label: "Fecha de baja",
            type: "date",
        },
        {
            key: "deactivation_reason",
            label: "Motivo de baja",
        },
    ];

const HISTORY_TYPE_OPTIONS: Array<{
    value: VehicleHistoryEventType;
    label: string;
}> = [
        {
            value: "created",
            label: "Alta / incorporación",
        },
        {
            value: "updated",
            label: "Modificación de datos",
        },
        {
            value: "status_change",
            label: "Cambio de estado",
        },
        {
            value: "deactivated",
            label: "Baja",
        },
        {
            value: "reactivated",
            label: "Reactivación",
        },
    ];

/* =========================================================
   HELPERS
========================================================= */

const normalizeText = (value: unknown) =>
    String(value || "")
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");

const normalizeVehicleCode = (
    value: unknown,
) =>
    normalizeText(value).replace(
        /[\s.\-]/g,
        "",
    );

const getCriticalityBadgeClass = (
    status?: string | null,
) => {
    const normalized =
        normalizeText(status);

    if (
        normalized === "critico" ||
        normalized === "malo"
    ) {
        return "border-red-200 bg-red-100 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300";
    }

    if (normalized === "regular") {
        return "border-yellow-200 bg-yellow-100 text-yellow-800 dark:border-yellow-900 dark:bg-yellow-950/30 dark:text-yellow-300";
    }

    if (normalized === "bueno") {
        return "border-green-200 bg-green-100 text-green-800 dark:border-green-900 dark:bg-green-950/30 dark:text-green-300";
    }

    if (
        normalized ===
        "sin checklist"
    ) {
        return "border-orange-200 bg-orange-100 text-orange-800 dark:border-orange-900 dark:bg-orange-950/30 dark:text-orange-300";
    }

    if (
        normalized ===
        "dado de baja"
    ) {
        return "border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300";
    }

    return "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300";
};

const getStatusLabel = (
    status?: string | null,
) => {
    const normalized = normalizeText(status);

    if (!normalized) {
        return "Sin estado";
    }

    if (normalized.includes("fuera")) {
        return "Fuera de servicio";
    }

    if (normalized.includes("reparacion")) {
        return "En reparación";
    }

    if (normalized.includes("arreglos")) {
        return "En funcionamiento con arreglos pendientes";
    }

    if (
        normalized.includes("funcionando") ||
        normalized.includes("funcionamiento")
    ) {
        return "Funcionando";
    }

    return String(status);
};

const getStatusBadgeClass = (
    status?: string | null,
) => {
    const normalized = normalizeText(status);

    if (normalized.includes("fuera")) {
        return "border-red-200 bg-red-100 text-red-800";
    }

    if (normalized.includes("reparacion")) {
        return "border-yellow-200 bg-yellow-100 text-yellow-800";
    }

    if (normalized.includes("arreglos")) {
        return "border-orange-200 bg-orange-100 text-orange-800";
    }

    if (
        normalized.includes("funcionando") ||
        normalized.includes("funcionamiento")
    ) {
        return "border-green-200 bg-green-100 text-green-800";
    }

    return "border-slate-200 bg-slate-100 text-slate-700";
};

const formatBoolean = (
    value?: boolean | null,
) => {
    if (value === null || value === undefined) {
        return "Sin dato";
    }

    return value ? "Sí" : "No";
};

const formatDate = (
    value?: string | null,
) => {
    if (!value) return "-";

    const [year, month, day] = value
        .slice(0, 10)
        .split("-")
        .map(Number);

    if (!year || !month || !day) {
        return value;
    }

    return new Date(
        year,
        month - 1,
        day,
    ).toLocaleDateString("es-AR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
    });
};

const formatDateTime = (
    value?: string | null,
) => {
    if (!value) return "-";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return value;
    }

    return date.toLocaleString("es-AR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
};

const isMaintenanceWorkOrder = (
    order: WorkOrder,
) => {
    return (
        normalizeText(
            order.failure_type,
        ).includes("mantenimiento") ||
        normalizeText(
            order.repair_type,
        ).includes("mantenimiento")
    );
};

const getSixMonthsAgoDate = () => {
    const date = new Date();

    date.setMonth(
        date.getMonth() - 6,
    );

    const year =
        date.getFullYear();

    const month = String(
        date.getMonth() + 1,
    ).padStart(2, "0");

    const day = String(
        date.getDate(),
    ).padStart(2, "0");

    return `${year}-${month}-${day}`;
};

const getWorkOrderDateValue = (
    value?: string | null,
) => {
    if (!value) {
        return 0;
    }

    const [year, month, day] =
        value
            .slice(0, 10)
            .split("-")
            .map(Number);

    if (!year || !month || !day) {
        return 0;
    }

    return new Date(
        year,
        month - 1,
        day,
    ).getTime();
};

const getWorkOrderSummary = (
    order: WorkOrder,
) => {
    const observation =
        String(
            order.observations || "",
        ).trim();

    if (observation) {
        return observation.replace(
            /\n?\[\[amount_currency:(ARS|USD)\]\]/g,
            "",
        ).trim();
    }

    const failureReport =
        String(
            order.failure_report || "",
        ).trim();

    if (failureReport) {
        return failureReport;
    }

    const failureType =
        String(
            order.failure_type || "",
        ).trim();

    if (failureType) {
        return failureType;
    }

    return "Sin detalle";
};

const getTodayDate = () => {
    const now = new Date();

    const year = now.getFullYear();

    const month = String(
        now.getMonth() + 1,
    ).padStart(2, "0");

    const day = String(
        now.getDate(),
    ).padStart(2, "0");

    return `${year}-${month}-${day}`;
};


const getInclusiveDaysBetween = (
    from: string,
    to: string,
) => {
    if (!from || !to) return 0;

    const fromDate = new Date(
        `${from}T00:00:00`,
    );

    const toDate = new Date(
        `${to}T00:00:00`,
    );

    if (
        Number.isNaN(fromDate.getTime()) ||
        Number.isNaN(toDate.getTime())
    ) {
        return 0;
    }

    return (
        Math.floor(
            (toDate.getTime() -
                fromDate.getTime()) /
                86_400_000,
        ) + 1
    );
};


const addDaysToIsoDate = (
    value: string,
    days: number,
) => {
    const date = new Date(
        `${value}T00:00:00Z`,
    );

    date.setUTCDate(
        date.getUTCDate() + days,
    );

    return date
        .toISOString()
        .slice(0, 10);
};

const buildAlltrackRoutePeriods = (
    from: string,
    to: string,
): AlltrackRoutePeriod[] => {
    const totalDays =
        getInclusiveDaysBetween(
            from,
            to,
        );

    if (totalDays <= 0) {
        return [];
    }

    const periods: AlltrackRoutePeriod[] = [];

    let periodFrom = from;
    let periodNumber = 1;

    while (periodFrom <= to) {
        /*
         * Para un período mensual hacemos 3 bloques de 7 días
         * y el cuarto toma todo el remanente. Así, un mes de
         * 31 días queda 01-07, 08-14, 15-21 y 22-31.
         */
        const periodTo =
            periodNumber < 4
                ? [
                      addDaysToIsoDate(
                          periodFrom,
                          6,
                      ),
                      to,
                  ].sort()[0]
                : to;

        periods.push({
            key: `${periodFrom}_${periodTo}`,
            label: `Período ${periodNumber}`,
            from: periodFrom,
            to: periodTo,
        });

        if (periodTo >= to) {
            break;
        }

        periodFrom =
            addDaysToIsoDate(
                periodTo,
                1,
            );

        periodNumber += 1;

        if (periodNumber > 4) {
            break;
        }
    }

    return periods;
};


/** Métricas GPS estimadas únicamente para la barredora B.6.
 * No permiten confirmar el encendido de los cepillos ni la ejecución real del barrido.
 * Un intervalo mayor a 5 minutos se considera sin cobertura suficiente.
 */
type SweeperGpsMetrics = {
    slowSeconds: number;
    transferSeconds: number;
    stationarySeconds: number;
    classifiedSeconds: number;
    points: number;
    periodsWithData: number;
};

const isB6Sweeper = (code: string, plate: string | null) =>
    normalizeVehicleCode(code) === "b6" &&
    String(plate || "").replace(/[\s-]/g, "").toUpperCase() === "AB564HJ";

const sweeperTime = (seconds: number) => {
    const total = Math.max(0, Math.round(seconds));
    return [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60]
        .map((v) => String(v).padStart(2, "0"))
        .join(":");
};

const sweeperGpsTimestamp = (point: AlltrackReportRoutePoint): number | null => {
    const text = String(point.timestamp || "").trim() ||
        `${point.date || ""} ${point.time || ""}`.trim();
    const match = text.match(/^(\d{2})-(\d{2})-(\d{4})[ T](\d{2}):(\d{2}):(\d{2})$/);
    const iso = match
        ? `${match[3]}-${match[2]}-${match[1]}T${match[4]}:${match[5]}:${match[6]}-03:00`
        : /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.test(text)
          ? `${text.replace(" ", "T")}-03:00`
          : text;
    const value = Date.parse(iso);
    return Number.isFinite(value) ? value : null;
};

const sweeperDistanceMeters = (a: AlltrackReportRoutePoint, b: AlltrackReportRoutePoint) => {
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad;
    const dLon = (b.lon - a.lon) * rad;
    const h = Math.sin(dLat / 2) ** 2 +
        Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
};

const classifySweeperGps = (periods: AlltrackWeeklyRoute[]): SweeperGpsMetrics => {
    const result: SweeperGpsMetrics = {
        slowSeconds: 0, transferSeconds: 0, stationarySeconds: 0,
        classifiedSeconds: 0, points: 0, periodsWithData: 0,
    };
    for (const period of periods) {
        const route = period.data?.route;
        if (!route) continue;
        const paths = route.paths?.length ? route.paths : [route.points];
        let hasPoints = false;
        for (const path of paths) {
            result.points += path.length;
            if (path.length > 1) hasPoints = true;
            for (let index = 1; index < path.length; index++) {
                const a = path[index - 1];
                const b = path[index];
                const ta = sweeperGpsTimestamp(a);
                const tb = sweeperGpsTimestamp(b);
                if (ta === null || tb === null) continue;
                const seconds = (tb - ta) / 1000;
                if (seconds <= 0 || seconds > 300) continue;
                if (![a.lat, a.lon, b.lat, b.lon].every(Number.isFinite)) continue;
                const meters = sweeperDistanceMeters(a, b);
                const derivedSpeed = meters / seconds * 3.6;
                if (!Number.isFinite(derivedSpeed) || derivedSpeed > 120) continue;
                // Se combina desplazamiento efectivo y velocidad GPS para evitar falsos
                // detenidos (y descartar temblores de GPS de pocos metros).
                const speed = typeof b.speed === "number" && Number.isFinite(b.speed)
                    ? b.speed : derivedSpeed;
                if (meters >= 8 || speed > 1) {
                    if (speed <= 10 && derivedSpeed <= 15) result.slowSeconds += seconds;
                    else result.transferSeconds += seconds;
                } else {
                    result.stationarySeconds += seconds;
                }
                result.classifiedSeconds += seconds;
            }
        }
        if (hasPoints) result.periodsWithData += 1;
    }
    return result;
};

const downsampleRoutePoints = (
    points: AlltrackReportRoutePoint[],
    maxPoints = 1400,
) => {
    if (points.length <= maxPoints) {
        return points;
    }

    const step =
        Math.ceil(
            points.length / maxPoints,
        );

    const sampled =
        points.filter(
            (_, index) =>
                index % step === 0,
        );

    const lastPoint =
        points[points.length - 1];

    if (
        sampled[
            sampled.length - 1
        ] !== lastPoint
    ) {
        sampled.push(lastPoint);
    }

    return sampled;
};

const buildAlltrackRouteMapHtml = (
    points: AlltrackReportRoutePoint[],
    paths?: AlltrackReportRoutePoint[][],
) => {
    const sourcePaths =
        paths &&
        paths.length > 0
            ? paths
            : [points];

    const sampledPaths =
        sourcePaths
            .map((path) =>
                downsampleRoutePoints(
                    path,
                    900,
                ).map((point) => [
                    point.lat,
                    point.lon,
                ]),
            )
            .filter(
                (path) =>
                    path.length > 0,
            );

    const serializedPaths =
        JSON.stringify(
            sampledPaths,
        ).replace(
            /</g,
            "\u003c",
        );

    return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    html, body, #map { height: 100%; margin: 0; }
    body { background: #f8fafc; }
    .leaflet-control-attribution { font-size: 10px; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"><\/script>
  <script>
    const paths = ${serializedPaths};
    const map = L.map('map', { zoomControl: true });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    const allLatLngs = paths.flat();

    if (allLatLngs.length > 0) {
      const group = L.featureGroup().addTo(map);

      paths.forEach((path) => {
        if (path.length < 2) return;

        L.polyline(path, {
          color: '#2563eb',
          weight: 5,
          opacity: 0.95
        }).addTo(group);
      });

      L.circleMarker(allLatLngs[0], {
        radius: 7,
        color: '#059669',
        fillColor: '#10b981',
        fillOpacity: 1,
        weight: 2
      }).addTo(group).bindTooltip('Inicio');

      L.circleMarker(allLatLngs[allLatLngs.length - 1], {
        radius: 7,
        color: '#db2777',
        fillColor: '#ff4fb8',
        fillOpacity: 1,
        weight: 2
      }).addTo(group).bindTooltip('Fin');

      map.fitBounds(group.getBounds(), {
        padding: [8, 8],
        maxZoom: 18
      });
    } else {
      map.setView([-35.66, -63.76], 12);
    }
  <\/script>
</body>
</html>`;
};

const loadCorsImage = (
    src: string,
): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
        const image =
            new Image();

        image.crossOrigin =
            "anonymous";

        image.onload = () =>
            resolve(image);

        image.onerror = () =>
            reject(
                new Error(
                    `No se pudo cargar ${src}`,
                ),
            );

        image.src = src;
    });

const projectOsmPoint = (
    lat: number,
    lon: number,
    zoom: number,
) => {
    const tileSize = 256;

    const scale =
        tileSize *
        Math.pow(
            2,
            zoom,
        );

    const boundedLat =
        Math.max(
            -85.05112878,
            Math.min(
                85.05112878,
                lat,
            ),
        );

    const sin =
        Math.sin(
            (boundedLat *
                Math.PI) /
                180,
        );

    return {
        x:
            ((lon + 180) /
                360) *
            scale,
        y:
            (0.5 -
                Math.log(
                    (1 + sin) /
                        (1 - sin),
                ) /
                    (4 *
                        Math.PI)) *
            scale,
    };
};

const getRouteMapZoom = (
    points: AlltrackReportRoutePoint[],
    width: number,
    height: number,
    padding = 18,
) => {
    for (
        let zoom = 17;
        zoom >= 8;
        zoom -= 1
    ) {
        const projected = points.map(
            (point) =>
                projectOsmPoint(
                    point.lat,
                    point.lon,
                    zoom,
                ),
        );

        const xs = projected.map(
            (point) => point.x,
        );
        const ys = projected.map(
            (point) => point.y,
        );

        const routeWidth =
            Math.max(...xs) -
            Math.min(...xs);
        const routeHeight =
            Math.max(...ys) -
            Math.min(...ys);

        if (
            routeWidth <=
                width - padding * 2 &&
            routeHeight <=
                height - padding * 2
        ) {
            return zoom;
        }
    }

    return 8;
};

const renderAlltrackRouteMapToDataUrl = async (
    points: AlltrackReportRoutePoint[],
    width = 2400,
    height = 1350,
    paths?: AlltrackReportRoutePoint[][],
): Promise<string | null> => {
    if (points.length < 2) {
        return null;
    }

    const sourcePaths =
        paths &&
        paths.length > 0
            ? paths
            : [points];

    const sampledPaths =
        sourcePaths
            .map((path) =>
                downsampleRoutePoints(
                    path,
                    900,
                ),
            )
            .filter(
                (path) =>
                    path.length > 0,
            );

    const sampled =
        sampledPaths.flat();

    const zoom = getRouteMapZoom(
        sampled,
        width,
        height,
    );

    const projectedPaths =
        sampledPaths.map(
            (path) =>
                path.map(
                    (point) => ({
                        ...projectOsmPoint(
                            point.lat,
                            point.lon,
                            zoom,
                        ),
                        source: point,
                    }),
                ),
        );

    const projected =
        projectedPaths.flat();

    const xs = projected.map(
        (point) => point.x,
    );
    const ys = projected.map(
        (point) => point.y,
    );

    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    const centerX =
        (minX + maxX) / 2;
    const centerY =
        (minY + maxY) / 2;

    const originX =
        centerX - width / 2;
    const originY =
        centerY - height / 2;

    const canvas =
        document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const context =
        canvas.getContext("2d");

    if (!context) {
        return null;
    }

    context.fillStyle = "#f8fafc";
    context.fillRect(
        0,
        0,
        width,
        height,
    );

    const tileSize = 256;
    const tileCount = Math.pow(
        2,
        zoom,
    );

    const startTileX = Math.floor(
        originX / tileSize,
    );
    const endTileX = Math.floor(
        (originX + width) /
            tileSize,
    );
    const startTileY = Math.floor(
        originY / tileSize,
    );
    const endTileY = Math.floor(
        (originY + height) /
            tileSize,
    );

    const tileRequests: Array<
        Promise<void>
    > = [];

    for (
        let tileX = startTileX;
        tileX <= endTileX;
        tileX += 1
    ) {
        for (
            let tileY = startTileY;
            tileY <= endTileY;
            tileY += 1
        ) {
            if (
                tileY < 0 ||
                tileY >= tileCount
            ) {
                continue;
            }

            const wrappedX =
                ((tileX % tileCount) +
                    tileCount) %
                tileCount;

            const tileUrl =
                `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${tileY}.png`;

            tileRequests.push(
                loadCorsImage(tileUrl)
                    .then((image) => {
                        context.drawImage(
                            image,
                            tileX *
                                tileSize -
                                originX,
                            tileY *
                                tileSize -
                                originY,
                            tileSize,
                            tileSize,
                        );
                    })
                    .catch(() => {
                        // Si falla un tile puntual dejamos el fondo claro.
                    }),
            );
        }
    }

    await Promise.all(
        tileRequests,
    );

    context.save();
    context.lineJoin = "round";
    context.lineCap = "round";
    context.strokeStyle = "#2563eb";
    context.lineWidth = 8;
    context.globalAlpha = 0.98;

    projectedPaths.forEach(
        (path) => {
            if (
                path.length <
                2
            ) {
                return;
            }

            context.beginPath();

            path.forEach(
                (point, index) => {
                    const x =
                        point.x -
                        originX;
                    const y =
                        point.y -
                        originY;

                    if (index === 0) {
                        context.moveTo(
                            x,
                            y,
                        );
                    } else {
                        context.lineTo(
                            x,
                            y,
                        );
                    }
                },
            );

            context.stroke();
        },
    );

    context.restore();

    const drawMarker = (
        x: number,
        y: number,
        fill: string,
        stroke: string,
    ) => {
        context.beginPath();
        context.arc(
            x,
            y,
            10,
            0,
            Math.PI * 2,
        );
        context.fillStyle = fill;
        context.fill();
        context.lineWidth = 4;
        context.strokeStyle = stroke;
        context.stroke();
    };

    const first = projected[0];
    const last =
        projected[
            projected.length - 1
        ];

    drawMarker(
        first.x - originX,
        first.y - originY,
        "#10b981",
        "#047857",
    );
    drawMarker(
        last.x - originX,
        last.y - originY,
        "#ff4fb8",
        "#be185d",
    );

    /*
     * ZOOM INTELIGENTE PARA EL PDF
     * -----------------------------------------
     * El zoom de OSM trabaja por niveles enteros. Eso hace que,
     * en algunos períodos, el nivel siguiente ya no entre y el
     * nivel elegido deje demasiado "aire" alrededor del recorrido.
     *
     * Para solucionarlo SIN perder ningún punto:
     * 1. renderizamos el mapa completo como hasta ahora;
     * 2. calculamos el rectángulo real ocupado por TODO el recorrido;
     * 3. recortamos solamente el espacio sobrante;
     * 4. respetamos la relación 16:9 del mapa final.
     *
     * De esta forma ningún tramo queda afuera, pero los períodos
     * con recorridos más concentrados quedan mucho más acercados.
     */
    const routeCanvasPoints =
        projected.map((point) => ({
            x: point.x - originX,
            y: point.y - originY,
        }));

    const routeXs =
        routeCanvasPoints.map(
            (point) => point.x,
        );
    const routeYs =
        routeCanvasPoints.map(
            (point) => point.y,
        );

    const routeMinX =
        Math.min(...routeXs);
    const routeMaxX =
        Math.max(...routeXs);
    const routeMinY =
        Math.min(...routeYs);
    const routeMaxY =
        Math.max(...routeYs);

    // Margen visual alrededor de TODO el trayecto.
    const routePadding = 55;

    let cropLeft =
        Math.max(
            0,
            routeMinX -
                routePadding,
        );
    let cropTop =
        Math.max(
            0,
            routeMinY -
                routePadding,
        );
    let cropRight =
        Math.min(
            width,
            routeMaxX +
                routePadding,
        );
    let cropBottom =
        Math.min(
            height,
            routeMaxY +
                routePadding,
        );

    let cropWidth =
        Math.max(
            1,
            cropRight -
                cropLeft,
        );
    let cropHeight =
        Math.max(
            1,
            cropBottom -
                cropTop,
        );

    const targetAspect =
        width / height;

    /*
     * Expandimos el recorte, nunca lo achicamos, para conservar
     * todos los puntos y mantener la misma proporción del PDF.
     */
    if (
        cropWidth /
            cropHeight >
        targetAspect
    ) {
        const desiredHeight =
            cropWidth /
            targetAspect;
        const extra =
            desiredHeight -
            cropHeight;

        cropTop -= extra / 2;
        cropBottom += extra / 2;
    } else {
        const desiredWidth =
            cropHeight *
            targetAspect;
        const extra =
            desiredWidth -
            cropWidth;

        cropLeft -= extra / 2;
        cropRight += extra / 2;
    }

    /*
     * Si al expandir chocamos con un borde del canvas, movemos
     * el rectángulo manteniendo su tamaño todo lo posible.
     */
    if (cropLeft < 0) {
        cropRight -= cropLeft;
        cropLeft = 0;
    }

    if (cropTop < 0) {
        cropBottom -= cropTop;
        cropTop = 0;
    }

    if (cropRight > width) {
        const overflow =
            cropRight -
            width;
        cropLeft -= overflow;
        cropRight = width;
    }

    if (cropBottom > height) {
        const overflow =
            cropBottom -
            height;
        cropTop -= overflow;
        cropBottom = height;
    }

    cropLeft =
        Math.max(
            0,
            cropLeft,
        );
    cropTop =
        Math.max(
            0,
            cropTop,
        );

    cropWidth =
        Math.max(
            1,
            cropRight -
                cropLeft,
        );
    cropHeight =
        Math.max(
            1,
            cropBottom -
                cropTop,
        );

    /*
     * Sólo aplicamos el recorte cuando realmente mejora el mapa.
     * En períodos como el primero, que ya estaba bien encuadrado,
     * prácticamente se conserva el encuadre original.
     */
    const widthOccupancy =
        cropWidth / width;
    const heightOccupancy =
        cropHeight / height;

    const shouldCrop =
        widthOccupancy < 0.94 ||
        heightOccupancy < 0.94;

    const outputCanvas =
        document.createElement(
            "canvas",
        );

    outputCanvas.width =
        width;
    outputCanvas.height =
        height;

    const outputContext =
        outputCanvas.getContext(
            "2d",
        );

    if (!outputContext) {
        return canvas.toDataURL(
            "image/jpeg",
            0.9,
        );
    }

    outputContext.fillStyle =
        "#f8fafc";
    outputContext.fillRect(
        0,
        0,
        width,
        height,
    );

    if (shouldCrop) {
        outputContext.drawImage(
            canvas,
            cropLeft,
            cropTop,
            cropWidth,
            cropHeight,
            0,
            0,
            width,
            height,
        );
    } else {
        outputContext.drawImage(
            canvas,
            0,
            0,
        );
    }

    /*
     * La atribución se vuelve a dibujar luego del recorte,
     * para que siempre quede visible en la esquina inferior.
     */
    outputContext.fillStyle =
        "rgba(255,255,255,0.88)";
    outputContext.fillRect(
        12,
        height - 34,
        275,
        24,
    );
    outputContext.fillStyle =
        "#475569";
    outputContext.font =
        "16px Arial, sans-serif";
    outputContext.fillText(
        "© OpenStreetMap contributors",
        20,
        height - 17,
    );

    return outputCanvas.toDataURL(
        "image/jpeg",
        0.9,
    );
};

const getComparableValue = (
    value: unknown,
) => {
    if (value === null || value === undefined) {
        return null;
    }

    if (typeof value === "string") {
        return value.trim();
    }

    return value;
};

const valuesAreDifferent = (
    before: unknown,
    after: unknown,
) => {
    return (
        JSON.stringify(
            getComparableValue(before),
        ) !==
        JSON.stringify(
            getComparableValue(after),
        )
    );
};

const getChangedFields = (
    event: VehicleHistory,
): ChangedField[] => {
    const before =
        event.metadata?.before;

    const after =
        event.metadata?.after;

    if (!before || !after) {
        return [];
    }

    return VEHICLE_FIELDS.flatMap(
        (field) => {
            const beforeValue =
                before[field.key];

            const afterValue =
                after[field.key];

            if (
                !valuesAreDifferent(
                    beforeValue,
                    afterValue,
                )
            ) {
                return [];
            }

            return [
                {
                    key: field.key,
                    label: field.label,
                    before: beforeValue,
                    after: afterValue,
                    type: field.type,
                },
            ];
        },
    );
};

const formatHistoryValue = (
    value: unknown,
    type?: ChangedField["type"],
) => {
    if (
        value === null ||
        value === undefined ||
        value === ""
    ) {
        return "Sin dato";
    }

    if (type === "boolean") {
        return formatBoolean(
            Boolean(value),
        );
    }

    if (type === "date") {
        return formatDate(
            String(value),
        );
    }

    if (type === "status") {
        return getStatusLabel(
            String(value),
        );
    }

    return String(value);
};

/* =========================================================
   COMPONENT PRINCIPAL
========================================================= */

export function FichaVehiculoClient({
    vehicle,
    canManage,
    isReadonly,
}: FichaVehiculoClientProps) {
    const router = useRouter();
    const pathname = usePathname();

    const [
        navigationLoading,
        setNavigationLoading,
    ] = useState(false);

    const [
        isExportingPdf,
        setIsExportingPdf,
    ] = useState(false);

    const [
        isExportingAlltrackPdf,
        setIsExportingAlltrackPdf,
    ] = useState(false);

    useEffect(() => {
        setNavigationLoading(false);
    }, [pathname]);

    const navigateWithLoader = (
        href: string,
    ) => {
        if (pathname === href) {
            return;
        }

        setNavigationLoading(true);
        router.push(href);
    };

    const handleEditVehicle = () => {
        navigateWithLoader(
            `/dashboard/planta-vehicular/${vehicle.id}/editar`,
        );
    };

    /* =======================================================
       RASTREO ALLTRACK
    ======================================================= */

    const [
        trackingOpen,
        setTrackingOpen,
    ] = useState(false);

    const [
        trackingLoading,
        setTrackingLoading,
    ] = useState(false);

    const [
        trackingError,
        setTrackingError,
    ] = useState<string | null>(
        null,
    );

    const [
        trackingData,
        setTrackingData,
    ] = useState<
        AlltrackLocationData | null
    >(null);

    const fetchTrackingLocation =
        useCallback(async () => {
            if (
                trackingLoading ||
                !vehicle.has_alltrack
            ) {
                return;
            }

            try {
                setTrackingLoading(
                    true,
                );

                setTrackingError(
                    null,
                );

                const response =
                    await fetch(
                        `/api/alltrack/location/${encodeURIComponent(
                            vehicle.code,
                        )}`,
                        {
                            method: "GET",
                            cache: "no-store",
                        },
                    );

                const result =
                    (await response.json()) as AlltrackLocationResponse;

                if (
                    !response.ok ||
                    !result.data
                ) {
                    throw new Error(
                        result.error ||
                            "No se pudo obtener la ubicación del vehículo.",
                    );
                }

                setTrackingData(
                    result.data,
                );
            } catch (error) {
                console.error(
                    `Error rastreando ${vehicle.code}:`,
                    error,
                );

                setTrackingError(
                    error instanceof Error
                        ? error.message
                        : "No se pudo obtener la ubicación del vehículo.",
                );
            } finally {
                setTrackingLoading(
                    false,
                );
            }
        }, [
            trackingLoading,
            vehicle.code,
            vehicle.has_alltrack,
        ]);

    const handleOpenTracking =
        () => {
            setTrackingOpen(true);

            void fetchTrackingLocation();
        };

    const trackingPosition =
        trackingData?.position;

    const hasTrackingCoordinates =
        typeof trackingPosition?.latitude ===
            "number" &&
        typeof trackingPosition?.longitude ===
            "number";

    const trackingMapUrl =
        hasTrackingCoordinates
            ? (() => {
                const latitude =
                    trackingPosition
                        ?.latitude as number;

                const longitude =
                    trackingPosition
                        ?.longitude as number;

                const delta = 0.008;

                const bbox = [
                    longitude - delta,
                    latitude - delta,
                    longitude + delta,
                    latitude + delta,
                ].join(",");

                const params =
                    new URLSearchParams({
                        bbox,
                        layer: "mapnik",
                        marker: `${latitude},${longitude}`,
                    });

                return `https://www.openstreetmap.org/export/embed.html?${params.toString()}`;
            })()
            : null;

    const trackingExternalMapUrl =
        hasTrackingCoordinates
            ? `https://www.openstreetmap.org/?mlat=${trackingPosition?.latitude}&mlon=${trackingPosition?.longitude}#map=17/${trackingPosition?.latitude}/${trackingPosition?.longitude}`
            : null;

    /* =======================================================
       INFORME ALLTRACK
    ======================================================= */

    /*
     * Cache corto en el navegador.
     * Si se vuelve a abrir el mismo vehículo/período no volvemos
     * a pedir todo a Alltrack inmediatamente.
     */
    const ALLTRACK_REPORT_CACHE_TTL =
        10 * 60 * 1000;

    const ALLTRACK_ROUTE_CACHE_TTL =
        5 * 60 * 1000;

    const readAlltrackSessionCache = <T,>(
        key: string,
        ttl: number,
    ): T | null => {
        try {
            const raw =
                sessionStorage.getItem(
                    key,
                );

            if (!raw) {
                return null;
            }

            const parsed = JSON.parse(
                raw,
            ) as {
                savedAt: number;
                data: T;
            };

            if (
                !parsed?.savedAt ||
                Date.now() -
                    parsed.savedAt >
                    ttl
            ) {
                sessionStorage.removeItem(
                    key,
                );
                return null;
            }

            return parsed.data;
        } catch {
            return null;
        }
    };

    const writeAlltrackSessionCache = <T,>(
        key: string,
        data: T,
    ) => {
        try {
            sessionStorage.setItem(
                key,
                JSON.stringify({
                    savedAt:
                        Date.now(),
                    data,
                }),
            );
        } catch {
            // Si el navegador no permite cache o supera cuota,
            // simplemente continuamos sin cache.
        }
    };

    const [
        alltrackReportOpen,
        setAlltrackReportOpen,
    ] = useState(false);

    const [
        alltrackReportLoading,
        setAlltrackReportLoading,
    ] = useState(false);

    const [
        alltrackReportError,
        setAlltrackReportError,
    ] = useState<string | null>(null);

    const [
        alltrackReportData,
        setAlltrackReportData,
    ] = useState<AlltrackReportData | null>(
        null,
    );

    const [
        alltrackReportFrom,
        setAlltrackReportFrom,
    ] = useState(getTodayDate());

    const [
        alltrackReportTo,
        setAlltrackReportTo,
    ] = useState(getTodayDate());

    const [
        alltrackWeeklyRoutes,
        setAlltrackWeeklyRoutes,
    ] = useState<AlltrackWeeklyRoute[]>([]);

    const [
        alltrackWeeklyRoutesLoading,
        setAlltrackWeeklyRoutesLoading,
    ] = useState(false);

    const fetchAlltrackWeeklyRoutes =
        useCallback(
            async (
                from: string,
                to: string,
            ) => {
                const periods =
                    buildAlltrackRoutePeriods(
                        from,
                        to,
                    );

                if (periods.length === 0) {
                    setAlltrackWeeklyRoutes(
                        [],
                    );
                    return;
                }

                const initialPeriods =
                    periods.map(
                        (period) => {
                            const cacheKey =
                                `alltrack-route-stable-v1:${vehicle.code}:${period.from}:${period.to}`;

                            const cached =
                                readAlltrackSessionCache<AlltrackReportData>(
                                    cacheKey,
                                    ALLTRACK_ROUTE_CACHE_TTL,
                                );

                            return {
                                ...period,
                                loading:
                                    !cached,
                                error: null,
                                data:
                                    cached,
                            };
                        },
                    );

                setAlltrackWeeklyRoutes(
                    initialPeriods,
                );

                const missingPeriods =
                    initialPeriods.filter(
                        (period) =>
                            !period.data,
                    );

                if (
                    missingPeriods.length ===
                    0
                ) {
                    setAlltrackWeeklyRoutesLoading(
                        false,
                    );
                    return;
                }

                setAlltrackWeeklyRoutesLoading(
                    true,
                );

                try {
                    /*
                     * Antes los 4 bloques se consultaban en serie.
                     * Ahora se piden en paralelo. Así un informe mensual
                     * tarda aproximadamente lo que tarda el bloque más
                     * lento, no la suma de los cuatro.
                     */
                    await Promise.allSettled(
                        missingPeriods.map(
                            async (
                                period,
                            ) => {
                                try {
                                    const params =
                                        new URLSearchParams({
                                            from: period.from,
                                            to: period.to,
                                            includeRoute:
                                                "1",
                                        });

                                    const response =
                                        await fetch(
                                            `/api/alltrack/report/${encodeURIComponent(
                                                vehicle.code,
                                            )}?${params.toString()}`,
                                            {
                                                method: "GET",
                                                cache: "no-store",
                                            },
                                        );

                                    const result =
                                        (await response.json()) as AlltrackReportResponse;

                                    if (
                                        !response.ok ||
                                        !result.data
                                    ) {
                                        throw new Error(
                                            result.error ||
                                                "No se pudo obtener el recorrido de este período.",
                                        );
                                    }

                                    const cacheKey =
                                        `alltrack-route-stable-v1:${vehicle.code}:${period.from}:${period.to}`;

                                    writeAlltrackSessionCache(
                                        cacheKey,
                                        result.data,
                                    );

                                    setAlltrackWeeklyRoutes(
                                        (current) =>
                                            current.map(
                                                (item) =>
                                                    item.key ===
                                                    period.key
                                                        ? {
                                                              ...item,
                                                              loading:
                                                                  false,
                                                              error:
                                                                  null,
                                                              data:
                                                                  result.data ||
                                                                  null,
                                                          }
                                                        : item,
                                            ),
                                    );
                                } catch (error) {
                                    console.error(
                                        `Error cargando recorrido Alltrack ${period.from} - ${period.to}:`,
                                        error,
                                    );

                                    setAlltrackWeeklyRoutes(
                                        (current) =>
                                            current.map(
                                                (item) =>
                                                    item.key ===
                                                    period.key
                                                        ? {
                                                              ...item,
                                                              loading:
                                                                  false,
                                                              error:
                                                                  error instanceof Error
                                                                      ? error.message
                                                                      : "No se pudo cargar este recorrido.",
                                                              data:
                                                                  null,
                                                          }
                                                        : item,
                                            ),
                                    );
                                }
                            },
                        ),
                    );
                } finally {
                    setAlltrackWeeklyRoutesLoading(
                        false,
                    );
                }
            },
            [vehicle.code],
        );



    const isSweeperB6 = isB6Sweeper(vehicle.code, vehicle.license_plate);
    const sweeperGps = useMemo(
        () => classifySweeperGps(alltrackWeeklyRoutes),
        [alltrackWeeklyRoutes],
    );
    // Porcentajes exclusivamente visuales: no modifican la clasificación GPS.
    const sweeperGpsBreakdown = {
        slowPercent: sweeperGps.classifiedSeconds > 0 ? (sweeperGps.slowSeconds / sweeperGps.classifiedSeconds) * 100 : 0,
        transferPercent: sweeperGps.classifiedSeconds > 0 ? (sweeperGps.transferSeconds / sweeperGps.classifiedSeconds) * 100 : 0,
        stationaryPercent: sweeperGps.classifiedSeconds > 0 ? (sweeperGps.stationarySeconds / sweeperGps.classifiedSeconds) * 100 : 0,
    };
    const sweeperGpsComplete = isSweeperB6 &&
        !alltrackWeeklyRoutesLoading &&
        alltrackWeeklyRoutes.length > 0 &&
        alltrackWeeklyRoutes.every((period) => !period.loading && !period.error && !!period.data?.route);

    const exportAlltrackReportToPdf =
        useCallback(async () => {
            if (
                isExportingAlltrackPdf ||
                !alltrackReportData
            ) {
                return;
            }

            if (
                alltrackWeeklyRoutesLoading ||
                alltrackWeeklyRoutes.some(
                    (period) => period.loading,
                )
            ) {
                toast.error(
                    "Esperá a que terminen de cargar los recorridos antes de exportar.",
                );
                return;
            }

            try {
                setIsExportingAlltrackPdf(
                    true,
                );

                const doc = new jsPDF({
                    orientation: "portrait",
                    unit: "mm",
                    format: "a4",
                    compress: true,
                }) as PdfDocument;

                const pageWidth =
                    doc.internal.pageSize.getWidth();
                const pageHeight =
                    doc.internal.pageSize.getHeight();
                const marginX = 14;
                const contentWidth =
                    pageWidth - marginX * 2;

                let logoDataUrl:
                    | string
                    | null = null;

                try {
                    logoDataUrl =
                        await loadImageAsDataUrl(
                            "/logo-general-pico-horizontal.png",
                            420,
                            0.68,
                        );
                } catch (error) {
                    console.warn(
                        "No se pudo cargar el logo para el informe Alltrack:",
                        error,
                    );
                }

                const addHeader = (
                    title: string,
                    subtitle?: string,
                ) => {
                    const currentPageWidth =
                        doc.internal.pageSize.getWidth();

                    if (logoDataUrl) {
                        doc.addImage(
                            logoDataUrl,
                            "JPEG",
                            marginX,
                            8,
                            32,
                            11,
                            undefined,
                            "FAST",
                        );
                    }

                    doc.setFont(
                        "helvetica",
                        "bold",
                    );
                    doc.setFontSize(16);
                    doc.setTextColor(
                        30,
                        41,
                        59,
                    );
                    doc.text(
                        title,
                        51,
                        13,
                    );

                    doc.setFont(
                        "helvetica",
                        "normal",
                    );
                    doc.setFontSize(8.8);
                    doc.setTextColor(
                        71,
                        85,
                        105,
                    );
                    doc.text(
                        subtitle ||
                            "Secretaría de Ambiente y Servicios Públicos",
                        51,
                        19,
                    );

                    doc.setDrawColor(
                        226,
                        232,
                        240,
                    );
                    doc.line(
                        marginX,
                        25,
                        currentPageWidth - marginX,
                        25,
                    );
                };

                addHeader(
                    "Informe de Actividad Alltrack",
                    "Sistema Integral SAySSPP · Planta Vehicular",
                );

                let currentY = 33;

                doc.setFont(
                    "helvetica",
                    "bold",
                );
                doc.setFontSize(15);
                doc.setTextColor(
                    15,
                    23,
                    42,
                );
                doc.text(
                    `${alltrackReportData.vehicle.code} · ${alltrackReportData.vehicle.name}`,
                    marginX,
                    currentY,
                );

                doc.setFont(
                    "helvetica",
                    "normal",
                );
                doc.setFontSize(9);
                doc.setTextColor(
                    71,
                    85,
                    105,
                );

                const vehicleMeta = [
                    alltrackReportData.vehicle.license_plate
                        ? `Dominio: ${alltrackReportData.vehicle.license_plate}`
                        : "Dominio: -",
                    alltrackReportData.vehicle.department
                        ? `Dirección: ${alltrackReportData.vehicle.department}`
                        : null,
                    alltrackReportData.vehicle.primary_driver_1
                        ? `Chofer: ${alltrackReportData.vehicle.primary_driver_1}`
                        : null,
                ]
                    .filter(Boolean)
                    .join(" · ");

                doc.text(
                    vehicleMeta,
                    marginX,
                    currentY + 6,
                );

                doc.text(
                    `Período: ${formatDate(
                        alltrackReportData.period.from,
                    )} al ${formatDate(
                        alltrackReportData.period.to,
                    )}`,
                    marginX,
                    currentY + 12,
                );

                currentY += 21;

                const summaryCards = [
                    {
                        label: "Sesión",
                        value:
                            alltrackReportData.summary.session_time,
                    },
                    {
                        label: "Movimiento",
                        value:
                            alltrackReportData.summary.movement_time,
                    },
                    {
                        label: isSweeperB6 ? "Sin movimiento (AT)" : "Ocioso",
                        value:
                            alltrackReportData.summary.idle_time,
                    },
                    {
                        label: "Recorrido",
                        value: `${alltrackReportData.summary.distance_km.toLocaleString(
                            "es-AR",
                            {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                            },
                        )} km`,
                    },
                ];

                const cardGap = 3;
                const cardWidth =
                    (contentWidth -
                        cardGap * 3) /
                    4;

                summaryCards.forEach(
                    (card, index) => {
                        const x =
                            marginX +
                            index *
                                (cardWidth +
                                    cardGap);

                        doc.setFillColor(
                            248,
                            250,
                            252,
                        );
                        doc.setDrawColor(
                            226,
                            232,
                            240,
                        );
                        doc.roundedRect(
                            x,
                            currentY,
                            cardWidth,
                            20,
                            2,
                            2,
                            "FD",
                        );

                        doc.setFont(
                            "helvetica",
                            "normal",
                        );
                        doc.setFontSize(7.4);
                        doc.setTextColor(
                            100,
                            116,
                            139,
                        );
                        doc.text(
                            card.label.toUpperCase(),
                            x + 3,
                            currentY + 6,
                        );

                        doc.setFont(
                            "helvetica",
                            "bold",
                        );
                        doc.setFontSize(10.5);
                        doc.setTextColor(
                            15,
                            23,
                            42,
                        );
                        doc.text(
                            card.value,
                            x + 3,
                            currentY + 14,
                        );
                    },
                );

                currentY += 27;

                if (isSweeperB6) {
                    // Panel informativo B.6: mismo cálculo GPS, nueva presentación.
                    const panelX = marginX;
                    const panelY = currentY;
                    const panelW = contentWidth;
                    const panelH = sweeperGpsComplete && sweeperGps.classifiedSeconds > 0 ? 71 : 33;
                    doc.setFillColor(240, 249, 255);
                    doc.setDrawColor(125, 211, 252);
                    doc.roundedRect(panelX, panelY, panelW, panelH, 3, 3, "FD");
                    doc.setFont("helvetica", "bold");
                    doc.setFontSize(11);
                    doc.setTextColor(12, 74, 110);
                    doc.text("ANÁLISIS GPS ESPECIAL - BARREDORA B.6", panelX + 5, panelY + 8);
                    doc.setFont("helvetica", "normal");
                    doc.setFontSize(7.5);
                    doc.setTextColor(71, 85, 105);
                    doc.text("La baja velocidad puede registrarse como 'sin movimiento' en AllTrack.", panelX + 5, panelY + 14);
                    if (sweeperGpsComplete && sweeperGps.classifiedSeconds > 0) {
                        const metrics = [
                            { label: "POSIBLE BARRIDO", value: sweeperTime(sweeperGps.slowSeconds), color: [5, 150, 105] as [number, number, number] },
                            { label: "TRASLADO", value: sweeperTime(sweeperGps.transferSeconds), color: [37, 99, 235] as [number, number, number] },
                            { label: "DETENIDO", value: sweeperTime(sweeperGps.stationarySeconds), color: [100, 116, 139] as [number, number, number] },
                            { label: "COBERTURA GPS", value: sweeperTime(sweeperGps.classifiedSeconds), color: [124, 58, 237] as [number, number, number] },
                        ];
                        const gap = 2;
                        const metricW = (panelW - 10 - gap * 3) / 4;
                        metrics.forEach((metric, index) => {
                            const x = panelX + 5 + index * (metricW + gap);
                            doc.setFillColor(255, 255, 255);
                            doc.setDrawColor(219, 234, 254);
                            doc.roundedRect(x, panelY + 19, metricW, 20, 2, 2, "FD");
                            doc.setFont("helvetica", "bold");
                            doc.setFontSize(6.5);
                            doc.setTextColor(...metric.color);
                            doc.text(metric.label, x + 3, panelY + 26);
                            doc.setFontSize(12);
                            doc.text(metric.value, x + 3, panelY + 34);
                        });
                        doc.setFont("helvetica", "bold");
                        doc.setFontSize(8);
                        doc.setTextColor(30, 41, 59);
                        doc.text("Distribucion del tiempo GPS clasificable", panelX + 5, panelY + 46);
                        const barX = panelX + 5;
                        const barY = panelY + 49;
                        const barW = panelW - 10;
                        doc.setFillColor(226, 232, 240);
                        doc.roundedRect(barX, barY, barW, 5, 1, 1, "F");
                        let offset = 0;
                        ([
                            { pct: sweeperGpsBreakdown.slowPercent, color: [16, 185, 129] as [number, number, number] },
                            { pct: sweeperGpsBreakdown.transferPercent, color: [59, 130, 246] as [number, number, number] },
                            { pct: sweeperGpsBreakdown.stationaryPercent, color: [148, 163, 184] as [number, number, number] },
                        ]).forEach((part) => {
                            const w = Math.max(0, barW * part.pct / 100);
                            if (w > 0) {
                                doc.setFillColor(...part.color);
                                doc.rect(barX + offset, barY, w, 5, "F");
                            }
                            offset += w;
                        });
                        doc.setFont("helvetica", "normal");
                        doc.setFontSize(7.2);
                        doc.setTextColor(51, 65, 85);
                        const pctLabel = (value: number) => `${value.toLocaleString("es-AR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%`;
                        doc.text(`Posible barrido ${pctLabel(sweeperGpsBreakdown.slowPercent)}    Traslado ${pctLabel(sweeperGpsBreakdown.transferPercent)}    Detenido ${pctLabel(sweeperGpsBreakdown.stationaryPercent)}`, panelX + 5, panelY + 60);
                        doc.setFontSize(7);
                        doc.text("Estimacion por avance lento (hasta 10 km/h); no confirma cepillos activos.", panelX + 5, panelY + 66);
                    } else {
                        doc.setFontSize(8);
                        doc.setTextColor(100, 116, 139);
                        doc.text("No hay datos GPS suficientes para una clasificacion confiable.", panelX + 5, panelY + 24);
                    }
                    currentY += panelH + 6;
                }

                const movementPercent =
                    alltrackReportData.summary.movement_percent;
                const idlePercent =
                    alltrackReportData.summary.idle_percent;
                const barWidth =
                    (contentWidth - 5) / 2;

                const drawPercentCard = (
                    x: number,
                    label: string,
                    percent: number,
                    rgb: [number, number, number],
                ) => {
                    doc.setFillColor(
                        255,
                        255,
                        255,
                    );
                    doc.setDrawColor(
                        rgb[0],
                        rgb[1],
                        rgb[2],
                    );
                    doc.roundedRect(
                        x,
                        currentY,
                        barWidth,
                        21,
                        2,
                        2,
                        "FD",
                    );

                    doc.setFont(
                        "helvetica",
                        "bold",
                    );
                    doc.setFontSize(8.5);
                    doc.setTextColor(
                        30,
                        41,
                        59,
                    );
                    doc.text(
                        label,
                        x + 3,
                        currentY + 6,
                    );

                    doc.setTextColor(
                        rgb[0],
                        rgb[1],
                        rgb[2],
                    );
                    doc.text(
                        `${percent.toLocaleString(
                            "es-AR",
                            {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                            },
                        )}%`,
                        x +
                            barWidth -
                            3,
                        currentY + 6,
                        {
                            align: "right",
                        },
                    );

                    doc.setFillColor(
                        241,
                        245,
                        249,
                    );
                    doc.roundedRect(
                        x + 3,
                        currentY + 12,
                        barWidth - 6,
                        3,
                        1.5,
                        1.5,
                        "F",
                    );

                    doc.setFillColor(
                        rgb[0],
                        rgb[1],
                        rgb[2],
                    );
                    doc.roundedRect(
                        x + 3,
                        currentY + 12,
                        Math.max(
                            0.5,
                            (barWidth - 6) *
                                (Math.min(
                                    100,
                                    Math.max(
                                        0,
                                        percent,
                                    ),
                                ) /
                                    100),
                        ),
                        3,
                        1.5,
                        1.5,
                        "F",
                    );
                };

                drawPercentCard(
                    marginX,
                    isSweeperB6 ? "Movimiento AllTrack" : "Tiempo en movimiento",
                    movementPercent,
                    [245, 158, 11],
                );
                drawPercentCard(
                    marginX +
                        barWidth +
                        5,
                    isSweeperB6 ? "Sin mov. (AllTrack)" : "Tiempo ocioso",
                    idlePercent,
                    [255, 79, 184],
                );

                currentY += 29;

                doc.setFont(
                    "helvetica",
                    "bold",
                );
                doc.setFontSize(11);
                doc.setTextColor(
                    15,
                    23,
                    42,
                );
                doc.text(
                    "Actividad por día",
                    marginX,
                    currentY,
                );

                doc.setFont(
                    "helvetica",
                    "normal",
                );
                doc.setFontSize(7.7);
                doc.setTextColor(
                    100,
                    116,
                    139,
                );
                doc.text(
                    "Los días sin sesiones se identifican como sin actividad reportada por Alltrack.",
                    marginX,
                    currentY + 5,
                );

                autoTable(doc, {
                    startY: currentY + 9,
                    margin: {
                        left: marginX,
                        right: marginX,
                    },
                    head: [
                        [
                            "Fecha",
                            "Sesión",
                            isSweeperB6 ? "Sin mov. AT" : "Ocioso",
                            "Movimiento",
                            "Recorrido",
                        ],
                    ],
                    body:
                        alltrackReportData.daily_activity.map(
                            (day) =>
                                day.has_activity
                                    ? [
                                          formatDate(
                                              day.date,
                                          ),
                                          day.session_time,
                                          day.idle_time,
                                          day.movement_time,
                                          `${day.distance_km.toLocaleString(
                                              "es-AR",
                                              {
                                                  minimumFractionDigits: 2,
                                                  maximumFractionDigits: 2,
                                              },
                                          )} km`,
                                      ]
                                    : [
                                          formatDate(
                                              day.date,
                                          ),
                                          "Sin actividad reportada",
                                          "-",
                                          "-",
                                          "-",
                                      ],
                        ),
                    theme: "grid",
                    styles: {
                        font: "helvetica",
                        fontSize: 7.4,
                        cellPadding: 2.1,
                        textColor: [
                            51,
                            65,
                            85,
                        ],
                        lineColor: [
                            226,
                            232,
                            240,
                        ],
                        lineWidth: 0.2,
                    },
                    headStyles: {
                        fillColor: [
                            15,
                            157,
                            136,
                        ],
                        textColor: [
                            255,
                            255,
                            255,
                        ],
                        fontStyle: "bold",
                    },
                    alternateRowStyles: {
                        fillColor: [
                            248,
                            250,
                            252,
                        ],
                    },
                    columnStyles: {
                        4: {
                            halign: "right",
                        },
                    },
                });

                for (
                    const period of alltrackWeeklyRoutes
                ) {
                    /*
                     * RECORRIDOS:
                     * A4 horizontal, con el mapa ocupando prácticamente
                     * toda la hoja y un encuadre mucho más ajustado.
                     */
                    doc.addPage(
                        "a4",
                        "landscape",
                    );

                    const landscapeWidth =
                        doc.internal.pageSize.getWidth();
                    const landscapeHeight =
                        doc.internal.pageSize.getHeight();

                    // En páginas de mapa usamos menos margen que en el resumen.
                    const mapMarginX = 5;
                    const landscapeContentWidth =
                        landscapeWidth -
                        mapMarginX * 2;

                    /*
                     * Cabecera compacta.
                     * No usamos la cabecera grande para ganar altura útil.
                     */
                    if (logoDataUrl) {
                        doc.addImage(
                            logoDataUrl,
                            "JPEG",
                            mapMarginX,
                            5,
                            24,
                            8,
                            undefined,
                            "FAST",
                        );
                    }

                    doc.setFont(
                        "helvetica",
                        "bold",
                    );
                    doc.setFontSize(13);
                    doc.setTextColor(
                        30,
                        41,
                        59,
                    );
                    doc.text(
                        "Recorrido Alltrack",
                        33,
                        9,
                    );

                    doc.setFont(
                        "helvetica",
                        "normal",
                    );
                    doc.setFontSize(7.7);
                    doc.setTextColor(
                        71,
                        85,
                        105,
                    );
                    doc.text(
                        `${vehicle.code} · ${formatDate(
                            period.from,
                        )} al ${formatDate(
                            period.to,
                        )}`,
                        33,
                        13,
                    );

                    doc.setDrawColor(
                        226,
                        232,
                        240,
                    );
                    doc.line(
                        mapMarginX,
                        16,
                        landscapeWidth -
                            mapMarginX,
                        16,
                    );

                    if (period.data) {
                        const summary =
                            period.data.summary;

                        /*
                         * Métricas súper compactas en una sola línea.
                         */
                        doc.setFont(
                            "helvetica",
                            "bold",
                        );
                        doc.setFontSize(9.5);
                        doc.setTextColor(
                            15,
                            23,
                            42,
                        );
                        doc.text(
                            period.label,
                            mapMarginX,
                            22,
                        );

                        doc.setFont(
                            "helvetica",
                            "normal",
                        );
                        doc.setFontSize(7.4);
                        doc.setTextColor(
                            71,
                            85,
                            105,
                        );

                        const metricsLine =
                            `${formatDate(
                                period.from,
                            )} al ${formatDate(
                                period.to,
                            )}   ·   Recorrido: ${summary.distance_km.toLocaleString(
                                "es-AR",
                                {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                },
                            )} km   ·   Movimiento AT: ${summary.movement_time}   ·   ${isSweeperB6 ? "Sin mov. AT" : "Ocioso"}: ${summary.idle_time}`;

                        doc.text(
                            metricsLine,
                            mapMarginX,
                            27,
                        );

                        const points =
                            period.data.route
                                ?.points || [];

                        if (points.length > 1) {
                            /*
                             * Render 16:9 de alta resolución.
                             * El padding del cálculo de zoom es mínimo,
                             * pero siempre conserva TODOS los puntos.
                             */
                            const mapDataUrl =
                                await renderAlltrackRouteMapToDataUrl(
                                    points,
                                    2400,
                                    1350,
                                    period.data.route
                                        ?.paths,
                                );

                            if (mapDataUrl) {
                                const mapTop = 30;
                                // Dejamos una franja mínima debajo del mapa para la nota
                                // de precisión, evitando tapar cualquier parte del recorrido.
                                const mapBottom =
                                    landscapeHeight -
                                    14;
                                const mapHeight =
                                    mapBottom -
                                    mapTop;

                                doc.setDrawColor(
                                    203,
                                    213,
                                    225,
                                );
                                doc.roundedRect(
                                    mapMarginX,
                                    mapTop,
                                    landscapeContentWidth,
                                    mapHeight,
                                    1.5,
                                    1.5,
                                );

                                doc.addImage(
                                    mapDataUrl,
                                    "JPEG",
                                    mapMarginX + 0.6,
                                    mapTop + 0.6,
                                    landscapeContentWidth -
                                        1.2,
                                    mapHeight -
                                        1.2,
                                    undefined,
                                    "FAST",
                                );

                                /*
                                 * Nota de precisión FUERA del mapa.
                                 * No dibujamos fondo ni bloque sobre la captura para no
                                 * tapar ninguna parte del recorrido.
                                 */
                                const routeAccuracyNote =
                                    "Para una mayor exactitud en la visualización del recorrido, consultar Alltrack.";

                                doc.setFont(
                                    "helvetica",
                                    "normal",
                                );
                                doc.setFontSize(5.4);
                                doc.setTextColor(
                                    100,
                                    116,
                                    139,
                                );
                                doc.text(
                                    routeAccuracyNote,
                                    mapMarginX,
                                    landscapeHeight - 9.7,
                                );
                            }
                        } else {
                            const emptyTop = 30;
                            const emptyHeight =
                                landscapeHeight -
                                emptyTop -
                                13;

                            doc.setFillColor(
                                248,
                                250,
                                252,
                            );
                            doc.setDrawColor(
                                226,
                                232,
                                240,
                            );
                            doc.roundedRect(
                                mapMarginX,
                                emptyTop,
                                landscapeContentWidth,
                                emptyHeight,
                                2,
                                2,
                                "FD",
                            );
                            doc.setFontSize(11);
                            doc.setTextColor(
                                100,
                                116,
                                139,
                            );
                            doc.text(
                                "Sin recorrido GPS suficiente para dibujar este período.",
                                landscapeWidth /
                                    2,
                                emptyTop +
                                    emptyHeight /
                                        2,
                                {
                                    align: "center",
                                },
                            );
                        }
                    } else {
                        doc.setFontSize(10);
                        doc.setTextColor(
                            185,
                            28,
                            28,
                        );
                        doc.text(
                            period.error ||
                                "No se pudo cargar el recorrido de este período.",
                            mapMarginX,
                            28,
                        );
                    }
                }

                const totalPages =
                    doc.getNumberOfPages();

                for (
                    let page = 1;
                    page <= totalPages;
                    page += 1
                ) {
                    doc.setPage(page);

                    const footerPageWidth =
                        doc.internal.pageSize.getWidth();
                    const footerPageHeight =
                        doc.internal.pageSize.getHeight();

                    doc.setDrawColor(
                        226,
                        232,
                        240,
                    );
                    doc.line(
                        marginX,
                        footerPageHeight - 13,
                        footerPageWidth -
                            marginX,
                        footerPageHeight - 13,
                    );
                    doc.setFont(
                        "helvetica",
                        "normal",
                    );
                    doc.setFontSize(7.5);
                    doc.setTextColor(
                        100,
                        116,
                        139,
                    );
                    doc.text(
                        "Sistema Integral SAySSPP · Informe Alltrack",
                        marginX,
                        footerPageHeight - 7,
                    );
                    doc.text(
                        `Página ${page} de ${totalPages}`,
                        footerPageWidth -
                            marginX,
                        footerPageHeight - 7,
                        {
                            align: "right",
                        },
                    );
                }

                const safeCode =
                    vehicle.code.replace(
                        /[^a-z0-9_-]+/gi,
                        "-",
                    );
                const fileName =
                    `Informe-Alltrack-${safeCode}-${alltrackReportData.period.from}-a-${alltrackReportData.period.to}.pdf`;

                doc.save(fileName);

                toast.success(
                    "Informe Alltrack exportado correctamente",
                );
            } catch (error) {
                console.error(
                    "Error exportando informe Alltrack a PDF:",
                    error,
                );
                toast.error(
                    error instanceof Error
                        ? error.message
                        : "No se pudo exportar el informe Alltrack",
                );
            } finally {
                setIsExportingAlltrackPdf(
                    false,
                );
            }
        }, [
            alltrackReportData,
            alltrackWeeklyRoutes,
            alltrackWeeklyRoutesLoading,
            isExportingAlltrackPdf,
            isSweeperB6,
            sweeperGps,
            sweeperGpsComplete,
            vehicle.code,
        ]);

    const fetchAlltrackReport =
        useCallback(async () => {
            if (
                alltrackReportLoading ||
                !vehicle.has_alltrack
            ) {
                return;
            }

            if (
                !alltrackReportFrom ||
                !alltrackReportTo
            ) {
                toast.error(
                    "Seleccioná las fechas del informe",
                );

                return;
            }

            if (
                alltrackReportTo <
                alltrackReportFrom
            ) {
                toast.error(
                    "La fecha hasta no puede ser anterior a la fecha desde",
                );

                return;
            }

            const rangeDays =
                getInclusiveDaysBetween(
                    alltrackReportFrom,
                    alltrackReportTo,
                );

            if (
                rangeDays <= 0 ||
                rangeDays > 31
            ) {
                toast.error(
                    "El informe admite un máximo de 31 días por consulta",
                );

                return;
            }

            try {
                setAlltrackReportLoading(
                    true,
                );

                setAlltrackReportError(
                    null,
                );

                setAlltrackWeeklyRoutes(
                    [],
                );

                const reportCacheKey =
                    `alltrack-report-stable-v1:${vehicle.code}:${alltrackReportFrom}:${alltrackReportTo}`;

                const cachedReport =
                    readAlltrackSessionCache<AlltrackReportData>(
                        reportCacheKey,
                        ALLTRACK_REPORT_CACHE_TTL,
                    );

                if (cachedReport) {
                    setAlltrackReportData(
                        cachedReport,
                    );

                    setAlltrackReportLoading(
                        false,
                    );

                    void fetchAlltrackWeeklyRoutes(
                        alltrackReportFrom,
                        alltrackReportTo,
                    );

                    return;
                }

                const params =
                    new URLSearchParams({
                        from: alltrackReportFrom,
                        to: alltrackReportTo,
                        includeRoute: "0",
                    });

                const response =
                    await fetch(
                        `/api/alltrack/report/${encodeURIComponent(
                            vehicle.code,
                        )}?${params.toString()}`,
                        {
                            method: "GET",
                            cache: "no-store",
                        },
                    );

                const result =
                    (await response.json()) as AlltrackReportResponse;

                if (
                    !response.ok ||
                    !result.data
                ) {
                    throw new Error(
                        result.error ||
                            "No se pudo generar el informe Alltrack.",
                    );
                }

                setAlltrackReportData(
                    result.data,
                );

                writeAlltrackSessionCache(
                    reportCacheKey,
                    result.data,
                );

                void fetchAlltrackWeeklyRoutes(
                    alltrackReportFrom,
                    alltrackReportTo,
                );
            } catch (error) {
                console.error(
                    `Error generando informe Alltrack de ${vehicle.code}:`,
                    error,
                );

                setAlltrackReportData(
                    null,
                );

                setAlltrackReportError(
                    error instanceof Error
                        ? error.message
                        : "No se pudo generar el informe Alltrack.",
                );
            } finally {
                setAlltrackReportLoading(
                    false,
                );
            }
        }, [
            alltrackReportFrom,
            alltrackReportLoading,
            alltrackReportTo,
            fetchAlltrackWeeklyRoutes,
            vehicle.code,
            vehicle.has_alltrack,
        ]);

    const handleOpenAlltrackReport = () => {
        setAlltrackReportOpen(true);
        setAlltrackReportError(null);
    };

    const alltrackReportRangeDays =
        getInclusiveDaysBetween(
            alltrackReportFrom,
            alltrackReportTo,
        );

    const [
        criticality,
        setCriticality,
    ] = useState<
        VehicleCriticalitySummary | null
    >(null);

    const [
        criticalityLoading,
        setCriticalityLoading,
    ] = useState(true);

    const [
        criticalityError,
        setCriticalityError,
    ] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        const loadCriticality =
            async () => {
                try {
                    setCriticalityLoading(
                        true,
                    );
                    setCriticalityError(
                        null,
                    );

                    const response =
                        await fetch(
                            `/api/taller/criticidad/resumen?code=${encodeURIComponent(
                                vehicle.code,
                            )}`,
                            {
                                cache: "no-store",
                            },
                        );

                    const result =
                        await response.json();

                    if (!response.ok) {
                        throw new Error(
                            result?.error ||
                                "No se pudo cargar la criticidad del vehículo",
                        );
                    }

                    const rows =
                        (result?.data ||
                            []) as VehicleCriticalitySummary[];

                    const matched =
                        rows[0] || null;

                    if (!cancelled) {
                        setCriticality(
                            matched,
                        );
                    }
                } catch (error) {
                    console.error(
                        "Error cargando criticidad en la ficha del vehículo:",
                        error,
                    );

                    if (!cancelled) {
                        setCriticality(null);
                        setCriticalityError(
                            error instanceof Error
                                ? error.message
                                : "No se pudo cargar la criticidad del vehículo",
                        );
                    }
                } finally {
                    if (!cancelled) {
                        setCriticalityLoading(
                            false,
                        );
                    }
                }
            };

        void loadCriticality();

        return () => {
            cancelled = true;
        };
    }, [vehicle.code]);

    /* =======================================================
       ÓRDENES DE TRABAJO DEL VEHÍCULO
    ======================================================= */

    const [
        vehicleWorkOrders,
        setVehicleWorkOrders,
    ] = useState<WorkOrder[]>([]);

    const [
        workOrdersLoading,
        setWorkOrdersLoading,
    ] = useState(true);

    const [
        workOrdersError,
        setWorkOrdersError,
    ] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        const loadVehicleWorkOrders =
            async () => {
                try {
                    setWorkOrdersLoading(
                        true,
                    );

                    setWorkOrdersError(
                        null,
                    );

                    const response =
                        await fetch(
                            `/api/work-orders?code=${encodeURIComponent(
                                vehicle.code,
                            )}`,
                            {
                                cache: "no-store",
                            },
                        );

                    const result =
                        await response.json();

                    if (!response.ok) {
                        throw new Error(
                            result?.error ||
                                "No se pudieron cargar las órdenes de trabajo",
                        );
                    }

                    const rows =
                        (
                            (result?.data ||
                                []) as WorkOrder[]
                        ).sort(
                            (a, b) =>
                                getWorkOrderDateValue(
                                    b.entry_date,
                                ) -
                                    getWorkOrderDateValue(
                                        a.entry_date,
                                    ) ||
                                Number(
                                    b.order_number ||
                                        0,
                                ) -
                                    Number(
                                        a.order_number ||
                                            0,
                                    ),
                        );

                    if (!cancelled) {
                        setVehicleWorkOrders(
                            rows,
                        );
                    }
                } catch (error) {
                    console.error(
                        "Error cargando OT del vehículo:",
                        error,
                    );

                    if (!cancelled) {
                        setVehicleWorkOrders(
                            [],
                        );

                        setWorkOrdersError(
                            error instanceof Error
                                ? error.message
                                : "No se pudieron cargar las órdenes de trabajo",
                        );
                    }
                } finally {
                    if (!cancelled) {
                        setWorkOrdersLoading(
                            false,
                        );
                    }
                }
            };

        void loadVehicleWorkOrders();

        return () => {
            cancelled = true;
        };
    }, [vehicle.code]);

    const sixMonthsAgo =
        getSixMonthsAgoDate();

    const sixMonthsAgoValue =
        getWorkOrderDateValue(
            sixMonthsAgo,
        );

    const latestRegularWorkOrders =
        useMemo(
            () =>
                vehicleWorkOrders.filter(
                    (order) =>
                        !isMaintenanceWorkOrder(
                            order,
                        ) &&
                        getWorkOrderDateValue(
                            order.entry_date,
                        ) >=
                            sixMonthsAgoValue,
                ),
            [
                vehicleWorkOrders,
                sixMonthsAgoValue,
            ],
        );

    const latestMaintenance =
        useMemo(
            () =>
                vehicleWorkOrders.find(
                    isMaintenanceWorkOrder,
                ) || null,
            [vehicleWorkOrders],
        );

    const workOrdersHistoryHref =
        `/dashboard/taller/ordenes-trabajo?code=${encodeURIComponent(
            vehicle.code,
        )}`;

    const workOrdersSixMonthsHref =
        `${workOrdersHistoryHref}&date_from=${encodeURIComponent(
            sixMonthsAgo,
        )}`;

    const maintenanceHistoryHref =
        `${workOrdersHistoryHref}&maintenance=1`;

    const [
        vehicleImageUrl,
        setVehicleImageUrl,
    ] = useState<string | null>(null);

    const [
        vehicleImageLoading,
        setVehicleImageLoading,
    ] = useState(
        Boolean(
            vehicle.image_thumb_path ||
                vehicle.image_path,
        ),
    );

    /*
     * En la ficha usamos primero el thumbnail WEBP optimizado.
     * Si un vehículo todavía no tiene thumbnail, usamos la
     * fotografía original como respaldo.
     */
    useEffect(() => {
        let cancelled = false;

        const loadVehicleImage =
            async () => {
                const imagePath =
                    vehicle.image_thumb_path ||
                    vehicle.image_path;

                if (!imagePath) {
                    setVehicleImageUrl(null);
                    setVehicleImageLoading(false);
                    return;
                }

                try {
                    setVehicleImageLoading(true);

                    const supabase =
                        createClient();

                    const {
                        data,
                        error,
                    } =
                        await supabase.storage
                            .from(
                                "vehicle-images",
                            )
                            .createSignedUrl(
                                imagePath,
                                60 * 60 * 24,
                            );

                    if (error) {
                        throw error;
                    }

                    if (!cancelled) {
                        setVehicleImageUrl(
                            data?.signedUrl ||
                            null,
                        );
                    }
                } catch (error) {
                    console.error(
                        "Error cargando la fotografía del vehículo:",
                        error,
                    );

                    if (!cancelled) {
                        setVehicleImageUrl(null);
                    }
                } finally {
                    if (!cancelled) {
                        setVehicleImageLoading(false);
                    }
                }
            };

        void loadVehicleImage();

        return () => {
            cancelled = true;
        };
    }, [
        vehicle.image_thumb_path,
        vehicle.image_path,
    ]);

    /* =======================================================
       HISTORIAL
    ======================================================= */

    const [history, setHistory] =
        useState<VehicleHistory[]>([]);

    const [
        historyLoading,
        setHistoryLoading,
    ] = useState(true);

    const [
        historyPage,
        setHistoryPage,
    ] = useState(1);

    const [
        historyTotal,
        setHistoryTotal,
    ] = useState(0);



    const [
        historyType,
        setHistoryType,
    ] = useState(HISTORY_ALL);

    const [
        historyDateFrom,
        setHistoryDateFrom,
    ] = useState("");

    const [
        historyDateTo,
        setHistoryDateTo,
    ] = useState("");

    const historyTotalPages =
        Math.max(
            1,
            Math.ceil(
                historyTotal /
                HISTORY_PAGE_SIZE,
            ),
        );

    const historyFirstResult =
        historyTotal === 0
            ? 0
            : (historyPage - 1) *
            HISTORY_PAGE_SIZE +
            1;

    const historyLastResult =
        Math.min(
            historyPage *
            HISTORY_PAGE_SIZE,
            historyTotal,
        );

    const hasHistoryFilters =
        historyType !== HISTORY_ALL ||
        historyDateFrom !== "" ||
        historyDateTo !== "";

    const fetchHistory =
        useCallback(async () => {
            try {
                setHistoryLoading(true);

                const supabase =
                    createClient();

                const from =
                    (historyPage - 1) *
                    HISTORY_PAGE_SIZE;

                const to =
                    from +
                    HISTORY_PAGE_SIZE -
                    1;

                let query = supabase
                    .from("vehicle_history")
                    .select(
                        `
              id,
              vehicle_id,
              event_type,
              title,
              description,
              metadata,
              performed_by,
              created_at
            `,
                        {
                            count: "exact",
                        },
                    )
                    .eq(
                        "vehicle_id",
                        vehicle.id,
                    );

                if (
                    historyType !==
                    HISTORY_ALL
                ) {
                    query = query.eq(
                        "event_type",
                        historyType,
                    );
                }

                if (historyDateFrom) {
                    query = query.gte(
                        "created_at",
                        `${historyDateFrom}T00:00:00`,
                    );
                }

                if (historyDateTo) {
                    query = query.lte(
                        "created_at",
                        `${historyDateTo}T23:59:59.999`,
                    );
                }

                const {
                    data,
                    error,
                    count,
                } = await query
                    .order("created_at", {
                        ascending: false,
                    })
                    .range(from, to);

                if (error) {
                    throw error;
                }

                setHistory(
                    (data ||
                        []) as VehicleHistory[],
                );

                setHistoryTotal(
                    count || 0,
                );
            } catch (error) {
                console.error(
                    "Error cargando historial del vehículo:",
                    error,
                );

                toast.error(
                    "No se pudo cargar el historial del vehículo",
                );
            } finally {
                setHistoryLoading(false);
            }
        }, [
            vehicle.id,
            vehicle.updated_at,
            historyPage,
            historyType,
            historyDateFrom,
            historyDateTo,
        ]);

    useEffect(() => {
        void fetchHistory();
    }, [fetchHistory]);

    /*
     * Si un filtro cambia y estábamos,
     * por ejemplo, en la página 6,
     * volvemos a la página 1.
     */
    useEffect(() => {
        setHistoryPage(1);
    }, [
        historyType,
        historyDateFrom,
        historyDateTo,
    ]);

    const clearHistoryFilters = () => {
        setHistoryType(HISTORY_ALL);
        setHistoryDateFrom("");
        setHistoryDateTo("");
        setHistoryPage(1);
    };

    /* =======================================================
       BAJA
    ======================================================= */

    const [
        deactivationOpen,
        setDeactivationOpen,
    ] = useState(false);

    const [
        deactivationDate,
        setDeactivationDate,
    ] = useState(
        getTodayDate(),
    );

    const [
        deactivationReason,
        setDeactivationReason,
    ] = useState("");

    const [
        deactivating,
        setDeactivating,
    ] = useState(false);

    /* =======================================================
       REACTIVACIÓN
    ======================================================= */

    const [
        reactivationOpen,
        setReactivationOpen,
    ] = useState(false);

    const [
        reactivating,
        setReactivating,
    ] = useState(false);

    /* =======================================================
       ELIMINACIÓN DEFINITIVA
    ======================================================= */

    const [
        deleteOpen,
        setDeleteOpen,
    ] = useState(false);

    const [
        deleteConfirmation,
        setDeleteConfirmation,
    ] = useState("");

    const [
        deleting,
        setDeleting,
    ] = useState(false);

    const handleOpenDelete = () => {
        setDeleteConfirmation("");
        setDeleteOpen(true);
    };

    const handleOpenDeactivation =
        () => {
            setDeactivationDate(
                getTodayDate(),
            );

            setDeactivationReason("");

            setDeactivationOpen(true);
        };

    const handleDeactivateVehicle =
        async () => {
            if (!deactivationDate) {
                toast.error(
                    "Ingresá la fecha de baja",
                );

                return;
            }

            if (
                !deactivationReason.trim()
            ) {
                toast.error(
                    "Ingresá el motivo de la baja",
                );

                return;
            }

            try {
                setDeactivating(true);

                const supabase =
                    createClient();

                const {
                    data: { user },
                    error: authError,
                } =
                    await supabase.auth.getUser();

                if (
                    authError ||
                    !user
                ) {
                    toast.error(
                        "No se pudo validar el usuario actual",
                    );

                    return;
                }

                const { error } =
                    await supabase
                        .from("vehicles")
                        .update({
                            active: false,

                            deactivation_date:
                                deactivationDate,

                            deactivation_reason:
                                deactivationReason.trim(),

                            updated_by:
                                user.id,
                        })
                        .eq(
                            "id",
                            vehicle.id,
                        )
                        .eq(
                            "active",
                            true,
                        );

                if (error) {
                    throw error;
                }

                toast.success(
                    "Vehículo dado de baja correctamente",
                );

                setDeactivationOpen(false);

                router.refresh();
            } catch (error) {
                console.error(
                    "Error dando de baja el vehículo:",
                    error,
                );

                toast.error(
                    error instanceof Error
                        ? error.message
                        : "No se pudo dar de baja el vehículo",
                );
            } finally {
                setDeactivating(false);
            }
        };

    const handleReactivateVehicle =
        async () => {
            try {
                setReactivating(true);

                const supabase =
                    createClient();

                const {
                    data: { user },
                    error: authError,
                } =
                    await supabase.auth.getUser();

                if (
                    authError ||
                    !user
                ) {
                    toast.error(
                        "No se pudo validar el usuario actual",
                    );

                    return;
                }

                const { error } =
                    await supabase
                        .from("vehicles")
                        .update({
                            active: true,

                            deactivation_date:
                                null,

                            deactivation_reason:
                                null,

                            updated_by:
                                user.id,
                        })
                        .eq(
                            "id",
                            vehicle.id,
                        )
                        .eq(
                            "active",
                            false,
                        );

                if (error) {
                    throw error;
                }

                toast.success(
                    "Vehículo reactivado correctamente",
                );

                setReactivationOpen(false);

                router.refresh();
            } catch (error) {
                console.error(
                    "Error reactivando el vehículo:",
                    error,
                );

                toast.error(
                    error instanceof Error
                        ? error.message
                        : "No se pudo reactivar el vehículo",
                );
            } finally {
                setReactivating(false);
            }
        };

    const handleDeleteVehicle =
        async () => {
            const expectedCode =
                vehicle.code
                    .trim()
                    .toUpperCase();

            const typedCode =
                deleteConfirmation
                    .trim()
                    .toUpperCase();

            if (typedCode !== expectedCode) {
                toast.error(
                    `Escribí ${vehicle.code} para confirmar la eliminación.`,
                );

                return;
            }

            try {
                setDeleting(true);

                const supabase =
                    createClient();

                const {
                    data: { user },
                    error: authError,
                } =
                    await supabase.auth.getUser();

                if (
                    authError ||
                    !user
                ) {
                    toast.error(
                        "No se pudo validar el usuario actual",
                    );

                    return;
                }

                /*
                 * 1. Eliminamos primero el historial asociado.
                 *
                 * Esto evita que una FK de vehicle_history
                 * bloquee la eliminación del vehículo.
                 */
                const {
                    error: historyDeleteError,
                } = await supabase
                    .from("vehicle_history")
                    .delete()
                    .eq(
                        "vehicle_id",
                        vehicle.id,
                    );

                if (historyDeleteError) {
                    throw new Error(
                        `No se pudo eliminar el historial: ${historyDeleteError.message}`,
                    );
                }

                /*
                 * 2. Eliminamos definitivamente el vehículo.
                 */
                const {
                    data: deletedVehicle,
                    error: vehicleDeleteError,
                } = await supabase
                    .from("vehicles")
                    .delete()
                    .eq(
                        "id",
                        vehicle.id,
                    )
                    .select("id")
                    .maybeSingle();

                if (vehicleDeleteError) {
                    throw new Error(
                        `No se pudo eliminar el vehículo: ${vehicleDeleteError.message}`,
                    );
                }

                /*
                 * IMPORTANTE:
                 * Con RLS, Supabase puede devolver error = null
                 * aunque el DELETE haya afectado 0 filas.
                 *
                 * Por eso verificamos que realmente haya devuelto
                 * el vehículo eliminado antes de tocar Storage.
                 */
                if (!deletedVehicle) {
                    throw new Error(
                        "Supabase no eliminó el vehículo. Verificá la política DELETE de vehicles.",
                    );
                }

                /*
                 * 3. La BD ya quedó eliminada.
                 * Ahora limpiamos la fotografía en Storage.
                 *
                 * Si esta parte falla, el vehículo igualmente
                 * queda eliminado; sólo quedaría un archivo
                 * huérfano que puede limpiarse después.
                 */
                const storageFiles = [
                    vehicle.image_path,
                    vehicle.image_thumb_path,
                ].filter(
                    (path): path is string =>
                        Boolean(path),
                );

                if (storageFiles.length > 0) {
                    const {
                        error: imageDeleteError,
                    } = await supabase.storage
                        .from(
                            "vehicle-images",
                        )
                        .remove(
                            Array.from(
                                new Set(
                                    storageFiles,
                                ),
                            ),
                        );

                    if (imageDeleteError) {
                        console.warn(
                            "El vehículo fue eliminado, pero no se pudieron borrar todos sus archivos de imagen de Storage:",
                            imageDeleteError,
                        );
                    }
                }

                toast.success(
                    "Vehículo eliminado definitivamente",
                );

                setDeleteOpen(false);

                router.push(
                    "/dashboard/planta-vehicular",
                );

                router.refresh();
            } catch (error) {
                console.error(
                    "Error eliminando definitivamente el vehículo:",
                    error,
                );

                toast.error(
                    error instanceof Error
                        ? error.message
                        : "No se pudo eliminar el vehículo",
                );
            } finally {
                setDeleting(false);
            }
        };

    const exportToPdf = async () => {
        if (isExportingPdf) {
            return;
        }

        setIsExportingPdf(true);

        try {
            const doc = new jsPDF({
                orientation: "portrait",
                unit: "mm",
                format: "a4",
                compress: true,
            }) as PdfDocument;

            const pageWidth =
                doc.internal.pageSize.getWidth();

            const pageHeight =
                doc.internal.pageSize.getHeight();

            const marginX = 14;

            let logoDataUrl:
                | string
                | null = null;

            let vehiclePhotoDataUrl:
                | string
                | null = null;

            try {
                logoDataUrl =
                    await loadImageAsDataUrl(
                        "/logo-general-pico-horizontal.png",
                        500,
                        0.72,
                    );
            } catch (error) {
                console.warn(
                    "No se pudo cargar el logo para el PDF:",
                    error,
                );
            }

            if (vehicleImageUrl) {
                try {
                    vehiclePhotoDataUrl =
                        await loadImageAsDataUrl(
                            vehicleImageUrl,
                            900,
                            0.7,
                        );
                } catch (error) {
                    console.warn(
                        "No se pudo cargar la foto del vehículo para el PDF:",
                        error,
                    );
                }
            }

            if (logoDataUrl) {
                doc.addImage(
                    logoDataUrl,
                    "JPEG",
                    marginX,
                    9,
                    34,
                    12,
                    undefined,
                    "FAST",
                );
            }

            doc.setFont(
                "helvetica",
                "bold",
            );

            doc.setFontSize(17);
            doc.setTextColor(
                30,
                41,
                59,
            );

            doc.text(
                "Ficha de Planta Vehicular",
                52,
                14,
            );

            doc.setFont(
                "helvetica",
                "normal",
            );

            doc.setFontSize(9.5);
            doc.setTextColor(
                71,
                85,
                105,
            );

            doc.text(
                "Secretaría de Ambiente y Servicios Públicos",
                52,
                20,
            );

            doc.setFontSize(8.5);

            doc.text(
                `Fecha de exportación: ${new Date().toLocaleString(
                    "es-AR",
                )}`,
                marginX,
                31,
            );

            doc.setDrawColor(
                226,
                232,
                240,
            );

            doc.line(
                marginX,
                35,
                pageWidth - marginX,
                35,
            );

            let topY = 42;

            if (vehiclePhotoDataUrl) {
                const photoX = marginX;
                const photoY = topY;
                const photoW = 70;
                const photoH = 48;

                doc.setDrawColor(
                    226,
                    232,
                    240,
                );

                doc.roundedRect(
                    photoX,
                    photoY,
                    photoW,
                    photoH,
                    2,
                    2,
                );

                doc.addImage(
                    vehiclePhotoDataUrl,
                    "JPEG",
                    photoX + 1,
                    photoY + 1,
                    photoW - 2,
                    photoH - 2,
                    undefined,
                    "FAST",
                );

                doc.setFont(
                    "helvetica",
                    "bold",
                );

                doc.setFontSize(18);
                doc.setTextColor(
                    30,
                    41,
                    59,
                );

                doc.text(
                    vehicle.code,
                    90,
                    topY + 6,
                );

                doc.setFontSize(12.5);

                const vehicleNameLines =
                    doc.splitTextToSize(
                        vehicle.vehicle ||
                            "Sin nombre",
                        103,
                    );

                doc.text(
                    vehicleNameLines,
                    90,
                    topY + 13,
                );

                doc.setFont(
                    "helvetica",
                    "normal",
                );

                doc.setFontSize(9);
                doc.setTextColor(
                    71,
                    85,
                    105,
                );

                doc.text(
                    `Dominio: ${
                        vehicle.license_plate ||
                        "-"
                    }`,
                    90,
                    topY + 26,
                );

                doc.text(
                    `Estado: ${getStatusLabel(
                        vehicle.operational_status,
                    )}`,
                    90,
                    topY + 33,
                );

                doc.text(
                    `Dirección: ${
                        vehicle.department ||
                        "-"
                    }`,
                    90,
                    topY + 40,
                );

                topY = photoY + photoH + 8;
            } else {
                doc.setFont(
                    "helvetica",
                    "bold",
                );

                doc.setFontSize(18);

                doc.text(
                    `${vehicle.code} · ${vehicle.vehicle}`,
                    marginX,
                    topY,
                );

                doc.setFont(
                    "helvetica",
                    "normal",
                );

                doc.setFontSize(9);

                doc.text(
                    `Dominio: ${
                        vehicle.license_plate ||
                        "-"
                    } · Estado: ${getStatusLabel(
                        vehicle.operational_status,
                    )}`,
                    marginX,
                    topY + 7,
                );

                topY += 15;
            }

            doc.setFont(
                "helvetica",
                "bold",
            );

            doc.setFontSize(11.5);
            doc.setTextColor(
                30,
                41,
                59,
            );

            doc.text(
                "Información general",
                marginX,
                topY,
            );

            autoTable(doc, {
                startY: topY + 3,
                head: [[
                    "Campo",
                    "Valor",
                ]],
                body: [
                    [
                        "Código",
                        vehicle.code || "-",
                    ],
                    [
                        "Vehículo",
                        vehicle.vehicle || "-",
                    ],
                    [
                        "Dominio",
                        vehicle.license_plate ||
                            "-",
                    ],
                    [
                        "Tipo de vehículo",
                        vehicle.vehicle_type ||
                            "-",
                    ],
                    [
                        "Año",
                        vehicle.year
                            ? String(vehicle.year)
                            : "-",
                    ],
                    [
                        "Dirección",
                        vehicle.department ||
                            "-",
                    ],
                    [
                        "Estado operativo",
                        getStatusLabel(
                            vehicle.operational_status,
                        ),
                    ],
                ],
                theme: "grid",
                margin: {
                    left: marginX,
                    right: marginX,
                },
                styles: {
                    fontSize: 8.5,
                    cellPadding: 2.2,
                    textColor: [
                        51,
                        65,
                        85,
                    ],
                    lineColor: [
                        226,
                        232,
                        240,
                    ],
                    lineWidth: 0.15,
                },
                headStyles: {
                    fillColor: [
                        5,
                        150,
                        105,
                    ],
                    textColor: [
                        255,
                        255,
                        255,
                    ],
                    fontStyle: "bold",
                },
                alternateRowStyles: {
                    fillColor: [
                        248,
                        250,
                        252,
                    ],
                },
                columnStyles: {
                    0: {
                        cellWidth: 55,
                        fontStyle: "bold",
                    },
                    1: {
                        cellWidth: 127,
                    },
                },
            });

            let nextY =
                (doc.lastAutoTable?.finalY ??
                    topY) + 8;

            if (nextY > 240) {
                doc.addPage();
                nextY = 18;
            }

            doc.setFont(
                "helvetica",
                "bold",
            );

            doc.setFontSize(11.5);
            doc.setTextColor(
                30,
                41,
                59,
            );

            doc.text(
                "Utilización y responsables",
                marginX,
                nextY,
            );

            autoTable(doc, {
                startY: nextY + 3,
                head: [[
                    "Campo",
                    "Valor",
                ]],
                body: [
                    [
                        "Utilización",
                        vehicle.utilization ||
                            "-",
                    ],
                    [
                        "Franja horaria",
                        vehicle.schedule || "-",
                    ],
                    [
                        "Chofer titular 1",
                        vehicle.primary_driver_1 ||
                            "-",
                    ],
                    [
                        "Chofer titular 2",
                        vehicle.primary_driver_2 ||
                            "-",
                    ],
                    [
                        "Chofer suplente",
                        vehicle.backup_driver ||
                            "-",
                    ],
                ],
                theme: "grid",
                margin: {
                    left: marginX,
                    right: marginX,
                },
                styles: {
                    fontSize: 8.5,
                    cellPadding: 2.2,
                    textColor: [
                        51,
                        65,
                        85,
                    ],
                    lineColor: [
                        226,
                        232,
                        240,
                    ],
                    lineWidth: 0.15,
                },
                headStyles: {
                    fillColor: [
                        16,
                        185,
                        129,
                    ],
                    textColor: [
                        255,
                        255,
                        255,
                    ],
                    fontStyle: "bold",
                },
                alternateRowStyles: {
                    fillColor: [
                        248,
                        250,
                        252,
                    ],
                },
                columnStyles: {
                    0: {
                        cellWidth: 55,
                        fontStyle: "bold",
                    },
                    1: {
                        cellWidth: 127,
                    },
                },
            });

            nextY =
                (doc.lastAutoTable?.finalY ??
                    nextY) + 8;

            if (nextY > 235) {
                doc.addPage();
                nextY = 18;
            }

            doc.setFont(
                "helvetica",
                "bold",
            );

            doc.setFontSize(11.5);
            doc.setTextColor(
                30,
                41,
                59,
            );

            doc.text(
                "Equipamiento y tecnología",
                marginX,
                nextY,
            );

            autoTable(doc, {
                startY: nextY + 3,
                head: [[
                    "TAG RFID",
                    "ALLTRACK",
                    "Lector iButton",
                    "Cámara",
                ]],
                body: [[
                    vehicle.rfid_tag || "-",
                    formatBoolean(
                        vehicle.has_alltrack,
                    ),
                    formatBoolean(
                        vehicle.has_ibutton_reader,
                    ),
                    formatBoolean(
                        vehicle.has_camera,
                    ),
                ]],
                theme: "grid",
                margin: {
                    left: marginX,
                    right: marginX,
                },
                styles: {
                    fontSize: 8.2,
                    cellPadding: 2.2,
                    textColor: [
                        51,
                        65,
                        85,
                    ],
                    lineColor: [
                        226,
                        232,
                        240,
                    ],
                    lineWidth: 0.15,
                    halign: "center",
                },
                headStyles: {
                    fillColor: [
                        16,
                        185,
                        129,
                    ],
                    textColor: [
                        255,
                        255,
                        255,
                    ],
                    fontStyle: "bold",
                },
            });

            nextY =
                (doc.lastAutoTable?.finalY ??
                    nextY) + 8;

            if (nextY > 225) {
                doc.addPage();
                nextY = 18;
            }

            doc.setFont(
                "helvetica",
                "bold",
            );

            doc.setFontSize(11.5);
            doc.setTextColor(
                30,
                41,
                59,
            );

            doc.text(
                "Estado y observaciones",
                marginX,
                nextY,
            );

            autoTable(doc, {
                startY: nextY + 3,
                head: [[
                    "Campo",
                    "Detalle",
                ]],
                body: [
                    [
                        "Motivo de reparación",
                        vehicle.repair_reason ||
                            "-",
                    ],
                    [
                        "Motivo fuera de servicio",
                        vehicle.out_of_service_reason ||
                            "-",
                    ],
                    [
                        "Observaciones",
                        vehicle.observations ||
                            "-",
                    ],
                ],
                theme: "grid",
                margin: {
                    left: marginX,
                    right: marginX,
                },
                styles: {
                    fontSize: 8.5,
                    cellPadding: 2.2,
                    textColor: [
                        51,
                        65,
                        85,
                    ],
                    lineColor: [
                        226,
                        232,
                        240,
                    ],
                    lineWidth: 0.15,
                    overflow: "linebreak",
                },
                headStyles: {
                    fillColor: [
                        16,
                        185,
                        129,
                    ],
                    textColor: [
                        255,
                        255,
                        255,
                    ],
                    fontStyle: "bold",
                },
                alternateRowStyles: {
                    fillColor: [
                        248,
                        250,
                        252,
                    ],
                },
                columnStyles: {
                    0: {
                        cellWidth: 55,
                        fontStyle: "bold",
                    },
                    1: {
                        cellWidth: 127,
                    },
                },
            });

            nextY =
                (doc.lastAutoTable?.finalY ??
                    nextY) + 8;

            if (
                criticality &&
                vehicle.active
            ) {
                if (nextY > 225) {
                    doc.addPage();
                    nextY = 18;
                }

                doc.setFont(
                    "helvetica",
                    "bold",
                );

                doc.setFontSize(11.5);
                doc.setTextColor(
                    30,
                    41,
                    59,
                );

                doc.text(
                    "Criticidad actual",
                    marginX,
                    nextY,
                );

                autoTable(doc, {
                    startY: nextY + 3,
                    head: [[
                        "OT 6 meses",
                        "Conf. mecánica",
                        "Crit. servicio",
                        "Reemplazo",
                        "Seguridad",
                        "Total",
                        "Estado",
                    ]],
                    body: [[
                        criticality.work_orders_count,
                        criticality.mechanical_reliability_score,
                        criticality.service_criticality,
                        criticality.replacement_score,
                        criticality.has_checklist
                            ? criticality.security_score
                            : "--",
                        criticality.total_criticality !== null
                            ? criticality.total_criticality
                            : "--",
                        criticality.status_display ||
                            criticality.status_label ||
                            "SIN DATOS",
                    ]],
                    theme: "grid",
                    margin: {
                        left: marginX,
                        right: marginX,
                    },
                    styles: {
                        fontSize: 7.8,
                        cellPadding: 2,
                        textColor: [
                            51,
                            65,
                            85,
                        ],
                        lineColor: [
                            226,
                            232,
                            240,
                        ],
                        lineWidth: 0.15,
                        halign: "center",
                    },
                    headStyles: {
                        fillColor: [
                            5,
                            150,
                            105,
                        ],
                        textColor: [
                            255,
                            255,
                            255,
                        ],
                        fontStyle: "bold",
                    },
                });

                nextY =
                    (doc.lastAutoTable?.finalY ??
                        nextY) + 8;
            }

            if (
                latestRegularWorkOrders.length >
                0
            ) {
                if (nextY > 220) {
                    doc.addPage();
                    nextY = 18;
                }

                doc.setFont(
                    "helvetica",
                    "bold",
                );

                doc.setFontSize(11.5);
                doc.setTextColor(
                    30,
                    41,
                    59,
                );

                doc.text(
                    "Órdenes de trabajo · últimos 6 meses",
                    marginX,
                    nextY,
                );

                autoTable(doc, {
                    startY: nextY + 3,
                    head: [[
                        "OT",
                        "Fecha",
                        "Tipo",
                        "Reparación",
                        "Detalle",
                        "Estado",
                    ]],
                    body:
                        latestRegularWorkOrders.map(
                            (order) => [
                                order.order_number ||
                                    "-",
                                formatDate(
                                    order.entry_date,
                                ),
                                order.failure_type ||
                                    "-",
                                order.repair_type ||
                                    "-",
                                getWorkOrderSummary(
                                    order,
                                ),
                                order.status ||
                                    "-",
                            ],
                        ),
                    theme: "grid",
                    showHead: "everyPage",
                    rowPageBreak: "avoid",
                    margin: {
                        left: marginX,
                        right: marginX,
                        top: 18,
                        bottom: 16,
                    },
                    styles: {
                        fontSize: 7.5,
                        cellPadding: 1.8,
                        textColor: [
                            51,
                            65,
                            85,
                        ],
                        lineColor: [
                            226,
                            232,
                            240,
                        ],
                        lineWidth: 0.15,
                        overflow: "linebreak",
                        valign: "middle",
                    },
                    headStyles: {
                        fillColor: [
                            16,
                            185,
                            129,
                        ],
                        textColor: [
                            255,
                            255,
                            255,
                        ],
                        fontStyle: "bold",
                    },
                    alternateRowStyles: {
                        fillColor: [
                            248,
                            250,
                            252,
                        ],
                    },
                    columnStyles: {
                        0: {
                            cellWidth: 15,
                        },
                        1: {
                            cellWidth: 22,
                        },
                        2: {
                            cellWidth: 28,
                        },
                        3: {
                            cellWidth: 28,
                        },
                        4: {
                            cellWidth: 70,
                        },
                        5: {
                            cellWidth: 20,
                        },
                    },
                });
            }

            const pageCount =
                doc.getNumberOfPages();

            for (
                let pageNumber = 1;
                pageNumber <= pageCount;
                pageNumber += 1
            ) {
                doc.setPage(pageNumber);

                doc.setDrawColor(
                    226,
                    232,
                    240,
                );

                doc.line(
                    marginX,
                    pageHeight - 13,
                    pageWidth - marginX,
                    pageHeight - 13,
                );

                doc.setFont(
                    "helvetica",
                    "normal",
                );

                doc.setFontSize(7.5);
                doc.setTextColor(
                    100,
                    116,
                    139,
                );

                doc.text(
                    "Sistema Integral SAySSPP · Planta Vehicular",
                    marginX,
                    pageHeight - 7,
                );

                doc.text(
                    `Página ${pageNumber} de ${pageCount}`,
                    pageWidth - marginX,
                    pageHeight - 7,
                    {
                        align: "right",
                    },
                );
            }

            const safeCode =
                vehicle.code
                    .trim()
                    .replace(
                        /[^a-zA-Z0-9_-]+/g,
                        "_",
                    );

            doc.save(
                `ficha_vehiculo_${safeCode}.pdf`,
            );

            toast.success(
                "Ficha del vehículo exportada correctamente.",
            );
        } catch (error) {
            console.error(
                "Error exportando la ficha del vehículo:",
                error,
            );

            toast.error(
                "No se pudo exportar la ficha del vehículo.",
            );
        } finally {
            setIsExportingPdf(false);
        }
    };

    return (
        <>
            <PageLoader show={navigationLoading} />

            <div className="container mx-auto space-y-6 p-6">
                {/* =====================================================
            CABECERA
        ====================================================== */}

                <div className="flex flex-col gap-4">
                    <Button
                        type="button"
                        variant="ghost"
                        className="-ml-2 w-fit gap-2"
                        onClick={() =>
                            router.push(
                                "/dashboard/planta-vehicular",
                            )
                        }
                    >
                        <ArrowLeft className="h-4 w-4" />

                        Volver a Planta Vehicular
                    </Button>

                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                        <div>
                            <div className="flex flex-wrap items-center gap-3">
                                <h1 className="text-3xl font-bold tracking-tight">
                                    {vehicle.code}
                                </h1>

                                {!vehicle.active && (
                                    <Badge
                                        variant="outline"
                                        className="border-red-200 bg-red-100 text-red-800"
                                    >
                                        <CircleOff className="mr-1 h-3.5 w-3.5" />

                                        Dado de baja
                                    </Badge>
                                )}
                            </div>

                            <p className="mt-2 text-xl font-semibold">
                                {vehicle.vehicle}
                            </p>

                            <p className="mt-1 text-muted-foreground">
                                {vehicle.license_plate ||
                                    "Sin dominio cargado"}
                            </p>
                        </div>

                        <div className="flex flex-col gap-2 sm:flex-row">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={exportToPdf}
                                disabled={
                                    isExportingPdf
                                }
                            >
                                {isExportingPdf ? (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                ) : (
                                    <FilePenLine className="mr-2 h-4 w-4" />
                                )}

                                {isExportingPdf
                                    ? "Generando PDF..."
                                    : "Exportar PDF"}
                            </Button>

                            {vehicle.has_alltrack && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={
                                        handleOpenTracking
                                    }
                                    className="border-emerald-200 bg-emerald-50/60 text-emerald-800 hover:border-emerald-300 hover:bg-emerald-100/80 hover:text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/20 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                                >
                                    <MapPin className="mr-2 h-4 w-4" />

                                    Rastrear vehículo
                                </Button>
                            )}


                            {vehicle.has_alltrack && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={
                                        handleOpenAlltrackReport
                                    }
                                    className="border-sky-200 bg-sky-50/60 text-sky-800 hover:border-sky-300 hover:bg-sky-100/80 hover:text-sky-900 dark:border-sky-900 dark:bg-sky-950/20 dark:text-sky-300 dark:hover:bg-sky-950/40"
                                >
                                    <Activity className="mr-2 h-4 w-4" />

                                    Informe Alltrack
                                </Button>
                            )}

                            {canManage && (
                                <>
                                {vehicle.active ? (
                                    <>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={
                                                handleEditVehicle
                                            }
                                            disabled={
                                                navigationLoading
                                            }
                                        >
                                            <Edit className="mr-2 h-4 w-4" />

                                            Editar vehículo
                                        </Button>

                                        <Button
                                            type="button"
                                            variant="destructive"
                                            onClick={
                                                handleOpenDeactivation
                                            }
                                        >
                                            <CircleOff className="mr-2 h-4 w-4" />

                                            Dar de baja
                                        </Button>
                                    </>
                                ) : (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="border-green-300 text-green-700 hover:bg-green-50 hover:text-green-800 dark:border-green-900 dark:text-green-400 dark:hover:bg-green-950/30"
                                        onClick={() =>
                                            setReactivationOpen(
                                                true,
                                            )
                                        }
                                    >
                                        <RotateCcw className="mr-2 h-4 w-4" />

                                        Reactivar vehículo
                                    </Button>
                                )}

                                <Button
                                    type="button"
                                    variant="outline"
                                    className="border-red-300 text-red-700 hover:bg-red-50 hover:text-red-800 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/30"
                                    onClick={
                                        handleOpenDelete
                                    }
                                >
                                    <Trash2 className="mr-2 h-4 w-4" />

                                    Eliminar definitivamente
                                </Button>
                                </>
                            )}
                        </div>
                    </div>
                </div>

                {/* =====================================================
            ALERTA BAJA
        ====================================================== */}

                {!vehicle.active && (
                    <Card className="border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/20">
                        <CardContent className="py-5">
                            <div className="flex items-start gap-4">
                                <div className="rounded-full border border-red-300 bg-red-100 p-3 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
                                    <AlertTriangle className="h-6 w-6" />
                                </div>

                                <div className="flex-1 space-y-4">
                                    <div>
                                        <h2 className="text-lg font-bold text-red-800 dark:text-red-300">
                                            VEHÍCULO DADO DE BAJA
                                        </h2>

                                        <p className="mt-1 text-sm text-red-700/80 dark:text-red-300/80">
                                            Esta unidad ya no forma parte de la planta vehicular activa.
                                        </p>
                                    </div>

                                    <div className="grid grid-cols-1 gap-3 text-sm md:grid-cols-2">
                                        <div>
                                            <span className="text-muted-foreground">
                                                Fecha de baja
                                            </span>

                                            <p className="font-semibold">
                                                {formatDate(
                                                    vehicle.deactivation_date,
                                                )}
                                            </p>
                                        </div>

                                        <div>
                                            <span className="text-muted-foreground">
                                                Motivo
                                            </span>

                                            <p className="font-semibold">
                                                {vehicle.deactivation_reason ||
                                                    "-"}
                                            </p>
                                        </div>
                                    </div>

                                    {canManage && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            className="border-green-300 bg-background text-green-700 hover:bg-green-50 hover:text-green-800 dark:border-green-900 dark:text-green-400 dark:hover:bg-green-950/30"
                                            onClick={() =>
                                                setReactivationOpen(
                                                    true,
                                                )
                                            }
                                        >
                                            <RotateCcw className="mr-2 h-4 w-4" />

                                            Reactivar vehículo
                                        </Button>
                                    )}
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                )}

                {isReadonly && (
                    <Card>
                        <CardContent className="py-4">
                            <p className="text-sm text-muted-foreground">
                                Estás viendo esta ficha en modo solo lectura.
                                Podés consultar toda la información del vehículo,
                                pero no realizar modificaciones.
                            </p>
                        </CardContent>
                    </Card>
                )}

                {/* =====================================================
            FOTO + ESTADOS
        ====================================================== */}

                <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.15fr_1fr]">
                    <Card className="overflow-hidden">
                        <div className="flex min-h-[360px] items-center justify-center overflow-hidden bg-muted/30">
                            {vehicleImageLoading ? (
                                <div className="flex flex-col items-center gap-3 text-muted-foreground">
                                    <Loader2 className="h-8 w-8 animate-spin" />

                                    <span className="text-sm">
                                        Cargando fotografía...
                                    </span>
                                </div>
                            ) : vehicleImageUrl ? (
                                <img
                                    src={vehicleImageUrl}
                                    alt={`${vehicle.code} - ${vehicle.vehicle}`}
                                    loading="eager"
                                    decoding="async"
                                    fetchPriority="high"
                                    className="h-full min-h-[360px] w-full object-contain"
                                />
                            ) : (
                                <img
                                    src="/planta-vehicular-foto-pendiente.png"
                                    alt="Foto pendiente de carga - Planta Vehicular de General Pico"
                                    loading="eager"
                                    decoding="async"
                                    className="h-full min-h-[360px] w-full object-contain"
                                />
                            )}
                        </div>
                    </Card>

                    <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-1">
                        <Card>
                            <CardHeader>
                                <CardTitle>
                                    Estado del vehículo
                                </CardTitle>
                            </CardHeader>

                            <CardContent className="space-y-5">
                                <div>
                                    <p className="mb-2 text-sm text-muted-foreground">
                                        {vehicle.active
                                            ? "Estado operativo"
                                            : "Último estado operativo registrado"}
                                    </p>

                                    <Badge
                                        variant="outline"
                                        className={getStatusBadgeClass(
                                            vehicle.operational_status,
                                        )}
                                    >
                                        {getStatusLabel(
                                            vehicle.operational_status,
                                        )}
                                    </Badge>

                                    {!vehicle.active && (
                                        <p className="mt-2 text-xs text-muted-foreground">
                                            Este estado corresponde al último registro operativo
                                            antes de la baja.
                                        </p>
                                    )}
                                </div>

                                <InfoRow
                                    icon={
                                        <MapPin className="h-4 w-4" />
                                    }
                                    label="Dirección"
                                    value={
                                        vehicle.department
                                    }
                                />

                                <InfoRow
                                    icon={
                                        <CalendarDays className="h-4 w-4" />
                                    }
                                    label="Año"
                                    value={
                                        vehicle.year
                                            ? String(
                                                vehicle.year,
                                            )
                                            : null
                                    }
                                />

                                <InfoRow
                                    icon={
                                        <Truck className="h-4 w-4" />
                                    }
                                    label="Tipo"
                                    value={
                                        vehicle.vehicle_type
                                    }
                                />

                                <InfoRow
                                    icon={
                                        <IdCard className="h-4 w-4" />
                                    }
                                    label="Dominio"
                                    value={
                                        vehicle.license_plate
                                    }
                                />
                            </CardContent>
                        </Card>

                        <Card
                            className={
                                !vehicle.active
                                    ? "border-red-200 dark:border-red-900"
                                    : undefined
                            }
                        >
                            <CardHeader>
                                <CardTitle>
                                    Estado administrativo
                                </CardTitle>
                            </CardHeader>

                            <CardContent className="space-y-5">
                                <InfoRow
                                    label="Situación"
                                    value={
                                        vehicle.active
                                            ? "Activo"
                                            : "Dado de baja"
                                    }
                                />

                                {!vehicle.active && (
                                    <>
                                        <InfoRow
                                            label="Fecha de baja"
                                            value={formatDate(
                                                vehicle.deactivation_date,
                                            )}
                                        />

                                        <InfoRow
                                            label="Motivo de baja"
                                            value={
                                                vehicle.deactivation_reason
                                            }
                                        />
                                    </>
                                )}
                            </CardContent>
                        </Card>
                    </div>
                </div>

                {/* =====================================================
            CRITICIDAD DEL VEHÍCULO
        ====================================================== */}

                <Card>
                    <CardHeader>
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                                <CardTitle className="flex items-center gap-2">
                                    <Gauge className="h-5 w-5" />
                                    Criticidad actual
                                </CardTitle>

                                <p className="mt-1 text-sm text-muted-foreground">
                                    Cálculo conectado al módulo de Taller según OT,
                                    criticidad del servicio, reemplazo y seguridad.
                                </p>
                            </div>

                            {!criticalityLoading && (
                                <Badge
                                    variant="outline"
                                    className={[
                                        getCriticalityBadgeClass(
                                            !vehicle.active
                                                ? "DADO DE BAJA"
                                                : criticality?.status_display ||
                                                    criticality?.status_label ||
                                                    "SIN DATOS",
                                        ),
                                        "w-fit px-3 py-1 font-bold",
                                    ].join(" ")}
                                >
                                    {!vehicle.active
                                        ? "DADO DE BAJA"
                                        : criticality?.status_display ||
                                            criticality?.status_label ||
                                            "SIN DATOS"}
                                </Badge>
                            )}
                        </div>
                    </CardHeader>

                    <CardContent>
                        {criticalityLoading ? (
                            <div className="flex min-h-[140px] items-center justify-center gap-2 text-muted-foreground">
                                <Loader2 className="h-5 w-5 animate-spin" />
                                Cargando criticidad...
                            </div>
                        ) : !vehicle.active ? (
                            <div className="rounded-xl border bg-muted/20 p-4 text-sm text-muted-foreground">
                                El vehículo está dado de baja y queda excluido del
                                cálculo de criticidad activa.
                            </div>
                        ) : criticalityError ? (
                            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/20 dark:text-red-300">
                                {criticalityError}
                            </div>
                        ) : !criticality ? (
                            <div className="rounded-xl border bg-muted/20 p-4 text-sm text-muted-foreground">
                                No hay datos de criticidad disponibles para este vehículo.
                            </div>
                        ) : (
                            <div className="space-y-5">
                                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                                    <CriticalityMetric
                                        label="OT 6 meses"
                                        value={String(
                                            criticality.work_orders_count,
                                        )}
                                    />

                                    <CriticalityMetric
                                        label="Conf. mecánica"
                                        value={String(
                                            criticality.mechanical_reliability_score,
                                        )}
                                    />

                                    <CriticalityMetric
                                        label="Crit. servicio"
                                        value={String(
                                            criticality.service_criticality,
                                        )}
                                    />

                                    <CriticalityMetric
                                        label="Reemplazo"
                                        value={String(
                                            criticality.replacement_score,
                                        )}
                                    />

                                    <CriticalityMetric
                                        label="Seguridad"
                                        value={
                                            criticality.has_checklist
                                                ? String(
                                                    criticality.security_score,
                                                )
                                                : "--"
                                        }
                                    />

                                    <CriticalityMetric
                                        label="Total"
                                        value={
                                            criticality.total_criticality !== null
                                                ? String(
                                                    criticality.total_criticality,
                                                )
                                                : "--"
                                        }
                                        emphasized
                                    />
                                </div>

                                {!criticality.has_checklist && (
                                    <div className="rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-800 dark:border-orange-900 dark:bg-orange-950/20 dark:text-orange-300">
                                        Este vehículo no tiene checklist cargada, por eso
                                        no se puede calcular la criticidad total.
                                    </div>
                                )}

                                {criticality.notes?.trim() && (
                                    <div className="rounded-xl border bg-muted/20 p-4">
                                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                            Observaciones de criticidad
                                        </p>

                                        <p className="mt-2 text-sm">
                                            {criticality.notes}
                                        </p>
                                    </div>
                                )}
                            </div>
                        )}
                    </CardContent>
                </Card>

                {/* =====================================================
            ÓRDENES DE TRABAJO
        ====================================================== */}

                <Card id="ordenes-trabajo" className="scroll-mt-24">
                    <CardHeader>
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                            <div>
                                <CardTitle className="flex items-center gap-2">
                                    <Wrench className="h-5 w-5" />
                                    Órdenes de trabajo
                                </CardTitle>

                                <p className="mt-1 text-sm text-muted-foreground">
                                    Resumen de intervenciones del Taller sobre esta unidad.
                                    Los mantenimientos se muestran por separado.
                                </p>
                            </div>

                            <div className="flex flex-wrap gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() =>
                                        navigateWithLoader(
                                            workOrdersSixMonthsHref,
                                        )
                                    }
                                >
                                    <CalendarDays className="mr-2 h-4 w-4" />
                                    Últimos 6 meses
                                </Button>

                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() =>
                                        navigateWithLoader(
                                            workOrdersHistoryHref,
                                        )
                                    }
                                >
                                    <History className="mr-2 h-4 w-4" />
                                    Historial completo
                                </Button>
                            </div>
                        </div>
                    </CardHeader>

                    <CardContent>
                        {workOrdersLoading ? (
                            <div className="flex min-h-[160px] items-center justify-center gap-2 text-muted-foreground">
                                <Loader2 className="h-5 w-5 animate-spin" />
                                Cargando órdenes de trabajo...
                            </div>
                        ) : workOrdersError ? (
                            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/20 dark:text-red-300">
                                {workOrdersError}
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.4fr_0.8fr]">
                                <div className="space-y-3">
                                    <div className="flex items-center justify-between gap-3">
                                        <div>
                                            <p className="font-semibold">
                                                Últimas OT en los últimos 6 meses
                                            </p>

                                            <p className="text-xs text-muted-foreground">
                                                Se muestran todas las intervenciones
                                                registradas en los últimos 6 meses,
                                                dejando mantenimiento separado.
                                            </p>
                                        </div>

                                        <Badge variant="outline">
                                            Historial completo:{" "}
                                            {vehicleWorkOrders.length} OT
                                        </Badge>
                                    </div>

                                    {latestRegularWorkOrders.length === 0 ? (
                                        <div className="rounded-xl border bg-muted/20 p-4 text-sm text-muted-foreground">
                                            No hay órdenes de trabajo registradas en
                                            los últimos 6 meses fuera de mantenimiento.
                                        </div>
                                    ) : (
                                        <div className="overflow-hidden rounded-xl border">
                                            {latestRegularWorkOrders.map(
                                                (order) => (
                                                    <WorkOrderPreviewRow
                                                        key={String(
                                                            order.id,
                                                        )}
                                                        order={order}
                                                        returnTo={`${pathname}#ordenes-trabajo`}
                                                    />
                                                ),
                                            )}
                                        </div>
                                    )}
                                </div>

                                <div className="space-y-3">
                                    <div>
                                        <p className="font-semibold">
                                            Último mantenimiento
                                        </p>

                                        <p className="text-xs text-muted-foreground">
                                            Separado de las demás OT para identificar
                                            rápidamente la última intervención de
                                            mantenimiento.
                                        </p>
                                    </div>

                                    {latestMaintenance ? (
                                        <div className="rounded-xl border border-slate-300 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/40">
                                            <div className="flex flex-wrap items-start justify-between gap-3">
                                                <div>
                                                    <Badge
                                                        variant="outline"
                                                        className="border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                                                    >
                                                        MANTENIMIENTO
                                                    </Badge>

                                                    <p className="mt-3 text-base font-semibold">
                                                        OT{" "}
                                                        {latestMaintenance.order_number ||
                                                            "-"}
                                                    </p>

                                                    <p className="mt-1 text-sm text-muted-foreground">
                                                        {formatDate(
                                                            latestMaintenance.entry_date,
                                                        )}
                                                    </p>
                                                </div>

                                                <Badge
                                                    variant="outline"
                                                    className="shrink-0"
                                                >
                                                    {latestMaintenance.status ||
                                                        "Sin estado"}
                                                </Badge>
                                            </div>

                                            <p className="mt-4 text-sm">
                                                {getWorkOrderSummary(
                                                    latestMaintenance,
                                                )}
                                            </p>

                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                className="mt-4 w-full"
                                                onClick={() =>
                                                    navigateWithLoader(
                                                        maintenanceHistoryHref,
                                                    )
                                                }
                                            >
                                                <Wrench className="mr-2 h-4 w-4" />
                                                Ver mantenimientos
                                            </Button>
                                        </div>
                                    ) : (
                                        <div className="rounded-xl border bg-muted/20 p-4">
                                            <p className="text-sm text-muted-foreground">
                                                No hay mantenimiento registrado para
                                                este vehículo.
                                            </p>

                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                className="mt-4 w-full"
                                                onClick={() =>
                                                    navigateWithLoader(
                                                        maintenanceHistoryHref,
                                                    )
                                                }
                                            >
                                                Ver mantenimientos
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>

                {/* =====================================================
            INFORMACIÓN GENERAL
        ====================================================== */}

                <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                    <Card>
                        <CardHeader>
                            <CardTitle>
                                Información general
                            </CardTitle>
                        </CardHeader>

                        <CardContent className="space-y-5">
                            <InfoRow
                                icon={
                                    <Truck className="h-4 w-4" />
                                }
                                label="Código"
                                value={vehicle.code}
                            />

                            <InfoRow
                                icon={
                                    <Car className="h-4 w-4" />
                                }
                                label="Vehículo"
                                value={vehicle.vehicle}
                            />

                            <InfoRow
                                icon={
                                    <IdCard className="h-4 w-4" />
                                }
                                label="Dominio"
                                value={
                                    vehicle.license_plate
                                }
                            />

                            <InfoRow
                                icon={
                                    <Truck className="h-4 w-4" />
                                }
                                label="Tipo de vehículo"
                                value={
                                    vehicle.vehicle_type
                                }
                            />

                            <InfoRow
                                icon={
                                    <CalendarDays className="h-4 w-4" />
                                }
                                label="Año"
                                value={
                                    vehicle.year
                                        ? String(
                                            vehicle.year,
                                        )
                                        : null
                                }
                            />

                            <InfoRow
                                icon={
                                    <MapPin className="h-4 w-4" />
                                }
                                label="Dirección"
                                value={
                                    vehicle.department
                                }
                            />
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle>
                                Utilización y responsables
                            </CardTitle>
                        </CardHeader>

                        <CardContent className="space-y-5">
                            <InfoRow
                                icon={
                                    <Gauge className="h-4 w-4" />
                                }
                                label="Utilización"
                                value={
                                    vehicle.utilization
                                }
                            />

                            <InfoRow
                                icon={
                                    <Clock3 className="h-4 w-4" />
                                }
                                label="Franja horaria"
                                value={
                                    vehicle.schedule
                                }
                            />

                            <InfoRow
                                icon={
                                    <UserRound className="h-4 w-4" />
                                }
                                label="Chofer titular 1"
                                value={
                                    vehicle.primary_driver_1
                                }
                            />

                            <InfoRow
                                icon={
                                    <UsersRound className="h-4 w-4" />
                                }
                                label="Chofer titular 2"
                                value={
                                    vehicle.primary_driver_2
                                }
                            />

                            <InfoRow
                                icon={
                                    <UserRound className="h-4 w-4" />
                                }
                                label="Chofer suplente"
                                value={
                                    vehicle.backup_driver
                                }
                            />
                        </CardContent>
                    </Card>
                </div>

                {/* =====================================================
            EQUIPAMIENTO
        ====================================================== */}

                <Card>
                    <CardHeader>
                        <CardTitle>
                            Equipamiento y tecnología
                        </CardTitle>
                    </CardHeader>

                    <CardContent>
                        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
                            <EquipmentCard
                                icon={
                                    <Radio className="h-5 w-5" />
                                }
                                title="TAG RFID"
                                value={
                                    vehicle.rfid_tag ||
                                    "-"
                                }
                            />

                            <EquipmentCard
                                icon={
                                    <MapPin className="h-5 w-5" />
                                }
                                title="ALLTRACK"
                                value={formatBoolean(
                                    vehicle.has_alltrack,
                                )}
                            />

                            <EquipmentCard
                                icon={
                                    <IdCard className="h-5 w-5" />
                                }
                                title="Lector iButton"
                                value={formatBoolean(
                                    vehicle.has_ibutton_reader,
                                )}
                            />

                            <EquipmentCard
                                icon={
                                    <Camera className="h-5 w-5" />
                                }
                                title="Cámara"
                                value={formatBoolean(
                                    vehicle.has_camera,
                                )}
                            />
                        </div>
                    </CardContent>
                </Card>

                {/* =====================================================
            ESTADO Y TALLER
        ====================================================== */}

                <Card>
                    <CardHeader>
                        <CardTitle>
                            Estado y taller
                        </CardTitle>
                    </CardHeader>

                    <CardContent className="space-y-5">
                        <InfoRow
                            icon={
                                <Wrench className="h-4 w-4" />
                            }
                            label="Motivo de reparación"
                            value={
                                vehicle.repair_reason
                            }
                        />

                        <InfoRow
                            icon={
                                <CircleOff className="h-4 w-4" />
                            }
                            label="Motivo fuera de servicio"
                            value={
                                vehicle.out_of_service_reason
                            }
                        />

                        <div className="space-y-2">
                            <p className="text-sm font-medium">
                                Observaciones
                            </p>

                            <div className="min-h-[100px] rounded-lg border bg-muted/20 p-4 text-sm">
                                {vehicle.observations?.trim() ||
                                    "Sin observaciones."}
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* =====================================================
            HISTORIA DEL VEHÍCULO
        ====================================================== */}

                <Card>
                    <CardHeader>
                        <div className="flex flex-col gap-4">
                            <div className="flex items-center gap-3">
                                <div className="rounded-xl border p-2">
                                    <History className="h-5 w-5" />
                                </div>

                                <div>
                                    <CardTitle>
                                        Historia del vehículo
                                    </CardTitle>

                                    <p className="mt-1 text-sm text-muted-foreground">
                                        Registro cronológico de todos los acontecimientos
                                        y cambios realizados sobre esta unidad.
                                    </p>
                                </div>
                            </div>

                            {/* ===============================================
                  FILTROS HISTORIAL
              ================================================ */}

                            <div className="rounded-xl border bg-muted/10 p-4">
                                <div className="mb-4 flex items-center gap-2">
                                    <Filter className="h-4 w-4 text-muted-foreground" />

                                    <p className="text-sm font-semibold">
                                        Filtrar historial
                                    </p>
                                </div>

                                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                                    {/* TIPO */}
                                    <div className="space-y-1">
                                        <Label className="text-xs text-muted-foreground">
                                            Tipo
                                        </Label>

                                        <Select
                                            value={historyType}
                                            onValueChange={setHistoryType}
                                        >
                                            <SelectTrigger className="h-10 w-full">
                                                <SelectValue placeholder="Tipo de acontecimiento" />
                                            </SelectTrigger>

                                            <SelectContent>
                                                <SelectItem value={HISTORY_ALL}>
                                                    Todos los tipos
                                                </SelectItem>

                                                {HISTORY_TYPE_OPTIONS.map((option) => (
                                                    <SelectItem
                                                        key={option.value}
                                                        value={option.value}
                                                    >
                                                        {option.label}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    {/* DESDE */}
                                    <div className="space-y-1">
                                        <Label
                                            htmlFor="history-date-from"
                                            className="text-xs text-muted-foreground"
                                        >
                                            Desde
                                        </Label>

                                        <Input
                                            id="history-date-from"
                                            type="date"
                                            value={historyDateFrom}
                                            onChange={(event) =>
                                                setHistoryDateFrom(
                                                    event.target.value,
                                                )
                                            }
                                            className="h-10"
                                        />
                                    </div>

                                    {/* HASTA */}
                                    <div className="space-y-1">
                                        <Label
                                            htmlFor="history-date-to"
                                            className="text-xs text-muted-foreground"
                                        >
                                            Hasta
                                        </Label>

                                        <Input
                                            id="history-date-to"
                                            type="date"
                                            value={historyDateTo}
                                            onChange={(event) =>
                                                setHistoryDateTo(
                                                    event.target.value,
                                                )
                                            }
                                            className="h-10"
                                        />
                                    </div>
                                </div>

                                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="text-xs text-muted-foreground">
                                        {historyTotal} acontecimiento
                                        {historyTotal === 1
                                            ? ""
                                            : "s"}{" "}
                                        encontrado
                                        {historyTotal === 1
                                            ? ""
                                            : "s"}
                                    </div>

                                    {hasHistoryFilters && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={
                                                clearHistoryFilters
                                            }
                                        >
                                            <X className="mr-2 h-4 w-4" />

                                            Limpiar filtros
                                        </Button>
                                    )}
                                </div>
                            </div>
                        </div>
                    </CardHeader>

                    <CardContent>
                        {historyLoading ? (
                            <div className="flex min-h-[180px] items-center justify-center gap-2 text-muted-foreground">
                                <Loader2 className="h-5 w-5 animate-spin" />

                                Cargando historial...
                            </div>
                        ) : history.length ===
                            0 ? (
                            <div className="rounded-xl border border-dashed py-12 text-center">
                                <History className="mx-auto h-8 w-8 text-muted-foreground" />

                                <p className="mt-3 font-medium">
                                    No hay acontecimientos para mostrar
                                </p>

                                <p className="mt-1 text-sm text-muted-foreground">
                                    {hasHistoryFilters
                                        ? "No encontramos movimientos que coincidan con los filtros seleccionados."
                                        : "Todavía no hay acontecimientos registrados para esta unidad."}
                                </p>

                                {hasHistoryFilters && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="mt-4"
                                        onClick={
                                            clearHistoryFilters
                                        }
                                    >
                                        Limpiar filtros
                                    </Button>
                                )}
                            </div>
                        ) : (
                            <>
                                <div className="relative">
                                    <div className="absolute bottom-4 left-[19px] top-4 w-px bg-border" />

                                    <div className="space-y-6">
                                        {history.map(
                                            (event) => (
                                                <HistoryItem
                                                    key={
                                                        event.id
                                                    }
                                                    event={
                                                        event
                                                    }
                                                />
                                            ),
                                        )}
                                    </div>
                                </div>

                                {/* ===========================================
                    PAGINACIÓN
                ============================================ */}

                                <div className="mt-6 flex flex-col gap-4 border-t pt-5 md:flex-row md:items-center md:justify-between">
                                    <div className="text-sm text-muted-foreground">
                                        Mostrando{" "}
                                        <span className="font-medium text-foreground">
                                            {historyFirstResult}
                                        </span>{" "}
                                        a{" "}
                                        <span className="font-medium text-foreground">
                                            {historyLastResult}
                                        </span>{" "}
                                        de{" "}
                                        <span className="font-medium text-foreground">
                                            {historyTotal}
                                        </span>{" "}
                                        acontecimientos
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            disabled={
                                                historyPage <= 1 ||
                                                historyLoading
                                            }
                                            onClick={() =>
                                                setHistoryPage(
                                                    (current) =>
                                                        Math.max(
                                                            1,
                                                            current -
                                                            1,
                                                        ),
                                                )
                                            }
                                        >
                                            <ChevronLeft className="mr-1 h-4 w-4" />

                                            Anterior
                                        </Button>

                                        <div className="min-w-[110px] text-center text-sm">
                                            Página{" "}
                                            <span className="font-semibold">
                                                {historyPage}
                                            </span>{" "}
                                            de{" "}
                                            <span className="font-semibold">
                                                {historyTotalPages}
                                            </span>
                                        </div>

                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            disabled={
                                                historyPage >=
                                                historyTotalPages ||
                                                historyLoading
                                            }
                                            onClick={() =>
                                                setHistoryPage(
                                                    (current) =>
                                                        Math.min(
                                                            historyTotalPages,
                                                            current +
                                                            1,
                                                        ),
                                                )
                                            }
                                        >
                                            Siguiente

                                            <ChevronRight className="ml-1 h-4 w-4" />
                                        </Button>
                                    </div>
                                </div>
                            </>
                        )}
                    </CardContent>
                </Card>

                {/* =====================================================
            INFORMACIÓN DEL REGISTRO
        ====================================================== */}

                <Card>
                    <CardHeader>
                        <CardTitle>
                            Información del registro
                        </CardTitle>
                    </CardHeader>

                    <CardContent className="grid grid-cols-1 gap-5 md:grid-cols-2">
                        <InfoRow
                            label="Fecha de alta"
                            value={formatDateTime(
                                vehicle.created_at,
                            )}
                        />

                        <InfoRow
                            label="Última actualización"
                            value={formatDateTime(
                                vehicle.updated_at,
                            )}
                        />
                    </CardContent>
                </Card>
            </div>

            {/* =======================================================
          MODAL RASTREO ALLTRACK
      ======================================================== */}

            <Dialog
                open={trackingOpen}
                onOpenChange={
                    setTrackingOpen
                }
            >
                <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <MapPin className="h-5 w-5 text-emerald-600" />

                            Ubicación de{" "}
                            {vehicle.code}
                        </DialogTitle>

                        <DialogDescription>
                            {vehicle.vehicle}
                            {vehicle.license_plate
                                ? ` · ${vehicle.license_plate}`
                                : ""}
                            . Se muestra la última posición válida informada por Alltrack.
                        </DialogDescription>
                    </DialogHeader>

                    {trackingLoading &&
                    !trackingData ? (
                        <div className="flex min-h-[360px] flex-col items-center justify-center gap-3 rounded-xl border bg-muted/20">
                            <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />

                            <div className="text-center">
                                <p className="font-medium">
                                    Consultando ubicación en Alltrack...
                                </p>

                                <p className="mt-1 text-sm text-muted-foreground">
                                    Esto puede demorar unos segundos.
                                </p>
                            </div>
                        </div>
                    ) : trackingError &&
                      !trackingData ? (
                        <div className="flex min-h-[280px] flex-col items-center justify-center gap-4 rounded-xl border border-red-200 bg-red-50/60 p-6 text-center dark:border-red-900 dark:bg-red-950/20">
                            <CircleOff className="h-9 w-9 text-red-600" />

                            <div>
                                <p className="font-semibold text-red-800 dark:text-red-300">
                                    No se pudo obtener la ubicación
                                </p>

                                <p className="mt-1 max-w-lg text-sm text-red-700/80 dark:text-red-300/80">
                                    {
                                        trackingError
                                    }
                                </p>
                            </div>

                            <Button
                                type="button"
                                variant="outline"
                                onClick={() =>
                                    void fetchTrackingLocation()
                                }
                            >
                                <RotateCcw className="mr-2 h-4 w-4" />

                                Reintentar
                            </Button>
                        </div>
                    ) : trackingData ? (
                        <div className="space-y-4">
                            {trackingMapUrl ? (
                                <div className="overflow-hidden rounded-xl border bg-muted/20">
                                    <iframe
                                        title={`Ubicación de ${vehicle.code}`}
                                        src={
                                            trackingMapUrl
                                        }
                                        className="h-[360px] w-full border-0"
                                        loading="lazy"
                                        referrerPolicy="no-referrer-when-downgrade"
                                    />
                                </div>
                            ) : (
                                <div className="flex min-h-[220px] items-center justify-center rounded-xl border bg-muted/20 px-6 text-center text-sm text-muted-foreground">
                                    Alltrack no devolvió coordenadas válidas para mostrar el mapa.
                                </div>
                            )}

                            {trackingError && (
                                <div className="rounded-lg border border-yellow-200 bg-yellow-50 px-3 py-2 text-sm text-yellow-900 dark:border-yellow-900 dark:bg-yellow-950/20 dark:text-yellow-200">
                                    No se pudo actualizar la posición. Se mantiene visible la última ubicación obtenida.
                                </div>
                            )}

                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                <TrackingInfoCard
                                    label="Estado"
                                    value={
                                        trackingPosition
                                            ?.status ||
                                        "-"
                                    }
                                />

                                <TrackingInfoCard
                                    label="Velocidad"
                                    value={
                                        typeof trackingPosition
                                            ?.speed ===
                                        "number"
                                            ? `${trackingPosition.speed} km/h`
                                            : "-"
                                    }
                                />

                                <TrackingInfoCard
                                    label="Último reporte"
                                    value={
                                        [
                                            trackingPosition
                                                ?.date,
                                            trackingPosition
                                                ?.time,
                                        ]
                                            .filter(
                                                Boolean,
                                            )
                                            .join(
                                                " · ",
                                            ) ||
                                        "-"
                                    }
                                />

                                <TrackingInfoCard
                                    label="Odómetro"
                                    value={
                                        trackingPosition
                                            ?.odometer !==
                                            null &&
                                        trackingPosition
                                            ?.odometer !==
                                            undefined
                                            ? `${Number(
                                                trackingPosition.odometer,
                                            ).toLocaleString(
                                                "es-AR",
                                                {
                                                    maximumFractionDigits:
                                                        1,
                                                },
                                            )} km`
                                            : "-"
                                    }
                                />
                            </div>

                            <div className="rounded-xl border p-3">
                                <div className="flex items-start gap-2">
                                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />

                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                                            Dirección
                                        </p>

                                        <p className="mt-1 text-sm leading-6">
                                            {trackingPosition
                                                ?.address ||
                                                "Sin dirección informada"}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                                {trackingExternalMapUrl && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        asChild
                                    >
                                        <a
                                            href={
                                                trackingExternalMapUrl
                                            }
                                            target="_blank"
                                            rel="noreferrer"
                                        >
                                            <MapPin className="mr-2 h-4 w-4" />

                                            Abrir mapa
                                        </a>
                                    </Button>
                                )}

                                <Button
                                    type="button"
                                    onClick={() =>
                                        void fetchTrackingLocation()
                                    }
                                    disabled={
                                        trackingLoading
                                    }
                                    className="bg-emerald-600 text-white hover:bg-emerald-700"
                                >
                                    {trackingLoading ? (
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    ) : (
                                        <RotateCcw className="mr-2 h-4 w-4" />
                                    )}

                                    {trackingLoading
                                        ? "Actualizando..."
                                        : "Actualizar ubicación"}
                                </Button>
                            </div>
                        </div>
                    ) : null}
                </DialogContent>
            </Dialog>

            {/* =======================================================
          MODAL INFORME ALLTRACK
      ======================================================== */}

            <Dialog
                open={alltrackReportOpen}
                onOpenChange={(open) => {
                    if (
                        alltrackReportLoading
                    ) {
                        return;
                    }

                    setAlltrackReportOpen(open);
                }}
            >
                <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Activity className="h-5 w-5 text-sky-600" />

                            {isSweeperB6 ? "Informe AllTrack · Actividad barredora" : "Informe Alltrack"} · {vehicle.code}
                        </DialogTitle>

                        <DialogDescription>
                            Generá un resumen de actividad para {vehicle.vehicle}
                            {vehicle.license_plate
                                ? ` · ${vehicle.license_plate}`
                                : ""}
                            . El período máximo por consulta es de 31 días.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-5">
                        <div className="rounded-xl border bg-muted/20 p-4">
                            <div className="grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
                                <div className="space-y-2">
                                    <Label htmlFor="alltrack-report-from">
                                        Desde
                                    </Label>

                                    <Input
                                        id="alltrack-report-from"
                                        type="date"
                                        value={alltrackReportFrom}
                                        onChange={(event) => {
                                            setAlltrackReportFrom(
                                                event.target.value,
                                            );

                                            setAlltrackReportData(
                                                null,
                                            );

                                            setAlltrackReportError(
                                                null,
                                            );

                                            setAlltrackWeeklyRoutes(
                                                [],
                                            );
                                        }}
                                    />
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="alltrack-report-to">
                                        Hasta
                                    </Label>

                                    <Input
                                        id="alltrack-report-to"
                                        type="date"
                                        value={alltrackReportTo}
                                        onChange={(event) => {
                                            setAlltrackReportTo(
                                                event.target.value,
                                            );

                                            setAlltrackReportData(
                                                null,
                                            );

                                            setAlltrackReportError(
                                                null,
                                            );

                                            setAlltrackWeeklyRoutes(
                                                [],
                                            );
                                        }}
                                    />
                                </div>

                                <Button
                                    type="button"
                                    onClick={() =>
                                        void fetchAlltrackReport()
                                    }
                                    disabled={
                                        alltrackReportLoading ||
                                        !alltrackReportFrom ||
                                        !alltrackReportTo ||
                                        alltrackReportRangeDays <= 0 ||
                                        alltrackReportRangeDays > 31
                                    }
                                    className="bg-sky-600 text-white hover:bg-sky-700"
                                >
                                    {alltrackReportLoading ? (
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    ) : (
                                        <Activity className="mr-2 h-4 w-4" />
                                    )}

                                    {alltrackReportLoading
                                        ? "Generando..."
                                        : "Generar informe"}
                                </Button>
                            </div>

                            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                                <span>
                                    Período seleccionado: {alltrackReportRangeDays > 0
                                        ? `${alltrackReportRangeDays} día${
                                              alltrackReportRangeDays === 1
                                                  ? ""
                                                  : "s"
                                          }`
                                        : "-"}
                                </span>

                                {alltrackReportRangeDays > 1 && (
                                    <span>
                                        Los recorridos se cargan en hasta 4 bloques para evitar una única respuesta mensual demasiado pesada.
                                    </span>
                                )}
                            </div>
                        </div>

                        {alltrackReportLoading ? (
                            <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-xl border bg-muted/10">
                                <Loader2 className="h-8 w-8 animate-spin text-sky-600" />

                                <div className="text-center">
                                    <p className="font-medium">
                                        Consultando Alltrack...
                                    </p>

                                    <p className="mt-1 text-sm text-muted-foreground">
                                        Estamos obteniendo sesiones, tiempos y kilómetros del período seleccionado.
                                    </p>
                                </div>
                            </div>
                        ) : alltrackReportError ? (
                            <div className="flex min-h-[220px] flex-col items-center justify-center gap-4 rounded-xl border border-red-200 bg-red-50/60 p-6 text-center dark:border-red-900 dark:bg-red-950/20">
                                <CircleOff className="h-9 w-9 text-red-600" />

                                <div>
                                    <p className="font-semibold text-red-800 dark:text-red-300">
                                        No se pudo generar el informe
                                    </p>

                                    <p className="mt-1 max-w-2xl text-sm text-red-700/80 dark:text-red-300/80">
                                        {alltrackReportError}
                                    </p>
                                </div>

                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() =>
                                        void fetchAlltrackReport()
                                    }
                                >
                                    <RotateCcw className="mr-2 h-4 w-4" />

                                    Reintentar
                                </Button>
                            </div>
                        ) : alltrackReportData ? (
                            <div className="space-y-5">
                                <div className="rounded-xl border p-4">
                                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                        <div>
                                            <p className="text-lg font-semibold">
                                                {alltrackReportData.vehicle.code} · {alltrackReportData.vehicle.name}
                                            </p>

                                            <p className="mt-1 text-sm text-muted-foreground">
                                                {alltrackReportData.vehicle.license_plate || "Sin dominio"}
                                                {alltrackReportData.vehicle.department
                                                    ? ` · ${alltrackReportData.vehicle.department}`
                                                    : ""}
                                            </p>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2">
                                            <Badge
                                                variant="outline"
                                                className="w-fit"
                                            >
                                                {formatDate(
                                                    alltrackReportData.period.from,
                                                )}
                                                {alltrackReportData.period.from !==
                                                    alltrackReportData.period.to &&
                                                    ` al ${formatDate(
                                                        alltrackReportData.period.to,
                                                    )}`}
                                            </Badge>

                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                disabled={
                                                    isExportingAlltrackPdf ||
                                                    alltrackWeeklyRoutesLoading ||
                                                    alltrackWeeklyRoutes.some(
                                                        (period) => period.loading,
                                                    )
                                                }
                                                onClick={() =>
                                                    void exportAlltrackReportToPdf()
                                                }
                                            >
                                                {isExportingAlltrackPdf ? (
                                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                ) : (
                                                    <FileDown className="mr-2 h-4 w-4" />
                                                )}
                                                {isExportingAlltrackPdf
                                                    ? "Exportando..."
                                                    : "Exportar PDF"}
                                            </Button>
                                        </div>
                                    </div>
                                </div>

                                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                                    <TrackingInfoCard
                                        label="Sesión"
                                        value={alltrackReportData.summary.session_time}
                                    />

                                    <TrackingInfoCard
                                        label="Movimiento"
                                        value={alltrackReportData.summary.movement_time}
                                    />

                                    <TrackingInfoCard
                                        label={isSweeperB6 ? "Sin movimiento (AllTrack)" : "Ocioso"}
                                        value={alltrackReportData.summary.idle_time}
                                    />

                                    <TrackingInfoCard
                                        label="Recorrido"
                                        value={`${alltrackReportData.summary.distance_km.toLocaleString(
                                            "es-AR",
                                            {
                                                minimumFractionDigits: 2,
                                                maximumFractionDigits: 2,
                                            },
                                        )} km`}
                                    />

                                    <TrackingInfoCard
                                        label="Recorridos"
                                        value={`${buildAlltrackRoutePeriods(
                                            alltrackReportData.period.from,
                                            alltrackReportData.period.to,
                                        ).length} período${
                                            buildAlltrackRoutePeriods(
                                                alltrackReportData.period.from,
                                                alltrackReportData.period.to,
                                            ).length === 1
                                                ? ""
                                                : "s"
                                        }`}
                                    />
                                </div>

                                {isSweeperB6 && (
                                    <section className="rounded-2xl border-2 border-sky-300 bg-gradient-to-br from-sky-50 via-cyan-50 to-white p-5 shadow-sm dark:border-sky-800 dark:from-sky-950/30 dark:via-cyan-950/20 dark:to-slate-950">
                                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                            <div className="flex items-center gap-3">
                                                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-100 dark:bg-sky-900/50">
                                                    <Truck className="h-6 w-6 text-sky-700 dark:text-sky-300" />
                                                </div>
                                                <div>
                                                    <h3 className="text-base font-bold text-sky-950 dark:text-sky-100">Análisis GPS especial · Barredora B.6</h3>
                                                    <p className="text-xs text-sky-700 dark:text-sky-300">Informe adaptado al trabajo a baja velocidad</p>
                                                </div>
                                            </div>
                                            <Badge className="w-fit border border-sky-200 bg-sky-100 text-sky-800 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-900/40 dark:text-sky-200">Hasta 10 km/h: posible barrido</Badge>
                                        </div>
                                        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
                                            <div className="flex gap-2">
                                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                                                <p><strong>Importante:</strong> para esta barredora, “sin movimiento según AllTrack” no equivale automáticamente a tiempo ocioso.</p>
                                            </div>
                                        </div>
                                        {sweeperGpsComplete && sweeperGps.classifiedSeconds > 0 ? (
                                            <>
                                                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                                                    {[
                                                        { label: "Posible barrido (GPS)", value: sweeperTime(sweeperGps.slowSeconds), hint: "Avance lento", color: "emerald" },
                                                        { label: "Traslado (GPS)", value: sweeperTime(sweeperGps.transferSeconds), hint: "Desplazamiento", color: "blue" },
                                                        { label: "Detenido (GPS)", value: sweeperTime(sweeperGps.stationarySeconds), hint: "Sin desplazamiento", color: "slate" },
                                                        { label: "Cobertura clasificable", value: sweeperTime(sweeperGps.classifiedSeconds), hint: "Tiempo GPS utilizable", color: "violet" },
                                                    ].map((metric) => (
                                                        <div key={metric.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950">
                                                            <div className="flex items-center gap-2">
                                                                <span className={`h-2.5 w-2.5 rounded-full ${metric.color === "emerald" ? "bg-emerald-500" : metric.color === "blue" ? "bg-blue-500" : metric.color === "violet" ? "bg-violet-500" : "bg-slate-400"}`} />
                                                                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{metric.label}</span>
                                                            </div>
                                                            <div className="mt-2 text-2xl font-bold tabular-nums text-slate-950 dark:text-white">{metric.value}</div>
                                                            <p className="mt-1 text-xs text-muted-foreground">{metric.hint}</p>
                                                        </div>
                                                    ))}
                                                </div>
                                                <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950">
                                                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                                        <strong className="text-sm">Distribución del tiempo GPS clasificable</strong>
                                                        <span className="text-xs text-muted-foreground">Base: {sweeperTime(sweeperGps.classifiedSeconds)}</span>
                                                    </div>
                                                    <div className="flex h-5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" role="img" aria-label="Distribución porcentual del tiempo GPS clasificable">
                                                        <div className="h-full bg-emerald-500" style={{ width: `${sweeperGpsBreakdown.slowPercent}%` }} title="Posible barrido" />
                                                        <div className="h-full bg-blue-500" style={{ width: `${sweeperGpsBreakdown.transferPercent}%` }} title="Traslado" />
                                                        <div className="h-full bg-slate-400" style={{ width: `${sweeperGpsBreakdown.stationaryPercent}%` }} title="Detenido" />
                                                    </div>
                                                    <div className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
                                                        {[
                                                            { label: "Posible barrido", pct: sweeperGpsBreakdown.slowPercent, color: "bg-emerald-500" },
                                                            { label: "Traslado", pct: sweeperGpsBreakdown.transferPercent, color: "bg-blue-500" },
                                                            { label: "Detenido", pct: sweeperGpsBreakdown.stationaryPercent, color: "bg-slate-400" },
                                                        ].map((part) => (
                                                            <div key={part.label} className="flex items-center gap-2">
                                                                <span className={`h-3 w-3 shrink-0 rounded-full ${part.color}`} />
                                                                <span>{part.label}: <strong>{part.pct.toLocaleString("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%</strong></span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                                <p className="mt-3 rounded-lg bg-slate-100/80 p-3 text-xs text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                                                    <strong>Cómo interpretar:</strong> “Posible barrido” significa avance lento detectado por GPS; no confirma que los cepillos estén activados. Las detenciones no se consideran automáticamente tiempo ocioso. Los intervalos sin cobertura o superiores a 5 minutos no se clasifican.
                                                </p>
                                            </>
                                        ) : (
                                            <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-muted-foreground dark:border-slate-700 dark:bg-slate-950">
                                                {alltrackWeeklyRoutesLoading || alltrackWeeklyRoutes.some((p) => p.loading)
                                                    ? "Analizando los recorridos GPS..."
                                                    : "No hay datos GPS suficientes o algunos períodos no se pudieron consultar para calcular una clasificación confiable."}
                                            </p>
                                        )}
                                    </section>
                                )}

                                {isSweeperB6 && <p className="text-xs text-muted-foreground">Los porcentajes siguientes son datos originales de AllTrack, no representan la productividad de barrido.</p>}
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="rounded-xl border border-[#f59e0b]/30 bg-[#fff7e6]/60 p-4 dark:bg-[#f59e0b]/5">
                                        <div className="flex items-center justify-between gap-3">
                                            <span className="text-sm font-medium">
                                                {isSweeperB6 ? "Movimiento según AllTrack" : "Tiempo en movimiento"}
                                            </span>

                                            <span className="text-lg font-semibold text-[#f59e0b]">
                                                {alltrackReportData.summary.movement_percent.toLocaleString(
                                                    "es-AR",
                                                    {
                                                        minimumFractionDigits: 2,
                                                        maximumFractionDigits: 2,
                                                    },
                                                )}%
                                            </span>
                                        </div>

                                        <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
                                            <div
                                                className="h-full rounded-full bg-[#f59e0b]"
                                                style={{
                                                    width: `${Math.min(
                                                        100,
                                                        Math.max(
                                                            0,
                                                            alltrackReportData.summary.movement_percent,
                                                        ),
                                                    )}%`,
                                                }}
                                            />
                                        </div>
                                    </div>

                                    <div className="rounded-xl border border-[#ff4fb8]/30 bg-[#fff0fa]/60 p-4 dark:bg-[#ff4fb8]/5">
                                        <div className="flex items-center justify-between gap-3">
                                            <span className="text-sm font-medium">
                                                {isSweeperB6 ? "Sin movimiento según AllTrack" : "Tiempo ocioso"}
                                            </span>

                                            <span className="text-lg font-semibold text-[#ff4fb8]">
                                                {alltrackReportData.summary.idle_percent.toLocaleString(
                                                    "es-AR",
                                                    {
                                                        minimumFractionDigits: 2,
                                                        maximumFractionDigits: 2,
                                                    },
                                                )}%
                                            </span>
                                        </div>

                                        <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
                                            <div
                                                className="h-full rounded-full bg-[#ff4fb8]"
                                                style={{
                                                    width: `${Math.min(
                                                        100,
                                                        Math.max(
                                                            0,
                                                            alltrackReportData.summary.idle_percent,
                                                        ),
                                                    )}%`,
                                                }}
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div className="rounded-xl border">
                                    <div className="border-b px-4 py-3">
                                        <div className="flex items-center gap-2">
                                            <CalendarDays className="h-4 w-4 text-sky-600" />

                                            <h3 className="font-semibold">
                                                Actividad por día
                                            </h3>
                                        </div>

                                        <p className="mt-1 text-xs text-muted-foreground">
                                            Se muestran todos los días del período. Si Alltrack no devuelve sesiones para una fecha, se indica como sin actividad reportada.
                                        </p>
                                    </div>

                                    {alltrackReportData.daily_activity.length > 0 ? (
                                        <div className="overflow-x-auto">
                                            <table className="w-full min-w-[760px] text-sm">
                                                <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                                                    <tr>
                                                        <th className="px-4 py-3 font-medium">
                                                            Fecha
                                                        </th>
                                                        <th className="px-4 py-3 font-medium">
                                                            Sesión
                                                        </th>
                                                        <th className="px-4 py-3 font-medium">
                                                            Ocioso
                                                        </th>
                                                        <th className="px-4 py-3 font-medium">
                                                            Movimiento
                                                        </th>
                                                        <th className="px-4 py-3 text-right font-medium">
                                                            Recorrido
                                                        </th>
                                                    </tr>
                                                </thead>

                                                <tbody>
                                                    {alltrackReportData.daily_activity.map(
                                                        (day) => (
                                                            <tr
                                                                key={day.date}
                                                                className={[
                                                                    "border-t",
                                                                    !day.has_activity
                                                                        ? "bg-muted/20"
                                                                        : "",
                                                                ].join(" ")}
                                                            >
                                                                <td className="px-4 py-3 font-medium">
                                                                    {formatDate(
                                                                        day.date,
                                                                    )}
                                                                </td>

                                                                {day.has_activity ? (
                                                                    <>
                                                                        <td className="px-4 py-3">
                                                                            {day.session_time}
                                                                        </td>
                                                                        <td className="px-4 py-3">
                                                                            {day.idle_time}
                                                                        </td>
                                                                        <td className="px-4 py-3">
                                                                            {day.movement_time}
                                                                        </td>
                                                                        <td className="px-4 py-3 text-right font-semibold">
                                                                            {day.distance_km.toLocaleString(
                                                                                "es-AR",
                                                                                {
                                                                                    minimumFractionDigits: 2,
                                                                                    maximumFractionDigits: 2,
                                                                                },
                                                                            )} km
                                                                        </td>
                                                                    </>
                                                                ) : (
                                                                    <td
                                                                        colSpan={4}
                                                                        className="px-4 py-3 text-sm text-muted-foreground"
                                                                    >
                                                                        <span className="inline-flex items-center gap-2">
                                                                            <CircleOff className="h-4 w-4" />
                                                                            Sin actividad reportada por Alltrack
                                                                        </span>
                                                                    </td>
                                                                )}
                                                            </tr>
                                                        ),
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    ) : (
                                        <div className="px-4 py-10 text-center text-sm text-muted-foreground">
                                            No hay actividad registrada para el período seleccionado.
                                        </div>
                                    )}
                                </div>

                                <div className="rounded-xl border">
                                    <div className="flex flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <MapPin className="h-4 w-4 text-sky-600" />

                                                <h3 className="font-semibold">
                                                    Recorridos del período
                                                </h3>
                                            </div>

                                            <p className="mt-1 text-xs text-muted-foreground">
                                                Para un mes se divide el recorrido en 4 bloques: tres semanas de 7 días y un último bloque con los días restantes.
                                            </p>
                                        </div>

                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            disabled={alltrackWeeklyRoutesLoading}
                                            onClick={() =>
                                                void fetchAlltrackWeeklyRoutes(
                                                    alltrackReportData.period.from,
                                                    alltrackReportData.period.to,
                                                )
                                            }
                                        >
                                            {alltrackWeeklyRoutesLoading ? (
                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            ) : (
                                                <RotateCcw className="mr-2 h-4 w-4" />
                                            )}

                                            {alltrackWeeklyRoutesLoading
                                                ? "Cargando recorridos..."
                                                : "Actualizar recorridos"}
                                        </Button>
                                    </div>

                                    <div className="space-y-4 p-4">
                                        {alltrackWeeklyRoutes.length === 0 ? (
                                            <div className="flex min-h-[180px] items-center justify-center rounded-xl border border-dashed text-center text-sm text-muted-foreground">
                                                Los recorridos se cargarán automáticamente después de generar el informe.
                                            </div>
                                        ) : (
                                            alltrackWeeklyRoutes.map(
                                                (period) => {
                                                    const points =
                                                        period.data?.route?.points || [];

                                                    return (
                                                        <div
                                                            key={period.key}
                                                            className="overflow-hidden rounded-xl border"
                                                        >
                                                            <div className="flex flex-col gap-2 border-b bg-muted/20 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                                                                <div>
                                                                    <p className="font-semibold">
                                                                        {period.label}
                                                                    </p>

                                                                    <p className="mt-0.5 text-xs text-muted-foreground">
                                                                        {formatDate(period.from)} al {formatDate(period.to)}
                                                                    </p>
                                                                </div>

                                                                {period.data ? (
                                                                    <div className="flex flex-wrap gap-2 text-xs">
                                                                        <Badge variant="outline">
                                                                            {period.data.summary.distance_km.toLocaleString(
                                                                                "es-AR",
                                                                                {
                                                                                    minimumFractionDigits: 2,
                                                                                    maximumFractionDigits: 2,
                                                                                },
                                                                            )} km
                                                                        </Badge>
                                                                        <Badge variant="outline">
                                                                            Movimiento {period.data.summary.movement_time}
                                                                        </Badge>
                                                                        <Badge variant="outline">
                                                                            {isSweeperB6 ? "Sin mov. AT" : "Ocioso"} {period.data.summary.idle_time}
                                                                        </Badge>
                                                                    </div>
                                                                ) : null}
                                                            </div>

                                                            {period.loading ? (
                                                                <div className="flex min-h-[300px] flex-col items-center justify-center gap-3">
                                                                    <Loader2 className="h-7 w-7 animate-spin text-sky-600" />
                                                                    <p className="text-sm text-muted-foreground">
                                                                        Cargando recorrido...
                                                                    </p>
                                                                </div>
                                                            ) : period.error ? (
                                                                <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 bg-red-50/50 p-6 text-center dark:bg-red-950/10">
                                                                    <CircleOff className="h-7 w-7 text-red-600" />
                                                                    <div>
                                                                        <p className="font-medium text-red-700 dark:text-red-300">
                                                                            No se pudo cargar este recorrido
                                                                        </p>
                                                                        <p className="mt-1 text-sm text-red-700/70 dark:text-red-300/70">
                                                                            {period.error}
                                                                        </p>
                                                                    </div>
                                                                </div>
                                                            ) : points.length > 1 ? (
                                                                <div>
                                                                    <AlltrackRouteMap
                                                                        points={points}
                                                                        title={`${vehicle.code} · ${formatDate(
                                                                            period.from,
                                                                        )} al ${formatDate(
                                                                            period.to,
                                                                        )}`}
                                                                    />

                                                                    <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-xs text-muted-foreground">
                                                                        <span>
                                                                            {points.length.toLocaleString(
                                                                                "es-AR",
                                                                            )} puntos GPS recibidos
                                                                        </span>

                                                                        <span>
                                                                            <span className="font-medium text-emerald-600">● Inicio</span> · <span className="font-medium text-[#ff4fb8]">● Fin</span> · <span className="font-medium text-[#2563eb]">— Recorrido</span>
                                                                        </span>
                                                                    </div>

                                                                    <div className="border-t px-4 py-1 text-[10px] leading-tight text-muted-foreground/80">
                                                                        Para una mayor exactitud en la visualización del recorrido, consultar Alltrack.
                                                                    </div>
                                                                </div>
                                                            ) : (
                                                                <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 p-6 text-center">
                                                                    <MapPin className="h-7 w-7 text-muted-foreground/50" />
                                                                    <p className="font-medium">
                                                                        Sin recorrido GPS reportado
                                                                    </p>
                                                                    <p className="max-w-xl text-sm text-muted-foreground">
                                                                        Alltrack no devolvió suficientes puntos de posición para dibujar el recorrido de este bloque.
                                                                    </p>
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                },
                                            )
                                        )}
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div className="flex min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed px-6 text-center">
                                <Activity className="h-9 w-9 text-muted-foreground/60" />

                                <p className="mt-3 font-medium">
                                    Seleccioná el período del informe
                                </p>

                                <p className="mt-1 max-w-xl text-sm text-muted-foreground">
                                    Al generar el informe se mostrarán los tiempos de sesión, movimiento, ociosidad, kilómetros y la actividad diaria del vehículo.
                                </p>
                            </div>
                        )}
                    </div>
                </DialogContent>
            </Dialog>

            {/* =======================================================
          MODAL BAJA
      ======================================================== */}

            <Dialog
                open={
                    deactivationOpen
                }
                onOpenChange={(open) => {
                    if (deactivating) {
                        return;
                    }

                    setDeactivationOpen(
                        open,
                    );
                }}
            >
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>
                            Dar de baja vehículo
                        </DialogTitle>

                        <DialogDescription>
                            El vehículo no será eliminado. Quedará registrado como
                            dado de baja y podrá consultarse desde Planta Vehicular.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-5 py-2">
                        <div className="rounded-lg border bg-muted/20 p-4">
                            <p className="font-semibold">
                                {vehicle.code} —{" "}
                                {vehicle.vehicle}
                            </p>

                            <p className="mt-1 text-sm text-muted-foreground">
                                Dominio:{" "}
                                {vehicle.license_plate ||
                                    "-"}
                            </p>
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="deactivation-date">
                                Fecha de baja

                                <span className="ml-1 text-destructive">
                                    *
                                </span>
                            </Label>

                            <Input
                                id="deactivation-date"
                                type="date"
                                value={
                                    deactivationDate
                                }
                                onChange={(event) =>
                                    setDeactivationDate(
                                        event.target.value,
                                    )
                                }
                                disabled={
                                    deactivating
                                }
                            />
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="deactivation-reason">
                                Motivo de baja

                                <span className="ml-1 text-destructive">
                                    *
                                </span>
                            </Label>

                            <textarea
                                id="deactivation-reason"
                                value={
                                    deactivationReason
                                }
                                onChange={(event) =>
                                    setDeactivationReason(
                                        event.target.value,
                                    )
                                }
                                placeholder="Ej: Cumplió su ciclo, baja definitiva, vehículo reemplazado..."
                                rows={4}
                                disabled={
                                    deactivating
                                }
                                className="flex min-h-[100px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                            />
                        </div>
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={
                                deactivating
                            }
                            onClick={() =>
                                setDeactivationOpen(
                                    false,
                                )
                            }
                        >
                            Cancelar
                        </Button>

                        <Button
                            type="button"
                            variant="destructive"
                            disabled={
                                deactivating
                            }
                            onClick={() =>
                                void handleDeactivateVehicle()
                            }
                        >
                            {deactivating ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />

                                    Dando de baja...
                                </>
                            ) : (
                                <>
                                    <CircleOff className="mr-2 h-4 w-4" />

                                    Confirmar baja
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* =======================================================
          MODAL REACTIVACIÓN
      ======================================================== */}

            <Dialog
                open={
                    reactivationOpen
                }
                onOpenChange={(open) => {
                    if (reactivating) {
                        return;
                    }

                    setReactivationOpen(
                        open,
                    );
                }}
            >
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>
                            Reactivar vehículo
                        </DialogTitle>

                        <DialogDescription>
                            La unidad volverá a formar parte de la Planta Vehicular
                            activa.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-5 py-2">
                        <div className="rounded-lg border bg-muted/20 p-4">
                            <p className="font-semibold">
                                {vehicle.code} —{" "}
                                {vehicle.vehicle}
                            </p>

                            <p className="mt-1 text-sm text-muted-foreground">
                                Dominio:{" "}
                                {vehicle.license_plate ||
                                    "-"}
                            </p>
                        </div>

                        <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm dark:border-green-900 dark:bg-green-950/20">
                            <p className="font-semibold text-green-800 dark:text-green-300">
                                ¿Confirmás la reactivación?
                            </p>

                            <p className="mt-2 text-muted-foreground">
                                La unidad volverá a estar activa y este acontecimiento
                                quedará registrado en su historia.
                            </p>

                            <div className="mt-3">
                                <span className="text-xs text-muted-foreground">
                                    Estado operativo al reactivar:
                                </span>

                                <div className="mt-1">
                                    <Badge
                                        variant="outline"
                                        className={getStatusBadgeClass(
                                            vehicle.operational_status,
                                        )}
                                    >
                                        {getStatusLabel(
                                            vehicle.operational_status,
                                        )}
                                    </Badge>
                                </div>
                            </div>
                        </div>
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={
                                reactivating
                            }
                            onClick={() =>
                                setReactivationOpen(
                                    false,
                                )
                            }
                        >
                            Cancelar
                        </Button>

                        <Button
                            type="button"
                            disabled={
                                reactivating
                            }
                            className="bg-green-600 text-white hover:bg-green-700"
                            onClick={() =>
                                void handleReactivateVehicle()
                            }
                        >
                            {reactivating ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />

                                    Reactivando...
                                </>
                            ) : (
                                <>
                                    <RotateCcw className="mr-2 h-4 w-4" />

                                    Confirmar reactivación
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* =======================================================
          MODAL ELIMINACIÓN DEFINITIVA
      ======================================================== */}

            <Dialog
                open={
                    deleteOpen
                }
                onOpenChange={(open) => {
                    if (deleting) {
                        return;
                    }

                    setDeleteOpen(
                        open,
                    );

                    if (!open) {
                        setDeleteConfirmation("");
                    }
                }}
            >
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle className="text-destructive">
                            Eliminar vehículo definitivamente
                        </DialogTitle>

                        <DialogDescription>
                            Esta acción no es una baja. El vehículo será eliminado
                            de forma permanente junto con todo su historial y su
                            fotografía. Esta acción no se puede deshacer.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-5 py-2">
                        <div className="rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/20">
                            <div className="flex items-start gap-3">
                                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-700 dark:text-red-400" />

                                <div>
                                    <p className="font-semibold text-red-800 dark:text-red-300">
                                        Eliminación permanente
                                    </p>

                                    <p className="mt-1 text-sm text-red-700/80 dark:text-red-300/80">
                                        Usá esta opción únicamente para vehículos cargados
                                        por error o registros de prueba. Para una unidad real
                                        que deja de formar parte de la flota, utilizá Dar de baja.
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="rounded-lg border bg-muted/20 p-4">
                            <p className="font-semibold">
                                {vehicle.code} —{" "}
                                {vehicle.vehicle}
                            </p>

                            <p className="mt-1 text-sm text-muted-foreground">
                                Dominio:{" "}
                                {vehicle.license_plate ||
                                    "-"}
                            </p>
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="delete-confirmation">
                                Para confirmar, escribí{" "}
                                <span className="font-bold text-foreground">
                                    {vehicle.code}
                                </span>
                            </Label>

                            <Input
                                id="delete-confirmation"
                                value={
                                    deleteConfirmation
                                }
                                onChange={(event) =>
                                    setDeleteConfirmation(
                                        event.target.value,
                                    )
                                }
                                placeholder={vehicle.code}
                                autoComplete="off"
                                disabled={
                                    deleting
                                }
                            />
                        </div>
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={
                                deleting
                            }
                            onClick={() =>
                                setDeleteOpen(
                                    false,
                                )
                            }
                        >
                            Cancelar
                        </Button>

                        <Button
                            type="button"
                            variant="destructive"
                            disabled={
                                deleting ||
                                deleteConfirmation
                                    .trim()
                                    .toUpperCase() !==
                                    vehicle.code
                                        .trim()
                                        .toUpperCase()
                            }
                            onClick={() =>
                                void handleDeleteVehicle()
                            }
                        >
                            {deleting ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />

                                    Eliminando...
                                </>
                            ) : (
                                <>
                                    <Trash2 className="mr-2 h-4 w-4" />

                                    Eliminar definitivamente
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

function TrackingInfoCard({
    label,
    value,
}: {
    label: string;
    value: string;
}) {
    return (
        <div className="rounded-xl border bg-muted/20 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                {label}
            </p>

            <p className="mt-1.5 text-sm font-semibold leading-snug">
                {value}
            </p>
        </div>
    );
}

/* =========================================================
   HISTORIAL
========================================================= */

function HistoryItem({
    event,
}: {
    event: VehicleHistory;
}) {
    const config =
        getHistoryConfig(
            event.event_type,
        );

    const changedFields =
        getChangedFields(event);

    return (
        <div className="relative flex gap-4">
            <div
                className={[
                    "relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border bg-background",
                    config.className,
                ].join(" ")}
            >
                {config.icon}
            </div>

            <div className="min-w-0 flex-1 rounded-xl border p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <p className="font-semibold">
                            {event.title}
                        </p>

                        {event.description && (
                            <p className="mt-1 text-sm text-muted-foreground">
                                {event.description}
                            </p>
                        )}
                    </div>

                    <div className="shrink-0 text-xs text-muted-foreground">
                        {formatDateTime(
                            event.created_at,
                        )}
                    </div>
                </div>

                {event.event_type ===
                    "deactivated" && (
                        <DeactivationDetails
                            event={event}
                        />
                    )}

                {event.event_type ===
                    "reactivated" && (
                        <div className="mt-3">
                            <Badge
                                variant="outline"
                                className="border-green-200 bg-green-100 text-green-800"
                            >
                                Vehículo nuevamente activo
                            </Badge>
                        </div>
                    )}

                {changedFields.length >
                    0 && (
                        <HistoryChanges
                            event={event}
                            fields={
                                changedFields
                            }
                        />
                    )}
            </div>
        </div>
    );
}

function HistoryChanges({
    event,
    fields,
}: {
    event: VehicleHistory;
    fields: ChangedField[];
}) {
    /*
     * En baja mostramos fecha y motivo
     * arriba en DeactivationDetails.
     * Evitamos repetirlos.
     */
    const visibleFields =
        fields.filter((field) => {
            if (
                event.event_type ===
                "deactivated"
            ) {
                return ![
                    "active",
                    "deactivation_date",
                    "deactivation_reason",
                ].includes(
                    String(
                        field.key,
                    ),
                );
            }

            /*
             * En reactivación evitamos repetir
             * active + limpieza de la baja.
             */
            if (
                event.event_type ===
                "reactivated"
            ) {
                return ![
                    "active",
                    "deactivation_date",
                    "deactivation_reason",
                ].includes(
                    String(
                        field.key,
                    ),
                );
            }

            return true;
        });

    if (
        visibleFields.length ===
        0
    ) {
        return null;
    }

    return (
        <div className="mt-4 space-y-3">
            <div className="flex items-center gap-2">
                <FilePenLine className="h-4 w-4 text-muted-foreground" />

                <p className="text-sm font-semibold">
                    Cambios realizados
                </p>
            </div>

            <div className="overflow-hidden rounded-lg border">
                {visibleFields.map(
                    (field, index) => (
                        <HistoryFieldChange
                            key={
                                String(
                                    field.key,
                                )
                            }
                            field={
                                field
                            }
                            isLast={
                                index ===
                                visibleFields.length -
                                1
                            }
                        />
                    ),
                )}
            </div>
        </div>
    );
}

function HistoryFieldChange({
    field,
    isLast,
}: {
    field: ChangedField;
    isLast: boolean;
}) {
    return (
        <div
            className={[
                "grid grid-cols-1 gap-3 p-3 md:grid-cols-[220px_1fr]",
                !isLast
                    ? "border-b"
                    : "",
            ].join(" ")}
        >
            <div className="text-sm font-medium">
                {field.label}
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
                {field.type ===
                    "status" ? (
                    <>
                        <Badge
                            variant="outline"
                            className={getStatusBadgeClass(
                                field.before
                                    ? String(
                                        field.before,
                                    )
                                    : null,
                            )}
                        >
                            {formatHistoryValue(
                                field.before,
                                field.type,
                            )}
                        </Badge>

                        <span className="text-muted-foreground">
                            →
                        </span>

                        <Badge
                            variant="outline"
                            className={getStatusBadgeClass(
                                field.after
                                    ? String(
                                        field.after,
                                    )
                                    : null,
                            )}
                        >
                            {formatHistoryValue(
                                field.after,
                                field.type,
                            )}
                        </Badge>
                    </>
                ) : (
                    <>
                        <span className="max-w-full break-words rounded-md bg-muted px-2 py-1">
                            {formatHistoryValue(
                                field.before,
                                field.type,
                            )}
                        </span>

                        <span className="text-muted-foreground">
                            →
                        </span>

                        <span className="max-w-full break-words rounded-md bg-muted px-2 py-1 font-medium">
                            {formatHistoryValue(
                                field.after,
                                field.type,
                            )}
                        </span>
                    </>
                )}
            </div>
        </div>
    );
}

function DeactivationDetails({
    event,
}: {
    event: VehicleHistory;
}) {
    const after =
        event.metadata?.after;

    if (!after) {
        return null;
    }

    return (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm dark:border-red-900 dark:bg-red-950/20">
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                <div>
                    <span className="text-muted-foreground">
                        Fecha
                    </span>

                    <p className="font-medium">
                        {formatDate(
                            after.deactivation_date,
                        )}
                    </p>
                </div>

                <div>
                    <span className="text-muted-foreground">
                        Motivo
                    </span>

                    <p className="font-medium">
                        {after.deactivation_reason ||
                            "-"}
                    </p>
                </div>
            </div>
        </div>
    );
}

function getHistoryConfig(
    eventType:
        VehicleHistoryEventType,
) {
    switch (eventType) {
        case "created":
            return {
                icon: (
                    <PlusCircle className="h-4 w-4" />
                ),
                className:
                    "border-green-300 text-green-700 dark:border-green-900 dark:text-green-400",
            };

        case "updated":
            return {
                icon: (
                    <FilePenLine className="h-4 w-4" />
                ),
                className:
                    "border-blue-300 text-blue-700 dark:border-blue-900 dark:text-blue-400",
            };

        case "status_change":
            return {
                icon: (
                    <Activity className="h-4 w-4" />
                ),
                className:
                    "border-orange-300 text-orange-700 dark:border-orange-900 dark:text-orange-400",
            };

        case "deactivated":
            return {
                icon: (
                    <CircleOff className="h-4 w-4" />
                ),
                className:
                    "border-red-300 text-red-700 dark:border-red-900 dark:text-red-400",
            };

        case "reactivated":
            return {
                icon: (
                    <RotateCcw className="h-4 w-4" />
                ),
                className:
                    "border-green-300 text-green-700 dark:border-green-900 dark:text-green-400",
            };
    }
}

/* =========================================================
   UI AUXILIAR
========================================================= */

function AlltrackRouteMap({
    points,
    title,
}: {
    points: AlltrackReportRoutePoint[];
    title: string;
}) {
    const srcDoc = useMemo(
        () =>
            buildAlltrackRouteMapHtml(
                points,
            ),
        [points],
    );

    return (
        <iframe
            title={title}
            srcDoc={srcDoc}
            className="h-[360px] w-full border-0 bg-slate-50 sm:h-[420px]"
            loading="lazy"
            referrerPolicy="no-referrer"
        />
    );
}

function WorkOrderPreviewRow({
    order,
    returnTo,
}: {
    order: WorkOrder;
    returnTo: string;
}) {
    const orderHref =
        `/dashboard/taller/ordenes-trabajo/${order.id}/view?returnTo=${encodeURIComponent(
            returnTo,
        )}`;

    return (
        <Link
            href={orderHref}
            className="group/ot block border-b last:border-b-0 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            title={`Ver detalle de OT ${order.order_number || ""}`}
        >
            <div className="grid gap-2 p-3 sm:grid-cols-[100px_120px_1fr_auto] sm:items-center">
                <div>
                    <p className="text-xs text-muted-foreground">
                        OT
                    </p>

                    <p className="font-semibold text-primary underline-offset-4 transition-colors group-hover/ot:underline">
                        {order.order_number || "-"}
                    </p>
                </div>

                <div>
                    <p className="text-xs text-muted-foreground">
                        Fecha
                    </p>

                    <p className="text-sm">
                        {formatDate(
                            order.entry_date,
                        )}
                    </p>
                </div>

                <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                        {getWorkOrderSummary(
                            order,
                        )}
                    </p>

                    <p className="mt-1 text-xs text-muted-foreground">
                        {order.failure_type ||
                            "Sin tipo de falla"}{" "}
                        ·{" "}
                        {order.repair_type ||
                            "Sin tipo de reparación"}
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <Badge
                        variant="outline"
                        className="w-fit shrink-0"
                    >
                        {order.status ||
                            "Sin estado"}
                    </Badge>

                    <span className="text-xs font-medium text-muted-foreground opacity-0 transition-opacity group-hover/ot:opacity-100">
                        Ver
                    </span>
                </div>
            </div>
        </Link>
    );
}

function CriticalityMetric({
    label,
    value,
    emphasized = false,
}: {
    label: string;
    value: string;
    emphasized?: boolean;
}) {
    return (
        <div
            className={[
                "rounded-xl border p-4",
                emphasized
                    ? "bg-primary/5"
                    : "bg-muted/20",
            ].join(" ")}
        >
            <p className="text-xs text-muted-foreground">
                {label}
            </p>

            <p
                className={[
                    "mt-2 font-bold",
                    emphasized
                        ? "text-2xl"
                        : "text-xl",
                ].join(" ")}
            >
                {value}
            </p>
        </div>
    );
}

function InfoRow({
    icon,
    label,
    value,
}: {
    icon?: React.ReactNode;
    label: string;
    value?: string | null;
}) {
    return (
        <div className="flex items-start justify-between gap-4 border-b pb-4 last:border-b-0 last:pb-0">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                {icon}

                <span>
                    {label}
                </span>
            </div>

            <span className="max-w-[60%] text-right text-sm font-medium">
                {value?.trim() ||
                    "-"}
            </span>
        </div>
    );
}

function EquipmentCard({
    icon,
    title,
    value,
}: {
    icon: React.ReactNode;
    title: string;
    value: string;
}) {
    return (
        <div className="rounded-xl border p-4">
            <div className="mb-3 flex items-center gap-2 text-muted-foreground">
                {icon}

                <span className="text-sm">
                    {title}
                </span>
            </div>

            <p className="font-semibold">
                {value}
            </p>
        </div>
    );
}