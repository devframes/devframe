# `@devframes/plugin-assets`

Browse, preview, upload, rename, and delete files in a directory. Built as a Vue SPA on `@antfu/design`.

```sh
pnpx @devframes/plugin-assets
```

Manages `<cwd>/public` by default. Use `createAssetsDevframe()` for custom definitions, and mount it into a Vite host with `devframeVite()` from `@devframes/vite/single`. Pass `{ dir }` for another directory, `{ baseURL }` to match where the host framework serves it, or `{ write: false }` (`--read-only` on the CLI) for browse-only access.

Asset previews load files from the host framework's public URL (Vite and Nuxt serve `public/` at `/`). The standalone CLI serves the directory itself.

The standalone server requires devframe's trust handshake by default because it reads, writes, and deletes files. The `build` CLI subcommand is disabled by default; see the docs page for details.
