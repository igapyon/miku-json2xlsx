// Product-local stored-ZIP writer aligned with miku-ms-office-core 0.6.0.
// This module is deliberately independent from XLSX and OPC package assembly.

import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, open, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { createDeflateRaw, deflateRawSync } from "node:zlib";

export interface StoredZipMemoryEntry {
  path: string;
  data: Uint8Array | string;
}

export interface StoredZipFileEntry {
  path: string;
  filePath: string;
}

export type StoredZipEntry = StoredZipMemoryEntry | StoredZipFileEntry;

export interface StoredZipSink {
  write(data: Uint8Array): Promise<void>;
}

interface PreparedMemoryEntry {
  path: string;
  data: Uint8Array;
  size: number;
  crc: number;
}

interface PreparedFileEntry {
  path: string;
  filePath: string;
  size: number;
  crc: number;
}

type PreparedEntry = PreparedMemoryEntry | PreparedFileEntry;

interface PreparedDeflatedMemoryEntry extends PreparedMemoryEntry {
  compressedData: Uint8Array;
  compressedSize: number;
}

interface PreparedDeflatedFileEntry extends PreparedFileEntry {
  compressedFilePath: string;
  compressedSize: number;
}

type PreparedDeflatedEntry = PreparedDeflatedMemoryEntry | PreparedDeflatedFileEntry;

const ZIP32_MAX_ENTRY_COUNT = 0xffff;
const ZIP32_MAX_VALUE = 0xffffffff;
const ZIP_MAX_PATH_BYTES = 0xffff;
const FILE_CHUNK_SIZE = 64 * 1024;
const DEFLATE_COMPRESSION_LEVEL = 9;
const ZIP_METHOD_STORE = 0;
const ZIP_METHOD_DEFLATE = 8;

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
  const length = parts.reduce((total, part) => total + part.length, 0);
  assertZip32Value(length, "ZIP section size");
  const output = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

export function normalizeStoredZipPath(path: string): string {
  const withoutHash = path.split("#", 1)[0] ?? "";
  const raw = withoutHash.replace(/\\/g, "/").replace(/^\/+/, "");
  const parts: string[] = [];
  for (const part of raw.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (parts.length === 0) throw new Error(`ZIP entry path escapes package root: ${path}`);
      parts.pop();
      continue;
    }
    parts.push(part);
  }
  if (parts.length === 0) throw new Error(`ZIP entry path is empty: ${path}`);
  return parts.join("/");
}

function comparePaths(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function assertZip32Value(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0 || value > ZIP32_MAX_VALUE) {
    throw new Error(`${label} exceeds the ZIP32 limit: ${value}`);
  }
}

function assertEntryCount(count: number): void {
  if (count > ZIP32_MAX_ENTRY_COUNT) {
    throw new Error(`ZIP entry count exceeds the ZIP32 limit: ${count}`);
  }
}

function encodedPath(path: string): Uint8Array {
  const name = encoder.encode(path);
  if (name.length > ZIP_MAX_PATH_BYTES) {
    throw new Error(`ZIP entry path exceeds 65535 UTF-8 bytes: ${path}`);
  }
  return name;
}

function localHeader(
  path: string,
  compressionMethod: number,
  crc: number,
  compressedSize: number,
  uncompressedSize: number
): Uint8Array {
  const name = encodedPath(path);
  const local = new Uint8Array(30 + name.length);
  writeUint32(local, 0, 0x04034b50);
  writeUint16(local, 4, 20);
  writeUint16(local, 6, 0x0800);
  writeUint16(local, 8, compressionMethod);
  writeUint16(local, 10, 0);
  writeUint16(local, 12, 0x0021);
  writeUint32(local, 14, crc);
  writeUint32(local, 18, compressedSize);
  writeUint32(local, 22, uncompressedSize);
  writeUint16(local, 26, name.length);
  local.set(name, 30);
  return local;
}

function centralHeader(
  path: string,
  compressionMethod: number,
  crc: number,
  compressedSize: number,
  uncompressedSize: number,
  localOffset: number
): Uint8Array {
  const name = encodedPath(path);
  const central = new Uint8Array(46 + name.length);
  writeUint32(central, 0, 0x02014b50);
  writeUint16(central, 4, 20);
  writeUint16(central, 6, 20);
  writeUint16(central, 8, 0x0800);
  writeUint16(central, 10, compressionMethod);
  writeUint16(central, 12, 0);
  writeUint16(central, 14, 0x0021);
  writeUint32(central, 16, crc);
  writeUint32(central, 20, compressedSize);
  writeUint32(central, 24, uncompressedSize);
  writeUint16(central, 28, name.length);
  writeUint32(central, 42, localOffset);
  central.set(name, 46);
  return central;
}

function endOfCentralDirectory(entryCount: number, centralSize: number, centralOffset: number): Uint8Array {
  assertEntryCount(entryCount);
  assertZip32Value(centralSize, "ZIP central directory size");
  assertZip32Value(centralOffset, "ZIP central directory offset");
  const end = new Uint8Array(22);
  writeUint32(end, 0, 0x06054b50);
  writeUint16(end, 8, entryCount);
  writeUint16(end, 10, entryCount);
  writeUint32(end, 12, centralSize);
  writeUint32(end, 16, centralOffset);
  return end;
}

function prepareMemoryEntries(entries: StoredZipMemoryEntry[]): PreparedMemoryEntry[] {
  assertEntryCount(entries.length);
  return entries
    .map((entry) => {
      const data = typeof entry.data === "string" ? encoder.encode(entry.data) : entry.data;
      assertZip32Value(data.length, `ZIP entry size for ${entry.path}`);
      return {
        path: normalizeStoredZipPath(entry.path),
        data,
        size: data.length,
        crc: crc32(data)
      };
    })
    .sort((left, right) => comparePaths(left.path, right.path));
}

export function writeStoredZip(entries: StoredZipMemoryEntry[]): Uint8Array {
  const prepared = prepareMemoryEntries(entries);
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;

  for (const entry of prepared) {
    assertZip32Value(localOffset, "ZIP local entry offset");
    const local = localHeader(entry.path, ZIP_METHOD_STORE, entry.crc, entry.size, entry.size);
    centralParts.push(
      centralHeader(entry.path, ZIP_METHOD_STORE, entry.crc, entry.size, entry.size, localOffset)
    );
    localParts.push(local, entry.data);
    localOffset += local.length + entry.size;
  }

  const centralDirectory = concatBytes(centralParts);
  const end = endOfCentralDirectory(prepared.length, centralDirectory.length, localOffset);
  return concatBytes([...localParts, centralDirectory, end]);
}

function prepareDeflatedMemoryEntries(
  entries: StoredZipMemoryEntry[]
): PreparedDeflatedMemoryEntry[] {
  return prepareMemoryEntries(entries).map((entry) => {
    const compressedData = deflateRawSync(entry.data, { level: DEFLATE_COMPRESSION_LEVEL });
    assertZip32Value(compressedData.length, `ZIP compressed entry size for ${entry.path}`);
    return {
      ...entry,
      compressedData,
      compressedSize: compressedData.length
    };
  });
}

export function writeDeflatedZip(entries: StoredZipMemoryEntry[]): Uint8Array {
  const prepared = prepareDeflatedMemoryEntries(entries);
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;

  for (const entry of prepared) {
    assertZip32Value(localOffset, "ZIP local entry offset");
    const local = localHeader(
      entry.path,
      ZIP_METHOD_DEFLATE,
      entry.crc,
      entry.compressedSize,
      entry.size
    );
    centralParts.push(
      centralHeader(
        entry.path,
        ZIP_METHOD_DEFLATE,
        entry.crc,
        entry.compressedSize,
        entry.size,
        localOffset
      )
    );
    localParts.push(local, entry.compressedData);
    localOffset += local.length + entry.compressedSize;
  }

  const centralDirectory = concatBytes(centralParts);
  const end = endOfCentralDirectory(prepared.length, centralDirectory.length, localOffset);
  return concatBytes([...localParts, centralDirectory, end]);
}

async function fileCrc32(filePath: string): Promise<number> {
  const handle = await open(filePath, "r");
  const buffer = new Uint8Array(FILE_CHUNK_SIZE);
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

async function prepareEntries(entries: StoredZipEntry[]): Promise<PreparedEntry[]> {
  assertEntryCount(entries.length);
  const prepared: PreparedEntry[] = [];
  for (const entry of entries) {
    const entryPath = normalizeStoredZipPath(entry.path);
    if ("data" in entry) {
      const data = typeof entry.data === "string" ? encoder.encode(entry.data) : entry.data;
      assertZip32Value(data.length, `ZIP entry size for ${entry.path}`);
      prepared.push({ path: entryPath, data, size: data.length, crc: crc32(data) });
      continue;
    }
    const details = await stat(entry.filePath);
    assertZip32Value(details.size, `ZIP entry size for ${entry.path}`);
    prepared.push({
      path: entryPath,
      filePath: entry.filePath,
      size: details.size,
      crc: await fileCrc32(entry.filePath)
    });
  }
  return prepared.sort((left, right) => comparePaths(left.path, right.path));
}

async function copyFileToSink(filePath: string, sink: StoredZipSink): Promise<void> {
  const input = await open(filePath, "r");
  const buffer = new Uint8Array(FILE_CHUNK_SIZE);
  try {
    while (true) {
      const { bytesRead } = await input.read(buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      await sink.write(buffer.subarray(0, bytesRead));
    }
  } finally {
    await input.close();
  }
}

async function deflateFile(inputPath: string, outputPath: string): Promise<number> {
  await pipeline(
    createReadStream(inputPath, { highWaterMark: FILE_CHUNK_SIZE }),
    createDeflateRaw({ level: DEFLATE_COMPRESSION_LEVEL }),
    createWriteStream(outputPath)
  );
  const details = await stat(outputPath);
  assertZip32Value(details.size, `ZIP compressed entry size for ${inputPath}`);
  return details.size;
}

async function prepareDeflatedEntries(
  entries: StoredZipEntry[],
  directory: string
): Promise<PreparedDeflatedEntry[]> {
  assertEntryCount(entries.length);
  const prepared: PreparedDeflatedEntry[] = [];
  for (const [index, entry] of entries.entries()) {
    const entryPath = normalizeStoredZipPath(entry.path);
    if ("data" in entry) {
      const data = typeof entry.data === "string" ? encoder.encode(entry.data) : entry.data;
      assertZip32Value(data.length, `ZIP entry size for ${entry.path}`);
      const compressedData = deflateRawSync(data, { level: DEFLATE_COMPRESSION_LEVEL });
      assertZip32Value(compressedData.length, `ZIP compressed entry size for ${entry.path}`);
      prepared.push({
        path: entryPath,
        data,
        size: data.length,
        crc: crc32(data),
        compressedData,
        compressedSize: compressedData.length
      });
      continue;
    }
    const details = await stat(entry.filePath);
    assertZip32Value(details.size, `ZIP entry size for ${entry.path}`);
    const compressedFilePath = join(directory, `${index}.deflate`);
    const compressedSize = await deflateFile(entry.filePath, compressedFilePath);
    prepared.push({
      path: entryPath,
      filePath: entry.filePath,
      size: details.size,
      crc: await fileCrc32(entry.filePath),
      compressedFilePath,
      compressedSize
    });
  }
  return prepared.sort((left, right) => comparePaths(left.path, right.path));
}

export async function writeStoredZipToSink(entries: StoredZipEntry[], sink: StoredZipSink): Promise<void> {
  const prepared = await prepareEntries(entries);
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;

  for (const entry of prepared) {
    assertZip32Value(localOffset, "ZIP local entry offset");
    const local = localHeader(entry.path, ZIP_METHOD_STORE, entry.crc, entry.size, entry.size);
    await sink.write(local);
    if ("data" in entry) await sink.write(entry.data);
    else await copyFileToSink(entry.filePath, sink);
    centralParts.push(
      centralHeader(entry.path, ZIP_METHOD_STORE, entry.crc, entry.size, entry.size, localOffset)
    );
    localOffset += local.length + entry.size;
  }

  const centralDirectory = concatBytes(centralParts);
  const end = endOfCentralDirectory(prepared.length, centralDirectory.length, localOffset);
  await sink.write(centralDirectory);
  await sink.write(end);
}

export async function writeStoredZipFile(outputPath: string, entries: StoredZipEntry[]): Promise<void> {
  const output = await open(outputPath, "w");
  try {
    await writeStoredZipToSink(entries, {
      async write(data) {
        let offset = 0;
        while (offset < data.length) {
          const { bytesWritten } = await output.write(data, offset, data.length - offset);
          if (bytesWritten === 0) throw new Error(`Unable to make progress writing ZIP output: ${outputPath}`);
          offset += bytesWritten;
        }
      }
    });
  } finally {
    await output.close();
  }
}

export async function writeDeflatedZipFile(
  outputPath: string,
  entries: StoredZipEntry[]
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "miku-json2xlsx-deflate-"));
  const output = await open(outputPath, "w");
  try {
    const prepared = await prepareDeflatedEntries(entries, directory);
    const centralParts: Uint8Array[] = [];
    let localOffset = 0;
    const sink: StoredZipSink = {
      async write(data) {
        let offset = 0;
        while (offset < data.length) {
          const { bytesWritten } = await output.write(data, offset, data.length - offset);
          if (bytesWritten === 0) {
            throw new Error(`Unable to make progress writing ZIP output: ${outputPath}`);
          }
          offset += bytesWritten;
        }
      }
    };

    for (const entry of prepared) {
      assertZip32Value(localOffset, "ZIP local entry offset");
      const local = localHeader(
        entry.path,
        ZIP_METHOD_DEFLATE,
        entry.crc,
        entry.compressedSize,
        entry.size
      );
      await sink.write(local);
      if ("compressedData" in entry) await sink.write(entry.compressedData);
      else await copyFileToSink(entry.compressedFilePath, sink);
      centralParts.push(
        centralHeader(
          entry.path,
          ZIP_METHOD_DEFLATE,
          entry.crc,
          entry.compressedSize,
          entry.size,
          localOffset
        )
      );
      localOffset += local.length + entry.compressedSize;
    }

    const centralDirectory = concatBytes(centralParts);
    const end = endOfCentralDirectory(prepared.length, centralDirectory.length, localOffset);
    await sink.write(centralDirectory);
    await sink.write(end);
  } finally {
    try {
      await output.close();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
}
