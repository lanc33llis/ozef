import ozef, { type OzefInputProps } from "ozef";
import { createRoot } from "react-dom/client";
import { z } from "zod";

import "./styles.css";

type TextInputProps = OzefInputProps & {
  label: string;
};

function TextInput({ label, field, inputProps }: TextInputProps) {
  const { label: _label, ...nativeProps } = inputProps;
  if (nativeProps.type === "checkbox") return <input {...nativeProps} />;
  return (
    <label className="field">
      <span>{label}</span>
      <input
        {...nativeProps}
        className={field?.invalid ? "control control-error" : "control"}
      />
    </label>
  );
}

const ExampleForm = ozef({
  schema: z.object({
    name: z
      .string()
      .min(2, "Name is too short")
      .refine(async (name) => {
        // Simulate an availability check without sending input to a server.
        await new Promise((resolve) => setTimeout(resolve, 250));
        return name.toLowerCase() !== "admin";
      }, "That name is reserved"),
    age: z.number().min(1, "Age is required"),
    plan: z.enum(["starter", "pro"]),
    color: z.enum(["red", "blue"]),
    bio: z.string().max(160, "Use 160 characters or fewer."),
    terms: z
      .boolean()
      .default(false)
      .refine(Boolean, "Accept the terms to continue"),
  }),
  debounceMs: 300,
  Input: TextInput,
  Error: ({ error, id }) => (
    <span id={id} className="error">
      {error}
    </span>
  ),
});

function Toolbar() {
  const form = ExampleForm.useForm();
  const name = ExampleForm.useField("name");
  const status = form.isValidating
    ? "Checking…"
    : form.submitting
      ? "Saving…"
      : form.isValid
        ? "Ready to save"
        : "Incomplete";

  return (
    <div className="toolbar">
      <button type="button" onClick={() => name.setValue("Grace")}>
        Use Grace
      </button>
      <button type="button" onClick={form.reset}>
        Reset
      </button>
      <output>
        {status}
        {form.isDirty &&
          ` · Changed: ${Object.keys(form.dirtyFields).join(", ")}`}
      </output>
    </div>
  );
}

function App() {
  return (
    <main>
      <h1>Edit profile</h1>
      <ExampleForm
        initialValues={{
          name: "Ada",
          age: 36,
          plan: "starter",
          color: "red",
          bio: "I write about mathematics.",
        }}
        onSubmit={async (data, utils) => {
          await new Promise((resolve) => setTimeout(resolve, 300));
          // Simulate saving the profile and accepting it as the new baseline.
          utils.reset(data);
        }}
      >
        <ExampleForm.Field
          name="name"
          label="Name"
          aria-describedby="name-hint"
        />
        <ExampleForm.Error name="name" />
        <small id="name-hint">
          Try “admin” to see an async validation error.
        </small>
        <ExampleForm.Field name="age" label="Age" />
        <ExampleForm.Error name="age" />
        <label className="field">
          <span>About me</span>
          <ExampleForm.Field.Bio as="textarea" rows={3} className="control" />
        </label>
        <ExampleForm.Error.Bio />

        <fieldset>
          <legend>Plan</legend>
          <label>
            <ExampleForm.Radio name="plan" value="starter" />
            Starter
          </label>
          <label>
            <ExampleForm.Radio name="plan" value="pro" />
            Pro
          </label>
          <ExampleForm.Error name="plan" />
        </fieldset>

        <label className="field">
          <span>Theme color</span>
          <ExampleForm.Field.Color as="select" className="control" />
        </label>

        <label className="check">
          <ExampleForm.Field name="terms" />I accept the terms
        </label>
        <ExampleForm.Error name="terms" />

        <ExampleForm.Error name="submission" />
        <Toolbar />
        <ExampleForm.Submit>Save</ExampleForm.Submit>
      </ExampleForm>
    </main>
  );
}

const root = document.getElementById("root");

if (!root) {
  throw new Error("Root element not found");
}

createRoot(root).render(<App />);
