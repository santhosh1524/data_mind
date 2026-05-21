import { assertEquals, assert } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { parseCsv, runTrialBalanceValidation } from "./index.ts";

Deno.test("Finance Validation - Empty Trial Balance File", () => {
  const content = `account_number,account_name,debit,credit,currency`;
  const rows = parseCsv(content);
  const result = runTrialBalanceValidation(rows);

  assertEquals(result.passed, false);
  assertEquals(result.errors.length, 1);
  assertEquals(result.errors[0].code, "TB_EMPTY");
});

Deno.test("Finance Validation - Perfectly Balanced Trial Balance", () => {
  const content = `account_number,account_name,debit,credit,currency
1000,Cash,1500.00,0.00,USD
2000,Accounts Payable,0.00,1500.00,USD`;

  const rows = parseCsv(content);
  const result = runTrialBalanceValidation(rows);

  assertEquals(result.passed, true);
  assertEquals(result.errors.length, 0);
  assertEquals(result.debitTotal, 1500.0);
  assertEquals(result.creditTotal, 1500.0);
  assertEquals(result.difference, 0.0);
});

Deno.test("Finance Validation - Out of Balance Trial Balance", () => {
  const content = `account_number,account_name,debit,credit,currency
1000,Cash,1500.00,0.00,USD
2000,Accounts Payable,0.00,1499.90,USD`; // Off by 0.10

  const rows = parseCsv(content);
  const result = runTrialBalanceValidation(rows);

  assertEquals(result.passed, false);
  assertEquals(result.errors.length, 1);
  assertEquals(result.errors[0].code, "TB_IMBALANCE");
  assertEquals(result.difference, 0.1);
});

Deno.test("Finance Validation - Non-Numeric Amounts", () => {
  const content = `account_number,account_name,debit,credit,currency
1000,Cash,abc,0.00,USD
2000,Accounts Payable,0.00,1500.00,USD`;

  const rows = parseCsv(content);
  const result = runTrialBalanceValidation(rows);

  assertEquals(result.passed, false);
  assertEquals(result.errors.length, 2); // Out of balance AND invalid amount
  assert(result.errors.some(e => e.code === "TB_INVALID_AMOUNTS"));
});

Deno.test("Finance Validation - Account Warnings (Negative Amounts)", () => {
  const content = `account_number,account_name,debit,credit,currency
1000,Cash,-150.00,0.00,USD
2000,Accounts Payable,0.00,-150.00,USD`;

  const rows = parseCsv(content);
  const result = runTrialBalanceValidation(rows);

  // Still balance (both are -150) but should trigger warnings
  assert(result.warnings.some(w => w.code === "TB_NEGATIVE_AMOUNTS"));
});

Deno.test("Finance Validation - Account Warnings (Both Debit and Credit Non-Zero)", () => {
  const content = `account_number,account_name,debit,credit,currency
1000,Cash,500.00,10.00,USD
2000,Accounts Payable,0.00,490.00,USD`;

  const rows = parseCsv(content);
  const result = runTrialBalanceValidation(rows);

  assertEquals(result.passed, true); // Still mathematically balances (500 = 10 + 490)
  assert(result.warnings.some(w => w.code === "TB_BOTH_DR_CR"));
});

Deno.test("Finance Validation - Account Warnings (Missing Account Info)", () => {
  const content = `account_number,account_name,debit,credit,currency
,Cash,1000.00,0.00,USD
2000,,0.00,1000.00,USD`;

  const rows = parseCsv(content);
  const result = runTrialBalanceValidation(rows);

  assertEquals(result.passed, true);
  assert(result.warnings.some(w => w.code === "TB_MISSING_ACCOUNT_INFO"));
});
