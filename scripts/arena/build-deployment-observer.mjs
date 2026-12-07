import { createRequire } from "node:module";
const root = new URL("../../", import.meta.url);
const require = createRequire(
  new URL("apps/yunipals-market-api/package.json", root)
);
const { build } = require("esbuild");
await build({
  entryPoints: [
    new URL("apps/yunipals-market-api/src/arena/deploy/server.ts", root)
      .pathname
  ],
  outfile: process.argv[2],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  external: ["pg-native"],
  banner: {
    js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);'
  }
});
