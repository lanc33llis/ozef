import "@testing-library/jest-dom";
import { atom, createStore, Provider, useAtom } from "jotai";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ComponentProps } from "react";
import { z } from "zod";
import ozef from "../src";

test("Two instances can edit different records", () => {
  const Form = ozef({ schema: z.object({ name: z.string() }) });
  render(
    <>
      <Form>
        <Form.Field.Name aria-label="first" />
      </Form>
      <Form>
        <Form.Field.Name aria-label="second" />
      </Form>
    </>,
  );
  fireEvent.change(screen.getByLabelText("first"), {
    target: { value: "Ada" },
  });
  expect(screen.getByLabelText("second")).toHaveValue("");
});

test("Reset clears submitted status", () => {
  const Form = ozef({ schema: z.object({ name: z.string() }) });
  function State() {
    const { submitted, reset } = Form.useForm();
    return (
      <button type="button" onClick={reset}>
        {String(submitted)}
      </button>
    );
  }
  render(
    <Form data-testid="form">
      <Form.Field.Name />
      <State />
    </Form>,
  );
  fireEvent.submit(screen.getByTestId("form"));
  expect(screen.getByRole("button")).toHaveTextContent("true");
  fireEvent.click(screen.getByRole("button"));
  expect(screen.getByRole("button")).toHaveTextContent("false");
});

test("A pending submission suppresses a duplicate submit event", () => {
  const Form = ozef({ schema: z.object({}) });
  const submit = jest.fn(() => new Promise<void>(() => {}));
  render(
    <Form data-testid="form" onSubmit={submit}>
      <Form.Submit>Send</Form.Submit>
    </Form>,
  );
  fireEvent.submit(screen.getByTestId("form"));
  fireEvent.submit(screen.getByTestId("form"));
  expect(submit).toHaveBeenCalledTimes(1);
});

test("A custom form wrapper validates before submitting", async () => {
  const Form = ozef({
    schema: z.object({ email: z.email() }),
    Container: (props: ComponentProps<"form">) => <form {...props} />,
  });
  const submit = jest.fn();
  render(
    <Form data-testid="form" onSubmit={submit}>
      <Form.Field.Email />
    </Form>,
  );
  fireEvent.submit(screen.getByTestId("form"));
  expect(submit).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "ada@example.com" },
  });
  await act(async () => {
    expect(fireEvent.submit(screen.getByTestId("form"))).toBe(false);
  });
  expect(submit).toHaveBeenCalledWith(
    { email: "ada@example.com" },
    expect.objectContaining({ reset: expect.any(Function) }),
  );
});

test("Checkbox reflects the schema default that will be submitted", () => {
  const Form = ozef({
    schema: z.object({ enabled: z.boolean().default(true) }),
  });
  render(
    <Form>
      <Form.Field.Enabled />
    </Form>,
  );
  expect(screen.getByRole("checkbox")).toBeChecked();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test("field validation ignores late responses, including after a reset", async () => {
  const first = deferred<boolean>();
  const second = deferred<boolean>();
  const third = deferred<boolean>();
  const check = jest.fn((name: string) =>
    name === "first"
      ? first.promise
      : name === "second"
        ? second.promise
        : third.promise,
  );
  const Form = ozef({
    schema: z.object({ username: z.string().refine(check, "Taken") }),
  });
  function Status() {
    const { isValidating, isValid, reset } = Form.useForm();
    return (
      <button type="button" onClick={reset}>
        {isValidating ? "checking" : isValid ? "valid" : "invalid"}
      </button>
    );
  }
  render(
    <Form>
      <Form.Field.Username />
      <Form.Error.Username />
      <Status />
    </Form>,
  );
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "first" } });
  fireEvent.blur(input);
  expect(screen.getByRole("button")).toHaveTextContent("checking");
  fireEvent.change(input, { target: { value: "second" } });
  await act(async () => second.resolve(true));
  expect(screen.getByRole("button")).toHaveTextContent(/^valid$/);
  await act(async () => first.resolve(false));
  expect(screen.queryByText("Taken")).toBeNull();
  expect(check).toHaveBeenCalledTimes(2);
  fireEvent.change(input, { target: { value: "third" } });
  fireEvent.click(screen.getByRole("button"));
  await act(async () => third.resolve(false));
  expect(screen.getByRole("button")).toHaveTextContent(/^invalid$/);
  expect(screen.queryByText("Taken")).toBeNull();
  expect(input).toHaveValue("");
});

test("async field errors are visible on blur and block submit", async () => {
  const Form = ozef({
    schema: z.object({
      name: z.string().refine(async (name) => name !== "admin", "Reserved"),
    }),
  });
  const submit = jest.fn();
  render(
    <Form data-testid="form" onSubmit={submit}>
      <Form.Field.Name />
      <Form.Error.Name />
      <Form.Submit />
    </Form>,
  );
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "admin" } });
  fireEvent.blur(input);
  expect(await screen.findByText("Reserved")).toBeInTheDocument();
  await act(async () => {
    fireEvent.submit(screen.getByTestId("form"));
  });
  expect(submit).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "ok" } });
  fireEvent.submit(screen.getByTestId("form"));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(submit.mock.calls[0][0]).toEqual({ name: "ok" });
  expect(screen.queryByText("Reserved")).toBeNull();
});

test("async object validation locks submission and cancels stale submissions on edit", async () => {
  const gate = deferred<boolean>();
  const submit = jest.fn();
  const Form = ozef({
    schema: z
      .object({ code: z.string() })
      .refine(
        async ({ code }) => (code === "old" ? gate.promise : code === "new"),
        "Invalid code",
      ),
  });
  render(
    <Form data-testid="form" onSubmit={submit}>
      <Form.Field.Code />
      <Form.Error.Submission />
      <Form.Submit>Send</Form.Submit>
    </Form>,
  );
  const input = screen.getByRole("textbox");
  const form = screen.getByTestId("form");
  fireEvent.change(input, { target: { value: "old" } });
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(screen.getByRole("button")).toBeDisabled();
  fireEvent.change(input, { target: { value: "bad" } });
  await act(async () => gate.resolve(true));
  expect(submit).not.toHaveBeenCalled();
  expect(screen.getByRole("button")).toBeEnabled();
  fireEvent.submit(form);
  expect(await screen.findByText("Invalid code")).toBeInTheDocument();
  expect(submit).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "new" } });
  fireEvent.submit(form);
  fireEvent.submit(form);
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(submit.mock.calls[0][0]).toEqual({ code: "new" });
});

test("dirty fields follow edits and reversions, validity includes cross-field rules and manual errors", () => {
  const Form = ozef({
    schema: z
      .object({ a: z.string().default("x"), b: z.string() })
      .refine(({ a, b }) => a === b),
    defaults: { b: "x" },
  });
  function Status() {
    const form = Form.useForm();
    return (
      <>
        <output>
          {JSON.stringify([
            form.isDirty,
            form.dirtyFields,
            form.isValid,
            form.isValidating,
          ])}
        </output>
        <button type="button" onClick={() => form.setValue("b", "y")}>
          Set
        </button>
        <button
          type="button"
          onClick={() => form.setError("b", "Server error")}
        >
          Error
        </button>
        <button type="button" onClick={form.reset}>
          Reset
        </button>
      </>
    );
  }
  render(
    <Form>
      <Form.Field.A aria-label="a" />
      <Form.Field.B aria-label="b" />
      <Status />
    </Form>,
  );
  const status = screen.getByRole("status");
  expect(status).toHaveTextContent("[false,{},true,false]");
  fireEvent.click(screen.getByText("Set"));
  expect(status).toHaveTextContent('[true,{"b":true},false,false]');
  fireEvent.change(screen.getByLabelText("a"), { target: { value: "y" } });
  expect(status).toHaveTextContent('"a":true');
  expect(status).toHaveTextContent('"b":true');
  expect(status).toHaveTextContent("true,false]");
  fireEvent.change(screen.getByLabelText("a"), { target: { value: "x" } });
  fireEvent.change(screen.getByLabelText("b"), { target: { value: "x" } });
  expect(status).toHaveTextContent("[false,{},true,false]");
  fireEvent.click(screen.getByText("Error"));
  expect(status).toHaveTextContent("[false,{},false,false]");
  fireEvent.click(screen.getByText("Reset"));
  expect(screen.getByLabelText("a")).toHaveValue("x");
  expect(screen.getByLabelText("b")).toHaveValue("");
  expect(status).toHaveTextContent("[false,{},false,false]");
});

test("editing one field skips unrelated controls, errors, and hook readers", () => {
  const rendered = jest.fn();
  const Form = ozef({
    schema: z.object({ a: z.string().min(2), b: z.string().min(2) }),
    Input: ({ field, inputProps }) => {
      rendered(field?.name);
      return <input {...inputProps} />;
    },
    Error: ({ error }) => {
      rendered("error");
      return <span>{error}</span>;
    },
  });
  function Reader() {
    const b = Form.useField("b");
    const value = Form.Field.B.useValue();
    rendered("reader");
    return (
      <output>
        {b.value}
        {value}
      </output>
    );
  }
  render(
    <Form>
      <Form.Field.A aria-label="a" />
      <Form.Field.B aria-label="b" />
      <Form.Error.B />
      <Reader />
    </Form>,
  );
  fireEvent.change(screen.getByLabelText("b"), { target: { value: "x" } });
  fireEvent.blur(screen.getByLabelText("b"));
  rendered.mockClear();
  fireEvent.change(screen.getByLabelText("a"), { target: { value: "y" } });
  fireEvent.blur(screen.getByLabelText("a"));
  expect(rendered).toHaveBeenCalledWith("a");
  expect(rendered).not.toHaveBeenCalledWith("b");
  expect(rendered).not.toHaveBeenCalledWith("reader");
  expect(rendered).not.toHaveBeenCalledWith("error");
});

test("Form.atom is scoped to the current instance and static helpers reject ambiguous access", () => {
  const Form = ozef({ schema: z.object({ name: z.string() }) });
  function Controls() {
    const [data, set] = useAtom(Form.atom);
    return (
      <button type="button" onClick={() => set({ name: "Ada" })}>
        {String(data.name ?? "empty")}
      </button>
    );
  }
  render(
    <>
      <Form>
        <Controls />
      </Form>
      <Form>
        <Controls />
      </Form>
    </>,
  );
  fireEvent.click(screen.getAllByRole("button")[0]!);
  expect(screen.getAllByRole("button")[0]).toHaveTextContent("Ada");
  expect(screen.getAllByRole("button")[1]).toHaveTextContent("empty");
  expect(() => Form.Field.Name.setValue("ambiguous")).toThrow(/multiple/i);
});

test("an active save stays locked across edits and failed saves allow retry", async () => {
  const gate = deferred<void>();
  const submit = jest.fn(async () => {
    await gate.promise;
    throw new Error("private error");
  });
  const Form = ozef({
    schema: z.object({ name: z.string().refine(async () => true) }),
  });
  render(
    <Form data-testid="form" onSubmit={submit}>
      <Form.Field.Name />
      <Form.Submit>Send</Form.Submit>
      <Form.Error.Submission />
    </Form>,
  );
  const form = screen.getByTestId("form");
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "a" } });
  fireEvent.submit(form);
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  fireEvent.change(input, { target: { value: "b" } });
  fireEvent.change(input, { target: { value: "c" } });
  fireEvent.submit(form);
  await act(async () => gate.resolve());
  expect(submit).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button")).toBeEnabled();
  expect(screen.getByText(/submission failed/i)).toBeInTheDocument();
  await act(async () => {
    fireEvent.submit(form);
  });
  expect(submit).toHaveBeenCalledTimes(2);
});

test("reset clears hook errors while preserving initial validity and schema defaults", () => {
  const Form = ozef({
    schema: z.object({
      email: z.email(),
      enabled: z.boolean().default(true).optional(),
    }),
    defaults: { enabled: false },
  });
  function Summary() {
    const { errors, isDirty, isValid, submitted, reset } = Form.useForm();
    return (
      <button type="button" onClick={reset}>
        {JSON.stringify([errors, isDirty, isValid, submitted])}
      </button>
    );
  }
  render(
    <Form data-testid="form">
      <Form.Field.Email />
      <Form.Field.Enabled />
      <Summary />
    </Form>,
  );
  const button = screen.getByRole("button");
  expect(button).toHaveTextContent("[{},false,false,false]");
  expect(screen.getByRole("checkbox")).not.toBeChecked();
  fireEvent.submit(screen.getByTestId("form"));
  expect(button).toHaveTextContent("email");
  fireEvent.click(button);
  expect(button).toHaveTextContent("[{},false,false,false]");
  expect(screen.getByRole("checkbox")).toBeChecked();
});

test("a native select starts clean and can return to its first option", () => {
  const Form = ozef({
    schema: z.object({ color: z.union([z.literal("red"), z.literal("blue")]) }),
  });
  function Summary() {
    const { isDirty, isValid } = Form.useForm();
    return <output>{JSON.stringify([isDirty, isValid])}</output>;
  }
  render(
    <Form>
      <Form.Field.Color>
        <Form.Field.Color.Red />
        <Form.Field.Color.Blue />
      </Form.Field.Color>
      <Summary />
    </Form>,
  );
  expect(screen.getByRole("status")).toHaveTextContent("[false,true]");
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "blue" } });
  expect(screen.getByRole("status")).toHaveTextContent("[true,true]");
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "red" } });
  expect(screen.getByRole("status")).toHaveTextContent("[false,true]");
});

test("an app atom remains shared with the parent Jotai store", () => {
  const theme = atom("light");
  const parent = createStore();
  parent.set(theme, "dark");
  const Form = ozef({ schema: z.object({}) });
  function Theme() {
    const [value, set] = useAtom(theme);
    return (
      <button type="button" onClick={() => set("light")}>
        {value}
      </button>
    );
  }
  render(
    <Provider store={parent}>
      <Form>
        <Theme />
      </Form>
    </Provider>,
  );
  expect(screen.getByRole("button")).toHaveTextContent("dark");
  fireEvent.click(screen.getByRole("button"));
  expect(parent.get(theme)).toBe("light");
});

test("rejected async refinements report a recoverable error and release the submit lock", async () => {
  const Form = ozef({
    schema: z.object({
      name: z.string().refine(async (value) => {
        if (value === "bad") throw new Error("private error");
        return true;
      }),
    }),
  });
  const submit = jest.fn();
  render(
    <Form data-testid="form" onSubmit={submit}>
      <Form.Field.Name />
      <Form.Error.Submission />
      <Form.Submit>Save</Form.Submit>
    </Form>,
  );
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "bad" } });
  fireEvent.submit(screen.getByTestId("form"));
  expect(await screen.findByText(/validation failed/i)).toBeInTheDocument();
  expect(screen.getByRole("button")).toBeEnabled();
  expect(submit).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "good" } });
  fireEvent.submit(screen.getByTestId("form"));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
});

test("native reset honors cancellation and clears submission state", () => {
  const Form = ozef({ schema: z.object({ name: z.string().min(2, "Short") }) });
  const onReset = jest
    .fn()
    .mockImplementationOnce((event) => event.preventDefault());
  render(
    <Form onReset={onReset} data-testid="form">
      <Form.Field.Name />
      <Form.Error.Name />
      <button type="reset">Clear</button>
    </Form>,
  );
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "a" } });
  fireEvent.submit(screen.getByTestId("form"));
  const reset = screen.getByText("Clear");
  fireEvent.click(reset);
  expect(input).toHaveValue("a");
  expect(screen.getByText("Short")).toBeInTheDocument();
  fireEvent.click(reset);
  expect(input).toHaveValue("");
  expect(screen.queryByText("Short")).toBeNull();
});

test("a reset prevents late saves from changing a newer submission", async () => {
  const first = deferred<void>();
  const second = deferred<void>();
  const Form = ozef({ schema: z.object({}) });
  let attempts = 0;
  render(
    <Form
      data-testid="form"
      onSubmit={async (_, utils) => {
        if (++attempts === 1) {
          await first.promise;
          utils.setError("submission", "Old error");
          utils.reset();
        } else {
          await second.promise;
        }
      }}
    >
      <Form.Error.Submission />
      <button type="reset">Reset</button>
      <Form.Submit>Save</Form.Submit>
    </Form>,
  );
  const form = screen.getByTestId("form");
  fireEvent.submit(form);
  fireEvent.click(screen.getByText("Reset"));
  fireEvent.submit(form);
  await act(async () => first.resolve());
  expect(screen.queryByText("Old error")).toBeNull();
  expect(screen.getByText("Save")).toBeDisabled();
  await act(async () => second.resolve());
  expect(screen.getByText("Save")).toBeEnabled();
});

test("wrapped defaults appear in native controls and the submit payload", async () => {
  const submit = jest.fn();
  const Form = ozef({
    schema: z.object({
      count: z.number().default(0).nullable(),
      tier: z.enum(["free", "pro"]).default("pro"),
      color: z.union([z.literal("red"), z.literal("blue")]).default("blue"),
    }),
  });
  render(
    <Form data-testid="form" onSubmit={submit}>
      <Form.Field.Count />
      <Form.Radio name="tier" value="pro" />
      <Form.Field.Color>
        <Form.Option name="color" value="red" />
        <Form.Option name="color" value="blue" />
      </Form.Field.Color>
    </Form>,
  );
  expect(screen.getByRole("spinbutton")).toHaveValue(0);
  expect(screen.getByRole("radio")).toBeChecked();
  expect(screen.getByRole("combobox")).toHaveValue("blue");
  await act(async () => {
    fireEvent.submit(screen.getByTestId("form"));
  });
  expect(submit.mock.calls[0][0]).toEqual({
    count: 0,
    tier: "pro",
    color: "blue",
  });
});
