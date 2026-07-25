#!/usr/bin/env node

import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";

const count = Number(process.argv[2] ?? "100000");
if (!Number.isSafeInteger(count) || count < 1) {
  process.stderr.write("record count must be a positive safe integer\n");
  process.exitCode = 2;
} else {
  const directory = await mkdtemp(join(tmpdir(), "miku-json2xlsx-benchmark-"));
  const input = join(directory, "records.jsonl");
  const output = join(directory, "records.xlsx");
  try {
    const stream = createWriteStream(input, { encoding: "utf8" });
    for (let index = 0; index < count; index += 1) {
      const line = `${JSON.stringify({
        id: index + 1,
        name: `record-${index + 1}`,
        active: index % 2 === 0,
        createdAt: "2026-07-25T12:00:00.000Z"
      })}\n`;
      if (!stream.write(line)) await once(stream, "drain");
    }
    stream.end();
    await once(stream, "finish");

    const started = performance.now();
    const child = spawn(process.execPath, [
      "scripts/miku-json2xlsx-cli.mjs",
      "convert",
      "--input",
      input,
      "--output",
      output,
      "--mapping",
      "tests/fixtures/mapping-flat.json",
      "--progress-interval",
      String(Math.max(1, Math.floor(count / 10))),
      "--result-format",
      "json"
    ], { stdio: ["ignore", "pipe", "inherit"] });
    let stdout = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    const [code] = await once(child, "exit");
    if (code !== 0) throw new Error(`conversion exited with code ${code}: ${stdout.trim()}`);

    const inputSize = (await stat(input)).size;
    const outputSize = (await stat(output)).size;
    process.stdout.write(`${JSON.stringify({
      records: count,
      inputBytes: inputSize,
      outputBytes: outputSize,
      elapsedMilliseconds: Math.round(performance.now() - started),
      conversion: JSON.parse(stdout)
    }, null, 2)}\n`);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
