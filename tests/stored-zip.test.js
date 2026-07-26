import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  normalizeStoredZipPath,
  writeStoredZip,
  writeStoredZipFile,
  writeStoredZipToSink
} from "../dist/stored-zip.js";

const compatibility = JSON.parse(
  await readFile(new URL("./fixtures/core-zip-compat-v0.6.0.json", import.meta.url), "utf8")
);

function fixtureEntries(entries) {
  return entries.map((entry) => ({
    path: entry.path,
    data: entry.text ?? new Uint8Array(Buffer.from(entry.base64, "base64"))
  }));
}

function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

describe("stored ZIP compatibility", () => {
  it.each(compatibility.cases)(
    "matches the miku-ms-office-core 0.6.0 golden output for $name",
    ({ entries, outputBytes, outputSha256 }) => {
      const output = writeStoredZip(fixtureEntries(entries));
      expect(output).toHaveLength(outputBytes);
      expect(sha256(output)).toBe(outputSha256);
    }
  );

  it("uses the same OPC path normalization semantics as core 0.6.0", () => {
    expect(normalizeStoredZipPath("/xl//worksheets/../workbook.xml#fragment")).toBe("xl/workbook.xml");
    expect(normalizeStoredZipPath("docProps\\core.xml")).toBe("docProps/core.xml");
    expect(() => normalizeStoredZipPath("../../outside.xml")).toThrow("escapes package root");
    expect(() => normalizeStoredZipPath("/#fragment")).toThrow("is empty");
  });

  it("writes memory entries identically through an async sink", async () => {
    const entries = fixtureEntries(compatibility.cases[0].entries);
    const chunks = [];
    await writeStoredZipToSink(entries, {
      async write(data) {
        chunks.push(Buffer.from(data));
      }
    });
    expect(Buffer.concat(chunks)).toEqual(Buffer.from(writeStoredZip(entries)));
  });

  it("streams file-backed entries without changing stored-ZIP bytes", async () => {
    const directory = await mkdtemp(join(tmpdir(), "miku-json2xlsx-stored-zip-"));
    try {
      const input = join(directory, "worksheet.xml");
      const output = join(directory, "package.zip");
      const data = Buffer.alloc(64 * 1024 * 2 + 17, 0x61);
      await writeFile(input, data);

      await writeStoredZipFile(output, [
        { path: "xl/worksheets/sheet1.xml", filePath: input },
        { path: "[Content_Types].xml", data: "types" }
      ]);

      const expected = writeStoredZip([
        { path: "xl/worksheets/sheet1.xml", data },
        { path: "[Content_Types].xml", data: "types" }
      ]);
      expect(await readFile(output)).toEqual(Buffer.from(expected));
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
