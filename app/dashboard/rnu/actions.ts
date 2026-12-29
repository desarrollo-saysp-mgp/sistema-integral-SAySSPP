"use server";



import { revalidatePath } from "next/cache";

import { createClient } from "@/lib/supabase/server";



type DogCountsInput = {
  CHICO: number;
  MEDIANO: number;
  GRANDE: number;
  MASCOTA: number;
  CAZA: number;
};

type CreateGeneralEntryInput = {

  entryDate?: string;

  entryTime?: string;

  visitorCount?: number;

  provinceLocality?: string;

  transportType?: string;

  firstVisit: boolean | null;
  lastVisitPeriod?: string;
  hasDogs?: boolean | null;
  dogSizes?: string[];
  dogTypes?: string[];
  dogCounts?: DogCountsInput;

  entryReasons?: string[];

  facilities?: string[];

  observations?: string;

};



type CreateInstitutionEntryInput = {

  institutionName?: string;

  provinceLocality?: string;

  visitorCount?: number;

  ages?: string;

  responsibleName?: string;

  responsiblePhone?: string;

  entryDate?: string;

  entryTime?: string;

  estimatedExitTime?: string;

  hasVisitRequest: boolean | null;

  facilities?: string[];

  activities?: string[];

  behavior?: string;

  observations?: string;

};



type UpdateRnuEntryInput = {

  id: string;

  entryType: "GENERAL" | "INSTITUCION";



  entryDate?: string;

  entryTime?: string;

  visitorCount?: number;

  provinceLocality?: string;

  observations?: string;



  transportType?: string;

  firstVisit?: boolean | null;
  lastVisitPeriod?: string;
  hasDogs?: boolean | null;
  dogSizes?: string[];
  dogTypes?: string[];
  dogCounts?: DogCountsInput;

  entryReasons?: string[];

  facilities?: string[];



  institutionName?: string;

  ages?: string;

  responsibleName?: string;

  responsiblePhone?: string;

  estimatedExitTime?: string;

  hasVisitRequest?: boolean | null;

  activities?: string[];

  behavior?: string;

};



function normalizeRole(value: unknown) {

  return String(value || "")

    .trim()

    .toLowerCase()

    .normalize("NFD")

    .replace(/[\u0300-\u036f]/g, "")

    .replace(/\s+/g, "");

}



function getCurrentDate() {

  return new Date().toLocaleDateString("en-CA");

}



function getCurrentTime() {

  return new Date().toTimeString().slice(0, 5);

}



function nullableText(value: unknown): string | null {

  const normalizedValue = String(value || "").trim();

  return normalizedValue || null;

}



// Guarda el mismo criterio de obligatoriedad que el formulario general.
// Nunca asigna una provincia inventada a un ingreso incompleto.
function isMissingRnuOrigin(value: string | null): boolean {
  const normalized = (value || "")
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

function normalizeArray(value: unknown): string[] {

  if (!Array.isArray(value)) {

    return [];

  }



  return value

    .map((item) => String(item || "").trim().toUpperCase())

    .filter(Boolean);

}



const VALID_LAST_VISIT_PERIODS = [
  "ULTIMO_MES",
  "ENTRE_1_Y_6_MESES",
  "ENTRE_6_Y_12_MESES",
  "MAS_DE_1_ANIO",
  "NO_RECUERDA",
];

const VALID_DOG_SIZES = ["CHICO", "MEDIANO", "GRANDE"];
const VALID_DOG_TYPES = ["MASCOTA", "CAZA"];

function assertValidRnuSelection(
  lastVisitPeriod: string | null,
  dogSizes: string[],
  dogTypes: string[],
) {
  if (lastVisitPeriod !== null && !VALID_LAST_VISIT_PERIODS.includes(lastVisitPeriod)) {
    throw new Error("La última visita seleccionada no es válida.");
  }
  if (dogSizes.some((size) => !VALID_DOG_SIZES.includes(size))) {
    throw new Error("Uno de los tamaños de perro seleccionados no es válido.");
  }
  if (dogTypes.some((type) => !VALID_DOG_TYPES.includes(type))) {
    throw new Error("Uno de los tipos de perro seleccionados no es válido.");
  }
}

// Las cantidades son opcionales para seguir admitiendo las ediciones antiguas.
// Cuando están presentes, el servidor valida siempre que sean coherentes.
const COUNT_COLUMNS = [
  "dog_small_count", "dog_medium_count", "dog_large_count",
  "dog_pet_count", "dog_hunting_count",
] as const;

type DogCountColumns = Record<(typeof COUNT_COLUMNS)[number], number | null>;

function dogCountColumns(
  hasDogs: boolean | null,
  input: DogCountsInput | undefined,
): DogCountColumns {
  const allNull: DogCountColumns = {
    dog_small_count: null,
    dog_medium_count: null,
    dog_large_count: null,
    dog_pet_count: null,
    dog_hunting_count: null,
  };

  if (hasDogs === null) return allNull;
  if (hasDogs === false) {
    return {
      dog_small_count: 0, dog_medium_count: 0, dog_large_count: 0,
      dog_pet_count: 0, dog_hunting_count: 0,
    };
  }

  // Clientes anteriores podían marcar tamaños sin indicar cantidades.
  // No los convertimos en supuestos "1 perro"; sus cantidades quedan sin dato.
  if (input === undefined) return allNull;
  const values = [input.CHICO, input.MEDIANO, input.GRANDE, input.MASCOTA, input.CAZA];
  if (values.some((count) => !Number.isSafeInteger(count) || count < 0 || count > 999)) {
    throw new Error("Las cantidades de perros deben ser números enteros entre 0 y 999.");
  }
  const totalBySize = input.CHICO + input.MEDIANO + input.GRANDE;
  const totalByType = input.MASCOTA + input.CAZA;
  if (totalBySize === 0 || totalBySize !== totalByType) {
    throw new Error("La cantidad por tamaños debe coincidir con mascotas y perros de caza.");
  }
  return {
    dog_small_count: input.CHICO,
    dog_medium_count: input.MEDIANO,
    dog_large_count: input.GRANDE,
    dog_pet_count: input.MASCOTA,
    dog_hunting_count: input.CAZA,
  };
}

async function getAuthorizedRnuUser() {

  const supabase = await createClient();



  const {

    data: { user },

    error: userError,

  } = await supabase.auth.getUser();



  if (userError || !user) {

    throw new Error("No hay una sesión activa.");

  }



  const { data: profile, error: profileError } = await supabase

    .from("users")

    .select("role")

    .eq("id", user.id)

    .single();



  if (profileError || !profile) {

    console.error(

      "Error al verificar el perfil del usuario RNU:",

      profileError,

    );



    throw new Error("No se pudo verificar el perfil del usuario.");

  }



  const userRole = normalizeRole(profile.role);



  const allowedRoles = ["admin", "rnu"];



  if (!allowedRoles.includes(userRole)) {

    throw new Error("No tenés permiso para modificar registros RNU.");

  }



  return {

    supabase,

    user,

    userRole,

  };

}



/* =========================================================

   CREAR INGRESO GENERAL

\========================================================= */



export async function createGeneralRnuEntry(

  input: CreateGeneralEntryInput,

) {

  const { supabase, user } = await getAuthorizedRnuUser();



  const entryDate = input.entryDate?.trim() || getCurrentDate();

  const entryTime = input.entryTime?.trim() || getCurrentTime();



  const visitorCount =

    Number.isInteger(input.visitorCount) &&

      Number(input.visitorCount) > 0

      ? Number(input.visitorCount)

      : 1;



  const provinceLocality = nullableText(input.provinceLocality);

  if (isMissingRnuOrigin(provinceLocality)) {
    throw new Error("La procedencia es obligatoria. Indicá una localidad, provincia o país.");
  }

  const observations = nullableText(input.observations);



  const transportType =

    nullableText(input.transportType)?.toUpperCase() || null;



  const entryReasons = normalizeArray(input.entryReasons);

  const facilities = normalizeArray(input.facilities);



  const firstVisit =

    typeof input.firstVisit === "boolean"

      ? input.firstVisit

      : null;



  // Son respuestas de botones rápidos, sin consultas extra a la base.
  const lastVisitPeriod = firstVisit === false
    ? nullableText(input.lastVisitPeriod)?.toUpperCase() || null
    : null;
  const hasDogs = typeof input.hasDogs === "boolean" ? input.hasDogs : null;
  const dogSizes = hasDogs === true ? normalizeArray(input.dogSizes) : [];
  const dogTypes = hasDogs === true ? normalizeArray(input.dogTypes) : [];
  const countValues = dogCountColumns(hasDogs, input.dogCounts);
  assertValidRnuSelection(lastVisitPeriod, dogSizes, dogTypes);
  if (hasDogs === true && input.dogCounts !== undefined) {
    const expectedSizes = [
      input.dogCounts.CHICO > 0 ? "CHICO" : "",
      input.dogCounts.MEDIANO > 0 ? "MEDIANO" : "",
      input.dogCounts.GRANDE > 0 ? "GRANDE" : "",
    ].filter(Boolean);
    const expectedTypes = [
      input.dogCounts.MASCOTA > 0 ? "MASCOTA" : "",
      input.dogCounts.CAZA > 0 ? "CAZA" : "",
    ].filter(Boolean);
    if (expectedSizes.some((value) => !dogSizes.includes(value)) || dogSizes.some((value) => !expectedSizes.includes(value)) ||
        expectedTypes.some((value) => !dogTypes.includes(value)) || dogTypes.some((value) => !expectedTypes.includes(value))) {
      throw new Error("Los tamaños y tipos no coinciden con las cantidades de perros.");
    }
  }

  const validTransportTypes = [

    "AUTO",

    "MOTO",

    "BICICLETA",

    "CAMINANDO_CORRIENDO",

  ];



  if (

    transportType !== null &&

    !validTransportTypes.includes(transportType)

  ) {

    throw new Error("El medio de ingreso seleccionado no es válido.");

  }



  const validEntryReasons = [

    "PESCA",

    "RECREACION",

    "PAMPA_WAKE",

    "ACTIVIDAD_PROGRAMADA",

    "FOTOGRAFIA_AVISTAJE",

    "KAYAK",

    "ACAMPE",
    "DEPORTE",

  ];



  const hasInvalidReason = entryReasons.some(

    (reason) => !validEntryReasons.includes(reason),

  );



  if (hasInvalidReason) {

    throw new Error("Uno de los motivos seleccionados no es válido.");

  }



  const validFacilities = [

    "SUM",

    "CENTRO_INTERPRETATIVO",

  ];



  const hasInvalidFacility = facilities.some(

    (facility) => !validFacilities.includes(facility),

  );



  if (hasInvalidFacility) {

    throw new Error(

      "Una de las instalaciones seleccionadas no es válida.",

    );

  }



  const { data: createdEntry, error: insertError } = await supabase

    .from("rnu_entries")

    .insert({

      entry_type: "GENERAL",

      entry_date: entryDate,

      entry_time: entryTime,

      visitor_count: visitorCount,

      province_locality: provinceLocality,

      transport_type: transportType,

      first_visit: firstVisit,
      last_visit_period: lastVisitPeriod,
      has_dogs: hasDogs,
      dog_sizes: dogSizes,
      dog_types: dogTypes,
      ...countValues,

      entry_reasons: entryReasons,

      facilities,

      observations,

      created_by: user.id,

    })

    .select("id")

    .single();



  if (insertError || !createdEntry) {

    console.error(

      "Error al crear el ingreso general RNU:",

      insertError,

    );



    throw new Error(

      `No se pudo guardar el ingreso: ${

        insertError?.message || "No se recibió el registro creado."

      }`,

    );

  }



  revalidatePath("/dashboard/rnu");

  revalidatePath("/dashboard/rnu/registros");

  revalidatePath("/dashboard/rnu/estadisticas");



  return {

    success: true,

    id: createdEntry.id,

  };

}



/* =========================================================

   CREAR INSTITUCIÓN

\========================================================= */



export async function createInstitutionRnuEntry(

  input: CreateInstitutionEntryInput,

) {

  const { supabase, user } = await getAuthorizedRnuUser();



  const entryDate = input.entryDate?.trim() || getCurrentDate();

  const entryTime = input.entryTime?.trim() || getCurrentTime();



  const visitorCount =

    Number.isInteger(input.visitorCount) &&

      Number(input.visitorCount) > 0

      ? Number(input.visitorCount)

      : 1;



  const institutionName = nullableText(input.institutionName);

  const provinceLocality = nullableText(input.provinceLocality);

  const ages = nullableText(input.ages);

  const responsibleName = nullableText(input.responsibleName);

  const responsiblePhone = nullableText(input.responsiblePhone);

  const estimatedExitTime = nullableText(input.estimatedExitTime);

  const observations = nullableText(input.observations);



  const behavior =

    nullableText(input.behavior)?.toUpperCase() || null;



  const facilities = normalizeArray(input.facilities);

  const activities = normalizeArray(input.activities);



  const hasVisitRequest =

    typeof input.hasVisitRequest === "boolean"

      ? input.hasVisitRequest

      : null;



  const validFacilities = [

    "SUM",

    "CENTRO_INTERPRETATIVO",

  ];



  const hasInvalidFacility = facilities.some(

    (facility) => !validFacilities.includes(facility),

  );



  if (hasInvalidFacility) {

    throw new Error(

      "Una de las instalaciones seleccionadas no es válida.",

    );

  }



  const validActivities = [

    "KAYAK",

    "AVISTAJE",

    "CENTRO_ATENCION_VISITANTE",

  ];



  const hasInvalidActivity = activities.some(

    (activity) => !validActivities.includes(activity),

  );



  if (hasInvalidActivity) {

    throw new Error(

      "Una de las actividades seleccionadas no es válida.",

    );

  }



  const validBehaviors = [

    "BUENO",

    "REGULAR",

    "MALO",

  ];



  if (

    behavior !== null &&

    !validBehaviors.includes(behavior)

  ) {

    throw new Error(

      "El comportamiento seleccionado no es válido.",

    );

  }



  const { data: createdEntry, error: insertError } = await supabase

    .from("rnu_entries")

    .insert({

      entry_type: "INSTITUCION",

      entry_date: entryDate,

      entry_time: entryTime,

      visitor_count: visitorCount,

      province_locality: provinceLocality,

      observations,

      institution_name: institutionName,

      ages,

      responsible_name: responsibleName,

      responsible_phone: responsiblePhone,

      estimated_exit_time: estimatedExitTime,

      has_visit_request: hasVisitRequest,

      facilities,

      activities,

      behavior,

      created_by: user.id,

    })

    .select("id")

    .single();



  if (insertError || !createdEntry) {

    console.error(

      "Error al crear ingreso institucional RNU:",

      insertError,

    );



    throw new Error(

      `No se pudo guardar la institución: ${

        insertError?.message || "No se recibió el registro creado."

      }`,

    );

  }



  revalidatePath("/dashboard/rnu");

  revalidatePath("/dashboard/rnu/registros");

  revalidatePath("/dashboard/rnu/estadisticas");



  return {

    success: true,

    id: createdEntry.id,

  };

}



/* =========================================================

   EDITAR REGISTRO

\========================================================= */



export async function updateRnuEntry(

  input: UpdateRnuEntryInput,

) {

  const { supabase } = await getAuthorizedRnuUser();



  const id = input.id?.trim();



  if (!id) {

    throw new Error("No se pudo identificar el registro.");

  }



  if (

    input.entryType !== "GENERAL" &&

    input.entryType !== "INSTITUCION"

  ) {

    throw new Error("El tipo de registro no es válido.");

  }



  const { data: existingEntry, error: existingError } =

    await supabase

      .from("rnu_entries")

      .select("id, entry_type, has_dogs, dog_sizes, dog_types, dog_small_count, dog_medium_count, dog_large_count, dog_pet_count, dog_hunting_count")

      .eq("id", id)

      .maybeSingle();



  if (existingError) {

    console.error(

      "Error al verificar registro RNU:",

      existingError,

    );



    throw new Error(

      "No se pudo verificar el registro.",

    );

  }



  if (!existingEntry) {

    throw new Error(

      "El registro ya no existe o no está disponible.",

    );

  }



  const entryDate =

    input.entryDate?.trim() || getCurrentDate();



  const entryTime =

    input.entryTime?.trim() || getCurrentTime();



  const visitorCount =

    Number.isInteger(input.visitorCount) &&

      Number(input.visitorCount) > 0

      ? Number(input.visitorCount)

      : 1;



  const provinceLocality =

    nullableText(input.provinceLocality);



  const observations =

    nullableText(input.observations);



  const facilities =

    normalizeArray(input.facilities);



  const validFacilities = [

    "SUM",

    "CENTRO_INTERPRETATIVO",

  ];



  if (

    facilities.some(

      (facility) =>

        !validFacilities.includes(facility),

    )

  ) {

    throw new Error(

      "Una de las instalaciones seleccionadas no es válida.",

    );

  }



  if (input.entryType === "GENERAL") {

    const transportType =

      nullableText(input.transportType)?.toUpperCase() ||

      null;



    const firstVisit =

      typeof input.firstVisit === "boolean"

        ? input.firstVisit

        : null;



    const entryReasons =

      normalizeArray(input.entryReasons);



    const validTransportTypes = [

      "AUTO",

      "MOTO",

      "BICICLETA",

      "CAMINANDO_CORRIENDO",

    ];



    if (

      transportType !== null &&

      !validTransportTypes.includes(transportType)

    ) {

      throw new Error(

        "El medio de ingreso seleccionado no es válido.",

      );

    }



    const validEntryReasons = [

      "PESCA",

      "RECREACION",

      "PAMPA_WAKE",

      "ACTIVIDAD_PROGRAMADA",

      "FOTOGRAFIA_AVISTAJE",

      "KAYAK",

      "ACAMPE",
      "DEPORTE",

    ];



    if (

      entryReasons.some(

        (reason) =>

          !validEntryReasons.includes(reason),

      )

    ) {

      throw new Error(

        "Uno de los motivos seleccionados no es válido.",

      );

    }



    // No sobrescribir los campos nuevos si la pantalla de edición antigua
    // todavía no los envía. Así evitamos perder los datos capturados.
    const extraGeneralFields: {
      last_visit_period?: string | null;
      has_dogs?: boolean | null;
      dog_sizes?: string[];
      dog_types?: string[];
      dog_small_count?: number | null;
      dog_medium_count?: number | null;
      dog_large_count?: number | null;
      dog_pet_count?: number | null;
      dog_hunting_count?: number | null;
    } = {};

    if (firstVisit === true) {
      extraGeneralFields.last_visit_period = null;
    } else if (input.lastVisitPeriod !== undefined) {
      extraGeneralFields.last_visit_period = firstVisit === false
        ? nullableText(input.lastVisitPeriod)?.toUpperCase() || null
        : null;
    }

    if (input.hasDogs !== undefined) {
      const hasDogs = typeof input.hasDogs === "boolean" ? input.hasDogs : null;
      extraGeneralFields.has_dogs = hasDogs;
      if (hasDogs !== true) {
        extraGeneralFields.dog_sizes = [];
        extraGeneralFields.dog_types = [];
        Object.assign(extraGeneralFields, dogCountColumns(hasDogs, undefined));
      }
    }

    if (input.hasDogs === true) {
      if (input.dogSizes !== undefined) {
        extraGeneralFields.dog_sizes = normalizeArray(input.dogSizes);
      }
      if (input.dogTypes !== undefined) {
        extraGeneralFields.dog_types = normalizeArray(input.dogTypes);
      }
    }

    if (input.hasDogs === true) {
      if (input.dogCounts !== undefined) {
        const numeric = dogCountColumns(true, input.dogCounts);
        Object.assign(extraGeneralFields, numeric);
        extraGeneralFields.dog_sizes = [
          input.dogCounts.CHICO > 0 ? "CHICO" : "",
          input.dogCounts.MEDIANO > 0 ? "MEDIANO" : "",
          input.dogCounts.GRANDE > 0 ? "GRANDE" : "",
        ].filter(Boolean);
        extraGeneralFields.dog_types = [
          input.dogCounts.MASCOTA > 0 ? "MASCOTA" : "",
          input.dogCounts.CAZA > 0 ? "CAZA" : "",
        ].filter(Boolean);
      } else {
        // El formulario de edición antiguo solo permite tamaños/tipos, no cantidades.
        // Preservar el conteo existente si esos valores permanecen idénticos.
        // Si los cambian, borrar el conteo detallado para no mostrar cifras engañosas.
        const sameValues = (oldList: string[] | null, newList: string[] | undefined) =>
          newList === undefined ||
          (oldList || []).slice().sort().join("|") === newList.slice().sort().join("|");
        const sizesEqual = sameValues(existingEntry.dog_sizes, extraGeneralFields.dog_sizes);
        const typesEqual = sameValues(existingEntry.dog_types, extraGeneralFields.dog_types);
        if (existingEntry.has_dogs !== true || !sizesEqual || !typesEqual) {
          Object.assign(extraGeneralFields, dogCountColumns(null, undefined));
        }
      }
    }

    assertValidRnuSelection(
      extraGeneralFields.last_visit_period ?? null,
      extraGeneralFields.dog_sizes ?? [],
      extraGeneralFields.dog_types ?? [],
    );

    const { error: updateError } = await supabase

      .from("rnu_entries")

      .update({

        entry_type: "GENERAL",
        ...extraGeneralFields,



        entry_date: entryDate,

        entry_time: entryTime,

        visitor_count: visitorCount,

        province_locality: provinceLocality,

        observations,



        transport_type: transportType,

        first_visit: firstVisit,

        entry_reasons: entryReasons,

        facilities,



        institution_name: null,

        ages: null,

        responsible_name: null,

        responsible_phone: null,

        estimated_exit_time: null,

        has_visit_request: null,

        activities: [],

        behavior: null,

      })

      .eq("id", id);



    if (updateError) {

      console.error(

        "Error al actualizar ingreso general RNU:",

        updateError,

      );



      throw new Error(

        `No se pudo actualizar el registro: ${updateError.message}`,

      );

    }

  }



  if (input.entryType === "INSTITUCION") {

    const institutionName =

      nullableText(input.institutionName);



    const ages =

      nullableText(input.ages);



    const responsibleName =

      nullableText(input.responsibleName);



    const responsiblePhone =

      nullableText(input.responsiblePhone);



    const estimatedExitTime =

      nullableText(input.estimatedExitTime);



    const hasVisitRequest =

      typeof input.hasVisitRequest === "boolean"

        ? input.hasVisitRequest

        : null;



    const activities =

      normalizeArray(input.activities);



    const behavior =

      nullableText(input.behavior)?.toUpperCase() ||

      null;



    const validActivities = [

      "KAYAK",

      "AVISTAJE",

      "CENTRO_ATENCION_VISITANTE",

    ];



    if (

      activities.some(

        (activity) =>

          !validActivities.includes(activity),

      )

    ) {

      throw new Error(

        "Una de las actividades seleccionadas no es válida.",

      );

    }



    const validBehaviors = [

      "BUENO",

      "REGULAR",

      "MALO",

    ];



    if (

      behavior !== null &&

      !validBehaviors.includes(behavior)

    ) {

      throw new Error(

        "El comportamiento seleccionado no es válido.",

      );

    }



    const { error: updateError } = await supabase

      .from("rnu_entries")

      .update({

        entry_type: "INSTITUCION",



        entry_date: entryDate,

        entry_time: entryTime,

        visitor_count: visitorCount,

        province_locality: provinceLocality,

        observations,



        institution_name: institutionName,

        ages,

        responsible_name: responsibleName,

        responsible_phone: responsiblePhone,

        estimated_exit_time: estimatedExitTime,

        has_visit_request: hasVisitRequest,

        facilities,

        activities,

        behavior,



        transport_type: null,

        first_visit: null,
        last_visit_period: null,
        has_dogs: null,
        dog_sizes: [],
        dog_types: [],
        ...dogCountColumns(null, undefined),

        entry_reasons: [],

      })

      .eq("id", id);



    if (updateError) {

      console.error(

        "Error al actualizar institución RNU:",

        updateError,

      );



      throw new Error(

        `No se pudo actualizar el registro: ${updateError.message}`,

      );

    }

  }



  revalidatePath("/dashboard/rnu");

  revalidatePath("/dashboard/rnu/registros");

  revalidatePath("/dashboard/rnu/estadisticas");

  revalidatePath(`/dashboard/rnu/registros/${id}`);

  revalidatePath(

    `/dashboard/rnu/registros/${id}/editar`,

  );



  return {

    success: true,

    id,

  };

}



/* =========================================================

   ELIMINAR REGISTRO

\========================================================= */



export async function deleteRnuEntry(

  id: string,

) {

  const { supabase } = await getAuthorizedRnuUser();



  const entryId = id?.trim();



  if (!entryId) {

    throw new Error(

      "No se pudo identificar el registro.",

    );

  }



  const {

    data: existingEntry,

    error: findError,

  } = await supabase

    .from("rnu_entries")

    .select("id")

    .eq("id", entryId)

    .maybeSingle();



  if (findError) {

    console.error(

      "Error al buscar el registro RNU:",

      findError,

    );



    throw new Error(

      "No se pudo verificar el registro que querés eliminar.",

    );

  }



  if (!existingEntry) {

    throw new Error(

      "El registro ya no existe o no está disponible.",

    );

  }



  const { error: deleteError } = await supabase

    .from("rnu_entries")

    .delete()

    .eq("id", entryId);



  if (deleteError) {

    console.error(

      "Error al eliminar registro RNU:",

      deleteError,

    );



    throw new Error(

      `No se pudo eliminar el registro: ${deleteError.message}`,

    );

  }



  revalidatePath("/dashboard/rnu");

  revalidatePath("/dashboard/rnu/registros");

  revalidatePath("/dashboard/rnu/estadisticas");

}