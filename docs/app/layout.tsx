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
                  Ozef
                  <span className="brand-context">Docs</span>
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
