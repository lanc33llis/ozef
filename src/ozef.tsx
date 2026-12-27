import React, { useEffect, useId, useMemo, useState } from "react";
import { Provider, useAtomValue, useStore } from "jotai";

import {
  DefaultError,
  DefaultInput,
  DefaultInputRadio,
  DefaultOption,
  DefaultSelect,
  DefaultSubmit,
  DefaultTextarea,
} from "./default-components";
import { createFormState } from "./form-state";
import { applyErrorClassName, stripInputMetaProps } from "./input-props";
import {
  getEnumOptions,
  getLiteralValue,
  getUnionOptions,
  getZodInputType,
  getZodTypeName,
  isRequired,
  parseFormValue,
  unwrapZodType,
} from "./schema";
import type {
  CapitalizeKeys,
  Choices,
  CreateFormArgs,
  FieldControlProps,
  FormErrorComponentProps,
  FormInputProps,
  FormOptionProps,
  FormProps,
  FormSelectProps,
  FormSubmitProps,
  FormTextareaProps,
  GenericChoiceProps,
  GenericErrorProps,
  GenericFieldProps,
  GenericOptionProps,
  InputData,
  OzefFieldController,
  OzefInputSchema,
  ParsedData,
  StringLiteralChoices,
} from "./types";

const capitalized = (value: string) => value[0]!.toUpperCase() + value.slice(1);

function ozef<
  T extends OzefInputSchema,
  IP = object,
  EP = object,
  SP = object,
  RP = object,
>({
  schema,
  Container = "form",
  Input = DefaultInput as React.FC<FormInputProps & IP>,
  Error: ErrorComponent = DefaultError as React.FC<
    FormErrorComponentProps & EP
  >,
  InputRadio = DefaultInputRadio as React.FC<FormInputProps & RP>,
  Select = DefaultSelect,
  Textarea = DefaultTextarea,
  Option = DefaultOption,
  Submit = DefaultSubmit as React.FC<FormSubmitProps & SP>,
  ariaLabel,
  defaults,
  validateOn,
  revalidateOn,
  debounceMs,
}: CreateFormArgs<T, IP, EP, SP, RP>) {
  type FieldData = InputData<T>;
  type FieldProps = FormInputProps & IP;
  type RadioProps = FormInputProps & RP;
  type ErrorProps = FormErrorComponentProps & EP;
  type SubmitProps = FormSubmitProps & SP;
  type CapitalizedKey = Capitalize<keyof T & string>;

  const {
    keys,
    createInstance,
    scopeStore,
    formAtom,
    stateAtom,
    actionsAtom,
    submittingAtom,
    fields,
    submissionError,
  } = createFormState(schema, defaults, {
    validateOn,
    revalidateOn,
    debounceMs,
  });
  const getScheme = (name: keyof T & string) => schema.shape[name]!;
  const instances = new Set<ReturnType<typeof createInstance>>();

  function singleInstance() {
    const [instance] = instances;
    if (!instance)
      throw new Error("Mount the form before accessing its fields");
    if (instances.size > 1) {
      throw new Error(
        "Multiple forms are mounted. Use Form.useField inside the intended form.",
      );
    }
    return instance;
  }

  function useActions() {
    const actions = useAtomValue(actionsAtom);
    if (!actions)
      throw new Error("Use Ozef fields and hooks inside their form");
    return actions;
  }

  const Form = ({
    initialValues,
    ...props
  }: FormProps<ParsedData<T>, FieldData>) => {
    const [instance] = useState(() => createInstance(initialValues));
    const parent = useStore();
    const store = useMemo(
      () => scopeStore(instance.store, parent),
      [instance, parent],
    );
    const submitting = useAtomValue(submittingAtom, { store });
    useEffect(() => {
      instances.add(instance);
      const unmount = instance.mount();
      return () => {
        instances.delete(instance);
        unmount();
      };
    }, [instance]);

    return (
      <Provider store={store}>
        <Container
          {...props}
          aria-busy={submitting}
          aria-label={ariaLabel ?? props["aria-label"]}
          onReset={(event: React.FormEvent<HTMLFormElement>) => {
            props.onReset?.(event);
            if (!event.defaultPrevented) {
              event.preventDefault();
              instance.actions.reset();
            }
          }}
          onSubmit={(event: React.FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            instance.submit(props.onSubmit);
          }}
        />
      </Provider>
    );
  };

  Form.atom = formAtom;

  const useFieldState = <K extends keyof T & string>(
    name: K,
  ): OzefFieldController<FieldData[K]> => {
    const actions = useActions();
    const field = fields[name]!;
    const value = useAtomValue(field.value);
    const touched = useAtomValue(field.touched);
    const error = useAtomValue(field.error);
    return {
      name,
      value: value as FieldData[K] | undefined,
      error,
      invalid: Boolean(error),
      hasError: Boolean(error),
      touched,
      required: isRequired(getScheme(name)),
      setValue: (value) => actions.setValue(name, value),
      touch: () => actions.touch(name),
    };
  };

  const getInputMetadata = <K extends keyof T & string>(
    field: OzefFieldController<FieldData[K]>,
    inputProps: any,
  ) => ({
    errorful: field.invalid,
    invalid: field.invalid,
    hasError: field.invalid,
    error: field.error,
    field: field as OzefFieldController,
    inputProps,
  });

  function useDescription(name: keyof T & string, description?: string) {
    const ids = useAtomValue(fields[name]!.errorIds);
    if (!ids.length) return description;
    return [...new Set([...(description?.split(/\s+/) ?? []), ...ids])].join(
      " ",
    );
  }

  const useTextLikeInputProps = <K extends keyof T & string>(
    name: K,
    field: OzefFieldController<FieldData[K]>,
    props: FieldProps,
  ) => {
    const scheme = getScheme(name);
    const type = props.type ?? getZodInputType(scheme);
    const errorClassName = props.errorClassName;
    const inputProps = stripInputMetaProps(props);

    return {
      ...inputProps,
      type,
      ...((type === "number" || type === "time") && {
        step: inputProps.step ?? "any",
      }),
      name,
      value: field.value ?? "",
      className: applyErrorClassName(
        inputProps.className,
        errorClassName,
        field.invalid,
      ),
      "aria-describedby": useDescription(name, inputProps["aria-describedby"]),
      "aria-disabled": inputProps.disabled ?? false,
      "aria-invalid": field.invalid,
      "aria-required": field.required,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = parseFormValue(scheme, e.target.value);
        field.setValue(value as FieldData[K]);
        props.onChange?.(e);
      },
      onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
        field.touch();
        props.onBlur?.(e);
      },
    };
  };

  const useCheckboxInputProps = <K extends keyof T & string>(
    name: K,
    field: OzefFieldController<FieldData[K]>,
    props: FieldProps,
  ) => {
    const errorClassName = props.errorClassName;
    const inputProps = stripInputMetaProps(props);

    return {
      ...inputProps,
      type: "checkbox",
      role: "checkbox",
      name,
      value: field.value ?? "",
      checked: Boolean(field.value),
      className: applyErrorClassName(
        inputProps.className,
        errorClassName,
        field.invalid,
      ),
      "aria-checked": Boolean(field.value),
      "aria-describedby": useDescription(name, inputProps["aria-describedby"]),
      "aria-disabled": inputProps.disabled ?? false,
      "aria-invalid": field.invalid,
      "aria-required": field.required,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        field.setValue(!field.value as FieldData[K]);
        props.onChange?.(e);
      },
      onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
        field.touch();
        props.onBlur?.(e);
      },
    };
  };

  const fieldComponents: Record<string, React.FC<any>> = {};
  const errorComponents: Record<string, React.FC<any>> = {};

  const GenericField = ({ name, ...props }: GenericFieldProps<T>) => {
    const Component = fieldComponents[name];

    if (!Component) {
      throw new Error(`Unknown Ozef field: ${name}`);
    }

    return <Component {...props} />;
  };

  const GenericRadio = ({
    name,
    value,
    errorClassName,
    ...props
  }: GenericChoiceProps<T, RP>) => {
    const field = useFieldState(name);
    const checked = field.value === value;
    const radioProps = stripInputMetaProps(props as FormInputProps);
    const inputProps = {
      ...radioProps,
      type: "radio",
      role: "radio",
      name,
      value,
      checked,
      className: applyErrorClassName(
        radioProps.className,
        errorClassName,
        field.invalid,
      ),
      "aria-checked": checked,
      "aria-describedby": useDescription(name, radioProps["aria-describedby"]),
      "aria-disabled": radioProps.disabled ?? false,
      "aria-invalid": field.invalid,
      "aria-required": field.required,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        field.setValue(value as FieldData[typeof name]);
        props.onChange?.(e);
      },
      onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
        field.touch();
        props.onBlur?.(e);
      },
    };

    return (
      <InputRadio
        {...(inputProps as RadioProps)}
        {...getInputMetadata(field, inputProps)}
        radioValue={value}
      />
    );
  };

  const GenericOption = ({ name, value, ...props }: GenericOptionProps<T>) => {
    const field = useFieldState(name);

    return (
      <Option
        {...props}
        name={name}
        value={value}
        aria-selected={field.value === value}
      >
        {props.children ?? value}
      </Option>
    );
  };

  const renderError = (name: (keyof T & string) | "submission", props: any) => {
    const error = useAtomValue(
      name === "submission" ? submissionError : fields[name]!.error,
    );
    const generatedId = useId();
    const { name: _name, id = generatedId, ...errorProps } = props;
    const store = useStore();
    const ids = name === "submission" ? undefined : fields[name]!.errorIds;
    const visible = Boolean(error);
    // Register only rendered errors. A field can have both inline and summary
    // messages, or no separate error element when using a custom input.
    useEffect(() => {
      if (!visible || !ids) return;
      store.set(ids, (current) => [...current, id]);
      return () =>
        store.set(ids, (current) => current.filter((item) => item !== id));
    }, [id, ids, store, visible]);
    if (!error) return null;
    return (
      <ErrorComponent {...(errorProps as ErrorProps)} id={id} error={error} />
    );
  };

  const GenericError = ({ name, ...props }: GenericErrorProps<T>) =>
    renderError(name, props);

  const AllErrors = (props: ErrorProps) => (
    <>
      {[...keys, "submission" as const].map((name) => (
        <GenericError {...props} key={name} name={name} />
      ))}
    </>
  );

  const Field = GenericField as React.FC<GenericFieldProps<T>> &
    CapitalizeKeys<{
      [key in keyof T]: React.FC<FieldControlProps<IP, T[key]>> &
        StringLiteralChoices<T[key]> & {
          setValue: (value: FieldData[key]) => void;
          getValue: () => FieldData[key] | undefined;
          useValue: () => FieldData[key] | undefined;
        };
    }>;
  const ErrorNamespace = GenericError as React.FC<GenericErrorProps<T>> &
    CapitalizeKeys<{
      [key in keyof T | "submission"]: React.FC<ErrorProps>;
    }>;

  Form.Field = Field;
  Form.Error = ErrorNamespace;
  Form.Radio = GenericRadio as React.FC<GenericChoiceProps<T, RP> & Choices<T>>;
  Form.Option = GenericOption as React.FC<GenericOptionProps<T> & Choices<T>>;
  Form.Errors = AllErrors;

  keys.forEach((key) => {
    const scheme = getScheme(key);
    const unwrappedScheme = unwrapZodType(scheme);
    const capitalizedKey = capitalized(key);
    let FieldComponent: React.FC<any>;

    const kind = getZodTypeName(scheme);
    if (kind === "enum" || kind === "union") {
      const options =
        kind === "enum"
          ? getEnumOptions(unwrappedScheme)
          : getUnionOptions(unwrappedScheme).map((literal) =>
              String(getLiteralValue(literal)),
            );

      const SelectField = (props: FormSelectProps) => {
        const field = useFieldState(key);
        const { initializeSelect } = useActions();
        const generatedId = useId();
        const selectProps = stripInputMetaProps(props);
        const id = selectProps.id ?? generatedId;

        useEffect(() => {
          const elem = document.getElementById(id) as HTMLSelectElement | null;

          if (field.value === undefined && elem?.value) {
            initializeSelect(key, elem.value);
          }
        }, [field.value, id, initializeSelect]);

        const inputProps = {
          ...selectProps,
          children:
            selectProps.children ??
            options.map((value) => (
              <GenericOption key={value} name={key} value={value} />
            )),
          className: applyErrorClassName(
            selectProps.className,
            props.errorClassName,
            field.invalid,
          ),
          "aria-describedby": useDescription(
            key,
            selectProps["aria-describedby"],
          ),
          id,
          name: key,
          value: field.value ?? "",
          "aria-disabled": selectProps.disabled ?? false,
          "aria-invalid": field.invalid,
          "aria-required": field.required,
          onChange: (e: React.ChangeEvent<HTMLSelectElement>) => {
            field.setValue(e.target.value as FieldData[typeof key]);
            props.onChange?.(e);
          },
          onBlur: (e: React.FocusEvent<HTMLSelectElement>) => {
            field.touch();
            props.onBlur?.(e);
          },
        };

        return (
          <Select
            {...(inputProps as FormSelectProps)}
            {...getInputMetadata(field, inputProps)}
          />
        );
      };

      const RadioGroup = (props: React.ComponentProps<"div">) => (
        <div
          {...props}
          role="radiogroup"
          aria-describedby={useDescription(key, props["aria-describedby"])}
        />
      );
      FieldComponent = ({ as, ...props }) =>
        kind === "union" || as === "select" ? (
          <SelectField {...props} />
        ) : (
          <RadioGroup {...props} />
        );

      options.forEach((option) => {
        (FieldComponent as any)[capitalized(option)] =
          kind === "enum"
            ? (props: RadioProps) => (
                <GenericRadio name={key} value={option} {...props} />
              )
            : (props: FormOptionProps) => (
                <GenericOption {...props} name={key} value={option} />
              );
      });
    } else if (kind === "boolean") {
      FieldComponent = (props: FieldProps) => {
        const field = useFieldState(key);
        const inputProps = useCheckboxInputProps(
          key,
          field,
          props as FieldProps,
        );

        return (
          <Input
            {...(inputProps as FieldProps)}
            {...getInputMetadata(field, inputProps)}
          />
        );
      };
    } else {
      FieldComponent = ({ as, ...props }) => {
        const field = useFieldState(key);
        const inputProps = useTextLikeInputProps(
          key,
          field,
          props as FieldProps,
        );

        if (as === "textarea") {
          const { type: _type, step: _step, ...textareaProps } = inputProps;
          return (
            <Textarea
              {...(textareaProps as FormTextareaProps)}
              {...getInputMetadata(field, textareaProps)}
            />
          );
        }

        return (
          <Input
            {...(inputProps as FieldProps)}
            {...getInputMetadata(field, inputProps)}
          />
        );
      };
    }

    fieldComponents[key] = FieldComponent;
    Field[capitalizedKey as CapitalizedKey] = FieldComponent as any;
    (Field[capitalizedKey as CapitalizedKey] as any).displayName =
      `Form.Field.${capitalizedKey}`;
    Object.assign(FieldComponent, {
      useValue: () => useAtomValue(fields[key]!.value),
      getValue: () => singleInstance().read().values[key],
      setValue: (value: FieldData[typeof key]) =>
        singleInstance().actions.setValue(key, value),
    });

    errorComponents[key] = (props: ErrorProps) => renderError(key, props);
    ErrorNamespace[capitalizedKey as CapitalizedKey] = errorComponents[
      key
    ] as any;
  });

  const SubmitComponent: React.FC<SubmitProps> = ({ submitting, ...props }) => {
    const isSubmitting = useAtomValue(submittingAtom);

    return (
      <Submit
        {...(props as SubmitProps)}
        type="submit"
        disabled={isSubmitting || props.disabled}
        submitting={isSubmitting}
        aria-disabled={isSubmitting || Boolean(props.disabled)}
        aria-busy={isSubmitting}
      />
    );
  };

  Form.Event = {
    Submit: SubmitComponent,
  };
  Form.Event.Submit.displayName = "Form.Event.Submit";
  Form.Submit = Form.Event.Submit;

  Form.useField = useFieldState;
  Form.useReset = () => useActions().reset;
  Form.useForm = () => {
    const state = useAtomValue(stateAtom);
    const { reset, setError, setValue, setValues, clearError, clearErrors } =
      useActions();
    const errors = Object.fromEntries(
      Object.entries(state.errors).filter(
        ([key]) =>
          state.submitted || state.dirtyFields[key] || state.touched[key],
      ),
    );
    return {
      values: state.values as Partial<FieldData>,
      errors: errors as Partial<Record<keyof FieldData | "submission", string>>,
      submitted: state.submitted,
      submitting: state.submitting,
      isDirty: Object.keys(state.dirtyFields).length > 0,
      dirtyFields: state.dirtyFields as Partial<Record<keyof FieldData, true>>,
      isValid: state.isValid,
      isValidating: state.isValidating,
      reset,
      setError,
      setValue,
      setValues,
      clearError,
      clearErrors,
    };
  };

  ErrorNamespace.Submission = (props: ErrorProps) =>
    renderError("submission", props);
  ErrorNamespace.Submission.displayName = "Form.Error.Submission";

  return Form;
}

export default ozef;
