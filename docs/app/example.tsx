"use client";

import { useState } from "react";
import { ArrowRight, Check, RotateCcw } from "lucide-react";
import ozef from "ozef";
import { z } from "zod";

const Signup = ozef({
  schema: z.object({ email: z.email("Enter a valid email address.") }),
});

function Status({ saved }: { saved?: string }) {
  const { values, isValid, isDirty } = Signup.useForm();
  const submitted = saved && values.email === saved;
  return (
    <output className="demo-status" aria-live="polite">
      {submitted ? (
        <>
          <Check size={15} /> Accepted locally
        </>
      ) : isValid ? (
        "Valid email"
      ) : isDirty ? (
        "Waiting for a valid email"
      ) : (
        "Runs in your browser"
      )}
    </output>
  );
}

export function Example() {
  const [saved, setSaved] = useState<string>();
  return (
    <Signup
      className="not-prose demo"
      noValidate
      onSubmit={({ email }) => setSaved(email)}
      onReset={() => setSaved(undefined)}
      onChange={() => setSaved(undefined)}
    >
      <div className="demo-header">
        <span>
          <i />
          Live example
        </span>
        <button type="reset">
          <RotateCcw size={14} />
          Reset
        </button>
      </div>
      <div className="demo-body">
        <label htmlFor="signup-email">Email address</label>
        <div className="demo-row">
          <Signup.Field.Email
            id="signup-email"
            placeholder="ada@example.com"
            aria-describedby="signup-error"
          />
          <Signup.Submit>
            Submit <ArrowRight size={16} />
          </Signup.Submit>
        </div>
        <div id="signup-error" role="alert">
          <Signup.Error.Email />
        </div>
        <Status saved={saved} />
      </div>
    </Signup>
  );
}
