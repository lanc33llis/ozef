// Exercise the exported site exactly as it will be mounted on GitHub Pages.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const base = "/ozef/";
const read = (name) => readFileSync(join("out", name), "utf8");
const pages = readdirSync("out", { recursive: true }).filter(
  (name) =>
    name.endsWith("index.html") &&
    !name.startsWith("404/") &&
    !name.startsWith("_not-found/"),
);
assert(pages.includes("index.html"), "Missing site home");
assert(pages.includes("validation/index.html"), "Missing validation guide");
const search = JSON.parse(read("search.json"));
assert(
  JSON.stringify(search).includes("revalidateOn"),
  "Missing search content",
);

for (const page of pages) {
  const html = read(page);
  assert(html.includes("<h1"), "Missing page heading in " + page);
  for (const [, url] of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
    assert(
      url.startsWith(base),
      page + " links outside " + base + " to " + url,
    );
    const path = decodeURIComponent(url.slice(base.length).split(/[?#]/)[0]);
    const file = join("out", path);
    assert(
      existsSync(file) &&
        (statSync(file).isFile() || existsSync(join(file, "index.html"))),
      page + " has a broken link to " + url,
    );
  }
}
console.log("Checked", pages.length, "pages and the static search index");
