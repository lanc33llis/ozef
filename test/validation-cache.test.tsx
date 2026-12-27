import "@testing-library/jest-dom";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { z } from "zod";

import ozef from "../src";
import { createValidator } from "../src/schema";

test("editing another input reuses an async field check while object rules stay live", async () => {
  const available = jest.fn(async () => true);
  const Form = ozef({
    schema: z
      .object({
        username: z.string().refine(available).optional(),
        alias: z.string(),
      })
      .refine(({ username, alias }) => username !== alias, {
        path: ["alias"],
        message: "Pick a different alias",
      }),
    defaults: { username: "Ada", alias: "Bob" },
  });
  const submit = jest.fn();
  render(
    <Form data-testid="form" onSubmit={submit}>
      <Form.Field.Username aria-label="Username" />
      <Form.Field.Alias aria-label="Alias" />
      <Form.Error.Alias />
    </Form>,
  );
  const alias = screen.getByLabelText("Alias");
  fireEvent.change(alias, { target: { value: "Ada" } });
  fireEvent.blur(alias);
  expect(await screen.findByText("Pick a different alias")).toBeVisible();
  await act(async () => {
    fireEvent.change(alias, { target: { value: "Grace" } });
  });
  expect(screen.queryByText("Pick a different alias")).toBeNull();
  expect(available).toHaveBeenCalledTimes(1);

  await act(async () => {
    fireEvent.submit(screen.getByTestId("form"));
  });
  expect(available).toHaveBeenCalledTimes(2);
  expect(submit.mock.calls[0][0]).toEqual({ username: "Ada", alias: "Grace" });
});

test("reset rechecks unchanged async defaults and forms do not share results", async () => {
  const available = jest.fn(async () => true);
  const Form = ozef({
    schema: z.object({ user: z.string().refine(available).default("Ada") }),
  });
  await act(async () => {
    render(
      <>
        <Form>
          <button type="reset">Reset</button>
        </Form>
        <Form />
      </>,
    );
  });
  expect(available).toHaveBeenCalledTimes(2);
  await act(async () => {
    fireEvent.click(screen.getByText("Reset"));
  });
  expect(available).toHaveBeenCalledTimes(3);
});

test("pending and resolved issues retain their paths without changing the user's schema", async () => {
  let finish!: (value: boolean) => void;
  const pending = new Promise<boolean>((resolve) => {
    finish = resolve;
  });
  const check = jest.fn(() => pending);
  const schema = z.strictObject({
    email: z.email().refine(check, { error: (issue) => issue.path?.join(".") }),
    note: z.string(),
  });
  const validate = createValidator(schema);
  const email = "ada@example.com";
  const first = validate({ email, note: "a" });
  const second = validate({ email, note: "ab" });
  expect(check).toHaveBeenCalledTimes(1);
  finish(false);
  const error = { success: false, errors: { email: "email" } };
  expect(await first).toEqual(error);
  expect(await second).toEqual(error);
  expect(await validate({ email, note: "abc" })).toEqual(error);
  expect(check).toHaveBeenCalledTimes(1);

  await schema.safeParseAsync({ email, note: "abc" });
  expect(check).toHaveBeenCalledTimes(2);
});

test("a rejected check can be retried and late responses cannot displace newer results", async () => {
  let reject!: (error: Error) => void;
  const late = new Promise<boolean>((_, fail) => {
    reject = fail;
  });
  const available = jest
    .fn(async () => true)
    .mockRejectedValueOnce(new Error("offline"))
    .mockReturnValueOnce(late);
  const validate = createValidator(
    z.looseObject({ user: z.string().refine(available).nullable() }),
  );
  await expect(validate({ user: "Ada" })).rejects.toThrow("offline");
  const previous = validate({ user: "Ada" });
  expect(await validate({ user: "Grace" })).toMatchObject({ success: true });
  reject(new Error("timeout"));
  await expect(previous).rejects.toThrow("timeout");
  expect(await validate({ user: "Grace" })).toMatchObject({ success: true });
  expect(available).toHaveBeenCalledTimes(3);
  await validate({ user: null });
  await validate({ user: "Grace" });
  expect(available).toHaveBeenCalledTimes(4);
});

test("submission refreshes settled checks and keeps the pending check for the same value", async () => {
  let finish!: (available: boolean) => void;
  const pending = new Promise<boolean>((resolve) => {
    finish = resolve;
  });
  const checkUser = jest.fn(async () => true).mockResolvedValueOnce(false);
  const checkAlias = jest.fn(() => pending);
  const submit = jest.fn();
  const Form = ozef({
    schema: z.object({
      user: z.string().refine(checkUser, "Taken"),
      alias: z.string().refine(checkAlias).optional(),
    }),
  });
  await act(async () => {
    render(
      <Form
        data-testid="form"
        initialValues={{ user: "Ada" }}
        onSubmit={submit}
      >
        <Form.Field.Alias />
        <Form.Error.User />
      </Form>,
    );
  });
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Grace" } });
  expect(checkUser).toHaveBeenCalledTimes(1);
  fireEvent.submit(screen.getByTestId("form"));
  expect(checkUser).toHaveBeenCalledTimes(2);
  expect(checkAlias).toHaveBeenCalledTimes(1);
  expect(submit).not.toHaveBeenCalled();
  await act(async () => finish(true));
  expect(screen.queryByText("Taken")).toBeNull();
  expect(submit.mock.calls[0][0]).toEqual({ user: "Ada", alias: "Grace" });
});
