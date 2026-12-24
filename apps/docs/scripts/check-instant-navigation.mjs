#!/usr/bin/env node
/**
 * Opening a card must not wait for the network. For each page that lists the registry this lets the
 * browser settle, takes it offline, clicks the first card and expects the item's page, with the colours of
 * the card's picture behind the spinner of the live scene. Whatever is missing was not ready before the click.
 *
 * Runs the production build (`next build` first) in the same Chrome as the render smoke check. Pass
 * `--base-url=<url>` to use a running server.
 */
import process from "node:process";
import { launchChrome } from "../../../.subharness/tools/preview/chrome.ts";
import { parseArgs, startServer } from "./check-browser-render-smoke.mjs";

const LISTS = [
  { path: "/registry", card: 'section a[href^="/primitives/"]:has(img)' },
  { path: "/examples", card: 'main a[href^="/examples/"]:has(img)' },
  { path: "/primitives", card: 'main a[href^="/primitives/"]:has(img)' },
];
const SETTLE_TIMEOUT_MS = 30_000;
const QUIET_MS = 1000;
/** Far above what drawing the page takes, far below a person waiting on a request that cannot come. */
const OPEN_TIMEOUT_MS = 3000;

async function evaluate(page, expression) {
  const { result, exceptionDetails } = await page.send("Runtime.evaluate", {
    awaitPromise: true,
    expression,
    returnByValue: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Resolves once the page has requested nothing for a while. */
function networkQuiet(page) {
  const pending = new Set();
  let last = Date.now();
  page.onEvent(({ method, params }) => {
    if (method === "Network.requestWillBeSent") pending.add(params.requestId);
    else if (method === "Network.loadingFinished" || method === "Network.loadingFailed") pending.delete(params.requestId);
    else return;
    last = Date.now();
  });
  return async () => {
    const deadline = Date.now() + SETTLE_TIMEOUT_MS;
    while (pending.size > 0 || Date.now() - last < QUIET_MS) {
      if (Date.now() > deadline) throw new Error(`the page was still loading after ${SETTLE_TIMEOUT_MS} ms`);
      await delay(50);
    }
  };
}

async function checkList(baseUrl, { path, card }) {
  const page = await launchChrome({ width: 1280, height: 900 });
  try {
    await page.send("Page.enable");
    await page.send("Runtime.enable");
    await page.send("Network.enable");
    const quiet = networkQuiet(page);
    await page.send("Page.navigate", { url: `${baseUrl}${path}` });
    await quiet();
    // Bring the card in view and let its page load, as it would while someone looks at it.
    const href = await evaluate(page, `(() => {
      const card = document.querySelector(${JSON.stringify(card)});
      if (!card) throw new Error("no card on ${path}");
      card.scrollIntoView({ block: "center", behavior: "instant" });
      return card.getAttribute("href");
    })()`);
    await delay(QUIET_MS);
    await quiet();
    await page.send("Network.emulateNetworkConditions", {
      downloadThroughput: 0, latency: 0, offline: true, uploadThroughput: 0,
    });
    const opened = await evaluate(page, `(async () => {
      const before = document.querySelector("h1").textContent;
      const start = performance.now();
      document.querySelector(${JSON.stringify(card)}).click();
      while (performance.now() - start < ${OPEN_TIMEOUT_MS}) {
        await new Promise(requestAnimationFrame);
        const title = document.querySelector("h1")?.textContent;
        if (location.pathname === ${JSON.stringify(href)} && title && title !== before) {
          const ms = Math.round(performance.now() - start);
          const picture = document.querySelector("iframe ~ div img");
          const spinner = document.querySelector('iframe ~ div [role="status"]');
          return {
            ms,
            picture: Boolean(picture?.complete && picture.naturalWidth),
            loading: spinner?.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
          };
        }
      }
      return null;
    })()`).catch(() => null); // The router's last resort is a full page load, which ends this script.
    if (!opened) throw new Error(`${href} did not open from ${path} without the network: it was not loaded before the click`);
    if (!opened.loading) throw new Error(`${href} opened from ${path} without a visible loading indicator`);
    if (!opened.picture) throw new Error(`${href} opened from ${path} without the card's picture`);
    console.log(`ok   ${path} -> ${href} in ${opened.ms} ms, offline`);
  } finally {
    await page.close();
  }
}

const { baseUrl: given } = parseArgs(process.argv.slice(2));
const server = given ? { baseUrl: given, stop: async () => {} } : await startServer();
let failed = false;
try {
  for (const list of LISTS) {
    try {
      await checkList(server.baseUrl, list);
    } catch (error) {
      failed = true;
      console.error(`FAIL ${error instanceof Error ? error.message : String(error)}`);
    }
  }
} finally {
  await server.stop();
}
process.exitCode = failed ? 1 : 0;
