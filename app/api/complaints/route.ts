import { createClient } from "@/lib/supabase/server";
import { NextRequest, NextResponse } from "next/server";
import type { ComplaintInsert } from "@/types";
import { obtenerLatLon } from "@/lib/geocoding";

const validatePhone = (phone: string): boolean => {
  if (!phone || !phone.trim()) return true;
  return /^\d+$/.test(phone.trim()) && phone.trim().length <= 50;
};

const validateEmail = (email: string): boolean => {
  if (!email || !email.trim()) return true;
  return (
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) &&
    email.trim().length <= 100
  );
};

const validSinceWhenValues = [
  "En el día",
  "1 semana",
  "1 mes",
  "3 meses",
  "6 meses",
  "1 año",
];

const validContactMethods = [
  "Presencial",
  "Telefono",
  "Email",
  "WhatsApp",
  "Nota",
];

const validStatuses = ["En proceso", "Resuelto", "No resuelto"];
const validArboladoLevels = ["Urgente", "Importante", "Orden de llegada"];

const normalizeName = (value?: string | null) =>
  (value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

const getRoleServiceIds = async (
  supabase: Awaited<ReturnType<typeof createClient>>,
) => {
  const { data } = await supabase
    .from("services")
    .select("id, name")
    .or("name.ilike.%Arbolado%,name.ilike.%Zoonosis%,name.ilike.%Vectores%");

  const services = data || [];

  const arboladoServiceIds = services
    .filter((service) => normalizeName(service.name).includes("arbolado"))
    .map((service) => service.id);

  const zyvServiceIds = services
    .filter((service) => {
      const name = normalizeName(service.name);
      return name.includes("zoonosis") || name.includes("vectores");
    })
    .map((service) => service.id);

  return { arboladoServiceIds, zyvServiceIds };
};

const buildRoleOrFilter = (items: Array<string | null>) =>
  items.filter(Boolean).join(",");

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();

    const {
      data: { user: authUser },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !authUser) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const { data: currentUser, error: userError } = await supabase
      .from("users")
      .select("role")
      .eq("id", authUser.id)
      .single();

    if (userError || !currentUser) {
      return NextResponse.json(
        { error: "No se pudo validar el usuario" },
        { status: 500 },
      );
    }

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search");
    const status = searchParams.get("status");
    const service_id = searchParams.get("service_id");
    const zone = searchParams.get("zone");
    const date_from = searchParams.get("date_from");
    const date_to = searchParams.get("date_to");
    const form_variant = searchParams.get("form_variant");

    const { arboladoServiceIds, zyvServiceIds } =
      await getRoleServiceIds(supabase);

    const pageSize = 1000;
    let from = 0;
    let allComplaints: any[] = [];

    while (true) {
      let query = supabase.from("complaints").select(`
        *,
        service:services(id, name),
        cause:causes(id, name),
        loaded_by_user:users!loaded_by(id, full_name)
      `);

      if (currentUser.role === "ReclamosArbolado") {
        query = query.or(
          buildRoleOrFilter([
            "form_variant.eq.arbolado",
            arboladoServiceIds.length
              ? `service_id.in.(${arboladoServiceIds.join(",")})`
              : null,
          ]),
        );
      }

      if (currentUser.role === "ReclamosZyV") {
        query = query.or(
          buildRoleOrFilter([
            "form_variant.eq.zyv",
            zyvServiceIds.length
              ? `service_id.in.(${zyvServiceIds.join(",")})`
              : null,
          ]),
        );
      }

      // =====================================================
      // OPTIMIZACIÓN:
      // Antes se usaba:
      //
      // query.or(
      //   "form_variant.eq.general,form_variant.eq.import_excel,form_variant.is.null"
      // )
      //
      // Actualmente los reclamos generales válidos usan
      // "general" o "import_excel", por lo que usamos IN.
      // Esto permite a PostgreSQL aprovechar mejor el índice.
      // =====================================================
      if (currentUser.role === "Reclamos") {
        query = query.in("form_variant", ["general", "import_excel"]);
      }

      query = query.order("created_at", { ascending: false }).order("id", {
        ascending: false,
      });

      if (search) {
        query = query.ilike("complainant_name", `%${search}%`);
      }

      if (status && status !== "all") {
        query = query.eq("status", status);
      }

      if (service_id && service_id !== "all") {
        query = query.eq("service_id", parseInt(service_id));
      }

      if (zone && zone !== "all") {
        query = query.eq("zone", zone);
      }

      if (date_from) {
        query = query.gte("complaint_date", date_from);
      }

      if (date_to) {
        query = query.lte("complaint_date", date_to);
      }

      if (
        form_variant &&
        form_variant !== "all" &&
        (currentUser.role === "Admin" ||
          currentUser.role === "AdminLectura")
      ) {
        query = query.eq("form_variant", form_variant);
      }

      const { data, error } = await query.range(
        from,
        from + pageSize - 1,
      );

      if (error) {
        console.error("Error fetching complaints:", error);

        return NextResponse.json(
          { error: "Error al cargar reclamos" },
          { status: 500 },
        );
      }

      if (!data || data.length === 0) {
        break;
      }

      allComplaints = [...allComplaints, ...data];

      if (data.length < pageSize) {
        break;
      }

      from += pageSize;
    }

    // Se mantiene esta validación exactamente como estaba.
    // Aunque "null" ya no venga de la consulta para Reclamos,
    // no molesta y evita cambiar más lógica de la necesaria.
    const safeComplaints =
      currentUser.role === "ReclamosArbolado"
        ? allComplaints.filter(
          (c) =>
            c.form_variant === "arbolado" ||
            arboladoServiceIds.includes(c.service_id),
        )
        : currentUser.role === "ReclamosZyV"
          ? allComplaints.filter(
            (c) =>
              c.form_variant === "zyv" ||
              zyvServiceIds.includes(c.service_id),
          )
          : currentUser.role === "Reclamos"
            ? allComplaints.filter(
              (c) =>
                c.form_variant === "general" ||
                c.form_variant === "import_excel" ||
                c.form_variant == null,
            )
            : allComplaints;

    return NextResponse.json({ data: safeComplaints });
  } catch (error) {
    console.error("Unexpected error in GET /api/complaints:", error);

    return NextResponse.json(
      { error: "Error interno del servidor" },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();

    const {
      data: { user: authUser },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !authUser) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const { data: currentUser, error: userError } = await supabase
      .from("users")
      .select("role, is_readonly")
      .eq("id", authUser.id)
      .single();

    if (userError || !currentUser) {
      return NextResponse.json(
        { error: "No se pudo validar el usuario" },
        { status: 500 },
      );
    }

    if (
      currentUser.role === "AdminLectura" ||
      currentUser.is_readonly === true ||
      authUser.id === "35c4069b-21d0-4795-93b3-08a053a5b0e8"
    ) {
      return NextResponse.json(
        { error: "No autorizado. Usuario en modo solo lectura" },
        { status: 403 },
      );
    }

    const body = await request.json();
    const formVariant = body.form_variant || "general";

    if (!["general", "arbolado", "zyv"].includes(formVariant)) {
      return NextResponse.json(
        { error: "Variante de formulario inválida" },
        { status: 400 },
      );
    }

    const { arboladoServiceIds, zyvServiceIds } =
      await getRoleServiceIds(supabase);

    const requestedServiceId = Number(body.service_id);

    if (
      currentUser.role === "ReclamosZyV" &&
      formVariant !== "zyv" &&
      !zyvServiceIds.includes(requestedServiceId)
    ) {
      return NextResponse.json(
        { error: "Solo podés cargar reclamos de Zoonosis y Vectores" },
        { status: 403 },
      );
    }

    if (
      currentUser.role === "ReclamosArbolado" &&
      formVariant !== "arbolado" &&
      !arboladoServiceIds.includes(requestedServiceId)
    ) {
      return NextResponse.json(
        { error: "Solo podés cargar reclamos de Arbolado" },
        { status: 403 },
      );
    }

    if (formVariant === "general") {
      const requiredFields = [
        "complainant_name",
        "address",
        "street_number",
        "service_id",
        "cause_id",
        "zone",
        "since_when",
        "contact_method",
        "details",
      ];

      for (const field of requiredFields) {
        if (!body[field] || !String(body[field]).trim()) {
          return NextResponse.json(
            { error: `El campo ${field} es requerido` },
            { status: 400 },
          );
        }
      }

      if (!validContactMethods.includes(body.contact_method)) {
        return NextResponse.json(
          { error: "Método de contacto inválido" },
          { status: 400 },
        );
      }

      if (!validSinceWhenValues.includes(body.since_when)) {
        return NextResponse.json(
          { error: "Valor de 'Desde cuándo' inválido" },
          { status: 400 },
        );
      }
    }

    if (formVariant === "arbolado") {
      const requiredFields = [
        "complaint_date",
        "department",
        "level",
        "description_type",
        "status",
      ];

      for (const field of requiredFields) {
        if (!body[field] || !String(body[field]).trim()) {
          return NextResponse.json(
            { error: `El campo ${field} es requerido` },
            { status: 400 },
          );
        }
      }

      if (!validArboladoLevels.includes(body.level)) {
        return NextResponse.json(
          { error: "Nivel inválido para Arbolado" },
          { status: 400 },
        );
      }
    }

    if (formVariant === "zyv") {
      const requiredFields = [
        "complaint_date",
        "service_id",
        "cause_id",
        "status",
      ];

      for (const field of requiredFields) {
        if (!body[field] || !String(body[field]).trim()) {
          return NextResponse.json(
            { error: `El campo ${field} es requerido` },
            { status: 400 },
          );
        }
      }
    }

    if (
      body.contact_method &&
      !validContactMethods.includes(body.contact_method)
    ) {
      return NextResponse.json(
        { error: "Método de contacto inválido" },
        { status: 400 },
      );
    }

    if (body.status && !validStatuses.includes(body.status)) {
      return NextResponse.json(
        { error: "Estado inválido" },
        { status: 400 },
      );
    }

    if (body.phone_number && !validatePhone(body.phone_number)) {
      return NextResponse.json(
        {
          error:
            "Formato de teléfono inválido. Solo números, máximo 50 caracteres",
        },
        { status: 400 },
      );
    }

    if (body.email && !validateEmail(body.email)) {
      return NextResponse.json(
        { error: "Formato de email inválido" },
        { status: 400 },
      );
    }

    const latlon =
      body.address && body.street_number
        ? await obtenerLatLon(body.address, body.street_number)
        : null;

    let complaintData: ComplaintInsert = {
      complainant_name: body.complainant_name?.trim() || null,
      address: body.address?.trim() || null,
      street_number: body.street_number?.trim() || null,
      dni: body.dni?.trim() || null,
      phone_number: body.phone_number?.trim() || null,
      email: body.email?.trim() || null,
      status: body.status || "En proceso",
      referred: body.referred || false,
      loaded_by: authUser.id,
      complaint_date:
        body.complaint_date || new Date().toISOString().split("T")[0],
      resolution_date: body.resolution_date || null,
      latlon,
      form_variant: formVariant,
      extra_data: null,
    };

    if (formVariant === "general") {
      complaintData = {
        ...complaintData,
        service_id: parseInt(body.service_id),
        cause_id: parseInt(body.cause_id),
        zone: body.zone.trim(),
        since_when: body.since_when,
        contact_method: body.contact_method,
        details: body.details.trim(),
      };
    }

    if (formVariant === "arbolado") {
      const rawArboladoNumber = String(
        body.arbolado_number || "",
      ).trim();

      if (rawArboladoNumber && !/^\d+$/.test(rawArboladoNumber)) {
        return NextResponse.json(
          { error: "El número de reclamo de Arbolado debe ser numérico" },
          { status: 400 },
        );
      }

      complaintData = {
        ...complaintData,
        arbolado_number: rawArboladoNumber
          ? Number(rawArboladoNumber)
          : null,
        details: body.description_type?.trim() || null,
        contact_method: body.contact_method?.trim() || null,
        extra_data: {
          department: body.department?.trim() || "Arbolado",
          level: body.level?.trim() || null,
          description_type: body.description_type?.trim() || null,
          observations: body.observations?.trim() || null,
          solution: body.solution?.trim() || null,
          resolution_date: body.resolution_date || null,
          agent: body.agent?.trim() || null,
          resolution_responsible:
            body.resolution_responsible?.trim() || null,
        },
      };
    }

    if (formVariant === "zyv") {
      complaintData = {
        ...complaintData,
        service_id: parseInt(body.service_id),
        cause_id: parseInt(body.cause_id),
        zone: body.zone?.trim() || null,
        since_when: body.since_when || null,
        contact_method: body.contact_method || null,
        details: body.details?.trim() || null,
        extra_data: {
          department: "Zoonosis y Vectores",
        },
      };
    }

    const { data: complaint, error } = await supabase
      .from("complaints")
      .insert(complaintData)
      .select(`
        *,
        service:services(id, name),
        cause:causes(id, name),
        loaded_by_user:users!loaded_by(id, full_name)
      `)
      .single();

    if (error) {
      console.error("Error creating complaint:", error);

      return NextResponse.json(
        { error: "Error al crear reclamo" },
        { status: 500 },
      );
    }

    return NextResponse.json(
      {
        data: complaint,
        message: "Reclamo creado exitosamente",
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Unexpected error in POST /api/complaints:", error);

    return NextResponse.json(
      { error: "Error interno del servidor" },
      { status: 500 },
    );
  }
}