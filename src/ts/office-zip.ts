// Based on the reproducible ZIP write policy in miku-ms-office-core 0.6.0.
// This product-local subset intentionally supports stored entries only.

import { open, stat } from "node:fs/promises";

export interface OfficeZipEntry {
  path: string;
  data: Uint8Array | string;
}

export interface OfficeZipFileEntry {
  path: string;
  filePath: string;
}

const encoder = new TextEncoder();
const crcTable = new Uint32Array(256);

for (let index = 0; index < 256; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  crcTable[index] = value >>> 0;
}

function updateCrc32(crc: number, data: Uint8Array): number {
  let next = crc;
  for (const value of data) next = crcTable[(next ^ value) & 0xff] ^ (next >>> 8);
  return next;
}

function crc32(data: Uint8Array): number {
  return (updateCrc32(0xffffffff, data) ^ 0xffffffff) >>> 0;
}

function writeUint16(buffer: Uint8Array, offset: number, value: number): void {
  buffer[offset] = value & 0xff;
  buffer[offset + 1] = (value >>> 8) & 0xff;
}

function writeUint32(buffer: Uint8Array, offset: number, value: number): void {
  buffer[offset] = value & 0xff;
  buffer[offset + 1] = (value >>> 8) & 0xff;
  buffer[offset + 2] = (value >>> 16) & 0xff;
  buffer[offset + 3] = (value >>> 24) & 0xff;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function normalizePath(path: string): string {
  const normalized = path.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.split("/").some((segment) => segment === "..")) {
    throw new Error(`Invalid Office package part path: ${path}`);
  }
  return normalized;
}

function comparePaths(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function localHeader(path: string, crc: number, size: number): Uint8Array {
  const name = encoder.encode(path);
  const local = new Uint8Array(30 + name.length);
  writeUint32(local, 0, 0x04034b50);
  writeUint16(local, 4, 20);
  writeUint16(local, 6, 0x0800);
  writeUint16(local, 8, 0);
  writeUint16(local, 10, 0);
  writeUint16(local, 12, 0x0021);
  writeUint32(local, 14, crc);
  writeUint32(local, 18, size);
  writeUint32(local, 22, size);
  writeUint16(local, 26, name.length);
  local.set(name, 30);
  return local;
}

function centralHeader(path: string, crc: number, size: number, localOffset: number): Uint8Array {
  const name = encoder.encode(path);
  const central = new Uint8Array(46 + name.length);
  writeUint32(central, 0, 0x02014b50);
  writeUint16(central, 4, 20);
  writeUint16(central, 6, 20);
  writeUint16(central, 8, 0x0800);
  writeUint16(central, 10, 0);
  writeUint16(central, 12, 0);
  writeUint16(central, 14, 0x0021);
  writeUint32(central, 16, crc);
  writeUint32(central, 20, size);
  writeUint32(central, 24, size);
  writeUint16(central, 28, name.length);
  writeUint32(central, 42, localOffset);
  central.set(name, 46);
  return central;
}

export function writeOfficeZip(entries: OfficeZipEntry[]): Uint8Array {
  const prepared = entries
    .map((entry) => ({
      path: normalizePath(entry.path),
      data: typeof entry.data === "string" ? encoder.encode(entry.data) : entry.data
    }))
    .sort((left, right) => comparePaths(left.path, right.path));
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;

  for (const entry of prepared) {
    const crc = crc32(entry.data);
    const local = localHeader(entry.path, crc, entry.data.length);
    const central = centralHeader(entry.path, crc, entry.data.length, localOffset);

    localParts.push(local, entry.data);
    centralParts.push(central);
    localOffset += local.length + entry.data.length;
  }

  const centralDirectory = concatBytes(centralParts);
  const end = new Uint8Array(22);
  writeUint32(end, 0, 0x06054b50);
  writeUint16(end, 8, prepared.length);
  writeUint16(end, 10, prepared.length);
  writeUint32(end, 12, centralDirectory.length);
  writeUint32(end, 16, localOffset);
  return concatBytes([...localParts, centralDirectory, end]);
}

async function fileCrc32(filePath: string): Promise<number> {
  const handle = await open(filePath, "r");
  const buffer = new Uint8Array(64 * 1024);
  let crc = 0xffffffff;
  try {
    while (true) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      crc = updateCrc32(crc, buffer.subarray(0, bytesRead));
    }
  } finally {
    await handle.close();
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function copyFileToHandle(filePath: string, output: Awaited<ReturnType<typeof open>>): Promise<void> {
  const input = await open(filePath, "r");
  const buffer = new Uint8Array(64 * 1024);
  try {
    while (true) {
      const { bytesRead } = await input.read(buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      await output.write(buffer.subarray(0, bytesRead));
    }
  } finally {
    await input.close();
  }
}

export async function writeOfficeZipFile(
  outputPath: string,
  entries: Array<OfficeZipEntry | OfficeZipFileEntry>
): Promise<void> {
  const prepared = await Promise.all(entries.map(async (entry) => {
    const entryPath = normalizePath(entry.path);
    if ("data" in entry) {
      const data = typeof entry.data === "string" ? encoder.encode(entry.data) : entry.data;
      return { path: entryPath, data, size: data.length, crc: crc32(data) };
    }
    const details = await stat(entry.filePath);
    if (details.size > 0xffffffff) throw new Error(`Office package part exceeds ZIP32 size: ${entry.path}`);
    return {
      path: entryPath,
      filePath: entry.filePath,
      size: details.size,
      crc: await fileCrc32(entry.filePath)
    };
  }));
  prepared.sort((left, right) => comparePaths(left.path, right.path));

  const output = await open(outputPath, "w");
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;
  try {
    for (const entry of prepared) {
      const local = localHeader(entry.path, entry.crc, entry.size);
      await output.write(local);
      if (entry.data !== undefined) await output.write(entry.data);
      else await copyFileToHandle(entry.filePath, output);
      centralParts.push(centralHeader(entry.path, entry.crc, entry.size, localOffset));
      localOffset += local.length + entry.size;
    }
    const centralDirectory = concatBytes(centralParts);
    const end = new Uint8Array(22);
    writeUint32(end, 0, 0x06054b50);
    writeUint16(end, 8, prepared.length);
    writeUint16(end, 10, prepared.length);
    writeUint32(end, 12, centralDirectory.length);
    writeUint32(end, 16, localOffset);
    await output.write(centralDirectory);
    await output.write(end);
  } finally {
    await output.close();
  }
}
