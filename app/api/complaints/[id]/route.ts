import { createClient, createAdminClient } from "@/lib/supabase/server";

import { NextRequest, NextResponse } from "next/server";

import type { ComplaintUpdate, ComplaintHistoryInsert } from "@/types";

import { obtenerLatLon } from "@/lib/geocoding";



type ComplaintUpdateWithArboladoNumber = ComplaintUpdate & {

  arbolado_number?: number | null;

  resolution_detail?: string | null;

};



const validatePhone = (phone: string): boolean => {

  if (!phone || !phone.trim()) return true;

  const digitsOnly = /^\d+$/;

  return digitsOnly.test(phone.trim()) && phone.trim().length <= 50;

};



const validateEmail = (email: string): boolean => {

  if (!email || !email.trim()) return true;

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  return emailPattern.test(email.trim()) && email.trim().length <= 100;

};



const validSinceWhenValues = [

  "En el día",

  "1 semana",

  "1 mes",

  "3 meses",

  "6 meses",

  "1 año",

];



const validStatuses = ["En proceso", "Resuelto", "No resuelto"];



const validContactMethods = [

  "Presencial",

  "Telefono",

  "Email",

  "WhatsApp",

  "Nota",

];



const validArboladoLevels = ["Urgente", "Importante", "Orden de llegada"];



const normalizeValue = (value: unknown): string | null => {

  if (value === undefined || value === null) return null;

  if (typeof value === "boolean") return value ? "true" : "false";

  if (typeof value === "object") return JSON.stringify(value);

  return String(value);

};



const hasOwn = (object: Record<string, unknown>, key: string) =>

  Object.prototype.hasOwnProperty.call(object, key);



const normalizeServiceText = (value: unknown) =>

  String(value || "")

    .normalize("NFD")

    .replace(/[\u0300-\u036f]/g, "")

    .toLowerCase()

    .trim();



// Devuelve la fecha actual según la zona horaria de Argentina.
// Se usa al pasar un reclamo a "Resuelto" cuando no se envía una fecha explícita.
const getArgentinaCurrentDate = (): string => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;

  if (!year || !month || !day) {
    throw new Error("No se pudo obtener la fecha actual de Argentina");
  }

  return `${year}-${month}-${day}`;
};


const SERVICIOS_PUBLICOS_EMAILS = [
  "adm.serviciospublicos.mgp@gmail.com",
  "martincornejo.gp@gmail.com",
  "waldaquin84@gmail.com",
];

const GIRSU_EMAIL = "direccióngirsupico@gmail.com";



const isServiciosPublicosAllowedService = (serviceName: unknown) => {

  const normalized = normalizeServiceText(serviceName);



  return (

    normalized.includes("barrido") ||

    normalized.includes("riego") ||

    normalized.includes("motonivelacion") ||

    normalized.includes("canales y desagues") ||

    normalized.includes("jornadas integrales")

  );

};



const isGirsuAllowedService = (serviceName: unknown) => {

  const normalized = normalizeServiceText(serviceName);



  return (

    normalized.includes("rec. domiciliaria") ||

    normalized.includes("rec domiciliaria") ||

    normalized.includes("rec. especial") ||

    normalized.includes("rec especial") ||

    normalized.includes("inspeccion") ||

    normalized.includes("rec. contenedores") ||

    normalized.includes("rec contenedores") ||

    normalized.includes("rec. escuelas y jardines") ||

    normalized.includes("rec escuelas y jardines")

  );

};



export async function GET(

  request: NextRequest,

  context: { params: Promise<{ id: string }> },

) {

  try {

    const supabase = await createClient();

    const { id } = await context.params;



    const {

      data: { user: authUser },

      error: authError,

    } = await supabase.auth.getUser();



    if (authError || !authUser) {

      return NextResponse.json({ error: "No autenticado" }, { status: 401 });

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



    const currentUserEmail = String(currentUser.email || authUser.email || "")

      .trim()

      .toLowerCase();



    const complaintId = parseInt(id);



    if (Number.isNaN(complaintId)) {

      return NextResponse.json(

        { error: "ID de reclamo inválido" },

        { status: 400 },

      );

    }



    const { data: complaint, error } = await supabase

      .from("complaints")

      .select(

        `

        *,

        service:services(id, name),

        cause:causes(id, name),

        loaded_by_user:users!loaded_by(id, full_name)

      `,

      )

      .eq("id", complaintId)

      .single();



    if (error) {

      console.error("Error fetching complaint:", error);

      return NextResponse.json(

        { error: "Error al cargar reclamo" },

        { status: 500 },

      );

    }



    if (!complaint) {

      return NextResponse.json(

        { error: "Reclamo no encontrado" },

        { status: 404 },

      );

    }



    if (

      SERVICIOS_PUBLICOS_EMAILS.includes(currentUserEmail) &&

      !isServiciosPublicosAllowedService(complaint.service?.name)

    ) {

      return NextResponse.json(

        { error: "No tenés permisos para ver este reclamo" },

        { status: 403 },

      );

    }



    if (

      currentUserEmail === GIRSU_EMAIL &&

      !isGirsuAllowedService(complaint.service?.name)

    ) {

      return NextResponse.json(

        { error: "No tenés permisos para ver este reclamo" },

        { status: 403 },

      );

    }



    return NextResponse.json({ data: complaint });

  } catch (error) {

    console.error("Unexpected error in GET /api/complaints/[id]:", error);

    return NextResponse.json(

      { error: "Error interno del servidor" },

      { status: 500 },

    );

  }

}



export async function PATCH(

  request: NextRequest,

  context: { params: Promise<{ id: string }> },

) {

  try {

    const supabase = await createClient();

    const adminClient = await createAdminClient();

    const { id } = await context.params;

    const complaintId = parseInt(id);



    if (Number.isNaN(complaintId)) {

      return NextResponse.json(

        { error: "ID de reclamo inválido" },

        { status: 400 },

      );

    }



    const {

      data: { user: authUser },

      error: authError,

    } = await supabase.auth.getUser();



    if (authError || !authUser) {

      return NextResponse.json({ error: "No autenticado" }, { status: 401 });

    }



    const { data: currentUser, error: userError } = await supabase

      .from("users")

      .select("role, email, is_readonly")

      .eq("id", authUser.id)

      .single();



    if (userError || !currentUser) {

      return NextResponse.json(

        { error: "No se pudo validar el usuario" },

        { status: 500 },

      );

    }

    // Bloqueo individual: las cuentas marcadas como solo lectura
    // pueden consultar, pero no modificar ni eliminar reclamos.
    if (
      currentUser.is_readonly === true ||
      authUser.id === "35c4069b-21d0-4795-93b3-08a053a5b0e8"
    ) {
      return NextResponse.json(
        { error: "Tu cuenta tiene permisos de solo lectura" },
        { status: 403 },
      );
    }



    if (

      currentUser.role !== "Admin" &&

      currentUser.role !== "Reclamos" &&

      currentUser.role !== "ReclamosArbolado" &&

      currentUser.role !== "ReclamosZyV"

    ) {

      return NextResponse.json(

        { error: "No tenés permisos para guardar cambios" },

        { status: 403 },

      );

    }



    const body = await request.json();



    if (body.status !== undefined && !validStatuses.includes(body.status)) {

      return NextResponse.json(

        { error: "Estado inválido" },

        { status: 400 },

      );

    }



    if (

      body.contact_method !== undefined &&

      body.contact_method &&

      !validContactMethods.includes(body.contact_method)

    ) {

      return NextResponse.json(

        { error: "Método de contacto inválido" },

        { status: 400 },

      );

    }



    if (

      body.since_when !== undefined &&

      body.since_when &&

      !validSinceWhenValues.includes(body.since_when)

    ) {

      return NextResponse.json(

        { error: "Valor inválido para 'Desde Cuándo'" },

        { status: 400 },

      );

    }



    if (

      body.level !== undefined &&

      body.level &&

      !validArboladoLevels.includes(body.level)

    ) {

      return NextResponse.json(

        { error: "Nivel inválido para Arbolado" },

        { status: 400 },

      );

    }



    if (

      body.phone_number !== undefined &&

      body.phone_number &&

      !validatePhone(body.phone_number)

    ) {

      return NextResponse.json(

        {

          error:

            "Formato de teléfono inválido. Solo números, máximo 50 caracteres",

        },

        { status: 400 },

      );

    }



    if (body.email !== undefined && body.email && !validateEmail(body.email)) {

      return NextResponse.json(

        { error: "Formato de email inválido" },

        { status: 400 },

      );

    }



    const { data: currentComplaint, error: currentError } = await supabase

      .from("complaints")

      .select("*")

      .eq("id", complaintId)

      .single();



    if (currentError || !currentComplaint) {

      return NextResponse.json(

        { error: "Reclamo no encontrado" },

        { status: 404 },

      );

    }



    const formVariant =

      body.form_variant || currentComplaint.form_variant || "general";



    const currentUserEmail = String(currentUser.email || "")

      .trim()

      .toLowerCase();



    const isServiciosPublicosUser =

      SERVICIOS_PUBLICOS_EMAILS.includes(currentUserEmail);

    const isGirsuUser = currentUserEmail === GIRSU_EMAIL;



    const hasSPTrackingFields =

      hasOwn(body, "sp_seen") ||

      hasOwn(body, "sp_observations") ||

      hasOwn(body, "sp_resolution_date");



    if (isServiciosPublicosUser) {

      const { data: serviceRow, error: serviceError } = await supabase

        .from("services")

        .select("name")

        .eq("id", currentComplaint.service_id)

        .single();



      if (serviceError || !isServiciosPublicosAllowedService(serviceRow?.name)) {

        return NextResponse.json(

          { error: "No tenés permisos para modificar este servicio" },

          { status: 403 },

        );

      }

    }



    if (isGirsuUser) {

      return NextResponse.json(

        { error: "Esta cuenta solo puede consultar reclamos GIRSU" },

        { status: 403 },

      );

    }



    const updateData: ComplaintUpdateWithArboladoNumber = {};



    const hasResolutionDate =
      hasOwn(body, "resolution_date") || hasOwn(body, "resolutionDate");

    const rawResolutionDate = hasOwn(body, "resolution_date")
      ? body.resolution_date
      : body.resolutionDate;

    // La fecha se registra automáticamente al pasar a Resuelto.
    // Si se reabre el reclamo, se limpia la fecha vigente.
    // Las fechas explícitas enviadas por los formularios se respetan.
    let resolutionDateToSave: string | null | undefined;

    const isChangingToResolved =
      body.status === "Resuelto" && currentComplaint.status !== "Resuelto";

    const isLeavingResolved =
      body.status !== undefined &&
      body.status !== "Resuelto" &&
      currentComplaint.status === "Resuelto";

    if (isChangingToResolved) {
      resolutionDateToSave =
        rawResolutionDate && String(rawResolutionDate).trim()
          ? String(rawResolutionDate).trim()
          : getArgentinaCurrentDate();
    } else if (isLeavingResolved) {
      resolutionDateToSave = null;
    } else if (hasResolutionDate) {
      resolutionDateToSave =
        rawResolutionDate && String(rawResolutionDate).trim()
          ? String(rawResolutionDate).trim()
          : null;
    }



    if (isServiciosPublicosUser) {

      const allowedKeys = new Set([

        "status",

        "resolution_date",

        "resolutionDate",

        "sp_seen",

        "sp_observations",

        "sp_resolution_date",

        "resolution_detail",

      ]);



      const invalidKeys = Object.keys(body).filter(

        (key) => !allowedKeys.has(key),

      );



      if (invalidKeys.length > 0) {

        return NextResponse.json(

          { error: "Esta cuenta solo puede guardar seguimiento del reclamo" },

          { status: 403 },

        );

      }

    }



    if (body.complainant_name !== undefined) {

      updateData.complainant_name = body.complainant_name

        ? body.complainant_name.trim()

        : null;

    }



    if (body.address !== undefined) {

      updateData.address = body.address ? body.address.trim() : null;

    }



    if (body.street_number !== undefined) {

      updateData.street_number = body.street_number

        ? body.street_number.trim()

        : null;

    }



    if (body.dni !== undefined) {

      updateData.dni = body.dni ? body.dni.trim() : null;

    }



    if (body.phone_number !== undefined) {

      updateData.phone_number = body.phone_number

        ? body.phone_number.trim()

        : null;

    }



    if (body.email !== undefined) {

      updateData.email = body.email ? body.email.trim() : null;

    }



    if (body.status !== undefined) {

      updateData.status = body.status;

    }



    if (body.resolution_detail !== undefined) {

      updateData.resolution_detail = body.resolution_detail

        ? String(body.resolution_detail).trim()

        : null;

    } else if (body.status !== undefined && body.status !== "Resuelto") {

      updateData.resolution_detail = null;

    }



    if (body.referred !== undefined) {

      updateData.referred = body.referred;

    }



    if (body.complaint_date !== undefined) {

      updateData.complaint_date = body.complaint_date;

    }



    if (resolutionDateToSave !== undefined) {
      updateData.resolution_date = resolutionDateToSave;
    }



    if (body.form_variant !== undefined) {

      updateData.form_variant = body.form_variant;

    }



    if (formVariant === "general") {

      if (body.service_id !== undefined) {

        updateData.service_id = body.service_id

          ? parseInt(body.service_id)

          : null;

      }



      if (body.cause_id !== undefined) {

        updateData.cause_id = body.cause_id ? parseInt(body.cause_id) : null;

      }



      if (body.zone !== undefined) {

        updateData.zone = body.zone ? body.zone.trim() : null;

      }



      if (body.since_when !== undefined) {

        updateData.since_when = body.since_when || null;

      }



      if (body.contact_method !== undefined) {

        updateData.contact_method = body.contact_method || null;

      }



      if (body.details !== undefined) {

        updateData.details = body.details ? body.details.trim() : null;

      }

    }



    if (formVariant === "zyv") {

      if (body.service_id !== undefined) {

        updateData.service_id = body.service_id

          ? parseInt(body.service_id)

          : null;

      }



      if (body.cause_id !== undefined) {

        updateData.cause_id = body.cause_id ? parseInt(body.cause_id) : null;

      }



      if (body.zone !== undefined) {

        updateData.zone = body.zone ? body.zone.trim() : null;

      }



      if (body.since_when !== undefined) {

        updateData.since_when = body.since_when || null;

      }



      if (body.contact_method !== undefined) {

        updateData.contact_method = body.contact_method || null;

      }



      if (body.details !== undefined) {

        updateData.details = body.details ? body.details.trim() : null;

      }



      const currentExtraData =

        currentComplaint.extra_data &&

          typeof currentComplaint.extra_data === "object"

          ? currentComplaint.extra_data

          : {};



      updateData.extra_data = {

        ...currentExtraData,

        department: "Zoonosis y Vectores",

      };

    }



    if (formVariant === "arbolado") {

      if (body.arbolado_number !== undefined) {

        const rawArboladoNumber = String(body.arbolado_number || "").trim();



        if (rawArboladoNumber && !/^\d+$/.test(rawArboladoNumber)) {

          return NextResponse.json(

            { error: "El número de reclamo de Arbolado debe ser numérico" },

            { status: 400 },

          );

        }



        updateData.arbolado_number = rawArboladoNumber

          ? Number(rawArboladoNumber)

          : null;

      }



      if (body.contact_method !== undefined) {

        updateData.contact_method = body.contact_method

          ? body.contact_method.trim()

          : null;

      }



      if (body.description_type !== undefined) {

        updateData.details = body.description_type

          ? body.description_type.trim()

          : null;

      }



      const currentExtraData =

        currentComplaint.extra_data &&

          typeof currentComplaint.extra_data === "object"

          ? currentComplaint.extra_data

          : {};



      const nextExtraData = {

        ...currentExtraData,

      } as Record<string, unknown>;



      if (body.department !== undefined) {

        nextExtraData.department = body.department

          ? body.department.trim()

          : null;

      }



      if (body.level !== undefined) {

        nextExtraData.level = body.level ? body.level.trim() : null;

      }



      if (body.description_type !== undefined) {

        nextExtraData.description_type = body.description_type

          ? body.description_type.trim()

          : null;

      }



      if (body.observations !== undefined) {

        nextExtraData.observations = body.observations

          ? body.observations.trim()

          : null;

      }



      if (body.solution !== undefined) {

        nextExtraData.solution = body.solution ? body.solution.trim() : null;

      }



      if (resolutionDateToSave !== undefined) {
        nextExtraData.resolution_date = resolutionDateToSave;
      }



      if (body.agent !== undefined) {

        nextExtraData.agent = body.agent ? body.agent.trim() : null;

      }



      if (body.resolution_responsible !== undefined) {

        nextExtraData.resolution_responsible = body.resolution_responsible

          ? body.resolution_responsible.trim()

          : null;

      }



      updateData.extra_data = nextExtraData;

    }



    const hasResolutionFollowupField = hasOwn(

      body,

      "resolution_followup_called",

    );



    if (hasResolutionFollowupField) {

      if (currentUser.role !== "Admin" && currentUser.role !== "Reclamos") {

        return NextResponse.json(

          {

            error:

              "No tenés permisos para modificar el seguimiento telefónico",

          },

          { status: 403 },

        );

      }



      const currentExtraData =

        currentComplaint.extra_data &&

          typeof currentComplaint.extra_data === "object"

          ? currentComplaint.extra_data

          : {};



      const nextExtraData = {

        ...currentExtraData,

        ...(updateData.extra_data && typeof updateData.extra_data === "object"

          ? updateData.extra_data

          : {}),

      } as Record<string, unknown>;



      const nextCalled = Boolean(body.resolution_followup_called);



      nextExtraData.resolution_followup_called = nextCalled;

      nextExtraData.resolution_followup_called_at = nextCalled

        ? new Date().toISOString()

        : null;

      nextExtraData.resolution_followup_called_by = nextCalled

        ? authUser.id

        : null;



      updateData.extra_data = nextExtraData;

    }



    if (
      hasSPTrackingFields ||
      (isServiciosPublicosUser &&
        (hasResolutionDate || resolutionDateToSave !== undefined))
    ) {

      const currentExtraData =

        currentComplaint.extra_data &&

          typeof currentComplaint.extra_data === "object"

          ? currentComplaint.extra_data

          : {};



      const nextExtraData = {

        ...currentExtraData,

        ...(updateData.extra_data && typeof updateData.extra_data === "object"

          ? updateData.extra_data

          : {}),

      } as Record<string, unknown>;



      if (body.sp_seen !== undefined) {

        nextExtraData.sp_seen = Boolean(body.sp_seen);

      }



      if (body.sp_observations !== undefined) {

        nextExtraData.sp_observations = body.sp_observations

          ? String(body.sp_observations).trim()

          : null;

      }



      if (body.sp_resolution_date !== undefined) {

        nextExtraData.sp_resolution_date = body.sp_resolution_date

          ? String(body.sp_resolution_date).trim()

          : null;

      } else if (
        isServiciosPublicosUser &&
        resolutionDateToSave !== undefined
      ) {
        nextExtraData.sp_resolution_date = resolutionDateToSave;
      }



      updateData.extra_data = nextExtraData;

    }



    const addressChanged =

      body.address !== undefined &&

      (body.address ? body.address.trim() : "") !==

      (currentComplaint.address ?? "").trim();



    const streetNumberChanged =

      body.street_number !== undefined &&

      (body.street_number ? body.street_number.trim() : "") !==

      (currentComplaint.street_number ?? "").trim();



    const nextAddress =

      body.address !== undefined

        ? body.address?.trim() || null

        : currentComplaint.address;



    const nextStreetNumber =

      body.street_number !== undefined

        ? body.street_number?.trim() || null

        : currentComplaint.street_number;



    if (addressChanged || streetNumberChanged) {

      if (nextAddress && nextStreetNumber) {

        updateData.latlon = await obtenerLatLon(nextAddress, nextStreetNumber);

      } else {

        updateData.latlon = null;

      }

    }



    const updateKeys = Object.keys(

      updateData,

    ) as (keyof ComplaintUpdateWithArboladoNumber)[];



    if (updateKeys.length === 0) {

      return NextResponse.json(

        { error: "No se enviaron cambios para actualizar" },

        { status: 400 },

      );

    }



    const changes: ComplaintHistoryInsert[] = [];



    for (const key of updateKeys) {

      if (key === "latlon") continue;



      const oldValue = normalizeValue(

        currentComplaint[key as keyof typeof currentComplaint],

      );



      const newValue = normalizeValue(updateData[key]);



      if (oldValue !== newValue) {

        changes.push({

          complaint_id: complaintId,

          field_name: key as string,

          old_value: oldValue,

          new_value: newValue,

          changed_by: authUser.id,

        });

      }

    }



    if (changes.length === 0) {

      const { data: complaint, error } = await supabase

        .from("complaints")

        .select(

          `

          *,

          service:services(id, name),

          cause:causes(id, name),

          loaded_by_user:users!loaded_by(id, full_name)

        `,

        )

        .eq("id", complaintId)

        .single();



      if (error) {

        return NextResponse.json(

          { error: "Error al cargar reclamo" },

          { status: 500 },

        );

      }



      return NextResponse.json({

        data: complaint,

        message: "No hubo cambios para guardar",

      });

    }



    const { data: complaint, error } = await supabase

      .from("complaints")

      .update(updateData)

      .eq("id", complaintId)

      .select(

        `

        *,

        service:services(id, name),

        cause:causes(id, name),

        loaded_by_user:users!loaded_by(id, full_name)

      `,

      )

      .single();



    if (error) {

      console.error("Error updating complaint:", error);

      return NextResponse.json(

        { error: "Error al actualizar reclamo" },

        { status: 500 },

      );

    }



    if (changes.length > 0) {

      const { error: historyError } = await adminClient

        .from("complaint_history")

        .insert(changes);



      if (historyError) {

        console.error("Error saving complaint history:", historyError);

      }

    }



    return NextResponse.json({

      data: complaint,

      message: "Reclamo actualizado exitosamente",

    });

  } catch (error) {

    console.error("Unexpected error in PATCH /api/complaints/[id]:", error);

    return NextResponse.json(

      { error: "Error interno del servidor" },

      { status: 500 },

    );

  }

}



export async function DELETE(

  request: NextRequest,

  context: { params: Promise<{ id: string }> },

) {

  try {

    const supabase = await createClient();

    const adminClient = await createAdminClient();

    const { id } = await context.params;

    const complaintId = parseInt(id);



    if (Number.isNaN(complaintId)) {

      return NextResponse.json(

        { error: "ID de reclamo inválido" },

        { status: 400 },

      );

    }



    const {

      data: { user: authUser },

      error: authError,

    } = await supabase.auth.getUser();



    if (authError || !authUser) {

      return NextResponse.json({ error: "No autenticado" }, { status: 401 });

    }



    const { data: currentUser, error: userError } = await supabase

      .from("users")

      .select("role, email, is_readonly")

      .eq("id", authUser.id)

      .single();



    if (userError || !currentUser) {

      return NextResponse.json(

        { error: "No se pudo validar el usuario" },

        { status: 500 },

      );

    }

    // Bloqueo individual: las cuentas marcadas como solo lectura
    // pueden consultar, pero no modificar ni eliminar reclamos.
    if (
      currentUser.is_readonly === true ||
      authUser.id === "35c4069b-21d0-4795-93b3-08a053a5b0e8"
    ) {
      return NextResponse.json(
        { error: "Tu cuenta tiene permisos de solo lectura" },
        { status: 403 },
      );
    }



    if (

      currentUser.role !== "Admin" &&

      currentUser.role !== "Reclamos" &&

      currentUser.role !== "ReclamosArbolado" &&

      currentUser.role !== "ReclamosZyV"

    ) {

      return NextResponse.json(

        {

          error:

            "No autorizado. Solo usuarios Admin, Reclamos, ReclamosArbolado o ReclamosZyV pueden eliminar reclamos",

        },

        { status: 403 },

      );

    }



    const { data: deletedRows, error: deleteError } = await adminClient

      .from("complaints")

      .delete()

      .eq("id", complaintId)

      .select("id");



    if (deleteError) {

      console.error("Error deleting complaint:", deleteError);

      return NextResponse.json(

        { error: "Error al eliminar reclamo" },

        { status: 500 },

      );

    }



    if (!deletedRows || deletedRows.length === 0) {

      return NextResponse.json(

        { error: "No se encontró el reclamo a eliminar" },

        { status: 404 },

      );

    }



    return NextResponse.json({

      message: "Reclamo eliminado exitosamente",

    });

  } catch (error) {

    console.error("Unexpected error in DELETE /api/complaints/[id]:", error);

    return NextResponse.json(

      { error: "Error interno del servidor" },

      { status: 500 },

    );

  }

}