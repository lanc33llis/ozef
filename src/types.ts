import type React from "react";
import type { JSX } from "react";
import type { z, ZodObject } from "zod";

export type OzefInputSchema = {
  [k: string]: z.ZodTypeAny;
};

export type ParsedData<T extends OzefInputSchema> = z.output<ZodObject<T>>;

export type InputData<T extends OzefInputSchema> = {
  [key in keyof T]: z.input<T[key]>;
};

export type RawFormData = Record<string, unknown>;

export interface OzefFieldController<Value = unknown> {
  name: string;
  value: Value | undefined;
  error?: string;
  invalid: boolean;
  hasError: boolean;
  touched: boolean;
  required: boolean;
  setValue: (value: Value) => void;
  touch: () => void;
}

export interface InputMetaProps {
  errorful?: boolean;
  invalid?: boolean;
  hasError?: boolean;
  error?: string;
  errorClassName?: string;
  radioValue?: string;
  field?: OzefFieldController;
  inputProps?: any;
}

export type OzefInputProps = InputMetaProps;

export interface FormUtils<FD> {
  reset(): void;
  reset(values: Partial<FD>): void;
  setError: (key: keyof FD | "submission", error: string) => void;
}

export type FormProps<FD, Input> = Omit<
  JSX.IntrinsicElements["form"],
  "onSubmit"
> & {
  initialValues?: Partial<Input>;
  onSubmit?: (data: FD, utils: FormUtils<Input>) => Promise<void> | void;
};

export type FormInputProps = JSX.IntrinsicElements["input"] & InputMetaProps;

export type FormTextareaProps = JSX.IntrinsicElements["textarea"] &
  InputMetaProps;

// Follow the same input side of wrappers and transforms as unwrapZodType.
type InputKind<S> = S extends {
  type: "optional" | "nullable" | "default";
  unwrap(): infer Inner;
}
  ? InputKind<Inner>
  : S extends { type: "pipe"; in: infer Source }
    ? InputKind<Source>
    : S extends { type: infer Kind }
      ? Kind
      : never;

export type FieldControlProps<Extra, Schema> =
  | (FormInputProps & Extra & { as?: undefined })
  | (InputKind<Schema> extends "enum" | "union"
      ? FormSelectProps & { as: "select" }
      : InputKind<Schema> extends "string" | "template_literal"
        ? FormTextareaProps & { as: "textarea" }
        : never);

export type FormSelectProps = JSX.IntrinsicElements["select"] & InputMetaProps;

export type FormOptionProps = JSX.IntrinsicElements["option"] & {
  name?: string;
};

export type FormErrorComponentProps = JSX.IntrinsicElements["span"] & {
  error?: string;
};

export type FormSubmitProps = Omit<JSX.IntrinsicElements["button"], "type"> & {
  type?: "submit";
  submitting?: boolean;
};

export type GenericFieldProps<T extends OzefInputSchema> = {
  [K in keyof T & string]: { name: K } & FieldControlProps<
    Record<string, unknown>,
    T[K]
  >;
}[keyof T & string];

export type Choices<T extends OzefInputSchema> = {
  [K in keyof T & string]: InputKind<T[K]> extends "enum" | "union"
    ? { name: K; value: Extract<z.input<T[K]>, string> }
    : never;
}[keyof T & string];

export type GenericChoiceProps<
  T extends OzefInputSchema,
  ExtraProps = object,
> = {
  name: keyof T & string;
  value: string;
} & Omit<FormInputProps & ExtraProps, "name" | "value">;

export type GenericErrorProps<T extends OzefInputSchema> = {
  name: (keyof T & string) | "submission";
} & FormErrorComponentProps;

export type GenericOptionProps<T extends OzefInputSchema> = {
  name: keyof T & string;
  value: string;
} & FormOptionProps;

export type CapitalizeKeys<T> = {
  [key in keyof T as Capitalize<key & string>]: T[key];
};

export type ValidationMode = "change" | "blur" | "submit";

export interface ValidationOptions {
  validateOn?: ValidationMode;
  revalidateOn?: ValidationMode;
  debounceMs?: number;
}

export interface CreateFormArgs<
  T extends OzefInputSchema,
  IP,
  EP,
  SP,
  RP = object,
> extends ValidationOptions {
  schema: ZodObject<T>;
  Container?: React.ElementType;
  Input?: React.FC<FormInputProps & IP>;
  InputMetaProps?: InputMetaProps;
  InputRadio?: React.FC<FormInputProps & RP>;
  Textarea?: React.FC<FormTextareaProps>;
  Select?: React.FC<FormSelectProps>;
  Option?: React.FC<FormOptionProps>;
  Error?: React.FC<FormErrorComponentProps & EP>;
  Submit?: React.FC<FormSubmitProps & SP>;
  defaults?: Partial<InputData<T>>;
  ariaLabel?: string;
}

export type StringLiteralChoices<Schema> =
  InputKind<Schema> extends "enum" | "union"
    ? CapitalizeKeys<{ [choice in z.input<Schema> & string]: React.FC<any> }>
    : unknown;
