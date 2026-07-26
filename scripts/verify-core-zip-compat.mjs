#!/usr/bin/env node

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

import { writeStoredZip } from "../dist/stored-zip.js";

const runtimePath = process.env.MIKU_MS_OFFICE_CORE_RUNTIME;
if (!runtimePath) {
  process.stderr.write(
    "MIKU_MS_OFFICE_CORE_RUNTIME must point to miku-ms-office-core-0.6.0.mjs\n"
  );
  process.exitCode = 2;
} else {
  const fixture = JSON.parse(
    await readFile(new URL("../tests/fixtures/core-zip-compat-v0.6.0.json", import.meta.url), "utf8")
  );
  const runtimeBytes = await readFile(runtimePath);
  const runtimeSha256 = createHash("sha256").update(runtimeBytes).digest("hex");
  if (runtimeSha256 !== fixture.assetSha256) {
    throw new Error(
      `core runtime SHA-256 mismatch: expected ${fixture.assetSha256}, got ${runtimeSha256}`
    );
  }

  const core = await import(pathToFileURL(runtimePath).href);
  if (typeof core.writeZipPackage !== "function") {
    throw new Error("core runtime does not export writeZipPackage");
  }

  const results = [];
  for (const testCase of fixture.cases) {
    const entries = testCase.entries.map((entry) => ({
      path: entry.path,
      data: entry.text ?? new Uint8Array(Buffer.from(entry.base64, "base64"))
    }));
    const coreOutput = core.writeZipPackage(entries, fixture.writeOptions);
    const localOutput = writeStoredZip(entries);
    const match = Buffer.from(localOutput).equals(Buffer.from(coreOutput));
    results.push({
      name: testCase.name,
      match,
      bytes: localOutput.length,
      sha256: createHash("sha256").update(localOutput).digest("hex")
    });
    if (!match) throw new Error(`stored ZIP compatibility mismatch: ${testCase.name}`);
  }

  process.stdout.write(`${JSON.stringify({
    status: "success",
    coreVersion: fixture.coreVersion,
    runtimeSha256,
    results
  }, null, 2)}\n`);
}
