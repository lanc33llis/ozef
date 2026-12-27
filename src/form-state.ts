import { atom, createStore, type Atom, type SetStateAction } from "jotai";
import type { ZodObject } from "zod";

import {
  createValidator,
  getSchemaDefault,
  parseFormValue,
  type ValidationResult,
} from "./schema";
import type {
  FormProps,
  FormUtils,
  InputData,
  OzefInputSchema,
  ParsedData,
  RawFormData,
  ValidationOptions,
} from "./types";

type Flags = Partial<Record<string, true>>;
type Messages = Partial<Record<string, string>>;
type State = {
  values: RawFormData;
  errors: Messages;
  touched: Flags;
  dirtyFields: Flags;
  submitted: boolean;
  submitting: boolean;
  isValid: boolean;
  isValidating: boolean;
};

function initialState(values: RawFormData): State {
  return {
    values,
    errors: {},
    touched: {},
    dirtyFields: {},
    submitted: false,
    submitting: false,
    isValid: false,
    isValidating: false,
  };
}

export function createFormState<T extends OzefInputSchema>(
  schema: ZodObject<T>,
  defaults?: Partial<InputData<T>>,
  {
    validateOn = "change",
    revalidateOn = validateOn,
    debounceMs = 0,
  }: ValidationOptions = {},
) {
  type Data = ParsedData<T>;
  type Input = InputData<T>;
  type Key = keyof T & string;
  type Actions = FormUtils<Input> & {
    clearError: (name: Key | "submission") => void;
    clearErrors: () => void;
    setValues: (values: Partial<Input>) => void;
    touch: (name: Key) => void;
    setValue: <K extends Key>(name: K, value: Input[K]) => void;
    initializeSelect: (name: Key, value: string) => void;
    replace: (values: RawFormData) => void;
  };

  const keys = Object.keys(schema.shape) as Key[];
  const stateAtom = atom(initialState({}));
  const actionsAtom = atom<Actions | null>(null);
  const submittingAtom = atom((get) => get(stateAtom).submitting);
  const formAtom = atom(
    (get) => get(stateAtom).values,
    (get, _set, update: SetStateAction<RawFormData>) => {
      const actions = get(actionsAtom);
      if (!actions) throw new Error("Use Form.atom inside its form");
      actions.replace(
        typeof update === "function" ? update(get(stateAtom).values) : update,
      );
    },
  );
  const fields = Object.fromEntries(
    keys.map((name) => [
      name,
      {
        value: atom((get) => get(stateAtom).values[name]),
        errorIds: atom<string[]>([]),
        touched: atom((get) => Boolean(get(stateAtom).touched[name])),
        error: atom((get) => {
          const state = get(stateAtom);
          return state.touched[name] ? state.errors[name] : undefined;
        }),
      },
    ]),
  );
  const submissionError = atom((get) => get(stateAtom).errors.submission);

  // Route Ozef subscriptions to this form while leaving application atoms
  // (e.g. theme and authentication) in their original Jotai store.
  const localAtoms = new Set<Atom<unknown>>([
    stateAtom,
    actionsAtom,
    formAtom,
    submittingAtom,
    submissionError,
    ...Object.values(fields).flatMap((field) => Object.values(field)),
  ]);
  type Store = ReturnType<typeof createStore>;
  function scopeStore(local: Store, parent: Store): Store {
    const owner = (target: Atom<unknown>) =>
      localAtoms.has(target) ? local : parent;
    return {
      ...local,
      get: (target) => owner(target).get(target),
      set: (target, ...args) => owner(target).set(target, ...args),
      sub: (target, listener) => owner(target).sub(target, listener),
    };
  }

  function createInstance(initialValues?: Partial<Input>) {
    const store = createStore();
    const read = () => store.get(stateAtom);
    const patch = (changes: Partial<State>) =>
      store.set(stateAtom, { ...read(), ...changes });

    const schemaDefaults: RawFormData = {};
    for (const key of keys) {
      const field = schema.shape[key]!;
      const value = parseFormValue(field, getSchemaDefault(field));
      if (value !== undefined) schemaDefaults[key] = value;
    }
    let baseline: RawFormData = {
      ...schemaDefaults,
      ...defaults,
      ...initialValues,
    };
    // Without a record, preserve the original reset-to-schema-defaults behavior.
    let resetValues = initialValues ? { ...baseline } : schemaDefaults;
    store.set(stateAtom, initialState({ ...baseline }));

    let check = createValidator(schema);
    let schemaValid = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let manual: Messages = {};
    let revision = 0;
    let pending: Promise<ValidationResult> | undefined;
    let submission: { saving: boolean; edited: boolean } | undefined;

    function cancelValidation() {
      revision++;
      clearTimeout(timer);
      timer = undefined;
      pending = undefined;
      schemaValid = false;
    }

    function mode() {
      return read().submitted ? revalidateOn : validateOn;
    }

    function clearErrors(name?: Key | "submission") {
      const errors = { ...read().errors };
      if (name !== undefined) {
        delete manual[name];
        delete errors[name];
      } else {
        manual = {};
      }
      patch({
        errors: name === undefined ? {} : errors,
        isValid: schemaValid && Object.keys(manual).length === 0,
      });
    }

    function setError(name: keyof Input | "submission", message: string) {
      const key = String(name);
      manual = { ...manual, [key]: message };
      patch({
        errors: { ...read().errors, [key]: message },
        touched: { ...read().touched, [key]: true },
        isValid: false,
      });
    }

    function validate(onValid?: (data: Data) => void) {
      clearTimeout(timer);
      timer = undefined;
      const ticket = ++revision;
      const finish = (result: ValidationResult) => {
        if (ticket !== revision) return;
        pending = undefined;
        schemaValid = result.success;
        const errors = result.success ? {} : { ...result.errors };
        if (!read().submitted) delete errors.submission;
        patch({
          errors: { ...errors, ...manual },
          isValid: result.success && Object.keys(manual).length === 0,
          isValidating: false,
        });
        if (!onValid) return;
        if (result.success) {
          onValid(result.data as Data);
        } else {
          submission = undefined;
          patch({ submitting: false });
        }
      };

      const fail = () => {
        if (ticket !== revision) return;
        setError("submission", "Validation failed. Please try again.");
        finish({ success: false, errors: {} });
      };

      let result: ValidationResult | Promise<ValidationResult>;
      try {
        const { values } = read();
        result =
          (pending && !check.reusedSettled() ? pending : undefined) ??
          check(
            Object.fromEntries(
              keys.map((key) => [
                key,
                parseFormValue(schema.shape[key]!, values[key]),
              ]),
            ),
            Boolean(onValid),
          );
      } catch {
        fail();
        return;
      }
      if (result instanceof Promise) {
        schemaValid = false;
        pending = result;
        patch({ isValidating: true, isValid: false });
        void result.then(finish, fail);
      } else {
        finish(result);
      }
    }

    function replace(values: RawFormData) {
      const dirtyFields: Flags = {};
      const previous = read();
      const errors = { ...previous.errors };
      for (const key of keys) {
        const value = values[key];
        if (!Object.is(value, previous.values[key])) {
          delete manual[key];
          delete errors[key];
        }
        if (
          !Object.is(value, baseline[key]) &&
          !(value === "" && baseline[key] === undefined)
        ) {
          dirtyFields[key] = true;
        }
      }
      delete manual.submission;
      delete errors.submission;
      cancelValidation();
      // Keep the save lock across edits but retire its callbacks.
      if (submission?.saving) submission.edited = true;
      else submission = undefined;
      const onChange = mode() === "change";
      patch({
        values,
        dirtyFields,
        errors,
        submitting: Boolean(submission),
        isValid: false,
        isValidating: onChange && debounceMs > 0,
      });
      if (!onChange) return;
      if (debounceMs > 0) timer = setTimeout(() => validate(), debounceMs);
      else validate();
    }

    function reset(values?: Partial<Input>) {
      // reset can also be passed directly to a React onClick handler.
      if (values && !("nativeEvent" in values && "preventDefault" in values)) {
        resetValues = { ...schemaDefaults, ...values };
      }
      submission = undefined;
      cancelValidation();
      check = createValidator(schema);
      manual = {};
      baseline = { ...resetValues };
      store.set(stateAtom, initialState({ ...baseline }));
      if (validateOn === "change") validate();
    }

    const actions: Actions = {
      reset,
      setError,
      clearError: clearErrors,
      clearErrors: () => clearErrors(),
      setValues: (values) => replace({ ...read().values, ...values }),
      replace,
      touch(name) {
        patch({ touched: { ...read().touched, [name]: true } });
        if (mode() === "blur" && !pending) validate();
      },
      setValue: (name, value) => replace({ ...read().values, [name]: value }),
      initializeSelect(name, value) {
        if (read().values[name] !== undefined) return;
        baseline[name] = value;
        replace({ ...read().values, [name]: value });
      },
    };
    store.set(actionsAtom, actions);

    function submit(handler: FormProps<Data, Input>["onSubmit"]) {
      if (submission) return;
      const token = { saving: false, edited: false };
      submission = token;
      manual = {};
      patch({
        submitted: true,
        submitting: true,
        touched: Object.fromEntries(keys.map((key) => [key, true])),
      });
      validate(async (data) => {
        token.saving = true;
        try {
          await handler?.(data, {
            reset: (values?: Partial<Input>) => {
              if (submission === token && !token.edited) reset(values);
            },
            setError: (key, message) => {
              if (submission === token && !token.edited) setError(key, message);
            },
          });
        } catch {
          if (submission === token)
            setError("submission", "Submission failed. Please try again.");
        } finally {
          if (submission === token) {
            submission = undefined;
            patch({ submitting: false });
          }
        }
      });
    }

    function mount() {
      if (validateOn === "change" && !pending && !timer) validate();
      return () => {
        cancelValidation();
        submission = undefined;
      };
    }

    return { store, actions, read, submit, mount };
  }

  return {
    keys,
    scopeStore,
    createInstance,
    formAtom,
    stateAtom,
    actionsAtom,
    submittingAtom,
    fields,
    submissionError,
  };
}
