"use client";

import { useEffect, useMemo, useState } from "react";
import type { Complaint, Service, Cause, User } from "@/types";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Eye,
  Pencil,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Loader2,
  MessageCircle,
  CalendarCheck,
  Phone,
  CheckCircle2,
  ArrowUpDown,
  X,
} from "lucide-react";
import * as XLSX from "xlsx";
import { saveAs } from "file-saver";
import jsPDF from "jspdf";
import autoTable, { type CellHookData } from "jspdf-autotable";
import { useUser } from "@/hooks/useUser";

const ITEMS_PER_PAGE = 20;
const SERVICIOS_PUBLICOS_EMAILS = [
  "adm.serviciospublicos.mgp@gmail.com",
  "martincornejo.gp@gmail.com",
  "waldaquin84@gmail.com",
];
const GIRSU_EMAIL = "direccióngirsupico@gmail.com";

const normalizeServiceName = (value: unknown) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

const SERVICIOS_PUBLICOS_NAMES = new Set([
  "barrido",
  "canales y desagues",
  "motonivelacion",
  "riego",
  "jornadas integrales",
]);

const parseLocalDate = (dateStr?: string | null): Date | null => {
  if (!dateStr) return null;

  const cleanDate = String(dateStr).trim();

  if (
    !cleanDate ||
    cleanDate === "-" ||
    cleanDate.toLowerCase() === "null" ||
    cleanDate.toLowerCase() === "undefined" ||
    cleanDate.toLowerCase() === "invalid date"
  ) {
    return null;
  }

  const dateOnly = cleanDate.split("T")[0];
  const [year, month, day] = dateOnly.split("-").map(Number);

  if (!year || !month || !day) return null;

  const date = new Date(year, month - 1, day);

  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return date;
};

const formatLocalDate = (dateStr?: string | null): string => {
  const date = parseLocalDate(dateStr);

  if (!date) return "-";

  return date.toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
};

type ComplaintWithDetails = Complaint & {
  service: Service | null;
  cause: Cause | null;
  loaded_by_user: User;
  resolution_detail?: string | null;
};

interface ComplaintsTableProps {
  complaints: ComplaintWithDetails[];
  onStatusChange?: (
    complaintId: number,
    newStatus: string,
    resolutionDetail?: string | null,
  ) => Promise<void>;
}

type SortOption = "fecha_desc" | "fecha_asc" | "numero_desc" | "numero_asc";

type PdfStatusColors = {
  fillColor: [number, number, number];
  textColor: [number, number, number];
};

type ComplaintExtraData = {
  department?: unknown;
  depto?: unknown;

  description_type?: unknown;
  descripcion?: unknown;

  level?: unknown;
  nivel?: unknown;

  observations?: unknown;
  observaciones_originales?: unknown;

  solution?: unknown;
  solucion?: unknown;

  resolution_date?: unknown;
  fecha_resolucion_original_excel?: unknown;

  agent?: unknown;
  agente?: unknown;

  resolution_responsible?: unknown;
  responsable_de_resolucion?: unknown;

  sp_seen?: unknown;
  sp_observations?: unknown;
  sp_resolution_date?: unknown;

  resolution_followup_called?: unknown;
  resolution_followup_called_at?: unknown;
  resolution_followup_called_by?: unknown;
};

const getExtraData = (complaint: Complaint): ComplaintExtraData => {
  if (
    complaint.extra_data &&
    typeof complaint.extra_data === "object" &&
    !Array.isArray(complaint.extra_data)
  ) {
    return complaint.extra_data as ComplaintExtraData;
  }

  return {};
};

const getStringExtraValue = (
  extra: ComplaintExtraData,
  keys: Array<keyof ComplaintExtraData>,
): string | null => {
  for (const key of keys) {
    const value = extra[key];

    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return null;
};

const getVisibleComplaintNumber = (complaint: ComplaintWithDetails) => {
  return complaint.arbolado_number ?? complaint.complaint_number ?? "-";
};

const getComplaintNumberForSort = (complaint: ComplaintWithDetails) => {
  const visibleNumber = getVisibleComplaintNumber(complaint);
  const numericValue = Number(visibleNumber);

  return Number.isFinite(numericValue) ? numericValue : 0;
};

const getComplaintDateForSort = (complaint: ComplaintWithDetails) => {
  const date = parseLocalDate(complaint.complaint_date);
  return date?.getTime() ?? 0;
};

const getComplaintDisplayData = (
  complaint: ComplaintWithDetails,
  resolutionDateOverride?: string | null,
) => {
  const extra = getExtraData(complaint);
  const isArbolado = complaint.form_variant === "arbolado";

  const extraDepartment = getStringExtraValue(extra, ["depto", "department"]);
  const extraDescription = getStringExtraValue(extra, [
    "descripcion",
    "description_type",
  ]);
  const extraLevel = getStringExtraValue(extra, ["nivel", "level"]);
  const extraObservations = getStringExtraValue(extra, [
    "observaciones_originales",
    "observations",
  ]);
  const extraResolutionDate = getStringExtraValue(extra, [
    "fecha_resolucion_original_excel",
    "resolution_date",
  ]);
  const extraAgent = getStringExtraValue(extra, ["agente", "agent"]);

  const serviceLabel =
    complaint.service?.name ??
    extraDepartment ??
    (isArbolado ? "Arbolado" : "-");

  const causeLabel = complaint.cause?.name ?? extraDescription ?? "-";

  const zoneLabel = complaint.zone ?? "-";

  const sinceWhenLabel = complaint.since_when ?? extraLevel ?? "-";

  const detailLabel = complaint.details ?? extraObservations ?? "-";

  const resolutionDetailLabel =
    typeof complaint.resolution_detail === "string" &&
      complaint.resolution_detail.trim()
      ? complaint.resolution_detail.trim()
      : "-";

  const addressLabel =
    `${complaint.address || "-"} ${complaint.street_number || ""}`.trim();

  const rawResolutionDate =
    resolutionDateOverride !== undefined
      ? resolutionDateOverride
      : complaint.resolution_date
        ? complaint.resolution_date
        : extraResolutionDate || null;

  const resolutionDateLabel = rawResolutionDate
    ? formatLocalDate(rawResolutionDate)
    : "-";

  const agentLabel = extraAgent || "-";

  const departmentLabel = extraDepartment || "Arbolado";

  const levelLabel = extraLevel || "-";

  const descriptionLabel =
    extraDescription || complaint.cause?.name || complaint.details || "-";

  return {
    isArbolado,
    extra,
    serviceLabel,
    causeLabel,
    zoneLabel,
    sinceWhenLabel,
    detailLabel,
    resolutionDetailLabel,
    addressLabel,
    resolutionDateLabel,
    rawResolutionDate,
    agentLabel,
    departmentLabel,
    levelLabel,
    descriptionLabel,
  };
};

const isServiciosPublicosComplaint = (
  complaint: ComplaintWithDetails,
) => {
  const display = getComplaintDisplayData(complaint);

  return SERVICIOS_PUBLICOS_NAMES.has(
    normalizeServiceName(display.serviceLabel),
  );
};

export function ComplaintsTable({
  complaints,
  onStatusChange,
}: ComplaintsTableProps) {
  const router = useRouter();
  const { profile } = useUser();

  const isGirsuUser =
    String(profile?.email || "")
      .trim()
      .toLowerCase() === GIRSU_EMAIL;

  // El permiso individual se combina con las restricciones existentes por rol.
  // Se castea para mantener compatibilidad si el tipo User aún no declara is_readonly.
  const isUserReadOnly =
    (profile as (User & { is_readonly?: boolean }) | null)?.is_readonly === true;

  const isMartinReadOnly =
    profile?.email?.trim().toLowerCase() ===
    "martincornejo.gp@gmail.com";

  const isReadOnly =
    profile?.role === "AdminLectura" ||
    isGirsuUser ||
    isUserReadOnly ||
    isMartinReadOnly;
  const isArboladoUser = profile?.role === "ReclamosArbolado";
  const isZyVUser = profile?.role === "ReclamosZyV";
  const isServiciosPublicosUser =
    SERVICIOS_PUBLICOS_EMAILS.includes(
      String(profile?.email || "")
        .trim()
        .toLowerCase(),
    );

  const canEditComplaint =
    !isReadOnly && !isServiciosPublicosUser && !isGirsuUser;

  const canEditServiciosPublicosTracking =
    !isReadOnly &&
    (isServiciosPublicosUser || profile?.role === "Reclamos");

  const canViewResolutionFollowupCall =
    profile?.role === "Admin" ||
    profile?.role === "AdminLectura" ||
    profile?.role === "Reclamos";

  const canEditResolutionFollowupCall =
    !isReadOnly &&
    (profile?.role === "Admin" || profile?.role === "Reclamos");

  const canSendWhatsApp =
    isServiciosPublicosUser ||
    profile?.role === "Admin" ||
    (profile?.role === "Reclamos" && !isGirsuUser) ||
    profile?.role === "ReclamosZyV";

  const [updatingStatus, setUpdatingStatus] = useState<number | null>(null);
  const [updatingResolutionDate, setUpdatingResolutionDate] = useState<
    number | null
  >(null);

  const [updatingFollowupCall, setUpdatingFollowupCall] = useState<number | null>(
    null,
  );

  const [followupCallOverrides, setFollowupCallOverrides] = useState<
    Record<number, boolean>
  >({});

  const [resolutionDateOverrides, setResolutionDateOverrides] = useState<
    Record<number, string | null>
  >({});

  const [statusOverrides, setStatusOverrides] = useState<Record<number, string>>(
    {},
  );

  const [resolutionDetailOverrides, setResolutionDetailOverrides] = useState<
    Record<number, string | null>
  >({});

  const [resolutionModalComplaint, setResolutionModalComplaint] =
    useState<ComplaintWithDetails | null>(null);
  const [resolutionModalDate, setResolutionModalDate] = useState("");
  const [resolutionModalSeen, setResolutionModalSeen] = useState(false);
  const [resolutionModalObservations, setResolutionModalObservations] =
    useState("");
  const [resolutionModalDetail, setResolutionModalDetail] = useState("");
  const [resolutionModalForceResolved, setResolutionModalForceResolved] =
    useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedComplaintIds, setSelectedComplaintIds] = useState<number[]>(
    [],
  );
  const [sortOption, setSortOption] = useState<SortOption>("fecha_desc");
  const [arboladoNumberFilter, setArboladoNumberFilter] = useState("");

  const filteredComplaints = useMemo(() => {
    if (!isArboladoUser) return complaints;

    const numberFilter = arboladoNumberFilter.trim();

    if (!numberFilter) return complaints;

    return complaints.filter((complaint) =>
      String(getVisibleComplaintNumber(complaint))
        .toLowerCase()
        .includes(numberFilter.toLowerCase()),
    );
  }, [complaints, isArboladoUser, arboladoNumberFilter]);

  const sortedComplaints = useMemo(() => {
    return [...filteredComplaints].sort((a, b) => {
      const dateA = getComplaintDateForSort(a);
      const dateB = getComplaintDateForSort(b);
      const numberA = getComplaintNumberForSort(a);
      const numberB = getComplaintNumberForSort(b);

      if (sortOption === "fecha_desc") {
        if (dateA !== dateB) return dateB - dateA;
        return numberB - numberA;
      }

      if (sortOption === "fecha_asc") {
        if (dateA !== dateB) return dateA - dateB;
        return numberA - numberB;
      }

      if (sortOption === "numero_desc") {
        if (numberA !== numberB) return numberB - numberA;
        return dateB - dateA;
      }

      if (sortOption === "numero_asc") {
        if (numberA !== numberB) return numberA - numberB;
        return dateA - dateB;
      }

      return 0;
    });
  }, [filteredComplaints, sortOption]);

  const totalPages = Math.max(
    1,
    Math.ceil(sortedComplaints.length / ITEMS_PER_PAGE),
  );

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(1);
    }
  }, [sortedComplaints.length, currentPage, totalPages]);

  useEffect(() => {
    setSelectedComplaintIds((prev) =>
      prev.filter((id) =>
        sortedComplaints.some((complaint) => complaint.id === id),
      ),
    );
  }, [sortedComplaints]);

  const paginatedComplaints = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    const end = start + ITEMS_PER_PAGE;
    return sortedComplaints.slice(start, end);
  }, [sortedComplaints, currentPage]);

  const selectedComplaints = useMemo(() => {
    return sortedComplaints.filter((complaint) =>
      selectedComplaintIds.includes(complaint.id),
    );
  }, [sortedComplaints, selectedComplaintIds]);

  const exportComplaints = useMemo(() => {
    return selectedComplaints.length > 0
      ? selectedComplaints
      : sortedComplaints;
  }, [selectedComplaints, sortedComplaints]);

  const hasSelectedComplaints = selectedComplaints.length > 0;

  const showServiciosPublicosTrackingColumns = useMemo(
    () =>
      sortedComplaints.some((complaint) =>
        isServiciosPublicosComplaint(complaint),
      ),
    [sortedComplaints],
  );

  const pdfIncludesServiciosPublicosTracking = useMemo(
    () =>
      exportComplaints.some((complaint) =>
        isServiciosPublicosComplaint(complaint),
      ),
    [exportComplaints],
  );

  const allVisibleSelected =
    paginatedComplaints.length > 0 &&
    paginatedComplaints.every((complaint) =>
      selectedComplaintIds.includes(complaint.id),
    );

  const someVisibleSelected =
    paginatedComplaints.some((complaint) =>
      selectedComplaintIds.includes(complaint.id),
    ) && !allVisibleSelected;

  const getResolutionDateValue = (complaint: ComplaintWithDetails) => {
    if (
      Object.prototype.hasOwnProperty.call(
        resolutionDateOverrides,
        complaint.id,
      )
    ) {
      return resolutionDateOverrides[complaint.id];
    }

    const display = getComplaintDisplayData(complaint);
    return display.rawResolutionDate;
  };

  const getComplaintStatus = (complaint: ComplaintWithDetails) => {
    return statusOverrides[complaint.id] ?? complaint.status;
  };

  const getResolutionFollowupCalled = (complaint: ComplaintWithDetails) => {
    if (
      Object.prototype.hasOwnProperty.call(
        followupCallOverrides,
        complaint.id,
      )
    ) {
      return followupCallOverrides[complaint.id];
    }

    const extra = getExtraData(complaint);

    return (
      extra.resolution_followup_called === true ||
      extra.resolution_followup_called === "true"
    );
  };

  const toggleResolutionFollowupCall = async (
    complaint: ComplaintWithDetails,
  ) => {
    if (getComplaintStatus(complaint) !== "Resuelto") return;
    if (!canEditResolutionFollowupCall) return;

    const nextValue = !getResolutionFollowupCalled(complaint);

    setUpdatingFollowupCall(complaint.id);
    const toastId = toast.loading(
      nextValue
        ? "Marcando seguimiento telefónico..."
        : "Quitando seguimiento telefónico...",
    );

    try {
      const response = await fetch(`/api/complaints/${complaint.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          resolution_followup_called: nextValue,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || "No se pudo actualizar el seguimiento telefónico",
        );
      }

      setFollowupCallOverrides((prev) => ({
        ...prev,
        [complaint.id]: nextValue,
      }));

      toast.success(
        nextValue
          ? "Llamada de seguimiento marcada"
          : "Llamada de seguimiento desmarcada",
        { id: toastId },
      );
    } catch (error) {
      console.error("Error updating follow-up call:", error);

      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudo actualizar el seguimiento telefónico",
        { id: toastId },
      );
    } finally {
      setUpdatingFollowupCall(null);
    }
  };

  const getResolutionDetailValue = (complaint: ComplaintWithDetails) => {
    if (
      Object.prototype.hasOwnProperty.call(
        resolutionDetailOverrides,
        complaint.id,
      )
    ) {
      return resolutionDetailOverrides[complaint.id] ?? "";
    }

    return complaint.resolution_detail ?? "";
  };

  const openResolutionDateModal = (
    complaint: ComplaintWithDetails,
    options?: { forceResolved?: boolean },
  ) => {
    if (isReadOnly) return;

    const currentDate = getResolutionDateValue(complaint);
    const currentTracking = getSPTrackingData(complaint);

    setResolutionModalComplaint(complaint);
    setResolutionModalDate(
      currentDate ??
      (options?.forceResolved ? new Date().toISOString().slice(0, 10) : ""),
    );
    setResolutionModalSeen(currentTracking.seen);
    setResolutionModalObservations(currentTracking.observations);
    setResolutionModalDetail(getResolutionDetailValue(complaint));
    setResolutionModalForceResolved(Boolean(options?.forceResolved));
  };

  const closeResolutionDateModal = () => {
    setResolutionModalComplaint(null);
    setResolutionModalDate("");
    setResolutionModalSeen(false);
    setResolutionModalObservations("");
    setResolutionModalDetail("");
    setResolutionModalForceResolved(false);
  };

  const saveStatusChange = async (
    complaintId: number,
    newStatus: string,
    resolutionDetail?: string | null,
  ): Promise<boolean> => {
    if (!onStatusChange || isReadOnly) return false;

    setUpdatingStatus(complaintId);
    const toastId = toast.loading("Actualizando estado del reclamo...");

    try {
      const shouldUseDirectPatch =
        resolutionDetail !== undefined || newStatus !== "Resuelto";

      if (shouldUseDirectPatch) {
        const response = await fetch(`/api/complaints/${complaintId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            status: newStatus,
            ...(resolutionDetail !== undefined
              ? { resolution_detail: resolutionDetail }
              : {}),
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "No se pudo actualizar el estado");
        }
      } else {
        await onStatusChange(complaintId, newStatus, resolutionDetail);
      }

      setStatusOverrides((prev) => ({
        ...prev,
        [complaintId]: newStatus,
      }));

      if (resolutionDetail !== undefined) {
        setResolutionDetailOverrides((prev) => ({
          ...prev,
          [complaintId]: resolutionDetail,
        }));
      }

      toast.success("Estado actualizado correctamente", {
        id: toastId,
      });

      return true;
    } catch (error) {
      console.error("Error updating status:", error);
      toast.error(
        error instanceof Error ? error.message : "No se pudo actualizar el estado",
        {
          id: toastId,
        },
      );

      return false;
    } finally {
      setUpdatingStatus(null);
    }
  };

  const handleStatusChange = async (complaintId: number, newStatus: string) => {
    if (!onStatusChange || isReadOnly) return;

    const complaint = sortedComplaints.find((item) => item.id === complaintId);

    if (newStatus === "Resuelto" && complaint) {
      openResolutionDateModal(complaint, { forceResolved: true });
      return;
    }

    await saveStatusChange(complaintId, newStatus, null);
  };

  const getSPTrackingData = (complaint: ComplaintWithDetails) => {
    const extra = getExtraData(complaint);

    return {
      seen: extra.sp_seen === true || extra.sp_seen === "true",
      observations:
        typeof extra.sp_observations === "string"
          ? extra.sp_observations
          : "",
    };
  };


  const saveResolutionDate = async () => {
    if (!resolutionModalComplaint || isReadOnly) return;

    setUpdatingResolutionDate(resolutionModalComplaint.id);
    const toastId = toast.loading("Guardando seguimiento del reclamo...");

    try {
      const normalizedResolutionDetail = resolutionModalDetail.trim();
      const shouldMarkAsResolved =
        resolutionModalForceResolved || Boolean(resolutionModalDate);
      const shouldSaveResolutionDetail = !isServiciosPublicosUser;

      const response = await fetch(
        `/api/complaints/${resolutionModalComplaint.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            resolution_date: resolutionModalDate || null,
            ...(shouldSaveResolutionDetail
              ? { resolution_detail: normalizedResolutionDetail || null }
              : {}),
            sp_seen: resolutionModalSeen,
            sp_observations: resolutionModalObservations,
            ...(shouldMarkAsResolved ? { status: "Resuelto" } : {}),
          }),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "No se pudo guardar la fecha");
      }

      setResolutionDateOverrides((prev) => ({
        ...prev,
        [resolutionModalComplaint.id]: resolutionModalDate || null,
      }));

      if (shouldSaveResolutionDetail) {
        setResolutionDetailOverrides((prev) => ({
          ...prev,
          [resolutionModalComplaint.id]: normalizedResolutionDetail || null,
        }));
      }

      if (shouldMarkAsResolved) {
        setStatusOverrides((prev) => ({
          ...prev,
          [resolutionModalComplaint.id]: "Resuelto",
        }));
      }

      toast.success(
        shouldMarkAsResolved
          ? "Resolución guardada y reclamo marcado como resuelto"
          : "Seguimiento guardado correctamente",
        {
          id: toastId,
        },
      );

      closeResolutionDateModal();
    } catch (error) {
      console.error("Error saving resolution date:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudo guardar la fecha de resolución",
        {
          id: toastId,
        },
      );
    } finally {
      setUpdatingResolutionDate(null);
    }
  };

  const clearResolutionDate = async () => {
    if (!resolutionModalComplaint || isReadOnly) return;

    setUpdatingResolutionDate(resolutionModalComplaint.id);
    const toastId = toast.loading("Quitando fecha de resolución...");

    try {
      const response = await fetch(
        `/api/complaints/${resolutionModalComplaint.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            resolution_date: null,
            resolution_detail: null,
            sp_seen: false,
            sp_observations: "",
          }),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "No se pudo quitar la fecha");
      }

      setResolutionDateOverrides((prev) => ({
        ...prev,
        [resolutionModalComplaint.id]: null,
      }));

      setResolutionDetailOverrides((prev) => ({
        ...prev,
        [resolutionModalComplaint.id]: null,
      }));

      toast.success("Fecha y detalle de resolución quitados correctamente", {
        id: toastId,
      });

      closeResolutionDateModal();
    } catch (error) {
      console.error("Error clearing resolution date:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudo quitar la fecha de resolución",
        {
          id: toastId,
        },
      );
    } finally {
      setUpdatingResolutionDate(null);
    }
  };

  const handleView = (complaintId: number) => {
    router.push(`/dashboard/complaints/${complaintId}/view`);
  };

  const handleEdit = (complaintId: number) => {
    if (isReadOnly || !canEditComplaint) return;
    router.push(`/dashboard/complaints/${complaintId}`);
  };

  const toggleComplaintSelection = (complaintId: number, checked: boolean) => {
    setSelectedComplaintIds((prev) =>
      checked
        ? [...prev, complaintId]
        : prev.filter((id) => id !== complaintId),
    );
  };

  const toggleVisibleSelection = (checked: boolean) => {
    const visibleIds = paginatedComplaints.map((complaint) => complaint.id);

    if (checked) {
      setSelectedComplaintIds((prev) => [...new Set([...prev, ...visibleIds])]);
      return;
    }

    setSelectedComplaintIds((prev) =>
      prev.filter((id) => !visibleIds.includes(id)),
    );
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "En proceso":
        return "bg-yellow-100 text-yellow-800 hover:bg-yellow-100 border-yellow-200";
      case "Resuelto":
        return "bg-green-100 text-green-800 hover:bg-green-100 border-green-200";
      case "No resuelto":
        return "bg-red-100 text-red-800 hover:bg-red-100 border-red-200";
      default:
        return "bg-muted text-muted-foreground hover:bg-muted border-border";
    }
  };

  const getPdfStatusColors = (status: string): PdfStatusColors => {
    switch (status) {
      case "En proceso":
        return {
          fillColor: [254, 249, 195],
          textColor: [133, 77, 14],
        };
      case "Resuelto":
        return {
          fillColor: [220, 252, 231],
          textColor: [22, 101, 52],
        };
      case "No resuelto":
        return {
          fillColor: [254, 226, 226],
          textColor: [153, 27, 27],
        };
      default:
        return {
          fillColor: [243, 244, 246],
          textColor: [55, 65, 81],
        };
    }
  };

  const formatDate = (dateString?: string | null) => {
    return formatLocalDate(dateString);
  };

  const getVisibleRangeText = () => {
    if (sortedComplaints.length === 0) {
      return { start: 0, end: 0 };
    }

    const start = (currentPage - 1) * ITEMS_PER_PAGE + 1;
    const end = Math.min(currentPage * ITEMS_PER_PAGE, sortedComplaints.length);
    return { start, end };
  };

  const getPageNumbers = () => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }

    if (currentPage <= 4) {
      return [1, 2, 3, 4, 5];
    }

    if (currentPage >= totalPages - 3) {
      return [
        totalPages - 4,
        totalPages - 3,
        totalPages - 2,
        totalPages - 1,
        totalPages,
      ];
    }

    return [
      currentPage - 2,
      currentPage - 1,
      currentPage,
      currentPage + 1,
      currentPage + 2,
    ];
  };

  const loadImageAsDataUrl = (src: string): Promise<string> => {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.crossOrigin = "anonymous";

      image.onload = () => {
        const canvas = document.createElement("canvas");

        const originalWidth = image.naturalWidth || image.width;
        const originalHeight = image.naturalHeight || image.height;
        const maxWidth = 500;

        const targetWidth = Math.min(originalWidth, maxWidth);
        const scale = originalWidth > 0 ? targetWidth / originalWidth : 1;
        const targetHeight = Math.max(1, Math.round(originalHeight * scale));

        canvas.width = Math.max(1, Math.round(targetWidth));
        canvas.height = targetHeight;

        const ctx = canvas.getContext("2d");

        if (!ctx) {
          reject(new Error("No se pudo procesar la imagen"));
          return;
        }

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };

      image.onerror = () => reject(new Error("No se pudo cargar el logo"));
      image.src = src;
    });
  };

  const buildWhatsAppMessage = (items: ComplaintWithDetails[]) => {
    const partes: string[] = ["*Lista de reclamos:*", ""];

    items.forEach((item, index) => {
      const display = getComplaintDisplayData(
        item,
        Object.prototype.hasOwnProperty.call(resolutionDateOverrides, item.id)
          ? resolutionDateOverrides[item.id]
          : undefined,
      );

      const numeroVisible = getVisibleComplaintNumber(item);
      const fecha = item.complaint_date ? formatDate(item.complaint_date) : "-";

      partes.push(`*Reclamo ${index + 1}*`);
      partes.push(`Número: *${numeroVisible}*`);
      partes.push(`Fecha: *${fecha}*`);
      partes.push(`Nombre: *${item.complainant_name || "-"}*`);
      partes.push(`Dirección: *${display.addressLabel || "-"}*`);
      partes.push(`Teléfono: *${item.phone_number || "-"}*`);
      partes.push(`Servicio: *${display.serviceLabel || "-"}*`);
      partes.push(`Causa: *${display.causeLabel || "-"}*`);
      partes.push(`Zona/Sector: *${display.zoneLabel || "-"}*`);
      partes.push(`Desde: *${display.sinceWhenLabel || "-"}*`);
      partes.push(`Fecha resolución: *${display.resolutionDateLabel || "-"}*`);
      if (getComplaintStatus(item) === "Resuelto") {
        partes.push(
          `Detalle resolución: *${display.resolutionDetailLabel || "-"}*`,
        );
      }
      partes.push(`Detalle: *${display.detailLabel || "-"}*`);
      partes.push(`Cargado por: *${item.loaded_by_user?.full_name || "-"}*`);
      partes.push("");
    });

    return partes.join("\n");
  };

  const handleSendWhatsApp = () => {
    if (selectedComplaints.length === 0) {
      toast.error("Seleccioná al menos un reclamo para enviar");
      return;
    }

    if (!canSendWhatsApp) {
      toast.error("No tenés permisos para enviar reclamos por WhatsApp");
      return;
    }

    const mensaje = buildWhatsAppMessage(selectedComplaints);
    const url = `https://wa.me/?text=${encodeURIComponent(mensaje)}`;

    window.open(url, "_blank", "noopener,noreferrer");
  };

  const exportToExcel = () => {
    try {
      const formattedData = exportComplaints.map((item) => {
        const display = getComplaintDisplayData(
          item,
          Object.prototype.hasOwnProperty.call(resolutionDateOverrides, item.id)
            ? resolutionDateOverrides[item.id]
            : undefined,
        );

        if (isArboladoUser) {
          return {
            Número: getVisibleComplaintNumber(item),
            Fecha: formatDate(item.complaint_date),
            Nombre: item.complainant_name,
            Dirección: display.addressLabel,
            Depto: display.departmentLabel,
            Nivel: display.levelLabel,
            Descripción: display.descriptionLabel,
            "Fecha resolución": display.resolutionDateLabel,
            "Detalle resolución": display.resolutionDetailLabel,
            Agente: display.agentLabel,
            Estado: item.status,
            "Cargado por": item.loaded_by_user?.full_name ?? "",
          };
        }

        if (isZyVUser) {
          return {
            Número: getVisibleComplaintNumber(item),
            Fecha: formatDate(item.complaint_date),
            Nombre: item.complainant_name,
            Dirección: display.addressLabel,
            Servicio: display.serviceLabel,
            Causa: display.causeLabel,
            Zona: display.zoneLabel,
            "Desde Cuándo": display.sinceWhenLabel,
            Estado: item.status,
          };
        }

        return {
          Número: item.complaint_number ?? "-",
          Fecha: formatDate(item.complaint_date),
          Nombre: item.complainant_name,
          Dirección: display.addressLabel,
          Servicio: display.serviceLabel,
          Causa: display.causeLabel,
          "Desde Cuándo": display.sinceWhenLabel,
          "Fecha resolución": display.resolutionDateLabel,
          "Detalle resolución": display.resolutionDetailLabel,
          Estado: item.status,
        };
      });

      const worksheet = XLSX.utils.json_to_sheet(formattedData);
      const workbook = XLSX.utils.book_new();

      XLSX.utils.book_append_sheet(workbook, worksheet, "Reclamos");

      const excelBuffer = XLSX.write(workbook, {
        bookType: "xlsx",
        type: "array",
      });

      const blob = new Blob([excelBuffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8",
      });

      saveAs(
        blob,
        hasSelectedComplaints
          ? "reclamos_seleccionados.xlsx"
          : "reclamos_filtrados.xlsx",
      );

      toast.success(
        hasSelectedComplaints
          ? "Excel de reclamos seleccionados exportado correctamente"
          : "Excel de reclamos filtrados exportado correctamente",
      );
    } catch (error) {
      console.error("Error exporting Excel:", error);
      toast.error("Error al exportar Excel");
    }
  };

  const exportToPDF = async () => {
    try {
      const doc = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
        compress: true,
      });

      let logoDataUrl: string | null = null;

      try {
        logoDataUrl = await loadImageAsDataUrl(
          "/logo-general-pico-horizontal.png",
        );
      } catch (error) {
        console.warn("No se pudo cargar el logo para el PDF:", error);
      }

      if (logoDataUrl) {
        doc.addImage(
          logoDataUrl,
          "JPEG",
          14,
          10,
          34,
          12,
          undefined,
          "FAST",
        );
      }

      doc.setFontSize(18);
      doc.setTextColor(30, 41, 59);
      doc.text("Sistema de Gestión de Reclamos", 52, 15);

      doc.setFontSize(10);
      doc.setTextColor(71, 85, 105);
      doc.text("Atención Ciudadana - General Pico", 52, 21);
      doc.text(
        `Cantidad de reclamos exportados: ${exportComplaints.length}`,
        14,
        31,
      );
      doc.text(
        `Fecha de exportación: ${new Date().toLocaleString("es-AR")}`,
        14,
        37,
      );

      const arboladoHead = [
        [
          "N°",
          "Fecha",
          "Nombre",
          "Dirección",
          "Depto",
          "Nivel",
          "Descripción",
          "Fecha resolución",
          "Detalle resolución",
          "Agente",
          "Estado",
        ],
      ];

      const zyvHead = [
        [
          "N°",
          "Fecha",
          "Nombre",
          "Dirección",
          "Servicio",
          "Causa",
          "Zona",
          "Desde",
          "Estado",
        ],
      ];

      const generalHead = [
        [
          "N°",
          "Fecha",
          "Nombre",
          "Dirección",
          "Servicio",
          "Causa",
          "Observación",
          "Fecha resolución",
          "Detalle resolución",
          ...(pdfIncludesServiciosPublicosTracking
            ? ["Obs. Serv. Públicos"]
            : []),
          "Estado",
        ],
      ];

      const tableData = exportComplaints.map((item) => {
        const display = getComplaintDisplayData(
          item,
          Object.prototype.hasOwnProperty.call(resolutionDateOverrides, item.id)
            ? resolutionDateOverrides[item.id]
            : undefined,
        );

        const currentStatus = getComplaintStatus(item);
        const spTrackingData = getSPTrackingData(item);
        const isResolved = currentStatus === "Resuelto";
        const resolutionDateForPdf = isResolved
          ? display.resolutionDateLabel
          : "-";

        if (isArboladoUser) {
          return [
            getVisibleComplaintNumber(item),
            formatDate(item.complaint_date),
            item.complainant_name ?? "-",
            display.addressLabel,
            display.departmentLabel,
            display.levelLabel,
            display.descriptionLabel,
            resolutionDateForPdf,
            isResolved ? display.resolutionDetailLabel : "-",
            display.agentLabel,
            currentStatus,
          ];
        }

        if (isZyVUser) {
          return [
            getVisibleComplaintNumber(item),
            formatDate(item.complaint_date),
            item.complainant_name ?? "-",
            display.addressLabel,
            display.serviceLabel,
            display.causeLabel,
            display.zoneLabel,
            display.sinceWhenLabel,
            currentStatus,
          ];
        }

        return [
          item.complaint_number ?? "-",
          formatDate(item.complaint_date),
          item.complainant_name ?? "-",
          display.addressLabel,
          display.serviceLabel,
          display.causeLabel,
          display.detailLabel,
          resolutionDateForPdf,
          isResolved ? display.resolutionDetailLabel : "-",
          ...(pdfIncludesServiciosPublicosTracking
            ? [
              isServiciosPublicosComplaint(item)
                ? spTrackingData.observations || "-"
                : "-",
            ]
            : []),
          currentStatus,
        ];
      });

      const head = isArboladoUser
        ? arboladoHead
        : isZyVUser
          ? zyvHead
          : generalHead;

      autoTable(doc, {
        startY: 44,
        head,
        body: tableData,
        theme: "grid",
        showHead: "everyPage",
        pageBreak: "auto",
        rowPageBreak: "avoid",
        margin: { top: 10, right: 10, bottom: 14, left: 10 },
        styles: {
          fontSize: isArboladoUser ? 6.1 : isZyVUser ? 7.2 : 6.5,
          cellPadding: isArboladoUser ? 1.25 : isZyVUser ? 1.8 : 1.45,
          overflow: "linebreak",
          textColor: [51, 65, 85],
          lineColor: [226, 232, 240],
          lineWidth: 0.15,
          valign: "middle",
        },
        headStyles: {
          fillColor: [16, 185, 129],
          textColor: [255, 255, 255],
          fontStyle: "bold",
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252],
        },
        columnStyles: isArboladoUser
          ? {
            0: { cellWidth: 11 },
            1: { cellWidth: 17 },
            2: { cellWidth: 24 },
            3: { cellWidth: 52 },
            4: { cellWidth: 22 },
            5: { cellWidth: 16 },
            6: { cellWidth: 28 },
            7: { cellWidth: 18 },
            8: { cellWidth: 32 },
            9: { cellWidth: 22 },
            10: { cellWidth: 18 },
          }
          : isZyVUser
            ? {
              0: { cellWidth: 12 },
              1: { cellWidth: 20 },
              2: { cellWidth: 32 },
              3: { cellWidth: 56 },
              4: { cellWidth: 28 },
              5: { cellWidth: 38 },
              6: { cellWidth: 22 },
              7: { cellWidth: 22 },
              8: { cellWidth: 22 },
            }
            : pdfIncludesServiciosPublicosTracking
              ? {
                0: { cellWidth: 10 },
                1: { cellWidth: 17 },
                2: { cellWidth: 24 },
                3: { cellWidth: 36 },
                4: { cellWidth: 24 },
                5: { cellWidth: 26 },
                6: { cellWidth: 36 },
                7: { cellWidth: 20 },
                8: { cellWidth: 30 },
                9: { cellWidth: 34 },
                10: { cellWidth: 20 },
              }
              : {
                0: { cellWidth: 11 },
                1: { cellWidth: 18 },
                2: { cellWidth: 28 },
                3: { cellWidth: 42 },
                4: { cellWidth: 27 },
                5: { cellWidth: 30 },
                6: { cellWidth: 48 },
                7: { cellWidth: 22 },
                8: { cellWidth: 42 },
                9: { cellWidth: 20 },
              },
        didParseCell: (data: CellHookData) => {
          const statusColumnIndex = isArboladoUser
            ? 10
            : isZyVUser
              ? 8
              : pdfIncludesServiciosPublicosTracking
                ? 10
                : 9;

          if (
            data.section === "body" &&
            data.column.index === statusColumnIndex
          ) {
            const status = String(data.cell.raw ?? "");
            const colors = getPdfStatusColors(status);

            data.cell.styles.fillColor = colors.fillColor;
            data.cell.styles.textColor = colors.textColor;
            data.cell.styles.fontStyle = "bold";
            data.cell.styles.halign = "center";
            data.cell.styles.lineColor = colors.fillColor;
          }
        },
      });

      /*
       * PIE DE PÁGINA
       * Se agrega después de generar toda la tabla para conocer
       * el total real de páginas.
       */
      const pdfPageCount = doc.getNumberOfPages();

      for (
        let pageNumber = 1;
        pageNumber <= pdfPageCount;
        pageNumber += 1
      ) {
        doc.setPage(pageNumber);
        doc.setFontSize(9);
        doc.setTextColor(100);

        doc.text(
          `Página ${pageNumber} de ${pdfPageCount}`,
          doc.internal.pageSize.getWidth() - 12,
          doc.internal.pageSize.getHeight() - 8,
          {
            align: "right",
          },
        );
      }

      doc.save(
        hasSelectedComplaints
          ? "reclamos_seleccionados.pdf"
          : "reclamos_filtrados.pdf",
      );

      toast.success(
        hasSelectedComplaints
          ? "PDF de reclamos seleccionados exportado correctamente"
          : "PDF de reclamos filtrados exportado correctamente",
      );
    } catch (error) {
      console.error("Error exporting PDF:", error);
      toast.error("Error al exportar PDF");
    }
  };

  const { start, end } = getVisibleRangeText();
  const pageNumbers = getPageNumbers();

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-end">
        {isArboladoUser && (
          <div className="flex w-full flex-col gap-1 sm:w-[260px]">
            <Label htmlFor="arbolado-number-filter" className="text-xs">
              Filtrar por N° Reclamo
            </Label>

            <Input
              id="arbolado-number-filter"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={arboladoNumberFilter}
              onChange={(e) => {
                const value = e.target.value.replace(/\D/g, "");
                setArboladoNumberFilter(value);
                setCurrentPage(1);
              }}
              placeholder="Ej: 356"
              className="h-10 rounded-xl"
            />
          </div>
        )}

        <Select
          value={sortOption}
          onValueChange={(value) => {
            setSortOption(value as SortOption);
            setCurrentPage(1);
          }}
        >
          <SelectTrigger className="h-10 w-[305px] rounded-xl border-border bg-card pr-8 text-sm text-card-foreground shadow-sm hover:bg-muted">
            <div className="flex min-w-0 items-center gap-2 overflow-hidden">
              <ArrowUpDown className="h-4 w-4 shrink-0 text-muted-foreground" />

              <span className="shrink-0 text-muted-foreground">
                Ordenar por:
              </span>

              <span className="min-w-0 truncate font-medium">
                <SelectValue placeholder="Fecha más reciente" />
              </span>
            </div>
          </SelectTrigger>

          <SelectContent align="end" className="rounded-xl">
            <SelectItem value="fecha_desc">Fecha más reciente </SelectItem>
            <SelectItem value="fecha_asc">Fecha más antigua </SelectItem>
            <SelectItem value="numero_desc">N° reclamo mayor </SelectItem>
            <SelectItem value="numero_asc">N° reclamo menor </SelectItem>
          </SelectContent>
        </Select>

        {!isArboladoUser && canSendWhatsApp && (
          <Button
            type="button"
            variant="outline"
            onClick={handleSendWhatsApp}
            className="gap-2"
            disabled={selectedComplaints.length === 0}
          >
            <MessageCircle className="h-4 w-4" />
            Enviar WhatsApp
          </Button>
        )}

        <Button
          type="button"
          variant="outline"
          onClick={exportToExcel}
          className="gap-2"
        >
          <FileSpreadsheet className="h-4 w-4" />
          {hasSelectedComplaints
            ? `Exportar Excel ${selectedComplaints.length} seleccionados`
            : "Exportar Excel"}
        </Button>

        <Button
          type="button"
          variant="outline"
          onClick={exportToPDF}
          className="gap-2"
        >
          <FileText className="h-4 w-4" />
          {hasSelectedComplaints
            ? `Exportar PDF ${selectedComplaints.length} seleccionados`
            : "Exportar PDF"}
        </Button>
      </div>

      {selectedComplaints.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {selectedComplaints.length} reclamo(s) seleccionado(s). Al exportar se
          usarán solo esos reclamos.
        </p>
      )}

      {sortedComplaints.length === 0 ? (
        <div className="rounded-xl border border-border bg-card py-12 text-center shadow-sm">
          <p className="text-muted-foreground">
            No se encontraron reclamos que coincidan con los filtros.
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-3 md:hidden">
            <div className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
              <div>
                <p className="text-sm font-semibold">Reclamos visibles</p>
                <p className="text-xs text-muted-foreground">
                  Selección de la página actual
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Todos</span>
                <Checkbox
                  checked={
                    allVisibleSelected
                      ? true
                      : someVisibleSelected
                        ? "indeterminate"
                        : false
                  }
                  onCheckedChange={(checked) =>
                    toggleVisibleSelection(checked === true)
                  }
                  aria-label="Seleccionar reclamos visibles"
                />
              </div>
            </div>

            {paginatedComplaints.map((complaint) => {
              const isUpdating = updatingStatus === complaint.id;
              const isSelected = selectedComplaintIds.includes(complaint.id);
              const complaintStatus = getComplaintStatus(complaint);

              const resolutionDateOverride =
                Object.prototype.hasOwnProperty.call(
                  resolutionDateOverrides,
                  complaint.id,
                )
                  ? resolutionDateOverrides[complaint.id]
                  : undefined;

              const display = getComplaintDisplayData(
                complaint,
                resolutionDateOverride,
              );

              const spTrackingData = getSPTrackingData(complaint);

              const hasResolutionDate = display.resolutionDateLabel !== "-";
              const isUpdatingResolution =
                updatingResolutionDate === complaint.id;

              const statusControl =
                onStatusChange && !isReadOnly ? (
                  <Select
                    value={complaintStatus}
                    onValueChange={(value) =>
                      handleStatusChange(complaint.id, value)
                    }
                    disabled={isUpdating}
                  >
                    <SelectTrigger
                      className={`h-9 w-full ${getStatusColor(
                        complaintStatus,
                      )} ${isUpdating ? "opacity-80" : ""}`}
                    >
                      {isUpdating ? (
                        <div className="flex items-center gap-2">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Guardando...</span>
                        </div>
                      ) : (
                        <SelectValue />
                      )}
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="En proceso">En proceso</SelectItem>
                      <SelectItem value="Resuelto">Resuelto</SelectItem>
                      <SelectItem value="No resuelto">No resuelto</SelectItem>
                    </SelectContent>
                  </Select>
                ) : (
                  <Badge className={getStatusColor(complaintStatus)}>
                    {complaintStatus}
                  </Badge>
                );

              return (
                <div
                  key={complaint.id}
                  className="rounded-xl border border-border bg-card p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3 border-b pb-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Reclamo
                      </p>
                      <p className="text-lg font-bold leading-tight">
                        N° {getVisibleComplaintNumber(complaint)}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {formatDate(complaint.complaint_date)}
                      </p>
                    </div>

                    <Checkbox
                      checked={isSelected}
                      onCheckedChange={(checked) =>
                        toggleComplaintSelection(
                          complaint.id,
                          checked === true,
                        )
                      }
                      aria-label={`Seleccionar reclamo ${getVisibleComplaintNumber(
                        complaint,
                      )}`}
                    />
                  </div>

                  <div className="mt-3 space-y-2 text-sm">
                    <div>
                      <span className="font-semibold">Nombre: </span>
                      <span>{complaint.complainant_name ?? "-"}</span>
                    </div>

                    <div>
                      <span className="font-semibold">Dirección: </span>
                      <span>{display.addressLabel}</span>
                    </div>

                    {isArboladoUser ? (
                      <>
                        <div>
                          <span className="font-semibold">Descripción: </span>
                          <span>{display.descriptionLabel}</span>
                        </div>

                        <div>
                          <span className="font-semibold">
                            Fecha resolución:{" "}
                          </span>
                          <span>{display.resolutionDateLabel}</span>
                        </div>

                        {complaintStatus === "Resuelto" && (
                          <div>
                            <span className="font-semibold">Detalle resolución: </span>
                            <span>{display.resolutionDetailLabel}</span>
                          </div>
                        )}

                        <div>
                          <span className="font-semibold">Agente: </span>
                          <span>{display.agentLabel}</span>
                        </div>
                      </>
                    ) : isZyVUser ? (
                      <>
                        <div>
                          <span className="font-semibold">Servicio: </span>
                          <span>{display.serviceLabel}</span>
                        </div>

                        <div>
                          <span className="font-semibold">Causa: </span>
                          <span>{display.causeLabel}</span>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <span className="font-semibold">Zona: </span>
                            <span>{display.zoneLabel}</span>
                          </div>
                          <div>
                            <span className="font-semibold">Desde: </span>
                            <span>{display.sinceWhenLabel}</span>
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <span className="font-semibold">Servicio: </span>
                          <span>{display.serviceLabel}</span>
                        </div>

                        <div>
                          <span className="font-semibold">Causa: </span>
                          <span>{display.causeLabel}</span>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          {!isServiciosPublicosUser && (
                            <div>
                              <span className="font-semibold">Zona: </span>
                              <span>{display.zoneLabel}</span>
                            </div>
                          )}

                          <div>
                            <span className="font-semibold">Desde: </span>
                            <span>{display.sinceWhenLabel}</span>
                          </div>
                        </div>

                        <div>
                          <span className="font-semibold">
                            Fecha resolución:{" "}
                          </span>
                          <span>{display.resolutionDateLabel}</span>
                        </div>

                        {complaintStatus === "Resuelto" && (
                          <div>
                            <span className="font-semibold">Detalle resolución: </span>
                            <span>{display.resolutionDetailLabel}</span>
                          </div>
                        )}

                        {isServiciosPublicosComplaint(complaint) && (
                          <>
                            <div>
                              <span className="font-semibold">
                                Visto Serv. Públicos:{" "}
                              </span>
                              <span>{spTrackingData.seen ? "Sí" : "-"}</span>
                            </div>

                            <div>
                              <span className="font-semibold">
                                Observación Serv. Públicos:{" "}
                              </span>
                              <span>{spTrackingData.observations || "-"}</span>
                            </div>
                          </>
                        )}

                        {!isServiciosPublicosUser && (
                          <div>
                            <span className="font-semibold">Cargado por: </span>
                            <span>
                              {complaint.loaded_by_user?.full_name ??
                                "Usuario no disponible"}
                            </span>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  <div className="mt-4 space-y-3">
                    <div>{statusControl}</div>

                    <div className="flex items-center justify-end gap-2 border-t pt-3">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleView(complaint.id)}
                        title="Ver reclamo"
                        className="gap-2"
                      >
                        <Eye className="h-4 w-4" />
                        Ver
                      </Button>

                      {!isArboladoUser && !isZyVUser && !isReadOnly && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openResolutionDateModal(complaint)}
                          title={
                            hasResolutionDate
                              ? "Editar fecha de resolución"
                              : "Cargar fecha de resolución"
                          }
                          disabled={isReadOnly || isUpdatingResolution}
                          className="gap-2"
                        >
                          {isUpdatingResolution ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <CalendarCheck
                              className={`h-4 w-4 ${hasResolutionDate
                                  ? "text-emerald-600"
                                  : "text-muted-foreground"
                                }`}
                            />
                          )}
                          Fecha
                        </Button>
                      )}

                      {complaintStatus === "Resuelto" &&
                        canViewResolutionFollowupCall && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void toggleResolutionFollowupCall(complaint)}
                            disabled={
                              updatingFollowupCall === complaint.id ||
                              !canEditResolutionFollowupCall
                            }
                            title={
                              getResolutionFollowupCalled(complaint)
                                ? canEditResolutionFollowupCall
                                  ? "Ya se llamó. Tocar para desmarcar"
                                  : "Ya se realizó la llamada de seguimiento"
                                : canEditResolutionFollowupCall
                                  ? "Marcar llamada de seguimiento"
                                  : "Todavía no se registró la llamada de seguimiento"
                            }
                            className={`gap-2 ${getResolutionFollowupCalled(complaint)
                                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600"
                                : ""
                              }`}
                          >
                            {updatingFollowupCall === complaint.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : getResolutionFollowupCalled(complaint) ? (
                              <span className="relative inline-flex h-5 w-5 items-center justify-center">
                                <Phone className="h-4 w-4 text-emerald-600" />
                                <CheckCircle2 className="absolute -bottom-1 -right-1 h-3.5 w-3.5 rounded-full bg-background text-emerald-600" />
                              </span>
                            ) : (
                              <Phone className="h-4 w-4 text-muted-foreground" />
                            )}
                            {getResolutionFollowupCalled(complaint)
                              ? "Llamado"
                              : "Llamada"}
                          </Button>
                        )}

                      {canEditComplaint && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleEdit(complaint.id)}
                          title="Editar reclamo"
                          className="gap-2"
                        >
                          <Pencil className="h-4 w-4" />
                          Editar
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="relative left-1/2 hidden w-[calc(100vw-2rem)] -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-card shadow-sm md:block">
            <Table className="w-full table-auto text-sm">
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead className="w-[46px] px-2 text-center text-sm">
                    <div className="flex justify-center">
                      <Checkbox
                        checked={
                          allVisibleSelected
                            ? true
                            : someVisibleSelected
                              ? "indeterminate"
                              : false
                        }
                        onCheckedChange={(checked) =>
                          toggleVisibleSelection(checked === true)
                        }
                        aria-label="Seleccionar reclamos visibles"
                      />
                    </div>
                  </TableHead>

                  {isArboladoUser ? (
                    <>
                      <TableHead className="px-3 text-sm">Número</TableHead>
                      <TableHead className="px-3 text-sm">Fecha</TableHead>
                      <TableHead className="px-3 text-sm">Nombre</TableHead>
                      <TableHead className="px-3 text-sm">Dirección</TableHead>
                      <TableHead className="px-3 text-sm">Descripción</TableHead>
                      <TableHead className="px-3 text-sm">Fecha resolución</TableHead>
                      <TableHead className="px-3 text-sm">Agente</TableHead>
                      <TableHead className="px-3 text-sm">Estado</TableHead>
                      <TableHead className="w-[150px] px-2 text-center text-sm">Acciones</TableHead>
                    </>
                  ) : isZyVUser ? (
                    <>
                      <TableHead className="px-3 text-sm">Número</TableHead>
                      <TableHead className="px-3 text-sm">Fecha</TableHead>
                      <TableHead className="px-3 text-sm">Nombre</TableHead>
                      <TableHead className="px-3 text-sm">Dirección</TableHead>
                      <TableHead className="px-3 text-sm">Servicio</TableHead>
                      <TableHead className="px-3 text-sm">Causa</TableHead>
                      <TableHead className="px-3 text-sm">Zona</TableHead>
                      <TableHead className="px-3 text-sm">Desde</TableHead>
                      <TableHead className="px-3 text-sm">Estado</TableHead>
                      <TableHead className="w-[150px] px-2 text-center text-sm">Acciones</TableHead>
                    </>
                  ) : (
                    <>
                      <TableHead className="px-3 text-sm">Número</TableHead>
                      <TableHead className="px-3 text-sm">Fecha</TableHead>
                      <TableHead className="px-3 text-sm">Nombre</TableHead>
                      <TableHead className="px-3 text-sm">Servicio</TableHead>
                      <TableHead className="px-3 text-sm">Causa</TableHead>
                      {isServiciosPublicosUser ? (
                        <TableHead className="px-3 text-sm">Dirección</TableHead>
                      ) : (
                        <TableHead className="px-3 text-sm">Zona</TableHead>
                      )}
                      <TableHead className="px-3 text-sm">Desde Cuándo</TableHead>
                      {showServiciosPublicosTrackingColumns && (
                        <TableHead className="px-3 text-sm">Visto</TableHead>
                      )}
                      <TableHead className="px-3 text-sm">Fecha resolución</TableHead>
                      {showServiciosPublicosTrackingColumns && (
                        <TableHead className="px-3 text-sm">Observación Serv. Públicos</TableHead>
                      )}
                      <TableHead className="px-3 text-sm">Estado</TableHead>
                      {!isServiciosPublicosUser && (
                        <TableHead className="px-3 text-sm">Cargado por</TableHead>
                      )}
                      <TableHead className="w-[150px] px-2 text-center text-sm">Acciones</TableHead>
                    </>
                  )}
                </TableRow>
              </TableHeader>

              <TableBody>
                {paginatedComplaints.map((complaint, index) => {
                  const isEvenRow = index % 2 === 0;
                  const isUpdating = updatingStatus === complaint.id;
                  const isSelected = selectedComplaintIds.includes(
                    complaint.id,
                  );
                  const complaintStatus = getComplaintStatus(complaint);
                  const spTrackingData = getSPTrackingData(complaint);

                  const resolutionDateOverride =
                    Object.prototype.hasOwnProperty.call(
                      resolutionDateOverrides,
                      complaint.id,
                    )
                      ? resolutionDateOverrides[complaint.id]
                      : undefined;

                  const display = getComplaintDisplayData(
                    complaint,
                    resolutionDateOverride,
                  );

                  const hasResolutionDate = display.resolutionDateLabel !== "-";
                  const isUpdatingResolution =
                    updatingResolutionDate === complaint.id;

                  const statusCell =
                    onStatusChange && !isReadOnly ? (
                      <Select
                        value={complaintStatus}
                        onValueChange={(value) =>
                          handleStatusChange(complaint.id, value)
                        }
                        disabled={isUpdating}
                      >
                        <SelectTrigger
                          className={`w-[138px] ${getStatusColor(
                            complaintStatus,
                          )} ${isUpdating ? "opacity-80" : ""}`}
                        >
                          {isUpdating ? (
                            <div className="flex items-center gap-2">
                              <Loader2 className="h-4 w-4 animate-spin" />
                              <span>Guardando...</span>
                            </div>
                          ) : (
                            <SelectValue />
                          )}
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="En proceso">
                            En proceso
                          </SelectItem>
                          <SelectItem value="Resuelto">Resuelto</SelectItem>
                          <SelectItem value="No resuelto">
                            No resuelto
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    ) : (
                      <Badge className={getStatusColor(complaintStatus)}>
                        {complaintStatus}
                      </Badge>
                    );

                  const actionsCell = (
                    <div className="flex items-center justify-center gap-1.5 whitespace-nowrap">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleView(complaint.id)}
                        title="Ver reclamo"
                        className="h-8 w-8 p-0 transition-all hover:bg-accent hover:text-primary active:scale-95"
                      >
                        <Eye className="h-4 w-4" />
                      </Button>

                      {!isArboladoUser && !isZyVUser && !isReadOnly && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openResolutionDateModal(complaint)}
                          title={
                            hasResolutionDate
                              ? "Editar fecha de resolución"
                              : "Cargar fecha de resolución"
                          }
                          disabled={isReadOnly || isUpdatingResolution}
                          className="h-8 w-8 p-0 transition-all hover:bg-accent hover:text-primary active:scale-95"
                        >
                          {isUpdatingResolution ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <CalendarCheck
                              className={`h-4 w-4 ${hasResolutionDate
                                  ? "text-emerald-600"
                                  : "text-muted-foreground"
                                }`}
                            />
                          )}
                        </Button>
                      )}

                      {complaintStatus === "Resuelto" &&
                        canViewResolutionFollowupCall && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => void toggleResolutionFollowupCall(complaint)}
                            disabled={
                              updatingFollowupCall === complaint.id ||
                              !canEditResolutionFollowupCall
                            }
                            title={
                              getResolutionFollowupCalled(complaint)
                                ? canEditResolutionFollowupCall
                                  ? "Ya se llamó. Tocar para desmarcar"
                                  : "Ya se realizó la llamada de seguimiento"
                                : canEditResolutionFollowupCall
                                  ? "Marcar llamada de seguimiento"
                                  : "Todavía no se registró la llamada de seguimiento"
                            }
                            className="h-8 w-8 p-0 transition-all hover:bg-accent active:scale-95"
                          >
                            {updatingFollowupCall === complaint.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : getResolutionFollowupCalled(complaint) ? (
                              <span className="relative inline-flex h-5 w-5 items-center justify-center">
                                <Phone className="h-4 w-4 text-emerald-600" />
                                <CheckCircle2 className="absolute -bottom-1 -right-1 h-3.5 w-3.5 rounded-full bg-background text-emerald-600" />
                              </span>
                            ) : (
                              <Phone className="h-4 w-4 text-muted-foreground" />
                            )}
                          </Button>
                        )}

                      {canEditComplaint && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleEdit(complaint.id)}
                          title="Editar reclamo"
                          className="h-8 w-8 p-0 transition-all hover:bg-accent hover:text-primary active:scale-95"
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  );

                  return (
                    <TableRow
                      key={complaint.id}
                      className={
                        isEvenRow
                          ? "bg-background transition-colors hover:bg-accent/40"
                          : "bg-muted/25 transition-colors hover:bg-accent/40"
                      }
                    >
                      <TableCell className="px-2 py-3 text-center text-sm">
                        <div className="flex justify-center">
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={(checked) =>
                              toggleComplaintSelection(
                                complaint.id,
                                checked === true,
                              )
                            }
                            aria-label={`Seleccionar reclamo ${getVisibleComplaintNumber(
                              complaint,
                            )}`}
                          />
                        </div>
                      </TableCell>

                      {isArboladoUser ? (
                        <>
                          <TableCell className="px-3 py-3 text-sm font-medium">
                            {getVisibleComplaintNumber(complaint)}
                          </TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">
                            {formatDate(complaint.complaint_date)}
                          </TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">
                            {complaint.complainant_name ?? "-"}
                          </TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{display.addressLabel}</TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{display.descriptionLabel}</TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{display.resolutionDateLabel}</TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{display.agentLabel}</TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{statusCell}</TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{actionsCell}</TableCell>
                        </>
                      ) : isZyVUser ? (
                        <>
                          <TableCell className="px-3 py-3 text-sm font-medium">
                            {getVisibleComplaintNumber(complaint)}
                          </TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">
                            {formatDate(complaint.complaint_date)}
                          </TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">
                            {complaint.complainant_name ?? "-"}
                          </TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{display.addressLabel}</TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{display.serviceLabel}</TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{display.causeLabel}</TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{display.zoneLabel}</TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{display.sinceWhenLabel}</TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{statusCell}</TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{actionsCell}</TableCell>
                        </>
                      ) : (
                        <>
                          <TableCell className="px-3 py-3 text-sm font-medium">
                            {complaint.complaint_number ?? "-"}
                          </TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">
                            {formatDate(complaint.complaint_date)}
                          </TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">
                            {complaint.complainant_name ?? "-"}
                          </TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{display.serviceLabel}</TableCell>
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{display.causeLabel}</TableCell>
                          {isServiciosPublicosUser ? (
                            <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">
                              {display.addressLabel}
                            </TableCell>
                          ) : (
                            <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{display.zoneLabel}</TableCell>
                          )}
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{display.sinceWhenLabel}</TableCell>
                          {showServiciosPublicosTrackingColumns && (
                            <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">
                              {isServiciosPublicosComplaint(complaint) &&
                                spTrackingData.seen ? (
                                <Badge className="border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-50">
                                  Visto
                                </Badge>
                              ) : (
                                <span className="text-muted-foreground">-</span>
                              )}
                            </TableCell>
                          )}
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{display.resolutionDateLabel}</TableCell>
                          {showServiciosPublicosTrackingColumns && (
                            <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">
                              {isServiciosPublicosComplaint(complaint)
                                ? spTrackingData.observations || "-"
                                : "-"}
                            </TableCell>
                          )}
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{statusCell}</TableCell>
                          {!isServiciosPublicosUser && (
                            <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">
                              {complaint.loaded_by_user?.full_name ??
                                "Usuario no disponible"}
                            </TableCell>
                          )}
                          <TableCell className="whitespace-normal break-words px-3 py-3 text-sm">{actionsCell}</TableCell>
                        </>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-sm md:flex-row md:items-center md:justify-between">
            <p className="text-sm text-muted-foreground">
              Mostrando{" "}
              <span className="font-medium text-foreground">{start}</span> a{" "}
              <span className="font-medium text-foreground">{end}</span> de{" "}
              <span className="font-medium text-foreground">
                {sortedComplaints.length}
              </span>{" "}
              reclamos
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                disabled={currentPage === 1}
                className="gap-1"
              >
                <ChevronLeft className="h-4 w-4" />
                Anterior
              </Button>

              {pageNumbers[0] > 1 && (
                <>
                  <Button
                    type="button"
                    variant={currentPage === 1 ? "default" : "outline"}
                    size="sm"
                    onClick={() => setCurrentPage(1)}
                    className="min-w-9"
                  >
                    1
                  </Button>
                  {pageNumbers[0] > 2 && (
                    <span className="px-1 text-sm text-muted-foreground">
                      ...
                    </span>
                  )}
                </>
              )}

              {pageNumbers.map((page) => (
                <Button
                  key={page}
                  type="button"
                  variant={currentPage === page ? "default" : "outline"}
                  size="sm"
                  onClick={() => setCurrentPage(page)}
                  className="min-w-9"
                >
                  {page}
                </Button>
              ))}

              {pageNumbers[pageNumbers.length - 1] < totalPages && (
                <>
                  {pageNumbers[pageNumbers.length - 1] < totalPages - 1 && (
                    <span className="px-1 text-sm text-muted-foreground">
                      ...
                    </span>
                  )}
                  <Button
                    type="button"
                    variant={currentPage === totalPages ? "default" : "outline"}
                    size="sm"
                    onClick={() => setCurrentPage(totalPages)}
                    className="min-w-9"
                  >
                    {totalPages}
                  </Button>
                </>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setCurrentPage((prev) => Math.min(prev + 1, totalPages))
                }
                disabled={currentPage === totalPages}
                className="gap-1"
              >
                Siguiente
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </>
      )}

      {resolutionModalComplaint && !isReadOnly && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-lg rounded-2xl border bg-background p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold">
                  {resolutionModalForceResolved
                    ? "Resolver reclamo"
                    : isServiciosPublicosUser
                      ? "Seguimiento del reclamo"
                      : "Fecha de resolución"}
                </h2>
                <p className="text-sm text-muted-foreground">
                  Reclamo {getVisibleComplaintNumber(resolutionModalComplaint)}
                </p>
              </div>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={closeResolutionDateModal}
                className="h-8 w-8 p-0"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="space-y-4">
              {resolutionModalForceResolved && (
                <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                  Estás marcando este reclamo como <span className="font-semibold">resuelto</span>. Podés completar la fecha y, opcionalmente, un detalle de cómo se resolvió.
                </p>
              )}
              {canEditServiciosPublicosTracking &&
                isServiciosPublicosComplaint(resolutionModalComplaint) && (
                  <label className="flex items-center gap-3 rounded-xl border bg-muted/30 px-3 py-3 text-sm">
                    <Checkbox
                      checked={resolutionModalSeen}
                      onCheckedChange={(checked) =>
                        setResolutionModalSeen(Boolean(checked))
                      }
                    />
                    <span>Marcar como visto</span>
                  </label>
                )}

              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Seleccionar fecha de resolución
                </label>
                <Input
                  type="date"
                  value={resolutionModalDate}
                  onChange={(e) => setResolutionModalDate(e.target.value)}
                />
              </div>

              {!isServiciosPublicosUser && (
                <div className="space-y-2">
                  <Label htmlFor="resolution-detail-modal">
                    Detalle resuelto (opcional)
                  </Label>
                  <textarea
                    id="resolution-detail-modal"
                    value={resolutionModalDetail}
                    onChange={(e) => setResolutionModalDetail(e.target.value)}
                    rows={4}
                    placeholder="Ej: Se realizó la limpieza, se retiraron ramas y quedó solucionado."
                    className="w-full resize-none rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none transition placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
              )}

              {canEditServiciosPublicosTracking &&
                isServiciosPublicosComplaint(resolutionModalComplaint) && (
                  <div className="space-y-2">
                    <label className="text-sm font-medium">
                      Observación de Servicios Públicos
                    </label>
                    <textarea
                      value={resolutionModalObservations}
                      onChange={(e) =>
                        setResolutionModalObservations(e.target.value)
                      }
                      rows={4}
                      placeholder="Escribí una observación..."
                      className="w-full resize-none rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none transition placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </div>
                )}
            </div>

            <div className="mt-5 flex justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={clearResolutionDate}
                disabled={updatingResolutionDate === resolutionModalComplaint.id}
              >
                Quitar
              </Button>

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={closeResolutionDateModal}
                >
                  Cancelar
                </Button>

                <Button
                  type="button"
                  onClick={saveResolutionDate}
                  disabled={
                    updatingResolutionDate === resolutionModalComplaint.id
                  }
                >
                  {updatingResolutionDate === resolutionModalComplaint.id ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Guardando...
                    </>
                  ) : (
                    resolutionModalForceResolved ? "Guardar y resolver" : "Guardar"
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}