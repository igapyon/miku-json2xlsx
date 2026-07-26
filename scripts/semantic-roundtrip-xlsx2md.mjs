#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = process.cwd();
const candidates = [
  process.env.MIKU_XLSX2MD_CLI,
  join(root, "workplace", "miku-xlsx2md", "bundle", "miku-xlsx2md.mjs"),
  join(root, "workplace", "miku-xlsx2md", "scripts", "miku-xlsx2md-cli.mjs")
].filter(Boolean).map((candidate) => resolve(candidate));
const xlsx2mdCli = candidates.find(existsSync);

if (!xlsx2mdCli) {
  process.stderr.write(
    "miku-xlsx2md CLI was not found. Set MIKU_XLSX2MD_CLI or place the upstream repository under workplace/miku-xlsx2md.\n"
  );
  process.exitCode = 2;
} else {
  const directory = await mkdtemp(join(tmpdir(), "miku-json2xlsx-semantic-roundtrip-"));
  const xlsxPath = join(directory, "e2e.xlsx");
  const markdownPath = join(directory, "e2e.md");

  function run(args, label) {
    const result = spawnSync(process.execPath, args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"]
    });
    if (result.status !== 0) {
      throw new Error(
        `${label} failed with exit code ${result.status}\n${result.stdout}${result.stderr}`
      );
    }
    return result;
  }

  function normalizeMarkdown(value) {
    return value
      .replace(/\\([\\`*{}[\]()#+\-.!_|~$])/g, "$1")
      .replace(/\r\n/g, "\n");
  }

  try {
    run([
      "scripts/miku-json2xlsx-cli.mjs",
      "convert",
      "--input",
      "tests/fixtures/e2e-comprehensive.json",
      "--output",
      xlsxPath,
      "--mapping",
      "tests/fixtures/mapping-e2e.json",
      "--result-format",
      "json"
    ], "miku-json2xlsx");
    run([xlsx2mdCli, xlsxPath, "--out", markdownPath], "miku-xlsx2md");

    const markdown = normalizeMarkdown(await readFile(markdownPath, "utf8"));
    const expectedTokens = [
      "## Sheet: README",
      "Workbook Metadata",
      "Column Catalog",
      "e2e-comprehensive.json",
      "## Sheet: Records",
      "### Table: 001 (A1-H3)",
      "9007199254740992",
      "=SUM(A1:A2)",
      "2026-07-25 12:00:00",
      "## Sheet: Tags",
      "### Table: 001 (A1-D4)",
      "alpha",
      "gamma",
      "## Sheet: Orders",
      "### Table: 001 (A1-E4)",
      "A-1",
      "B-2",
      "8.25"
    ];
    const missing = expectedTokens.filter((token) => !markdown.includes(token));
    if (missing.length > 0) {
      throw new Error(`miku-xlsx2md result is missing semantic token(s): ${missing.join(", ")}`);
    }
    const sheetNames = [...markdown.matchAll(/^## Sheet:\s*(.+)$/gm)].map((match) => match[1].trim());
    if (JSON.stringify(sheetNames) !== JSON.stringify(["README", "Records", "Tags", "Orders"])) {
      throw new Error(`Unexpected sheet order: ${JSON.stringify(sheetNames)}`);
    }
    process.stdout.write(
      `[semantic-roundtrip] miku-json2xlsx -> miku-xlsx2md passed with ${xlsx2mdCli}\n`
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
