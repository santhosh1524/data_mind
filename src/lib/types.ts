export type StatementType = "trial_balance" | "income_statement" | "balance_sheet" | "cash_flow";

export type StatementStatus =
  | "draft"
  | "checks_pending"
  | "checks_failed"
  | "checks_passed"
  | "pending_review"
  | "reviewed"
  | "rejected";

export interface Statement {
  id: string;
  filename: string;
  statement_type: StatementType;
  status: StatementStatus;
  file_content: string | null;
  created_by: string;
  currency: string;
  period: string | null;
  created_at: string;
  updated_at: string;
}

export interface ValidationError {
  code: string;
  message: string;
  detail?: string;
}

export interface ValidationWarning {
  code: string;
  message: string;
  detail?: string;
}

export interface ValidationResult {
  id: string;
  statement_id: string;
  validation_passed: boolean;
  validation_errors: ValidationError[];
  validation_warnings: ValidationWarning[];
  debit_total: number;
  credit_total: number;
  difference: number;
  row_count: number;
  checked_at: string;
  checked_by: string;
  check_run_id: string;
  summary: string;
  created_at: string;
}

export interface AuditEvent {
  id: string;
  statement_id: string;
  event_type: string;
  triggered_by: string;
  result: "pass" | "fail" | "blocked" | "success" | "error" | null;
  summary: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface FinanceCheckResponse {
  status: "passed" | "failed" | "duplicate";
  statement_id: string;
  validation_result_id: string;
  check_run_id: string;
  summary: string;
  validation_passed: boolean;
  details: {
    debit_total: number;
    credit_total: number;
    difference: number;
    row_count: number;
  };
  errors: ValidationError[];
  warnings: ValidationWarning[];
  checked_at: string;
}

export interface WorkflowResponse {
  status: "success" | "blocked";
  action: string;
  message: string;
  detail?: string;
  statement_id: string;
  previous_status?: StatementStatus;
  new_status?: StatementStatus;
  current_status?: StatementStatus;
}
