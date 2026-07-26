import { readFileSync } from "node:fs";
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
const records = runtime.readRecords('{"smoke":true}', { sourceName: "smoke.json" });
if (records.length !== 1 || records[0].recordNumber !== 1 || records[0].value.smoke !== true) {
  throw new Error("Runtime record input contract is inconsistent.");
}
const inspection = runtime.inspectRecords(records);
if (
  inspection.schemaVersion !== 1 ||
  inspection.paths.some((path) => path.path === "$.smoke") !== true
) {
  throw new Error("Runtime inspection contract is inconsistent.");
}
const mapping = JSON.parse(readFileSync("tests/fixtures/mapping-flat.json", "utf8"));
const conversion = runtime.convertRecordsToXlsx(records, mapping, {
  workbookMetadata: {
    sourceFileName: "/private/input/smoke.json",
    sourceFormat: "JSON",
    mappingFileName: "/private/mapping/mapping-flat.json"
  }
});
if (
  conversion.status !== "success" ||
  !conversion.xlsx ||
  !Buffer.from(conversion.xlsx).includes(Buffer.from("README")) ||
  Buffer.from(conversion.xlsx).includes(Buffer.from("/private/input"))
) {
  throw new Error("Runtime workbook cover contract is inconsistent.");
}

console.log(`[smoke:runtime] ${info.name} ${info.version} api=${info.runtimeApiVersion}`);
