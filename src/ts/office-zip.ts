// XLSX package adapter over the product-local generic stored-ZIP writer.
// XLSX/OPC part assembly remains in xlsx-writer.ts and streaming-converter.ts.

import {
  writeStoredZip,
  writeStoredZipFile,
  type StoredZipFileEntry,
  type StoredZipMemoryEntry
} from "./stored-zip.ts";

export type OfficeZipEntry = StoredZipMemoryEntry;
export type OfficeZipFileEntry = StoredZipFileEntry;

export const writeOfficeZip = writeStoredZip;
export const writeOfficeZipFile = writeStoredZipFile;
