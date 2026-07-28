import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

function xmlText(value) {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");
}

function attributes(source) {
  return Object.fromEntries(
    [...source.matchAll(/([A-Za-z_:][A-Za-z0-9_:.-]*)="([^"]*)"/g)]
      .map((match) => [match[1], xmlText(match[2])])
  );
}

export function readZipEntries(path) {
  const data = readFileSync(path);
  const entries = new Map();
  let offset = 0;
  while (offset + 30 <= data.length && data.readUInt32LE(offset) === 0x04034b50) {
    const compression = data.readUInt16LE(offset + 8);
    const compressedSize = data.readUInt32LE(offset + 18);
    const nameLength = data.readUInt16LE(offset + 26);
    const extraLength = data.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const compressed = data.subarray(dataStart, dataStart + compressedSize);
    const content = compression === 0
      ? compressed
      : compression === 8
        ? inflateRawSync(compressed)
        : undefined;
    if (!content) throw new Error(`Unsupported ZIP compression method: ${compression}`);
    entries.set(
      data.subarray(nameStart, nameStart + nameLength).toString("utf8"),
      content.toString("utf8")
    );
    offset = dataStart + compressedSize;
  }
  return entries;
}

export function readZipCompressionMethods(path) {
  const data = readFileSync(path);
  const methods = [];
  let offset = 0;
  while (offset + 30 <= data.length && data.readUInt32LE(offset) === 0x04034b50) {
    const compression = data.readUInt16LE(offset + 8);
    const compressedSize = data.readUInt32LE(offset + 18);
    const nameLength = data.readUInt16LE(offset + 26);
    const extraLength = data.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    methods.push({
      path: data.subarray(nameStart, nameStart + nameLength).toString("utf8"),
      compression
    });
    offset = dataStart + compressedSize;
  }
  return methods;
}

function readCell(tag, body) {
  const attrs = attributes(tag);
  if (attrs.t === "inlineStr") {
    const text = body.match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/)?.[1] ?? "";
    return { ref: attrs.r, type: "string", value: xmlText(text) };
  }
  const raw = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
  if (raw === undefined) return { ref: attrs.r, type: "blank", value: null };
  if (attrs.t === "b") return { ref: attrs.r, type: "boolean", value: raw === "1" };
  if (attrs.s === "1") {
    const milliseconds = Math.round((Number(raw) - 25569) * 86_400_000);
    return { ref: attrs.r, type: "datetime", value: new Date(milliseconds).toISOString() };
  }
  return { ref: attrs.r, type: "number", value: Number(raw) };
}

function readWorksheet(xml) {
  return [...xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((rowMatch) =>
    [...rowMatch[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)]
      .map((cellMatch) => readCell(cellMatch[1], cellMatch[2] ?? ""))
  );
}

export function readXlsxSemantics(path) {
  const entries = readZipEntries(path);
  const workbook = entries.get("xl/workbook.xml");
  const relationships = entries.get("xl/_rels/workbook.xml.rels");
  if (!workbook || !relationships) throw new Error("Workbook parts are missing.");

  const targets = new Map(
    [...relationships.matchAll(/<Relationship\b([^>]*)\/>/g)].map((match) => {
      const attrs = attributes(match[1]);
      return [attrs.Id, attrs.Target];
    })
  );
  const sheets = [...workbook.matchAll(/<sheet\b([^>]*)\/>/g)].map((match) => {
    const attrs = attributes(match[1]);
    const target = targets.get(attrs["r:id"]);
    const xml = target ? entries.get(`xl/${target}`) : undefined;
    if (!xml) throw new Error(`Worksheet part is missing for ${attrs.name}.`);
    return { name: attrs.name, rows: readWorksheet(xml) };
  });
  return { sheets };
}

export function rowValues(row) {
  return row.map((cell) => cell.value);
}
