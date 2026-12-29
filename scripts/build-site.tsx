/**
 * Builds the time desk as static files in site/dist: one page, its worker, a stylesheet and a font. It can be hosted
 * anywhere, under any path. The page is rendered here, already checked, so it reads without waiting for the script.
 *
 *   npm run build:site              then open it with: npx vite preview --outDir site/dist
 *   SITE_REPO_URL=https://… npm run build:site    adds a link to the source
 */
import path from "node:path";
import { renderToString } from "react-dom/server";
import { build } from "vite";
import { deskExamples, deskHotels, firstOpening, turningOpening } from "@/lib/desk/start";
import { loadHoldoutRFirstRun } from "@/lib/eval/load";
import { laterBlindSet } from "@/lib/model-card";
import modelCard from "@/data/model-card.json";
import { SitePage, type SiteData } from "@/site/page";

const root = process.cwd();
const turning = turningOpening();
const { example, input, result } = turning ?? firstOpening();
const m = loadHoldoutRFirstRun()!.report.metrics;
const data: SiteData = {
  start: { example, input, result },
  turnsOn: turning?.turnsOn,
  examples: deskExamples,
  hotels: deskHotels,
  blind: { emails: m.emails, caught: m.caught, planted: m.plantedTotal, flagged: m.falsePositives, correct: m.correctTotal, later: laterBlindSet(modelCard) },
  ...(process.env.SITE_REPO_URL ? { repo: process.env.SITE_REPO_URL } : {}),
};

async function main() {
  await build({
    configFile: false,
    root: path.join(root, "site"),
    base: "./",
    logLevel: "warn",
    resolve: { alias: { "@": root } },
    css: { postcss: root },
    worker: { format: "es" },
    build: {
      outDir: "dist",
      emptyOutDir: true,
      assetsInlineLimit: 0,
      modulePreload: { polyfill: false },
      // "use client" means something to Next only.
      rolldownOptions: { onwarn: (warning, warn) => warning.code !== "MODULE_LEVEL_DIRECTIVE" && warn(warning) },
    },
    plugins: [
      {
        name: "prerender",
        transformIndexHtml: {
          order: "pre",
          handler: (html) =>
            html
              .replace("<!--app-->", () => renderToString(<SitePage {...data} />))
              // "<" is the only character that could end the data block early.
              .replace("<!--data-->", () => JSON.stringify(data).replace(/</g, "\\u003c")),
        },
      },
    ],
  });
  console.log(`site/dist: ${data.start.result.claims.length} claims prerendered, ${data.examples.length} sample emails`);
}

void main();
