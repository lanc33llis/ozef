import type { ReactNode } from "react";
import type { Metadata } from "next";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";

import { source } from "../lib/source";
import { Provider } from "./provider";

import "./global.css";

export const metadata: Metadata = {
  title: { default: "Ozef", template: "%s · Ozef" },
  description: "Build typed React forms with Zod and Jotai.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={GeistSans.variable + " " + GeistMono.variable}
      suppressHydrationWarning
    >
      <body>
        <Provider>
          <DocsLayout
            tree={source.getPageTree()}
            nav={{
              title: (
                <span className="brand">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 32 32"
                    width="29"
                    height="29"
                  >
                    <path
                      d="M17 4a12 12 0 1 0 11 12"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="5"
                      strokeLinecap="round"
                    />
                    <path
                      d="m12 14 4 4L28 5"
                      stroke="currentColor"
                      strokeWidth="4.5"
                      fill="none"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  Ozef
                </span>
              ),
            }}
            githubUrl="https://github.com/lanc33llis/ozef"
            links={[
              {
                text: "npm",
                url: "https://www.npmjs.com/package/ozef",
                external: true,
              },
            ]}
          >
            {children}
          </DocsLayout>
        </Provider>
      </body>
    </html>
  );
}
