import path from "node:path";
import { pathToFileURL } from "node:url";

const runtimeUrl = pathToFileURL(path.resolve("bundle/miku-json2xlsx-runtime.mjs"));
runtimeUrl.searchParams.set("smoke", String(Date.now()));
const runtime = await import(runtimeUrl.href);
const info = runtime.getProductInfo();

if (runtime.productName !== "miku-json2xlsx") {
  throw new Error(`Unexpected product name: ${runtime.productName}`);
}
if (info.version !== runtime.productVersion || info.runtimeApiVersion !== 1) {
  throw new Error("Runtime metadata exports are inconsistent.");
}

console.log(`[smoke:runtime] ${info.name} ${info.version} api=${info.runtimeApiVersion}`);
