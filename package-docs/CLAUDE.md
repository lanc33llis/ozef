# Ozef Consumer Guide

This guidance applies to code using the installed `ozef` package.

## Golden Path

Create one form factory from a Zod object schema, then render its generated
components inside the form:

```tsx
import ozef from "ozef";
import { z } from "zod";

const LoginForm = ozef({
  schema: z.object({
    email: z.email(),
    rememberMe: z.boolean(),
  }),
});

export function Login() {
  return (
    <LoginForm onSubmit={(data) => authenticate(data)}>
      <LoginForm.Field name="email" />
      <LoginForm.Error name="email" />
      <LoginForm.Field name="rememberMe" />
      <LoginForm.Submit>Sign in</LoginForm.Submit>
    </LoginForm>
  );
}
```

Use `z.object()`, `z.strictObject()`, or `z.looseObject()` at the root. Ozef
derives field names, submitted data, defaults, and helpers from the schema.

## Fields

- Prefer `<Form.Field name="fieldName" />` and
  `<Form.Error name="fieldName" />`; these work with every schema key.
- PascalCase members such as `<Form.Field.Email />` and
  `<Form.Error.Email />` are convenience aliases for simple static keys.
- Use `z.enum()` for radio groups or add `as="select"` for a dropdown.
  A union of string literals defaults to a select. Omit select children
  to generate options or use `Form.Option` for custom labels. Generated
  enum aliases remain radios. Choice values must match the named field.
- Override inferred text input types with e.g. `type="password"`. Use
  `as="textarea" rows={4}` for multiline text. Field helpers read and set
  input values, which can be unset. Submit receives parsed Zod output.
- Use `Form.useField(name)` for composed field UIs and `Form.useForm()` for
  form-level controls. Keep these hooks inside descendants of the form.
- Each mounted form has independent state. Field components, field errors,
  `Form.useField(name)`, and generated `.useValue()` hooks subscribe to one
  field. Keep `Form.atom` access inside the form. Static `.getValue()` and
  `.setValue()` require a single mounted instance.
- `Form.useForm()` exposes `isDirty`, `dirtyFields` (a map of changed keys to
  `true`), `isValid`, and `isValidating`. Returning to the starting value
  removes a dirty key. Validity is false while checks are pending or manual
  errors are present.
- Number inputs expose numbers through the hooks and use `undefined` when
  cleared. An untouched `z.boolean()` checkbox submits `false`. Use a
  refinement to require explicit consent. Optional fields and Zod defaults
  retain their schema behavior.
- Pass `initialValues` on the form to edit a record. These mount-only values
  override factory `defaults`, which override schema defaults. Use
  `form.setValues(partial)` for bulk edits and `form.reset(record)` to load a
  fresh baseline. Bare reset restores that record or the schema defaults
  when no record was supplied. Reset clears errors, touched and dirty flags,
  and submission status. Use `clearError(name)` or `clearErrors()` on the
  form hook to dismiss messages without changing values.

Ozef infers these native input types from Zod 4 string formats:

| Zod schema                 | Native input             |
| -------------------------- | ------------------------ |
| `z.email()`                | `email`                  |
| `z.url()` or `z.httpUrl()` | `url`                    |
| `z.e164()`                 | `tel`                    |
| `z.iso.date()`             | `date`                   |
| `z.iso.time()`             | `time` with `step="any"` |

Equivalent chained `z.string()` validators and optional, nullable, or default
wrappers receive the same input type. UUIDs, GUIDs, template literals, and ISO
datetimes remain text inputs.

## Custom Components

Ozef owns form state and Zod validation; a custom component owns markup and
styling. Choose the slot that matches the control:

| Slot         | Scope                             | Typical integration                                            |
| ------------ | --------------------------------- | -------------------------------------------------------------- |
| `Input`      | Text, number, and checkbox fields | Native input, shadcn `Input`, or a branch to shadcn `Checkbox` |
| `Textarea`   | Multiline text fields             | Native textarea or a design-system adapter                      |
| `InputRadio` | One generated radio item          | Native-style radio item                                        |
| `Select`     | The complete select control       | shadcn/Radix `Select`                                          |
| `Option`     | One native option                 | Native selects only                                            |
| `Error`      | Generated error output            | Alert or design-system field message                           |
| `Submit`     | Generated submit control          | shadcn or custom button                                        |

Field-like slots receive:

- `field`: `name`, `value`, `error`, `invalid`, `touched`, `required`,
  `setValue(nextValue)`, and `touch()`.
- `inputProps`: the native props Ozef would render, including its inferred
  `type`, current value or checked state, accessibility attributes, and wired
  `onChange`/`onBlur` handlers.

Use one of these adapter patterns:

- **Native-compatible:** remove custom-only props and spread `inputProps` onto
  the native element or shadcn `Input`. Its handlers already update, validate,
  and touch the Ozef field.
- **Controlled composite:** for shadcn `Checkbox`, `Select`, or `RadioGroup`,
  do not spread native event handlers. Map `field.value` into `checked` or
  `value`, call `field.setValue()` from the component's change callback, and
  call `field.touch()` after interaction.

A native-style adapter looks like this:

```tsx
import type { OzefInputProps } from "ozef";
import ozef from "ozef";
import { z } from "zod";

type AppInputProps = OzefInputProps & { label: string };

function AppInput({ label, field, inputProps }: AppInputProps) {
  const { label: _label, ...nativeInputProps } = inputProps ?? {};

  return (
    <div>
      <label htmlFor={nativeInputProps.id}>{label}</label>
      <input {...nativeInputProps} />
      {field?.error ? <p role="alert">{field.error}</p> : null}
    </div>
  );
}

const Form = ozef({
  schema: z.object({ email: z.email() }),
  Input: AppInput,
});

<Form>
  <Form.Field name="email" id="email" label="Email" />
  <Form.Submit>Save</Form.Submit>
</Form>;
```

Do not spread the custom component's complete props object onto the DOM. Ozef
metadata and custom props such as `label` would leak as invalid DOM attributes.
Custom props also appear inside `inputProps`, so remove them as shown above.

For shadcn:

- Spread `inputProps` onto `Input`.
- Adapt `Checkbox` with `checked={field.value === true}` and
  `onCheckedChange={(value) => field.setValue(value === true)}`.
- Replace the `Select` slot for a shadcn Select; map `field.value` and
  `onValueChange`, and render `SelectItem` inside the adapter instead of using
  `Form.Option`.
- Build a shadcn `RadioGroup` with `Form.useField(name)`; `InputRadio` is
  item-level and does not replace the group root.
- Use `Submit` for shadcn `Button`; it receives `submitting` and a disabled
  state.
- Render an error either inline with `field.error` or through
  `<Form.Error name="..." />`, not both.

Call `field.setValue()` on change and `field.touch()` on blur.
Forward the `id` prop on a custom Error slot so Ozef can link its message
to the field. Preserve `name`,
`id`, `disabled`, `required`, `aria-invalid`, and `aria-describedby`
when translating native props into a composite control.

## Constraints

- Install Zod `^4.6.6`, React/React DOM `^19.2.0`, and Jotai `^2.4.2` alongside
  Ozef.
- By default Ozef validates on mount, change, reset and submit. Set
  `validateOn` and `revalidateOn` (after a submit attempt) to `"change"`,
  `"blur"` or `"submit"`. The latter two skip initial checks. Use
  `debounceMs` to delay change checks. Submit always runs immediately.
  Synchronous
  and asynchronous `.refine()` and `.superRefine()` checks can use
  `path: ["fieldName"]` to target a field. Other issues appear under
  `<Form.Error name="submission" />` on submit.
- Forward `onSubmit` and `onReset` through custom containers. Ozef waits for
  validation and blocks duplicate submissions. Edits invalidate pending
  validation results and make late save helpers ineffective. Unchanged
  async fields reuse their checks until reset or a fresh submit. Put
  cross-field checks on the object so they see all current values.
- Import only from `ozef`; do not depend on internal files or `dist` paths.
- When changing a form, test successful submission, invalid input behavior, and
  any custom component adapter contract.
