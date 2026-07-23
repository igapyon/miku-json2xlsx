import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { getProductInfo, productName, productVersion } from "../dist/runtime.js";

const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

describe("runtime metadata", () => {
  it("stays aligned with package metadata", () => {
    expect(productName).toBe("miku-json2xlsx");
    expect(productVersion).toBe(packageJson.version);
    expect(getProductInfo()).toEqual({
      name: "miku-json2xlsx",
      version: packageJson.version,
      runtimeApiVersion: 1
    });
  });
});
