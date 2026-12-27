import { core, type ZodObject, type ZodTypeAny } from "zod";

const getZodDef = (scheme: ZodTypeAny) =>
  ((scheme as any)._def ?? (scheme as any).def) as Record<string, any>;

const getZodKind = (scheme: ZodTypeAny) => {
  const def = getZodDef(scheme);
  const type = def.type ?? def.typeName;

  if (typeof type === "string" && type.startsWith("Zod")) {
    return type.slice(3).toLowerCase();
  }

  return type;
};

export const unwrapZodType = (scheme: ZodTypeAny): ZodTypeAny => {
  let current = scheme;

  while (
    getZodKind(current) === "optional" ||
    getZodKind(current) === "nullable" ||
    getZodKind(current) === "default" ||
    getZodKind(current) === "pipe"
  ) {
    const def = getZodDef(current);
    current = def.in ?? def.innerType ?? def.schema;
  }

  return current;
};

export const getZodTypeName = (scheme: ZodTypeAny) =>
  getZodKind(unwrapZodType(scheme));

const getZodStringFormat = (scheme: ZodTypeAny) => {
  const unwrapped = unwrapZodType(scheme);
  const def = getZodDef(unwrapped);

  if (typeof (unwrapped as any).format === "string") {
    return (unwrapped as any).format as string;
  }

  if (typeof def.format === "string") {
    return def.format;
  }

  for (const check of [...(def.checks ?? [])].reverse()) {
    const checkDef = (check as any)._zod?.def ?? getZodDef(check);

    if (typeof checkDef?.format === "string") {
      return checkDef.format;
    }
  }
};

export const getZodInputType = (scheme: ZodTypeAny) => {
  if (getZodTypeName(scheme) === "number") {
    return "number";
  }

  switch (getZodStringFormat(scheme)) {
    case "email":
      return "email";
    case "url":
      return "url";
    case "e164":
      return "tel";
    case "date":
      return "date";
    case "time":
      return "time";
    default:
      return "text";
  }
};

// isOptional() parses undefined, which can execute user refinements during render.
export const isRequired = (scheme: ZodTypeAny) => !scheme._zod.optin;

export const getSchemaDefault = (scheme: ZodTypeAny): unknown => {
  const kind = getZodKind(scheme);
  if (kind === "default") return getZodDef(scheme).defaultValue;
  if (kind === "pipe") return getSchemaDefault(getZodDef(scheme).in);
  if (kind === "nullable" || kind === "optional") {
    return getSchemaDefault(getZodDef(scheme).innerType);
  }
  return undefined;
};

export const parseFormValue = (scheme: ZodTypeAny, value: unknown) => {
  const type = getZodTypeName(scheme);
  if (type === "boolean" && value === undefined && isRequired(scheme)) {
    return false;
  }

  if (type === "number" && typeof value === "string") {
    return value === "" ? undefined : Number(value);
  }

  return value;
};

export type ValidationResult =
  | { success: true; data: unknown }
  | { success: false; errors: Record<string, string> };

// Zod prefixes issue paths in place when merging a field into its object.
// Give each concurrent parse its own issues, including the first reader.
function copyIssues(payload: core.ParsePayload): core.ParsePayload {
  if (!payload.issues.length) return payload;
  return {
    ...payload,
    issues: payload.issues.map((issue) => ({
      ...issue,
      path: issue.path?.slice(),
    })),
  };
}

interface ValidationContext extends core.ParseContextInternal {
  refresh?: boolean;
  reusedSettled?: boolean;
}

function cacheAsyncField(field: ZodTypeAny) {
  const local = field.clone();
  let last:
    | { input: unknown; result: core.ParsePayload | Promise<core.ParsePayload> }
    | undefined;
  local._zod.run = (payload, context: ValidationContext) => {
    const input = payload.value;
    if (last && Object.is(input, last.input)) {
      const { result } = last;
      if (result instanceof Promise) return result.then(copyIssues);
      if (!context.refresh) {
        context.reusedSettled = true;
        return copyIssues(result);
      }
    }
    last = undefined;
    const result = field._zod.run(payload, context);
    if (!(result instanceof Promise)) return result;
    last = { input, result };
    void result.then(
      (settled) => {
        if (last?.result === result) last.result = settled;
      },
      () => {
        if (last?.result === result) last = undefined;
      },
    );
    return result.then(copyIssues);
  };
  return local;
}

const primitiveKinds = new Set([
  "string",
  "number",
  "boolean",
  "enum",
  "template_literal",
]);

// Keep one async result per field per form. The object still sees every edit
// so cross-field checks always run on the complete, current parsed values.
export function createValidator(schema: ZodObject<Record<string, ZodTypeAny>>) {
  let shape: Record<string, ZodTypeAny> | undefined;
  for (const [key, field] of Object.entries(schema.shape)) {
    // Native constraints on primitive inputs never return a promise.
    if (
      primitiveKinds.has(field.type) &&
      !field.def.checks?.some((check) => check._zod.def.check === "custom")
    )
      continue;
    shape ??= { ...schema.shape };
    shape[key] = cacheAsyncField(field);
  }
  const local = shape ? schema.clone({ ...schema.def, shape }) : schema;
  let context: ValidationContext;
  function validate(values: Record<string, unknown>, refresh = false) {
    context = { async: true, refresh };
    return validateSchema(local, values, context);
  }
  validate.reusedSettled = () => Boolean(context?.reusedSettled);
  return validate;
}

// Zod's synchronous parser throws after starting an async refinement. Running
// once in async-capable mode keeps synchronous results immediate without
// replaying a remote check when it returns a promise.
const validateSchema = (
  schema: ZodTypeAny,
  values: Record<string, unknown>,
  context: ValidationContext,
): ValidationResult | Promise<ValidationResult> => {
  const finish = (payload: core.ParsePayload): ValidationResult => {
    if (!payload.issues.length) return { success: true, data: payload.value };

    const errors: Record<string, string> = Object.create(null);
    for (const raw of payload.issues) {
      const issue = core.util.finalizeIssue(raw, context, core.config());
      const [field] = issue.path;
      const key =
        typeof field === "string" && Object.hasOwn(values, field)
          ? field
          : "submission";
      errors[key] = errors[key]
        ? `${errors[key]}, ${issue.message}`
        : issue.message;
    }
    return { success: false, errors };
  };
  const result = schema._zod.run({ value: values, issues: [] }, context);
  return result instanceof Promise ? result.then(finish) : finish(result);
};

export const getEnumOptions = (scheme: ZodTypeAny) => {
  const def = getZodDef(scheme);

  return ((scheme as any).options ??
    Object.values(def.entries ?? {})) as string[];
};

export const getUnionOptions = (scheme: ZodTypeAny) =>
  (getZodDef(scheme).options ?? (scheme as any).options ?? []) as ZodTypeAny[];

export const getLiteralValue = (scheme: ZodTypeAny) => {
  const literal = scheme as any;
  const def = getZodDef(scheme);

  if ("value" in literal) {
    return literal.value;
  }

  if (literal.values instanceof Set) {
    return literal.values.values().next().value;
  }

  if (Array.isArray(def.values)) {
    return def.values[0];
  }

  return def.value;
};
