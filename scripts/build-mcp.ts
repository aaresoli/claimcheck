/**
 * Bundles the MCP server and everything it imports into one file:  npm run build:mcp  [-- <output folder>]
 *
 * An MCP client starts the server each time it opens. From the bundle that needs only Node, no TypeScript to compile and no
 * node_modules, so it takes a fraction of the time `npm run mcp` takes. Rebuild after a change to the code or the data.
 */
import path from "node:path";
import { build } from "vite";

const root = path.resolve(__dirname, "..");
const outDir = path.resolve(process.argv[2] ?? path.join(root, "mcp", "dist"));

build({
  configFile: false,
  root,
  publicDir: false,
  logLevel: "warn",
  resolve: { alias: { "@": root } },
  ssr: { noExternal: true },
  build: {
    ssr: "mcp/claimcheck-server.ts",
    outDir,
    emptyOutDir: false,
    target: "node20",
    rolldownOptions: { output: { format: "es", entryFileNames: "claimcheck-server.mjs", codeSplitting: false } },
  },
}).then(
  () => console.log(path.join(outDir, "claimcheck-server.mjs")),
  (error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  },
);
