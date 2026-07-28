// XLSX package adapter over the product-local deterministic DEFLATE ZIP writer.
// XLSX/OPC part assembly remains in xlsx-writer.ts and streaming-converter.ts.

import {
  writeDeflatedZip,
  writeDeflatedZipFile,
  type StoredZipFileEntry,
  type StoredZipMemoryEntry
} from "./stored-zip.ts";

export type OfficeZipEntry = StoredZipMemoryEntry;
export type OfficeZipFileEntry = StoredZipFileEntry;

export const writeOfficeZip = writeDeflatedZip;
export const writeOfficeZipFile = writeDeflatedZipFile;
