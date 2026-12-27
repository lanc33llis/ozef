import "@testing-library/jest-dom";

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { z } from "zod";

import ozef from "../src";

test("explicit input types and native textareas preserve form wiring", async () => {
  const Form = ozef({
    schema: z.object({
      password: z.string(),
      bio: z.string().min(3, "Too short").optional(),
    }),
  });
  const onChange = jest.fn();
  const onBlur = jest.fn();
  const submit = jest.fn();
  render(
    <Form aria-label="account" onSubmit={submit}>
      <Form.Field.Password type="password" aria-label="Password" />
      <Form.Field
        name="bio"
        as="textarea"
        rows={5}
        aria-label="Bio"
        onChange={onChange}
        onBlur={onBlur}
      />
      <Form.Error.Bio />
    </Form>,
  );
  const password = screen.getByLabelText("Password");
  const bio = screen.getByLabelText("Bio");
  expect(password).toHaveAttribute("type", "password");
  expect(bio.tagName).toBe("TEXTAREA");
  expect(bio).toHaveAttribute("rows", "5");
  expect(bio).not.toHaveAttribute("as");
  expect(bio).not.toHaveAttribute("type");
  fireEvent.change(password, { target: { value: "secret" } });
  fireEvent.change(bio, { target: { value: "me" } });
  fireEvent.blur(bio);
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onBlur).toHaveBeenCalledTimes(1);
  expect(bio).toHaveAccessibleDescription("Too short");
  fireEvent.change(bio, { target: { value: "one\ntwo" } });
  await act(async () => {
    fireEvent.submit(screen.getByRole("form"));
  });
  expect(submit.mock.calls[0][0]).toEqual({
    password: "secret",
    bio: "one\ntwo",
  });
});

test("custom textareas receive native props, controller metadata and linked errors", () => {
  const Form = ozef({
    schema: z.object({ notes: z.string().min(2, "More").default("x") }),
    Textarea: ({ inputProps, field }) => (
      <textarea {...inputProps} data-error={field?.error} />
    ),
    Error: ({ error, id }) => <p id={id}>{error}</p>,
  });
  render(
    <Form>
      <Form.Field.Notes
        as="textarea"
        aria-describedby="hint"
        rows={3}
        errorClassName="invalid"
      />
      <span id="hint">Hint</span>
      <Form.Error name="notes" id="message" />
    </Form>,
  );
  const notes = screen.getByRole("textbox");
  expect(notes).toHaveValue("x");
  expect(notes).toHaveAttribute("aria-describedby", "hint");
  fireEvent.blur(notes);
  expect(notes).toHaveAttribute("data-error", "More");
  expect(notes).toHaveClass("invalid");
  expect(notes).toHaveAttribute("aria-describedby", "hint message");
  expect(notes).toHaveAccessibleDescription("Hint More");
  fireEvent.change(notes, { target: { value: "ok" } });
  expect(notes).toHaveAttribute("aria-describedby", "hint");
});

test("enum fields support select, automatic options, explicit labels and the original radios", async () => {
  const Form = ozef({
    schema: z.object({ size: z.enum(["small", "large"]).optional() }),
  });
  const submit = jest.fn();
  render(
    <>
      <Form aria-label="auto" onSubmit={submit}>
        <Form.Field.Size as="select" aria-label="Size" />
      </Form>
      <Form aria-label="manual" onSubmit={submit}>
        <Form.Field name="size" as="select" aria-label="Labelled">
          <Form.Option name="size" value="large">
            Big
          </Form.Option>
          <Form.Option name="size" value="small">
            Little
          </Form.Option>
        </Form.Field>
      </Form>
      <Form>
        <Form.Field.Size>
          <Form.Radio name="size" value="small" />
        </Form.Field.Size>
      </Form>
    </>,
  );
  const size = screen.getByLabelText("Size");
  expect(size).toHaveValue("small");
  expect(size).not.toHaveAttribute("as");
  expect(
    within(size).getByRole("option", { name: "large" }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Labelled")).toHaveDisplayValue("Big");
  expect(screen.getByRole("radio")).not.toBeChecked();
  fireEvent.change(size, { target: { value: "large" } });
  await act(async () => {
    fireEvent.submit(screen.getByRole("form", { name: "auto" }));
    fireEvent.submit(screen.getByRole("form", { name: "manual" }));
  });
  expect(submit.mock.calls.map(([data]) => data)).toEqual([
    { size: "large" },
    { size: "large" },
  ]);
});

test("mounted error IDs are stable, scoped to each form and removed on unmount", () => {
  const Form = ozef({
    schema: z.object({ name: z.string().min(2, "Short").default("x") }),
    Input: ({ inputProps }) => <input {...inputProps} />,
  });
  function Fields({ show }: { show: boolean }) {
    return (
      <Form>
        <Form.Field.Name />
        {show && <Form.Error.Name />}
      </Form>
    );
  }
  const tree = (show: boolean) => (
    <>
      <Fields show={show} />
      <Fields show />
    </>
  );
  const { rerender } = render(tree(true));
  const [first, second] = screen.getAllByRole("textbox") as [
    HTMLElement,
    HTMLElement,
  ];
  fireEvent.blur(first);
  fireEvent.blur(second);
  expect(first).toHaveAccessibleDescription("Short");
  expect(second).toHaveAccessibleDescription("Short");
  const id = first.getAttribute("aria-describedby");
  expect(id).not.toBe(second.getAttribute("aria-describedby"));
  fireEvent.change(first, { target: { value: "ok" } });
  expect(first).not.toHaveAttribute("aria-describedby");
  fireEvent.change(first, { target: { value: "a" } });
  expect(first.getAttribute("aria-describedby")).toBe(id);
  rerender(tree(false));
  expect(first).not.toHaveAttribute("aria-describedby");
  expect(second).toHaveAccessibleDescription("Short");
});

test("the error summary links checkboxes, radio controls and selects", () => {
  const Form = ozef({
    schema: z.object({
      accept: z.boolean().refine(Boolean, "Accept"),
      plan: z.enum(["free", "pro"], { error: "Pick one" }),
      color: z
        .union([z.literal("red"), z.literal("blue")])
        .refine((v): boolean => v !== "red", "Pick blue"),
    }),
  });
  render(
    <Form aria-label="choices">
      <Form.Field.Accept />
      <Form.Field.Plan>
        <Form.Field.Plan.Free />
      </Form.Field.Plan>
      <Form.Field.Color>
        <Form.Field.Color.Red />
        <Form.Field.Color.Blue />
      </Form.Field.Color>
      <Form.Errors />
    </Form>,
  );
  fireEvent.submit(screen.getByRole("form"));
  expect(screen.getByRole("checkbox")).toHaveAccessibleDescription("Accept");
  expect(screen.getByRole("radio")).toHaveAccessibleDescription("Pick one");
  expect(screen.getByRole("radiogroup")).toHaveAccessibleDescription(
    "Pick one",
  );
  expect(screen.getByRole("combobox")).toHaveAccessibleDescription("Pick blue");
});
