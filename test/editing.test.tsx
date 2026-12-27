import "@testing-library/jest-dom";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { z } from "zod";

import ozef from "../src";

test.each(["reset", "setError"] as const)(
  "a late %s cannot change a newer draft",
  async (action) => {
    const Form = ozef({ schema: z.object({ name: z.string() }) });
    let resolve!: () => void;
    const gate = new Promise<void>((done) => {
      resolve = done;
    });
    render(
      <Form
        data-testid="form"
        onSubmit={async (_, utils) => {
          await gate;
          if (action === "reset") utils.reset();
          else {
            utils.setError("name", "Taken");
            utils.setError("submission", "Please retry");
          }
        }}
      >
        <Form.Field.Name />
        <Form.Errors />
        <Form.Submit>Save</Form.Submit>
      </Form>,
    );
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "first" } });
    fireEvent.submit(screen.getByTestId("form"));
    expect(screen.getByText("Save")).toBeDisabled();
    fireEvent.change(input, { target: { value: "second" } });
    await act(async () => resolve());
    expect(input).toHaveValue("second");
    expect(screen.queryByText("Taken")).toBeNull();
    expect(screen.queryByText("Please retry")).toBeNull();
    expect(screen.getByText("Save")).toBeEnabled();
  },
);

test("initialValues stay local, bulk edits merge and reset establishes a clean record", () => {
  const Form = ozef({
    schema: z.object({ name: z.string(), age: z.number().default(18) }),
    defaults: { name: "factory" },
  });
  function Edit() {
    const form = Form.useForm();
    return (
      <>
        <output>{JSON.stringify(form.dirtyFields)}</output>
        <button type="button" onClick={() => form.setValues({ age: 38 })}>
          Edit
        </button>
        <button
          type="button"
          onClick={() => form.reset({ name: "Lin", age: 25 })}
        >
          Load
        </button>
        <button type="button" onClick={form.reset}>
          Undo
        </button>
      </>
    );
  }
  const records = (name: string) => (
    <>
      <Form initialValues={{ name }}>
        <Form.Field.Name aria-label="name" />
        <Form.Field.Age />
        <Edit />
      </Form>
      <Form>
        <Form.Field.Name aria-label="other" />
      </Form>
    </>
  );
  const { rerender } = render(records("Ada"));
  const input = screen.getByLabelText("name");
  expect(input).toHaveValue("Ada");
  expect(screen.getByLabelText("other")).toHaveValue("factory");
  fireEvent.click(screen.getByText("Edit"));
  rerender(records("new prop"));
  expect(input).toHaveValue("Ada");
  expect(screen.getByRole("spinbutton")).toHaveValue(38);
  expect(screen.getByRole("status")).toHaveTextContent('{"age":true}');
  fireEvent.click(screen.getByText("Undo"));
  expect(input).toHaveValue("Ada");
  expect(screen.getByRole("spinbutton")).toHaveValue(18);
  fireEvent.click(screen.getByText("Load"));
  expect(screen.getByRole("status")).toHaveTextContent("{}");
  fireEvent.click(screen.getByText("Edit"));
  fireEvent.click(screen.getByText("Undo"));
  expect(input).toHaveValue("Lin");
  expect(screen.getByRole("spinbutton")).toHaveValue(25);
});

test("manual errors clear individually or together and validity still follows the schema", () => {
  const Form = ozef({ schema: z.object({ name: z.string().min(3, "Short") }) });
  function Tools() {
    const form = Form.useForm();
    return (
      <>
        <output>{String(form.isValid)}</output>
        <button
          type="button"
          onClick={() => {
            form.setError("name", "Taken");
            form.setError("submission", "Retry");
          }}
        >
          Fail
        </button>
        <button type="button" onClick={() => form.clearError("name")}>
          Clear
        </button>
        <button type="button" onClick={form.clearErrors}>
          Clear all
        </button>
      </>
    );
  }
  render(
    <Form initialValues={{ name: "Ada" }}>
      <Form.Field.Name />
      <Form.Errors />
      <Tools />
    </Form>,
  );
  fireEvent.click(screen.getByText("Fail"));
  expect(screen.getByText("Taken")).toBeVisible();
  fireEvent.click(screen.getByText("Clear"));
  expect(screen.queryByText("Taken")).toBeNull();
  expect(screen.getByText("Retry")).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("false");
  fireEvent.click(screen.getByText("Clear all"));
  expect(screen.queryByText("Retry")).toBeNull();
  expect(screen.getByRole("status")).toHaveTextContent("true");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "a" } });
  fireEvent.click(screen.getByText("Clear all"));
  expect(screen.getByRole("status")).toHaveTextContent("false");
});

test("blur validation switches to change after submit, and submits parsed output", async () => {
  const check = jest.fn((value: string) => value.length >= 2);
  const Form = ozef({
    schema: z.object({
      name: z
        .string()
        .refine(check, "Short")
        .transform((s) => s.length),
    }),
    validateOn: "blur",
    revalidateOn: "change",
  });
  const submit = jest.fn((_data, utils) => utils.reset({ name: "saved" }));
  render(
    <Form data-testid="form" initialValues={{ name: "Ada" }} onSubmit={submit}>
      <Form.Field.Name />
      <Form.Error.Name />
    </Form>,
  );
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "x" } });
  expect(check).not.toHaveBeenCalled();
  fireEvent.blur(input);
  expect(check).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Short")).toBeVisible();
  fireEvent.submit(screen.getByTestId("form"));
  expect(submit).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "next" } });
  expect(check).toHaveBeenCalledTimes(3);
  expect(screen.queryByText("Short")).toBeNull();
  await act(async () => {
    fireEvent.submit(screen.getByTestId("form"));
  });
  expect(submit).toHaveBeenCalledWith({ name: 4 }, expect.any(Object));
  expect(input).toHaveValue("saved");
});

test("submit-only validation skips mount, edit, blur and reset", () => {
  const check = jest.fn(() => false);
  const Form = ozef({
    schema: z.object({ name: z.string().refine(check, "Bad") }),
    validateOn: "submit",
  });
  render(
    <Form data-testid="form" initialValues={{ name: "Ada" }}>
      <Form.Field.Name />
      <Form.Errors />
      <button type="reset">Reset</button>
    </Form>,
  );
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "new" } });
  fireEvent.blur(input);
  expect(check).not.toHaveBeenCalled();
  fireEvent.submit(screen.getByTestId("form"));
  expect(screen.getByText("Bad")).toBeVisible();
  fireEvent.change(input, { target: { value: "more" } });
  fireEvent.click(screen.getByText("Reset"));
  expect(check).toHaveBeenCalledTimes(1);
});

test("debounced changes coalesce, submit flushes immediately and reset/unmount cancel timers", async () => {
  jest.useFakeTimers();
  try {
    const check = jest.fn(() => true);
    const submit = jest.fn();
    const Form = ozef({
      schema: z.object({ name: z.string().refine(check) }),
      debounceMs: 300,
    });
    const { unmount } = render(
      <Form data-testid="form" onSubmit={submit}>
        <Form.Field.Name />
        <button type="reset">Reset</button>
      </Form>,
    );
    const change = (value: string) =>
      fireEvent.change(screen.getByRole("textbox"), { target: { value } });
    change("a");
    act(() => {
      jest.advanceTimersByTime(200);
    });
    change("ab");
    act(() => {
      jest.advanceTimersByTime(299);
    });
    expect(check).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(check).toHaveBeenCalledTimes(1);
    change("abc");
    await act(async () => {
      fireEvent.submit(screen.getByTestId("form"));
    });
    expect(submit).toHaveBeenCalledWith({ name: "abc" }, expect.any(Object));
    act(() => {
      jest.advanceTimersByTime(300);
    });
    expect(check).toHaveBeenCalledTimes(2);
    change("abcd");
    fireEvent.click(screen.getByText("Reset"));
    act(() => {
      jest.advanceTimersByTime(300);
    });
    change("abcde");
    unmount();
    act(() => {
      jest.advanceTimersByTime(300);
    });
    expect(check).toHaveBeenCalledTimes(2);
  } finally {
    jest.useRealTimers();
  }
});

test("submit refreshes cached fields while sharing the latest pending check", async () => {
  let resolve!: (ok: boolean) => void;
  const gate = new Promise<boolean>((done) => {
    resolve = done;
  });
  const user = jest.fn(async () => true).mockResolvedValueOnce(false);
  const alias = jest.fn(() => gate);
  const Form = ozef({
    schema: z.object({
      user: z.string().refine(user, "Taken"),
      alias: z.string().refine(alias).optional(),
    }),
  });
  const submit = jest.fn();
  await act(async () => {
    render(
      <Form
        aria-label="profile"
        initialValues={{ user: "Ada" }}
        onSubmit={submit}
      >
        <Form.Field.Alias />
        <Form.Errors />
      </Form>,
    );
  });
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Grace" } });
  fireEvent.submit(screen.getByRole("form"));
  expect(user).toHaveBeenCalledTimes(2);
  expect(alias).toHaveBeenCalledTimes(1);
  expect(submit).not.toHaveBeenCalled();
  await act(async () => resolve(true));
  expect(submit).toHaveBeenCalledWith(
    { user: "Ada", alias: "Grace" },
    expect.any(Object),
  );
});

test("validation ignores a late result even before the next blur", async () => {
  let resolve!: (ok: boolean) => void;
  const gate = new Promise<boolean>((done) => {
    resolve = done;
  });
  const Form = ozef({
    schema: z.object({ name: z.string().refine(() => gate, "Taken") }),
    validateOn: "blur",
  });
  render(
    <Form initialValues={{ name: "Ada" }}>
      <Form.Field.Name />
      <Form.Errors />
    </Form>,
  );
  const input = screen.getByRole("textbox");
  fireEvent.blur(input);
  fireEvent.change(input, { target: { value: "Grace" } });
  await act(async () => resolve(false));
  expect(screen.queryByText("Taken")).toBeNull();
});

test("transformed fields use the source controls and submit the output", async () => {
  const Form = ozef({
    schema: z.object({
      age: z.number().transform(String).optional(),
      email: z.email().transform((s) => s.toUpperCase()),
      backup: z
        .string()
        .email()
        .transform((s) => s.toLowerCase())
        .nullable(),
    }),
  });
  const submit = jest.fn();
  render(
    <Form
      aria-label="profile"
      initialValues={{ email: "me@example.org", backup: null }}
      onSubmit={submit}
    >
      <Form.Field.Age />
      <Form.Field.Email aria-label="Email" />
      <Form.Field.Backup aria-label="Backup" />
    </Form>,
  );
  expect(screen.getByLabelText("Email")).toHaveAttribute("type", "email");
  expect(screen.getByLabelText("Backup")).toHaveAttribute("type", "email");
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "18" } });
  expect(Form.Field.Age.getValue()).toBe(18);
  await act(async () => {
    fireEvent.submit(screen.getByRole("form"));
  });
  expect(submit).toHaveBeenCalledWith(
    { age: "18", email: "ME@EXAMPLE.ORG", backup: null },
    expect.any(Object),
  );
});
