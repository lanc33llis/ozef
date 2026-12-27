import { createMDX } from "fumadocs-mdx/next";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const withMDX = createMDX();
const basePath = "/ozef";

export default withMDX({
  output: "export",
  trailingSlash: true,
  basePath,
  env: { NEXT_PUBLIC_DOCS_BASE: basePath },
  turbopack: { root: dirname(fileURLToPath(import.meta.url)) },
});
