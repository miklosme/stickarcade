
Default to using Bun instead of Node.js.

- Use `bun <file>` instead of `node <file>` or `ts-node <file>`
- Use `bun test` instead of `jest` or `vitest`
- The frontend is built with Vite (see Frontend below); don't add `webpack` or `esbuild`
- Use `bun install` instead of `npm install` or `yarn install` or `pnpm install`
- Use `bun run <script>` instead of `npm run <script>` or `yarn run <script>` or `pnpm run <script>`
- Use `bunx <package> <command>` instead of `npx <package> <command>`
- Bun automatically loads .env, so don't use dotenv.

## APIs

- `Bun.serve()` supports WebSockets, HTTPS, and routes. Don't use `express`.
- `bun:sqlite` for SQLite. Don't use `better-sqlite3`.
- `Bun.redis` for Redis. Don't use `ioredis`.
- `Bun.sql` for Postgres. Don't use `pg` or `postgres.js`.
- `WebSocket` is built-in. Don't use `ws`.
- Prefer `Bun.file` over `node:fs`'s readFile/writeFile
- Bun.$`ls` instead of execa.

## Testing

Use `bun test` to run tests.

```ts#index.test.ts
import { test, expect } from "bun:test";

test("hello world", () => {
  expect(1).toBe(1);
});
```

## Frontend

The frontend uses **Vite** with React and React Three Fiber; keep it that way. Bun is still the
runtime, package manager, test runner and script runner, so Vite runs through Bun scripts:

```sh
bun run dev      # Vite dev server (game at /, rig review at /rig.html)
bun run rig      # Vite dev server, opening the rig review page
bun run build    # tsc --noEmit && vite build
bun run preview
```

- Pages are HTML entry points in the project root (`index.html`, `rig.html`) that load
  `src/**/main.tsx`. `rig.html` is a dev-only tool and is not part of `vite build`.
- Static files (texture atlases, audio) live in `public/` and are referenced with `assetUrl()` from
  `src/game/assets.ts`.
- Don't replace Vite with `Bun.serve()` HTML imports.

## 2D → 3D rigging

The game stays 2D and faithful to the original: coordinates, masks, hit frames and timers in
`src/game/engine.ts` must not change. Only the graphics move to 3D. Before any 3D modelling, every
animation is converted to a per-frame skeleton and reviewed by a human. See `RIGGING.md`.
