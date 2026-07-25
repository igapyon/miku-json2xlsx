export type DiagnosticSeverity = "info" | "warning" | "error";

export interface DiagnosticSource {
  input?: string;
  line?: number;
  recordNumber?: number;
  jsonPath?: string;
  sheet?: string;
  column?: string;
}

export interface Diagnostic {
  code: string;
  message: string;
  severity: DiagnosticSeverity;
  source?: DiagnosticSource;
}

export interface OperationResult {
  status: "success" | "failure";
  command: string;
  diagnostics: Diagnostic[];
  artifacts: Array<{
    kind: string;
    path: string;
  }>;
}
