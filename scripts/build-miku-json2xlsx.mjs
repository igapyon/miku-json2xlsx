import { mkdir } from "node:fs/promises";

import { build } from "esbuild";

await mkdir("dist", { recursive: true });

await Promise.all([
  build({
    entryPoints: ["src/ts/core.ts"],
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node20",
    outfile: "dist/core.js",
    sourcemap: false
  }),
  build({
    entryPoints: ["src/ts/runtime.ts"],
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node20",
    outfile: "dist/runtime.js",
    sourcemap: false
  }),
  build({
    entryPoints: ["src/ts/cli.ts"],
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node20",
    outfile: "dist/cli.js",
    sourcemap: false
  })
]);

console.log("[build] generated dist/core.js, dist/runtime.js, and dist/cli.js");
