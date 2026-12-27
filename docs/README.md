# Ozef documentation

The [documentation site](https://lanc33llis.github.io/ozef/) uses Fumadocs
and Next.js static export. Run these commands from `docs/` with Node 24
and the Bun version from the repository's root package.json.

```sh
bun install --frozen-lockfile
bun run dev
```

Open [localhost:3000/ozef/](http://localhost:3000/ozef/). Update the MDX
guides in `content/` and order them in `content/meta.json`. The live example
uses the published Ozef dependency in this directory. When publishing a
new version, review the example dependency and the release notes in
`content/whats-new.mdx`.

`bun run build` exports HTML and a search index to `out/`, then checks
the links and assets under the GitHub project path. The Documentation
workflow builds pull requests and deploys changes from main. It can also
be run manually on main. The npm release workflow is independent.
