import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface CsvRow {
  account_number: string;
  account_name: string;
  debit: string;
  credit: string;
  currency: string;
}

interface ValidationError {
  code: string;
  message: string;
  detail?: string;
}

interface ValidationWarning {
  code: string;
  message: string;
  detail?: string;
}

export function parseCsv(content: string): CsvRow[] {
  const lines = content.trim().split("\n");
  if (lines.length < 2) return [];

  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const rows: CsvRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const values = line.split(",").map((v) => v.trim());
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx] ?? "";
    });

    rows.push({
      account_number: row["account_number"] ?? "",
      account_name: row["account_name"] ?? "",
      debit: row["debit"] ?? "0",
      credit: row["credit"] ?? "0",
      currency: row["currency"] ?? "USD",
    });
  }

  return rows;
}

export function runTrialBalanceValidation(rows: CsvRow[]): {
  passed: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
  debitTotal: number;
  creditTotal: number;
  difference: number;
  rowCount: number;
  summary: string;
} {
  const errors: ValidationError[] = [];
  const warnings: ValidationWarning[] = [];

  if (rows.length === 0) {
    errors.push({
      code: "TB_EMPTY",
      message: "Trial balance file is empty or contains no data rows.",
    });
    return {
      passed: false,
      errors,
      warnings,
      debitTotal: 0,
      creditTotal: 0,
      difference: 0,
      rowCount: 0,
      summary: "Validation failed: empty file.",
    };
  }

  let debitTotal = 0;
  let creditTotal = 0;
  const invalidRows: number[] = [];
  const negativeRows: number[] = [];
  const missingAccountRows: number[] = [];

  rows.forEach((row, idx) => {
    const lineNum = idx + 2;
    const debit = parseFloat(row.debit);
    const credit = parseFloat(row.credit);

    if (isNaN(debit) || isNaN(credit)) {
      invalidRows.push(lineNum);
      return;
    }

    if (debit < 0 || credit < 0) {
      negativeRows.push(lineNum);
    }

    if (!row.account_number || !row.account_name) {
      missingAccountRows.push(lineNum);
    }

    if (debit > 0 && credit > 0) {
      warnings.push({
        code: "TB_BOTH_DR_CR",
        message: `Row ${lineNum} (${row.account_name}): Both debit and credit are non-zero.`,
        detail: `Account ${row.account_number} has debit=${debit}, credit=${credit}. Verify this is intentional.`,
      });
    }

    debitTotal += debit;
    creditTotal += credit;
  });

  if (invalidRows.length > 0) {
    errors.push({
      code: "TB_INVALID_AMOUNTS",
      message: `Invalid numeric values in rows: ${invalidRows.slice(0, 5).join(", ")}${invalidRows.length > 5 ? "..." : ""}.`,
      detail: `Found ${invalidRows.length} row(s) with non-numeric debit/credit values.`,
    });
  }

  if (negativeRows.length > 0) {
    warnings.push({
      code: "TB_NEGATIVE_AMOUNTS",
      message: `Negative amounts found in rows: ${negativeRows.slice(0, 5).join(", ")}.`,
      detail: `${negativeRows.length} row(s) contain negative values. Verify these are intentional adjustments.`,
    });
  }

  if (missingAccountRows.length > 0) {
    warnings.push({
      code: "TB_MISSING_ACCOUNT_INFO",
      message: `Missing account number or name in ${missingAccountRows.length} row(s).`,
      detail: `Rows: ${missingAccountRows.slice(0, 5).join(", ")}`,
    });
  }

  const roundedDebit = Math.round(debitTotal * 10000) / 10000;
  const roundedCredit = Math.round(creditTotal * 10000) / 10000;
  const difference = Math.round(Math.abs(roundedDebit - roundedCredit) * 10000) / 10000;

  // Core trial balance check: debits must equal credits within $0.01
  if (difference > 0.01) {
    errors.push({
      code: "TB_IMBALANCE",
      message: `Trial balance is out of balance. Debits: ${roundedDebit.toFixed(4)}, Credits: ${roundedCredit.toFixed(4)}, Difference: ${difference.toFixed(4)}.`,
      detail: `The absolute difference between total debits and total credits exceeds the allowed tolerance of 0.01. Please review your entries.`,
    });
  }

  const passed = errors.length === 0;

  let summary: string;
  if (passed) {
    summary = `Validation passed. ${rows.length} rows processed. Debits: ${roundedDebit.toFixed(2)}, Credits: ${roundedCredit.toFixed(2)}. Balanced.`;
    if (warnings.length > 0) {
      summary += ` ${warnings.length} warning(s) found.`;
    }
  } else {
    summary = `Validation failed with ${errors.length} error(s). Debits: ${roundedDebit.toFixed(2)}, Credits: ${roundedCredit.toFixed(2)}, Difference: ${difference.toFixed(4)}.`;
  }

  return {
    passed,
    errors,
    warnings,
    debitTotal: roundedDebit,
    creditTotal: roundedCredit,
    difference,
    rowCount: rows.length,
    summary,
  };
}

if (import.meta.main) {
  Deno.serve(async (req: Request) => {
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 200, headers: corsHeaders });
    }

    try {
      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
      const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const supabase = createClient(supabaseUrl, supabaseKey);

      // Extract statement ID from URL: /run-finance-checks or body
      let statementId: string | null = null;
      let triggeredBy = "system";
      let idempotencyKey: string | null = null;

      if (req.method === "POST") {
        const body = await req.json().catch(() => ({}));
        statementId = body.statement_id ?? null;
        triggeredBy = body.triggered_by ?? "system";
        idempotencyKey = body.idempotency_key ?? null;
      }

      if (!statementId) {
        return new Response(
          JSON.stringify({ error: "statement_id is required" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Fetch statement
      const { data: statement, error: stmtError } = await supabase
        .from("statements")
        .select("*")
        .eq("id", statementId)
        .maybeSingle();

      if (stmtError || !statement) {
        return new Response(
          JSON.stringify({ error: "Statement not found", detail: stmtError?.message }),
          { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Idempotency guard: check if same check_run_id already exists
      if (idempotencyKey) {
        const { data: existing } = await supabase
          .from("validation_results")
          .select("id, validation_passed, summary, checked_at")
          .eq("check_run_id", idempotencyKey)
          .maybeSingle();

        if (existing) {
          return new Response(
            JSON.stringify({
              status: "duplicate",
              message: "Finance check already run with this idempotency key.",
              validation_passed: existing.validation_passed,
              summary: existing.summary,
              checked_at: existing.checked_at,
            }),
            { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
      }

      // Validate file content exists
      if (!statement.file_content) {
        // Record audit event for missing file
        await supabase.from("audit_events").insert({
          statement_id: statementId,
          event_type: "finance_check_run",
          triggered_by: triggeredBy,
          result: "error",
          summary: "No file content available for validation.",
          metadata: { statement_type: statement.statement_type },
        });

        return new Response(
          JSON.stringify({
            error: "No file content available",
            detail: "Statement has no file content to validate.",
          }),
          { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Only validation for trial_balance; other types get a basic pass
      let validationResult;

      if (statement.statement_type === "trial_balance") {
        const rows = parseCsv(statement.file_content);
        validationResult = runTrialBalanceValidation(rows);
      } else {
        // Non-trial-balance types: pass with an info warning
        validationResult = {
          passed: true,
          errors: [],
          warnings: [{
            code: "NON_TB_TYPE",
            message: `Advanced balance validation not applicable for type: ${statement.statement_type}.`,
            detail: "Only trial_balance statements undergo debit/credit balance checks.",
          }],
          debitTotal: 0,
          creditTotal: 0,
          difference: 0,
          rowCount: 0,
          summary: `Validation passed for ${statement.statement_type}. No balance check required.`,
        };
      }

      const checkRunId = idempotencyKey ?? crypto.randomUUID();

      // Persist validation result
      const { data: savedResult, error: saveError } = await supabase
        .from("validation_results")
        .insert({
          statement_id: statementId,
          validation_passed: validationResult.passed,
          validation_errors: validationResult.errors,
          validation_warnings: validationResult.warnings,
          debit_total: validationResult.debitTotal,
          credit_total: validationResult.creditTotal,
          difference: validationResult.difference,
          row_count: validationResult.rowCount,
          checked_by: triggeredBy,
          check_run_id: checkRunId,
          summary: validationResult.summary,
        })
        .select()
        .single();

      if (saveError) {
        console.error("Failed to save validation result:", saveError);
      }

      // Update statement status
      const newStatus = validationResult.passed ? "checks_passed" : "checks_failed";
      await supabase
        .from("statements")
        .update({ status: newStatus })
        .eq("id", statementId);

      // Record audit event
      await supabase.from("audit_events").insert({
        statement_id: statementId,
        event_type: "finance_check_run",
        triggered_by: triggeredBy,
        result: validationResult.passed ? "pass" : "fail",
        summary: validationResult.summary,
        metadata: {
          statement_type: statement.statement_type,
          debit_total: validationResult.debitTotal,
          credit_total: validationResult.creditTotal,
          difference: validationResult.difference,
          error_count: validationResult.errors.length,
          warning_count: validationResult.warnings.length,
          check_run_id: checkRunId,
        },
      });

      return new Response(
        JSON.stringify({
          status: validationResult.passed ? "passed" : "failed",
          statement_id: statementId,
          validation_result_id: savedResult?.id,
          check_run_id: checkRunId,
          summary: validationResult.summary,
          validation_passed: validationResult.passed,
          details: {
            debit_total: validationResult.debitTotal,
            credit_total: validationResult.creditTotal,
            difference: validationResult.difference,
            row_count: validationResult.rowCount,
          },
          errors: validationResult.errors,
          warnings: validationResult.warnings,
          checked_at: new Date().toISOString(),
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    } catch (err) {
      console.error("Unexpected error:", err);
      return new Response(
        JSON.stringify({ error: "Internal server error", detail: String(err) }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
  });
}
