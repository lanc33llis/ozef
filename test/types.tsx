import { z } from "zod";

import ozef from "../src";

const Form = ozef({
  schema: z.object({
    length: z.string().transform((s) => s.length),
    tier: z.enum(["free", "pro"]).optional(),
    color: z.union([z.literal("red"), z.literal("blue")]).nullable(),
  }),
  defaults: { length: "text" },
});

export function TypeChecks() {
  const field = Form.useField("length");
  const form = Form.useForm();
  field.setValue("abc");
  form.setValues({ length: "abc" });
  form.reset({ length: "abc" });
  // @ts-expect-error the field expects the input, not the transformed output
  field.setValue(123);
  // @ts-expect-error an unset field can be undefined
  const missing: string = Form.Field.Length.getValue();
  // @ts-expect-error generated value hooks can also be undefined
  const unset: string = Form.Field.Length.useValue();
  void missing;
  void unset;
  // @ts-expect-error invalid enum choice
  const bad = <Form.Radio name="tier" value="red" />;
  // @ts-expect-error options must belong to this field
  const wrong = <Form.Option name="color" value="free" />;
  // @ts-expect-error ordinary strings have no finite choices
  const plain = <Form.Radio name="length" value="x" />;
  void bad;
  void wrong;
  void plain;
  return (
    <Form
      initialValues={{ length: "abc" }}
      onSubmit={(data, utils) => {
        data.length.toFixed();
        // @ts-expect-error submit gets a number
        data.length.toUpperCase();
        utils.reset({ length: "abc" });
      }}
    >
      <Form.Field.Tier.Free />
      <Form.Radio name="tier" value="free" />
      <Form.Option name="tier" value="pro" />
      <Form.Option name="color" value="red" />
    </Form>
  );
}

const Controls = ozef({
  schema: z.object({
    name: z.string(),
    enabled: z.boolean(),
    slug: z.templateLiteral(["prefix-", z.string()]).optional(),
    size: z.enum(["small", "large"]),
  }),
});

export function ControlTypes() {
  // @ts-expect-error a checkbox cannot be rendered as a textarea
  const checkbox = <Controls.Field.Enabled as="textarea" />;
  // @ts-expect-error a plain string provides no choices for a select
  const select = <Controls.Field name="name" as="select" />;
  // @ts-expect-error the enum needs a choice control
  const tier = <Controls.Field.Size as="textarea" />;
  // @ts-expect-error a template literal does not supply a list of options
  const slug = <Controls.Option name="slug" value="prefix-test" />;
  void slug;
  void checkbox;
  void select;
  void tier;
  return (
    <>
      <Controls.Field.Slug as="textarea" />
      <Controls.Field.Name
        as="textarea"
        onChange={(event) => event.currentTarget.rows}
      />
      <Controls.Field
        name="size"
        as="select"
        onChange={(event) => event.currentTarget.selectedIndex}
      />
    </>
  );
}
