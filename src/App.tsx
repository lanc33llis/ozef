import { z } from "zod";

import ozef from "./";

const TestForm = ozef({
  schema: z.object({
    something: z.boolean(),
    else: z.string().min(0).max(10),
  }),
  Submit: () => {
    return <button type="submit">submit</button>;
  },
  Error: ({ error }) => <p>{error}</p>,
  defaults: {
    something: true,
    else: "123",
  },
});

const App = () => {
  return (
    <main>
      <TestForm
        onSubmit={(vals) => {
          console.log(vals);
          console.log("Submitted");
        }}
      >
        <TestForm.Field.Something />
        <TestForm.Error.Something />
        <TestForm.Field.Else />
        <TestForm.Error.Else />
        <TestForm.Event.Submit />
        <TestForm.Error.Submission />
      </TestForm>
    </main>
  );
};

export default App;
