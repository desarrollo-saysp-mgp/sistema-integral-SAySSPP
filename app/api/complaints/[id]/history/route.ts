import { createClient, createAdminClient } from "@/lib/supabase/server";
import { NextRequest, NextResponse } from "next/server";

const ARBOLADO_HISTORY_EMAIL = "arqbelliardolucas@gmail.com";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const supabase = await createClient();
    const { id } = await context.params;
    const complaintId = Number(id);

    if (!Number.isSafeInteger(complaintId) || complaintId <= 0) {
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
      .select("role, email")
      .eq("id", authUser.id)
      .single();

    if (userError || !currentUser) {
      return NextResponse.json(
        { error: "No se pudo validar el usuario" },
        { status: 500 },
      );
    }

    const isAdmin =
      currentUser.role === "Admin" || currentUser.role === "AdminLectura";

    const userEmail = String(currentUser.email || "")
      .trim()
      .toLowerCase();

    const isAuthorizedArboladoUser =
      currentUser.role === "ReclamosArbolado" &&
      userEmail === ARBOLADO_HISTORY_EMAIL;

    if (!isAdmin && !isAuthorizedArboladoUser) {
      return NextResponse.json(
        { error: "No autorizado" },
        { status: 403 },
      );
    }

    // Los administradores conservan el acceso y la consulta originales.
    if (isAdmin) {
      const { data, error } = await supabase
        .from("complaint_history")
        .select(
          `
          *,
          user:users!changed_by(full_name)
        `,
        )
        .eq("complaint_id", complaintId)
        .order("changed_at", { ascending: false });

      if (error) {
        console.error("Error fetching complaint history:", error);
        return NextResponse.json(
          { error: "Error cargando historial" },
          { status: 500 },
        );
      }

      return NextResponse.json({ data: data ?? [] });
    }

    // Acceso exclusivo de Lucas: validar en el servidor el área del reclamo
    // ANTES de consultar el historial. La clave de servicio de Arbolado es 10.
    const adminClient = await createAdminClient();

    const { data: complaint, error: complaintError } = await adminClient
      .from("complaints")
      .select("id, form_variant, service_id")
      .eq("id", complaintId)
      .maybeSingle();

    if (complaintError) {
      console.error("Error validating Arbolado complaint:", complaintError);
      return NextResponse.json(
        { error: "Error al validar el reclamo" },
        { status: 500 },
      );
    }

    if (!complaint) {
      return NextResponse.json(
        { error: "Reclamo no encontrado" },
        { status: 404 },
      );
    }

    const belongsToArbolado =
      complaint.form_variant === "arbolado" || complaint.service_id === 10;

    if (!belongsToArbolado) {
      return NextResponse.json(
        { error: "No tenés permisos para consultar este historial" },
        { status: 403 },
      );
    }

    // Solo después de validar identidad, rol y área se consulta el historial.
    // Se usa el cliente administrativo para la lectura por si las políticas RLS
    // de complaint_history siguen limitadas a Admin/AdminLectura.
    const { data, error } = await adminClient
      .from("complaint_history")
      .select(
        `
        *,
        user:users!changed_by(full_name)
      `,
      )
      .eq("complaint_id", complaintId)
      .order("changed_at", { ascending: false });

    if (error) {
      console.error("Error fetching Arbolado complaint history:", error);
      return NextResponse.json(
        { error: "Error cargando historial" },
        { status: 500 },
      );
    }

    return NextResponse.json({ data: data ?? [] });
  } catch (error) {
    console.error(
      "Unexpected error in GET /api/complaints/[id]/history:",
      error,
    );
    return NextResponse.json(
      { error: "Error interno del servidor" },
      { status: 500 },
    );
  }
}
