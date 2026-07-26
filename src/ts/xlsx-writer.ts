import { writeOfficeZip } from "./office-zip.ts";

export type XlsxCellValue = string | number | boolean | Date | undefined;

export interface XlsxSheet {
  name: string;
  rows: XlsxCellValue[][];
  headerRows?: number[];
}

export function xlsxXml(value: string): string {
  return value
    .replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function xlsxColumnName(index: number): string {
  let value = index + 1;
  let name = "";
  while (value > 0) {
    value -= 1;
    name = String.fromCharCode(65 + (value % 26)) + name;
    value = Math.floor(value / 26);
  }
  return name;
}

function excelDate(value: Date): number {
  return value.getTime() / 86_400_000 + 25569;
}

function cellXml(value: XlsxCellValue, row: number, column: number, header: boolean): string {
  const ref = `${xlsxColumnName(column)}${row + 1}`;
  if (value === undefined) return `<c r="${ref}"/>`;
  if (value instanceof Date) return `<c r="${ref}" s="1"><v>${excelDate(value)}</v></c>`;
  if (typeof value === "number") return `<c r="${ref}"><v>${value}</v></c>`;
  if (typeof value === "boolean") return `<c r="${ref}" t="b"><v>${value ? 1 : 0}</v></c>`;
  const style = header ? ` s="2"` : "";
  return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xlsxXml(value)}</t></is></c>`;
}

export function xlsxRowXml(
  row: XlsxCellValue[],
  rowIndex: number,
  header = rowIndex === 0
): string {
  return `<row r="${rowIndex + 1}">${row.map((value, columnIndex) => cellXml(value, rowIndex, columnIndex, header)).join("")}</row>`;
}

export function xlsxWorksheetStart(columnCount: number, rowCount: number): string {
  const range = `A1:${xlsxColumnName(Math.max(columnCount, 1) - 1)}${Math.max(rowCount, 1)}`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<dimension ref="${range}"/>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<sheetData>`;
}

export function xlsxWorksheetEnd(columnCount: number, rowCount: number): string {
  const range = `A1:${xlsxColumnName(Math.max(columnCount, 1) - 1)}${Math.max(rowCount, 1)}`;
  return `</sheetData>
<autoFilter ref="${range}"/>
</worksheet>`;
}

function worksheetXml(sheet: XlsxSheet): string {
  const maxColumns = Math.max(1, ...sheet.rows.map((row) => row.length));
  const lastRow = Math.max(sheet.rows.length, 1);
  const headerRows = new Set(sheet.headerRows ?? [0]);
  const rows = sheet.rows.map((row, rowIndex) => xlsxRowXml(row, rowIndex, headerRows.has(rowIndex))).join("");
  return `${xlsxWorksheetStart(maxColumns, lastRow)}${rows}${xlsxWorksheetEnd(maxColumns, lastRow)}`;
}

function relationships(items: Array<{ id: string; type: string; target: string }>): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map((item) => (
    `<Relationship Id="${item.id}" Type="${item.type}" Target="${item.target}"/>`
  )).join("")}</Relationships>`;
}

function contentTypes(sheetCount: number): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
${Array.from({ length: sheetCount }, (_unused, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}
</Types>`;
}

const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm:ss"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="1"><fill><patternFill patternType="none"/></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

export function xlsxPackageEntries(sheetNames: string[]) {
  const workbookSheets = sheetNames.map((name, index) => `<sheet name="${xlsxXml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("");
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${workbookSheets}</sheets></workbook>`;
  const workbookRels = relationships([
    ...sheetNames.map((_sheet, index) => ({ id: `rId${index + 1}`, type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet", target: `worksheets/sheet${index + 1}.xml` })),
    { id: `rId${sheetNames.length + 1}`, type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles", target: "styles.xml" }
  ]);
  return [
    { path: "[Content_Types].xml", data: contentTypes(sheetNames.length) },
    { path: "_rels/.rels", data: relationships([
      { id: "rId1", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument", target: "xl/workbook.xml" },
      { id: "rId2", type: "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties", target: "docProps/core.xml" },
      { id: "rId3", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties", target: "docProps/app.xml" }
    ]) },
    { path: "xl/workbook.xml", data: workbook },
    { path: "xl/_rels/workbook.xml.rels", data: workbookRels },
    { path: "xl/styles.xml", data: styles },
    { path: "docProps/core.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>miku-json2xlsx</dc:creator><cp:lastModifiedBy>miku-json2xlsx</cp:lastModifiedBy></cp:coreProperties>` },
    { path: "docProps/app.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>miku-json2xlsx</Application></Properties>` }
  ];
}

export function writeXlsx(sheets: XlsxSheet[]): Uint8Array {
  return writeOfficeZip([
    ...xlsxPackageEntries(sheets.map((sheet) => sheet.name)),
    ...sheets.map((sheet, index) => ({ path: `xl/worksheets/sheet${index + 1}.xml`, data: worksheetXml(sheet) }))
  ]);
}
