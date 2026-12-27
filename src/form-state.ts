import { atom, createStore, type Atom, type SetStateAction } from "jotai";
import type { ZodObject } from "zod";

import {
  getSchemaDefault,
  parseFormValue,
  validateSchema,
  type ValidationResult,
} from "./schema";
import type {
  FormProps,
  FormUtils,
  OzefInputSchema,
  ParsedData,
  RawFormData,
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
  defaults?: Partial<ParsedData<T>>,
) {
  type Data = ParsedData<T>;
  type Key = keyof T & string;
  type Actions = FormUtils<Data> & {
    touch: (name: Key) => void;
    setValue: <K extends Key>(name: K, value: Data[K]) => void;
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

  function createInstance() {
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
    let baseline: RawFormData = { ...schemaDefaults, ...defaults };
    store.set(stateAtom, initialState({ ...baseline }));

    let manual: Messages = {};
    let revision = 0;
    let pending: Promise<ValidationResult> | undefined;
    let submission: { saving: boolean } | undefined;

    function setError(name: keyof Data | "submission", message: string) {
      const key = String(name);
      manual = { ...manual, [key]: message };
      patch({
        errors: { ...read().errors, [key]: message },
        touched: { ...read().touched, [key]: true },
        isValid: false,
      });
    }

    function validate(onValid?: (data: Data) => void) {
      const ticket = ++revision;
      const finish = (result: ValidationResult) => {
        if (ticket !== revision) return;
        pending = undefined;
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
          pending ??
          validateSchema(
            schema,
            Object.fromEntries(
              keys.map((key) => [
                key,
                parseFormValue(schema.shape[key]!, values[key]),
              ]),
            ),
          );
      } catch {
        fail();
        return;
      }
      if (result instanceof Promise) {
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
      for (const key of keys) {
        const value = values[key];
        if (!Object.is(value, previous.values[key])) delete manual[key];
        if (
          !Object.is(value, baseline[key]) &&
          !(value === "" && baseline[key] === undefined)
        ) {
          dirtyFields[key] = true;
        }
      }
      delete manual.submission;
      // Edits supersede a pending validation, never an active save.
      if (pending) {
        pending = undefined;
        if (submission && !submission.saving) {
          submission = undefined;
          patch({ submitting: false });
        }
      }
      patch({ values, dirtyFields });
      validate();
    }

    function reset() {
      submission = undefined;
      pending = undefined;
      manual = {};
      baseline = { ...schemaDefaults };
      store.set(stateAtom, initialState({ ...baseline }));
      validate();
    }

    const actions: Actions = {
      reset,
      setError,
      replace,
      touch: (name) => patch({ touched: { ...read().touched, [name]: true } }),
      setValue: (name, value) => replace({ ...read().values, [name]: value }),
      initializeSelect(name, value) {
        if (read().values[name] !== undefined) return;
        baseline[name] = value;
        replace({ ...read().values, [name]: value });
      },
    };
    store.set(actionsAtom, actions);

    function submit(handler: FormProps<Data>["onSubmit"]) {
      if (submission) return;
      const token = { saving: false };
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
            reset: () => {
              if (submission === token) reset();
            },
            setError: (key, message) => {
              if (submission === token) setError(key, message);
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
      if (!pending) validate();
      return () => {
        revision++;
        pending = undefined;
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
