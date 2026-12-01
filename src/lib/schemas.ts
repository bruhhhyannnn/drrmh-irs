import { z } from 'zod';
import { PILLAR_CODES } from './assessment-template';
import {
  CRITICAL_ELEMENT_CODES,
  STRUCTURAL_DEFECT_CODES,
  STRUCTURAL_ELEMENT_CODES,
} from './structural-integrity';

type WithoutDefault<T> = T extends z.ZodDefault<infer Inner> ? Inner : T;

/**
 * An edit's allowlist: every field optional, and no default filled in. Zod 4 applies a
 * `.default()` even inside `.optional()`, so `.partial()` would turn an edit that leaves
 * `is_active` out (a rename) into `is_active: true` and quietly turn a hidden row back on.
 * The object's own setting (strict or not) is kept.
 */
export function partialEdit<Shape extends z.ZodRawShape, Config extends z.core.$ZodObjectConfig>(
  schema: z.ZodObject<Shape, Config>
) {
  const shape = Object.fromEntries(
    Object.entries(schema.shape).map(([key, field]) => [
      key,
      z.optional(field instanceof z.ZodDefault ? field.unwrap() : field),
    ])
  ) as { [K in keyof Shape]: z.ZodOptional<WithoutDefault<Shape[K]>> };
  return schema.extend(shape);
}

/* ─── Auth ─── */
export const signInSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number')
  .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character');

export const forgotPasswordSchema = z.object({
  email: z.string().email('Invalid email address'),
});

export const updatePasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords don't match",
    path: ['confirmPassword'],
  });

/* ─── User ─── */
const userBaseSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: passwordSchema,
  confirmPassword: z.string().min(1, 'Please confirm your password'),
  first_name: z.string().min(1, 'First name is required'),
  middle_name: z.string().optional(),
  last_name: z.string().min(1, 'Last name is required'),
  suffix: z.string().optional(),
  username: z.string().min(3, 'Username must be at least 3 characters'),
  cluster_id: z.string().guid().optional().nullable(),
  unit_id: z.string().guid().optional().nullable(),
  position_id: z.string().guid().optional().nullable(),
  // "Other (please specify)": names the server adds to Settings when they're new.
  custom_unit_name: z.string().trim().max(120, 'Keep it under 120 characters').optional(),
  custom_position_name: z.string().trim().max(120, 'Keep it under 120 characters').optional(),
  user_type_id: z.string().guid('User type is required'),
  is_active: z.boolean().default(true),
  /** Checked by needsCampus: an off-campus account has none. */
  campus_id: z.string(),
  /** DRRM-026: an account for someone outside UP, made by a Super Admin. */
  is_off_campus: z.boolean().default(false),
  address: z.string().trim().max(200, 'Keep it under 200 characters').optional(),
  organization: z.string().trim().max(200, 'Keep it under 200 characters').optional(),
  organization_address: z.string().trim().max(200, 'Keep it under 200 characters').optional(),
  position_title: z.string().trim().max(200, 'Keep it under 200 characters').optional(),
});

/** Every account but an off-campus one belongs to a campus. */
const needsCampus = (data: { is_off_campus: boolean; campus_id: string }, ctx: z.RefinementCtx) => {
  if (!data.is_off_campus && !z.string().guid().safeParse(data.campus_id).success) {
    ctx.addIssue({
      code: 'custom',
      path: ['campus_id'],
      message: 'Campus is required',
    });
  }
};

export const userCreateSchema = userBaseSchema.superRefine((data, ctx) => {
  needsCampus(data, ctx);
  if (data.password !== data.confirmPassword) {
    ctx.addIssue({
      code: 'custom',
      path: ['confirmPassword'],
      message: "Passwords don't match",
    });
  }
});

export const userEditSchema = userBaseSchema
  .omit({ password: true, confirmPassword: true })
  .superRefine(needsCampus);

/** What an off-campus account fills in on first sign-in (DRRM-026). */
const required = (label: string) =>
  z.string().trim().min(1, `Enter your ${label}.`).max(200, 'Keep it under 200 characters');

export const offCampusProfileSchema = z.object({
  first_name: required('first name'),
  middle_name: z.string().trim().max(200).optional(),
  last_name: required('last name'),
  suffix: z.string().trim().max(50).optional(),
  // A picked address is saved as one line: street, barangay, city, province and region (DRRM-026).
  address: z.string().trim().min(1, 'Enter your address.').max(400, 'Keep it under 400 characters'),
  organization: required('organization'),
  organization_address: z
    .string()
    .trim()
    .min(1, "Enter your organization's address.")
    .max(400, 'Keep it under 400 characters'),
  position_title: required('position'),
  consent: z.literal(true, { error: 'Agree to the data privacy notice to continue.' }),
});

/* ─── What the user actions accept on the server (#101) ─── */
// Form types are erased at runtime, so the server parses each payload with a `.strict()`
// allowlist: an unknown key (`user_type_id` in profile setup, `auth_id`, a relation such as
// `reports`) is refused, and only these columns can reach Prisma.

const idOrNone = z.string().guid().nullish();
const optionalText = (max: number) => z.string().trim().max(max).nullish();
/** "Other (please specify)": a cluster, unit or position name the server adds when it's new. */
const typedName = z.string().trim().max(120, 'Keep it under 120 characters').nullish();

/** Profile setup's save (`completeUserProfile`): campus, cluster, unit and position only. */
export const completeProfileSchema = z
  .object({
    campus_id: z.string().guid('Choose your campus.'),
    cluster_id: idOrNone,
    custom_cluster_name: typedName,
    unit_id: idOrNone,
    custom_unit_name: typedName,
    position_id: idOrNone,
    custom_position_name: typedName,
  })
  .strict();

/**
 * The sign-in email. Set when the account is made (`createUser`), never changed from Edit user:
 * the email is the account's sign-in identity, and `updateUser` refuses it (#101).
 */
const emailField = z.string().trim().email('Invalid email address').max(254);

const userWriteFields = {
  first_name: z.string().trim().min(1, 'First name is required').max(100),
  middle_name: optionalText(100),
  last_name: z.string().trim().min(1, 'Last name is required').max(100),
  suffix: optionalText(50),
  username: z.string().trim().min(3, 'Username must be at least 3 characters').max(100),
  /** null for an off-campus account. */
  campus_id: idOrNone,
  cluster_id: idOrNone,
  unit_id: idOrNone,
  position_id: idOrNone,
  custom_unit_name: typedName,
  custom_position_name: typedName,
  user_type_id: z.string().guid('User type is required'),
  is_active: z.boolean().optional(),
  is_off_campus: z.boolean().optional(),
  address: optionalText(400),
  organization: optionalText(200),
  organization_address: optionalText(400),
  position_title: optionalText(200),
};

/** Users page → Add user (`createUser`). */
export const userCreateInputSchema = z
  .object({ ...userWriteFields, email: emailField, password: passwordSchema })
  .strict();

/** Users page → Edit user (`updateUser`): the same fields without the email or the password. */
export const userUpdateInputSchema = partialEdit(z.object(userWriteFields)).strict();

/* ─── Main Tables ─── */
/** Add / Edit event. Add can tick several campuses: one event is created per campus. */
export const eventSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter an event name.'),
    description: z.string().optional(),
    quarter: z.string().optional(),
    campus_ids: z.array(z.string().guid()).min(1, 'Pick at least one campus.'),
    started_at: z.string().optional().nullable(),
    ended_at: z.string().optional().nullable(),
    status_id: z.string().guid('Pick a status.'),
  })
  .refine(
    (data) => {
      if (!data.started_at || !data.ended_at) return true;
      return new Date(data.ended_at) > new Date(data.started_at);
    },
    {
      message: 'The end must be after the start.',
      path: ['ended_at'],
    }
  );

const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * The text without the control characters no form can type (#111). Word refuses a .docx that
 * holds one, so a single name with one used to break the NSED export of the whole event. Tab,
 * line feed and carriage return stay.
 */
export const withoutControlChars = (value: string) => value.replace(CONTROL_CHARACTERS, '');

/** Free text people type, trimmed, capped and without control characters. */
const typedText = (max: number) => z.string().trim().max(max).transform(withoutControlChars);

/** The most people one field report lists, and headcount fields it carries (#101). */
export const REPORT_LIST_MAX = 100;

/**
 * What Add / Edit event sends to the server (#102). Who made or completed it, and when it ended
 * on completion, are set on the server from the verified caller, never taken from the request.
 */
export const eventWriteSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter an event name.').max(200),
    description: z.string().max(2000).nullish(),
    quarter: z.string().max(50).nullish(),
    started_at: z.coerce.date().nullish(),
    ended_at: z.coerce.date().nullish(),
    status_id: z.string().guid('Pick a status.'),
  })
  .strict();
export type EventWriteInput = z.input<typeof eventWriteSchema>;

export const missingPersonSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(200).transform(withoutControlChars),
  // Null when unknown, so it shows as unknown rather than "0 yrs".
  age: z.coerce.number().min(0).max(150).nullable(),
  sex: z.enum(['male', 'female', 'unknown']),
});

export const casualtySchema = z.object({
  condition_id: z.string().guid('Condition is required'),
  name: z.string().trim().min(1, 'Name is required').max(200).transform(withoutControlChars),
  age: z.coerce.number().min(0).max(150).nullable(),
  sex: z.enum(['male', 'female', 'unknown']),
  diagnosis: typedText(2000).optional().nullable(),
});

const populationCountEntrySchema = z.object({
  category_id: z.string().guid(),
  code: z.string().max(100),
  count: z.coerce.number().int().min(0).max(1_000_000).default(0),
});

export const reportSchema = z.object({
  event_id: z.string().guid('Event is required'),
  cluster_id: z.string().guid('Cluster is required'),
  unit_id: z.preprocess((v) => (v === '' ? null : v), z.string().guid().optional().nullable()),
  /** "Other (please specify)": a unit not listed yet, added to the cluster when the report saves. */
  unit_name: typedText(120).optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  location_name: typedText(1000).optional().nullable(),
  population_counts: z.array(populationCountEntrySchema).max(REPORT_LIST_MAX).default([]),
  damage_condition_id: z.preprocess(
    (v) => (v === '' ? null : v),
    z.string().guid().optional().nullable()
  ),
  report_missing_persons: z.array(missingPersonSchema).max(REPORT_LIST_MAX).default([]),
  report_casualties: z.array(casualtySchema).max(REPORT_LIST_MAX).default([]),
});

/**
 * What `createReport` accepts (#101): the report, plus the offline queue's `id`, `user_id` (whose
 * report it is on a shared phone) and `sent_at`. Unknown keys are dropped, not refused, so a
 * report queued by an older version of the app still sends; nested people keep only their own
 * fields, so nothing can point a row at another report.
 */
export const reportCreateSchema = reportSchema.extend({
  id: z.string().guid().optional(),
  user_id: z.string().guid().optional().nullable(),
  // Zod 4 numbers are finite: Infinity and NaN are refused.
  sent_at: z.number().optional(),
});

/** Saved photo paths a place keeps; unset keeps them all. Checked against the database. */
const keepPhotoPaths = z.array(z.string()).max(20).optional();

/**
 * What `saveReportEdits` accepts: the report without its event, plus what the edit keeps. Its
 * lists stop at `REPORT_LIST_MAX` like the create's, so an oversized edit is refused at the cap
 * instead of zod checking every entry.
 */
export const reportEditSchema = reportSchema.omit({ event_id: true }).extend({
  // A casualty already on the report sends its id, so it keeps its row and photos.
  report_casualties: z
    .array(
      casualtySchema.extend({
        id: z.string().guid().optional(),
        photo_paths: keepPhotoPaths,
      })
    )
    .max(REPORT_LIST_MAX)
    .default([]),
  // The casualties the form loaded and took off. Only these go, so one added since the form
  // opened stays.
  removed_casualty_ids: z.array(z.string().guid()).max(REPORT_LIST_MAX).default([]),
  damage_photo_paths: keepPhotoPaths,
});
export type ReportEditData = z.input<typeof reportEditSchema>;

/* ─── Bystander report ─── */

const PH_CONTACT_NUMBER = /^\+63[2-9]\d{8,9}$/;
const PH_CONTACT_NUMBER_MESSAGE = 'Enter a Philippine number, e.g. 917 123 4567';

/**
 * Normalises what a reporter types after the fixed +63 ("917 123 4567", "0917-123-4567",
 * "+63 917 123 4567") to "+639171234567". Returns null when it isn't a Philippine mobile or
 * landline number. Mirrors the CHECK constraint on bystander_reports.contact_number.
 */
export function toPhContactNumber(value: string): string | null {
  let digits = value.replace(/\D/g, '');
  if (digits.length >= 11 && digits.startsWith('63')) digits = digits.slice(2);
  else if (digits.startsWith('0')) digits = digits.slice(1);
  const normalised = `+63${digits}`;
  return PH_CONTACT_NUMBER.test(normalised) ? normalised : null;
}

const emptyToNull = (value: unknown) => (value === '' ? null : value);

/** A missing coordinate's message; anything else keeps zod's own. */
const locationMissing = (issue: { input?: unknown }) =>
  issue.input === undefined ? 'Please capture your location' : undefined;

// Bystanders often can't know a name or an exact age, so both are optional here — unlike the
// ERT schemas above. A blank name is shown as "Unknown person".
export const bystanderMissingPersonSchema = z.object({
  name: typedText(120).default(''),
  age: z.preprocess(
    (value) => (value === '' || value === undefined ? null : value),
    z.coerce.number().int().min(0).max(130).nullable()
  ),
  sex: z.enum(['male', 'female', 'unknown']).default('unknown'),
});

export const bystanderCasualtySchema = bystanderMissingPersonSchema.extend({
  condition_id: z.string().guid('Pick a condition'),
  diagnosis: typedText(500).optional().nullable(),
});

/** What `createBystanderReport` accepts — also the payload stored in the offline queue. */
export const bystanderReportSchema = z.object({
  incident_type_id: z.string().guid('Please select an incident type'),
  cluster_id: z.string().guid('Please select a cluster'),
  unit_id: z.preprocess(emptyToNull, z.string().guid().nullable().optional()),
  latitude: z.number({ error: locationMissing }).min(-90).max(90),
  longitude: z.number({ error: locationMissing }).min(-180).max(180),
  description: typedText(2000).optional(),
  location_description: typedText(500).optional(),
  damage_condition_id: z.preprocess(emptyToNull, z.string().guid().nullable().optional()),
  contact_number: z.preprocess(
    (value) =>
      typeof value === 'string' && value.trim() ? (toPhContactNumber(value) ?? value) : null,
    z.string().regex(PH_CONTACT_NUMBER, PH_CONTACT_NUMBER_MESSAGE).nullable().optional()
  ),
  population_counts: z
    .array(
      z.object({ category_id: z.string().guid(), count: z.number().int().min(0).max(100_000) })
    )
    .max(50)
    .default([]),
  report_missing_persons: z.array(bystanderMissingPersonSchema).max(50).default([]),
  report_casualties: z.array(bystanderCasualtySchema).max(50).default([]),
});

/**
 * The bystander form's own fields. Missing persons, casualties, headcount and photos are kept
 * in component state. Step 1's required fields carry the messages shown under each field.
 */
export const bystanderFormSchema = z.object({
  incident_type_id: z.string().min(1, 'Choose the type of incident'),
  campus_id: z.string().min(1, 'Choose a campus'),
  latitude: z
    .number()
    .nullable()
    .refine((value) => value !== null, 'Pin the location on the map, or use your location'),
  longitude: z.number().nullable(),
  cluster_id: z.string().min(1, 'Choose a cluster'),
  unit_id: z.string(),
  damage_condition_id: z.string(),
  location_description: z.string().max(500, 'Keep it under 500 characters'),
  description: z.string().max(2000, 'Keep it under 2,000 characters'),
  contact_number: z
    .string()
    .refine(
      (value) => !value.trim() || toPhContactNumber(value) !== null,
      PH_CONTACT_NUMBER_MESSAGE
    ),
});

/* ─── Lookup tables ─── */
export const clusterSchema = z.object({
  name: z.string().trim().min(1, 'Enter a cluster name.'),
  is_active: z.boolean().default(true),
  campus_id: z.string().guid('Pick a campus.'),
});

export const unitSchema = z.object({
  name: z.string().trim().min(1, 'Enter a unit name.'),
  cluster_id: z.string().guid('Pick a cluster.'),
  is_active: z.boolean().default(true),
});

/** A building assessments are made of (DRRM-015); settings fix its name, unit and floors. */
export const buildingSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter a building name.')
    .max(120, 'Keep it under 120 characters.'),
  unit_id: z.string().guid('Pick a unit.'),
  floor_count: z.coerce
    .number({ error: 'Enter the number of floors.' })
    .int('Enter a whole number of floors.')
    .min(1, 'A building has at least 1 floor.')
    .max(200, 'Enter 200 floors or fewer.'),
  is_active: z.boolean().default(true),
});

export const positionSchema = z.object({
  name: z.string().trim().min(1, 'Enter a position name.'),
  is_active: z.boolean().default(true),
});

export const campusSchema = z.object({
  name: z.string().trim().min(1, 'Enter a campus name.'),
  is_active: z.boolean().default(true),
});

export const casualtyConditionSchema = z.object({
  name: z.string().trim().min(1, 'Enter a condition name.'),
  is_active: z.boolean().default(true),
});

export const damageConditionSchema = z.object({
  name: z.string().trim().min(1, 'Enter a condition name.'),
  is_active: z.boolean().default(true),
});

/**
 * What each Settings table's Add / Edit may send (#103): strict allowlists, so a relation key
 * such as `users` or `reports` is refused and no nested write reaches Prisma.
 */
export const settingsWriteSchemas = {
  clusters: clusterSchema.strict(),
  units: unitSchema.strict(),
  buildings: buildingSchema.strict(),
  positions: positionSchema.strict(),
  casualty_conditions: casualtyConditionSchema.strict(),
  damage_conditions: damageConditionSchema.strict(),
  campus: campusSchema.strict(),
} as const;

/** Each Settings table's Edit: the same allowlists, every field optional, no defaults. */
export const settingsEditSchemas = {
  clusters: partialEdit(settingsWriteSchemas.clusters),
  units: partialEdit(settingsWriteSchemas.units),
  buildings: partialEdit(settingsWriteSchemas.buildings),
  positions: partialEdit(settingsWriteSchemas.positions),
  casualty_conditions: partialEdit(settingsWriteSchemas.casualty_conditions),
  damage_conditions: partialEdit(settingsWriteSchemas.damage_conditions),
  campus: partialEdit(settingsWriteSchemas.campus),
} as const;

export const populationCategorySchema = z.object({
  code: z
    .string()
    .min(1, 'Code is required')
    .regex(/^[a-z0-9_]+$/, 'Code must be lowercase letters, numbers, and underscores only'),
  name: z.string().trim().min(1, 'Enter a field name.'),
  description: z.string().optional(),
  is_active: z.boolean().default(true),
});

/** A new headcount field (#102). Strict, so no relation key rides along; names lose control chars (#111). */
export const populationCategoryCreateSchema = populationCategorySchema
  .strict()
  .transform((d) => ({ ...d, name: withoutControlChars(d.name) }));

/** The code is fixed once made: reports and the legacy headcount columns use it. */
export const populationCategoryUpdateSchema = partialEdit(
  populationCategorySchema.omit({ code: true })
)
  .strict()
  .transform((d) => (d.name === undefined ? d : { ...d, name: withoutControlChars(d.name) }));

/** A campus's link to a field: its required, active and order columns only. */
export const campusPopulationLinkUpdateSchema = partialEdit(
  z.object({
    is_required: z.boolean(),
    is_active: z.boolean(),
    sort_order: z.number().int().min(0).max(1000),
  })
).strict();

/* ─── Building assessment ─── */
const uuid = z.string().guid();

const assessmentAnswer = z.enum(['yes', 'no', 'na']);
/** A grade on the structural tool's four-step scales (how bad, how widespread). */
const structuralLevel = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);

// One submitted assessment, as the form sends it and the offline queue replays it. The server
// re-checks it against the template (prepareAssessmentWrite) and takes the evaluator from the
// caller's token, not from `evaluator_id`.
export const assessmentPayloadSchema = z.object({
  client_ref: uuid,
  evaluator_id: uuid,
  template_version_id: uuid,
  building: z.union([
    z.object({ id: uuid }),
    z.object({ new: z.object({ unit_id: uuid, name: z.string().trim().min(1).max(120) }) }),
    z.object({
      new_off_campus: z.object({
        barangay_code: z.string().regex(/^\d{10}$/),
        name: z.string().trim().min(1).max(120),
        latitude: z.number().min(-90).max(90).nullable(),
        longitude: z.number().min(-180).max(180).nullable(),
        location_name: z.string().max(500).nullable(),
      }),
    }),
  ]),
  event_id: uuid.nullable(),
  incident_commander: z.string().trim().max(200),
  floor_count: z.number().int().min(1).max(200),
  area_type_ids: z.array(uuid).max(50),
  started_at: z.string().datetime(),
  ended_at: z.string().datetime(),
  answers: z
    .array(
      z.object({
        item_id: uuid,
        answer: z.enum(['yes', 'no', 'na']).nullable(),
        remarks: z.string().max(2000).nullable(),
      })
    )
    .max(1000),
  comments: z
    .array(z.object({ section_id: uuid, comment: z.string().trim().min(1).max(2000) }))
    .max(100),
  // Missing from assessments queued before DRRM-044, which are still accepted without it.
  structural: z
    .object({
      findings: z
        .array(
          z.object({
            element: z.enum(STRUCTURAL_ELEMENT_CODES),
            defect: z.string().refine((code) => STRUCTURAL_DEFECT_CODES.includes(code)),
            answer: assessmentAnswer,
            severity: structuralLevel.nullable(),
            extent: structuralLevel.nullable(),
            remarks: z.string().max(2000).nullable(),
          })
        )
        .max(STRUCTURAL_ELEMENT_CODES.length * STRUCTURAL_DEFECT_CODES.length),
      critical: z
        .array(z.object({ element: z.enum(CRITICAL_ELEMENT_CODES), answer: assessmentAnswer }))
        .max(CRITICAL_ELEMENT_CODES.length),
    })
    .optional(),
});

// The Details step: where the building is and who is in charge.
export const assessmentDetailsSchema = z
  .object({
    /** Nothing is pre-selected: a default nobody noticed would file a building wrongly. */
    location_kind: z.enum(['campus', 'off_campus']).nullable(),
    cluster_id: z.string(),
    unit_id: z.string(),
    region_code: z.string(),
    province_code: z.string(),
    city_code: z.string(),
    barangay_code: z.string(),
    building_id: z.string(),
    new_building_name: z.string().trim().max(120),
    incident_commander: z.string().trim().max(200),
    event_id: z.string(),
  })
  .superRefine((d, ctx) => {
    const need = (field: keyof typeof d, message: string) => {
      if (!d[field]) ctx.addIssue({ code: 'custom', path: [field], message });
    };
    if (!d.location_kind) {
      need('location_kind', 'Choose on campus or off campus');
      return;
    }
    if (d.location_kind === 'campus') {
      need('cluster_id', 'Choose a cluster');
      need('unit_id', 'Choose a college or unit');
    } else {
      need('region_code', 'Choose a region');
      need('city_code', 'Choose a city or municipality');
      need('barangay_code', 'Choose a barangay');
    }
    if (!d.building_id && !d.new_building_name) {
      need('building_id', 'Choose a building or add one');
    }
  });

/* ─── Checklist editor (DRRM-015 Phase 3, Super Admin) ─── */

export const draftVersionSchema = z.object({
  from_version_id: uuid,
  label: z
    .string()
    .trim()
    .min(1, 'Enter a version label.')
    .max(120, 'Keep it under 120 characters.'),
});

export const sectionWordingSchema = z.object({
  title_en: z
    .string()
    .trim()
    .min(1, 'Enter the English title.')
    .max(240, 'Keep it under 240 characters.'),
  title_fil: z.string().trim().max(240, 'Keep it under 240 characters.').default(''),
});

export const sectionSchema = sectionWordingSchema.extend({
  code: z.string().trim().min(1, 'Enter a section code.').max(20, 'Keep it under 20 characters.'),
  area_type_id: z.preprocess(emptyToNull, uuid.nullable().optional()),
});

export const itemWordingSchema = z.object({
  prompt_en: z
    .string()
    .trim()
    .min(1, 'Enter the question in English.')
    .max(1000, 'Keep it under 1,000 characters.'),
  prompt_fil: z.string().trim().max(1000, 'Keep it under 1,000 characters.').default(''),
  note_en: z.preprocess(
    emptyToNull,
    z.string().trim().max(1000, 'Keep it under 1,000 characters.').nullable().optional()
  ),
  note_fil: z.preprocess(
    emptyToNull,
    z.string().trim().max(1000, 'Keep it under 1,000 characters.').nullable().optional()
  ),
  reference: z.preprocess(
    emptyToNull,
    z.string().trim().max(500, 'Keep it under 500 characters.').nullable().optional()
  ),
});

export const itemSchema = itemWordingSchema
  .extend({
    code: z.string().trim().min(1, 'Enter an item code.').max(30, 'Keep it under 30 characters.'),
    parent_id: z.preprocess(emptyToNull, uuid.nullable().optional()),
    is_scored: z.boolean().default(true),
    pillar_code: z.preprocess(emptyToNull, z.enum(PILLAR_CODES).nullable().optional()),
    safe_answer: z.enum(['yes', 'no']).default('yes'),
    area_type_id: z.preprocess(emptyToNull, uuid.nullable().optional()),
    min_floors: z.preprocess(
      (v) => (v === '' || v === null || v === undefined ? null : v),
      z.coerce
        .number({ error: 'Enter a whole number of floors.' })
        .int('Enter a whole number of floors.')
        .min(1, 'Minimum floors must be at least 1.')
        .max(200, 'Enter 200 floors or fewer.')
        .nullable()
    ),
    flag_label: z.preprocess(
      emptyToNull,
      z.string().trim().max(200, 'Keep it under 200 characters.').nullable().optional()
    ),
  })
  .refine((d) => !d.parent_id || d.is_scored, {
    path: ['is_scored'],
    message: 'Sub-items are always scored.',
  })
  .refine((d) => !d.is_scored || !!d.pillar_code, {
    path: ['pillar_code'],
    message: 'Choose a DRRM pillar for this question.',
  });

export const areaTypeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, 'Enter a code.')
    .max(40, 'Keep it under 40 characters.')
    .regex(/^[a-z0-9_]+$/, 'Use lowercase letters, numbers and underscores.'),
  name_en: z
    .string()
    .trim()
    .min(1, 'Enter the English name.')
    .max(120, 'Keep it under 120 characters.'),
  name_fil: z.string().trim().max(120, 'Keep it under 120 characters.').default(''),
  is_active: z.boolean().default(true),
});

/* ─── Inferred types ─── */
export type SignInFormData = z.infer<typeof signInSchema>;
export type ForgotPasswordFormData = z.infer<typeof forgotPasswordSchema>;
export type UpdatePasswordFormData = z.infer<typeof updatePasswordSchema>;
export type UserCreateFormData = z.infer<typeof userCreateSchema>;
export type OffCampusProfileFormData = z.infer<typeof offCampusProfileSchema>;
export type CompleteProfileInput = z.input<typeof completeProfileSchema>;
export type UserCreateInput = z.input<typeof userCreateInputSchema>;
export type UserUpdateInput = z.input<typeof userUpdateInputSchema>;
export type CampusFormData = z.infer<typeof campusSchema>;
export type PopulationCategoryFormData = z.infer<typeof populationCategorySchema>;
export type EventFormData = z.infer<typeof eventSchema>;
export type ReportFormData = z.infer<typeof reportSchema>;
export type MissingPersonFormData = z.infer<typeof missingPersonSchema>;
export type CasualtyFormData = z.infer<typeof casualtySchema>;
export type BystanderReportFormData = z.infer<typeof bystanderReportSchema>;
// Input type: latitude stays `number | null` while the form is being filled in.
export type BystanderFormValues = z.input<typeof bystanderFormSchema>;
export type BystanderMissingPerson = z.infer<typeof bystanderMissingPersonSchema>;
export type BystanderCasualty = z.infer<typeof bystanderCasualtySchema>;
export type AssessmentPayload = z.infer<typeof assessmentPayloadSchema>;
export type AssessmentDetailsFormData = z.infer<typeof assessmentDetailsSchema>;
export type DraftVersionFormData = z.infer<typeof draftVersionSchema>;
export type SectionWordingFormData = z.infer<typeof sectionWordingSchema>;
export type SectionFormData = z.infer<typeof sectionSchema>;
export type ItemWordingFormData = z.infer<typeof itemWordingSchema>;
export type ItemFormData = z.infer<typeof itemSchema>;
export type AreaTypeFormData = z.infer<typeof areaTypeSchema>;

// What a form holds before it is parsed: `useForm<Input, unknown, Output>` (resolvers 5). A field
// with a default is optional here, and a pre-processed one is `unknown`.
export type UserCreateFormInput = z.input<typeof userCreateSchema>;
export type CampusFormInput = z.input<typeof campusSchema>;
export type PopulationCategoryFormInput = z.input<typeof populationCategorySchema>;
export type SectionWordingFormInput = z.input<typeof sectionWordingSchema>;
export type SectionFormInput = z.input<typeof sectionSchema>;
export type ItemWordingFormInput = z.input<typeof itemWordingSchema>;
export type AreaTypeFormInput = z.input<typeof areaTypeSchema>;
