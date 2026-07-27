import packageJson from "../../package.json" with { type: "json" };

import { createProductInfo, PRODUCT_NAME, RUNTIME_API_VERSION } from "./core.ts";

export { createProductInfo, PRODUCT_NAME, RUNTIME_API_VERSION } from "./core.ts";
export type { ProductInfo } from "./core.ts";
export type {
  Diagnostic,
  DiagnosticSeverity,
  DiagnosticSource,
  OperationResult
} from "./diagnostics.ts";
export { inspectRecords } from "./inspector.ts";
export { generateAutoMapping } from "./auto-mapping.ts";
export type { AutoMappingResult } from "./auto-mapping.ts";
export type {
  InspectionReport,
  InspectOptions,
  InspectPathSummary,
  InspectTypeCount,
  InspectValueType
} from "./inspector.ts";
export { InputParseError, readRecords } from "./record-reader.ts";
export type { InputFormat, InputRecord, ReadRecordsOptions } from "./record-reader.ts";
export {
  readJsonlRecordsFromFile,
  readJsonlRecordsFromStream,
  readRecordsFromFile,
  readRecordsFromStdin
} from "./node-input.ts";
export { MAPPING_SCHEMA_VERSION, parseAndValidateMapping, validateMapping } from "./mapping.ts";
export { convertRecordsToXlsx } from "./converter.ts";
export type { ConversionOptions, ConversionResult } from "./converter.ts";
export { convertJsonlStreamToXlsxFile } from "./streaming-converter.ts";
export type {
  StreamingConversionOptions,
  StreamingConversionResult
} from "./streaming-converter.ts";
export type {
  Mapping,
  MappingColumn,
  MappingColumnType,
  MappingSheet,
  MappingSheetKind,
  MappingValidationResult
} from "./mapping.ts";
export {
  WORKBOOK_COVER_SCHEMA_VERSION,
  WORKBOOK_COVER_SHEET_NAME
} from "./workbook-cover.ts";
export type { WorkbookMetadata } from "./workbook-cover.ts";

export const productName = PRODUCT_NAME;
export const productVersion = packageJson.version;

export function getProductInfo() {
  return createProductInfo(productVersion);
}
