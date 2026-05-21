import { useState, useEffect, useCallback, useRef } from "react";
import { supabase, callEdgeFunction } from "@/lib/supabase";
import type {
  Statement,
  ValidationResult,
  AuditEvent,
  FinanceCheckResponse,
  WorkflowResponse,
} from "@/lib/types";
import { StatusBadge } from "@/components/finance/StatusBadge";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Alert,
  AlertTitle,
  AlertDescription,
} from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  ArrowLeft,
  PlayCircle,
  Send,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ChevronDown,
  Clock,
  FileText,
  User,
  Calendar,
  DollarSign,
  Hash,
  RefreshCw,
  ShieldAlert,
  Info,
  ThumbsUp,
} from "lucide-react";
import { formatDistanceToNow, format } from "date-fns";
import { cn } from "@/lib/utils";

interface Props {
  id: string;
  onBack: () => void;
}

const TYPE_LABELS: Record<string, string> = {
  trial_balance: "Trial Balance",
  income_statement: "Income Statement",
  balance_sheet: "Balance Sheet",
  cash_flow: "Cash Flow",
};

export function StatementDetail({ id, onBack }: Props) {
  const [statement, setStatement] = useState<Statement | null>(null);
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkRunning, setCheckRunning] = useState(false);
  const [workflowLoading, setWorkflowLoading] = useState(false);
  const [checkResult, setCheckResult] = useState<FinanceCheckResponse | null>(null);
  const [workflowError, setWorkflowError] = useState<string | null>(null);
  const [errorsOpen, setErrorsOpen] = useState(true);
  const [warningsOpen, setWarningsOpen] = useState(false);
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());

  const load = useCallback(async () => {
    setLoading(true);
    const [stmtRes, validRes, auditRes] = await Promise.all([
      supabase.from("statements").select("*").eq("id", id).maybeSingle(),
      supabase
        .from("validation_results")
        .select("*")
        .eq("statement_id", id)
        .order("checked_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("audit_events")
        .select("*")
        .eq("statement_id", id)
        .order("created_at", { ascending: false })
        .limit(10),
    ]);
    setStatement(stmtRes.data ?? null);
    setValidation(validRes.data ?? null);
    setAuditEvents(auditRes.data ?? []);
    setLoading(false);
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  async function runFinanceChecks() {
    if (!statement) return;
    setCheckRunning(true);
    setWorkflowError(null);
    idempotencyKeyRef.current = crypto.randomUUID();

    try {
      const result = await callEdgeFunction<FinanceCheckResponse>("run-finance-checks", {
        statement_id: id,
        triggered_by: statement.created_by,
        idempotency_key: idempotencyKeyRef.current,
      });
      setCheckResult(result);
      setErrorsOpen(true);
      await load();
    } catch (err) {
      setWorkflowError(String(err));
    } finally {
      setCheckRunning(false);
    }
  }

  async function runWorkflowAction(action: string) {
    if (!statement) return;
    setWorkflowLoading(true);
    setWorkflowError(null);

    try {
      const result = await callEdgeFunction<WorkflowResponse>("statement-workflow", {
        statement_id: id,
        action,
        triggered_by: statement.created_by,
      });

      if (result.status === "blocked") {
        setWorkflowError(result.message + (result.detail ? `\n${result.detail}` : ""));
      }
      await load();
    } catch (err) {
      setWorkflowError(String(err));
    } finally {
      setWorkflowLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}
        </div>
        <Skeleton className="h-48" />
      </div>
    );
  }

  if (!statement) {
    return (
      <div className="text-center py-16 text-muted-foreground">Statement not found.</div>
    );
  }

  const isTB = statement.statement_type === "trial_balance";
  const canRunChecks = !["reviewed"].includes(statement.status);
  const canSendToReview = statement.status === "checks_passed";
  const canApprove = statement.status === "pending_review";
  const canReject = ["pending_review", "checks_passed"].includes(statement.status);
  const canReopen = ["rejected", "reviewed"].includes(statement.status);

  const activeCheck = checkResult ?? (validation ? {
    validation_passed: validation.validation_passed,
    summary: validation.summary,
    details: {
      debit_total: validation.debit_total,
      credit_total: validation.credit_total,
      difference: validation.difference,
      row_count: validation.row_count,
    },
    errors: validation.validation_errors,
    warnings: validation.validation_warnings,
    checked_at: validation.checked_at,
  } : null);

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Breadcrumb / back */}
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack} className="gap-1.5 -ml-2 cursor-pointer">
          <ArrowLeft className="size-3.5" />
          Statements
        </Button>
        <span className="text-muted-foreground">/</span>
        <span className="text-sm font-medium truncate max-w-xs">{statement.filename}</span>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="space-y-1">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-xl font-semibold tracking-tight">{statement.filename}</h1>
            <StatusBadge status={statement.status} />
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
            <span className="flex items-center gap-1">
              <FileText className="size-3" />
              {TYPE_LABELS[statement.statement_type] ?? statement.statement_type}
            </span>
            <span className="flex items-center gap-1">
              <User className="size-3" />
              {statement.created_by}
            </span>
            <span className="flex items-center gap-1">
              <Calendar className="size-3" />
              {statement.period ?? "No period"}
            </span>
            <span className="flex items-center gap-1">
              <DollarSign className="size-3" />
              {statement.currency}
            </span>
            <span className="flex items-center gap-1">
              <Clock className="size-3" />
              {formatDistanceToNow(new Date(statement.created_at), { addSuffix: true })}
            </span>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex gap-2 flex-wrap">
          {canRunChecks && (
            <Button
              onClick={runFinanceChecks}
              disabled={checkRunning}
              className="gap-2 cursor-pointer"
              size="sm"
            >
              {checkRunning ? (
                <RefreshCw className="size-3.5 animate-spin" />
              ) : (
                <PlayCircle className="size-3.5" />
              )}
              {checkRunning ? "Running Checks…" : "Run Finance Checks"}
            </Button>
          )}
          {canSendToReview && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => runWorkflowAction("send_to_review")}
              disabled={workflowLoading}
              className="gap-2 cursor-pointer"
            >
              <Send className="size-3.5" />
              Send to Review
            </Button>
          )}
          {canApprove && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => runWorkflowAction("approve")}
              disabled={workflowLoading}
              className="gap-2 cursor-pointer"
            >
              <ThumbsUp className="size-3.5" />
              Approve
            </Button>
          )}
          {canReject && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => runWorkflowAction("reject")}
              disabled={workflowLoading}
              className="gap-2 text-destructive hover:text-destructive cursor-pointer"
            >
              <XCircle className="size-3.5" />
              Reject
            </Button>
          )}
          {canReopen && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => runWorkflowAction("reopen")}
              disabled={workflowLoading}
              className="gap-2 cursor-pointer"
            >
              <RefreshCw className="size-3.5" />
              Reopen
            </Button>
          )}
        </div>
      </div>

      {/* Workflow error / block message */}
      {workflowError && (
        <Alert variant="destructive">
          <ShieldAlert className="size-4" />
          <AlertTitle>Action Blocked</AlertTitle>
          <AlertDescription className="whitespace-pre-line">{workflowError}</AlertDescription>
        </Alert>
      )}

      {/* Workflow guard info for TB with no checks */}
      {isTB && statement.status === "draft" && !validation && (
        <Alert>
          <Info className="size-4" />
          <AlertTitle>Finance Checks Required</AlertTitle>
          <AlertDescription>
            Trial Balance statements must pass Finance Checks before they can be sent for review.
            Click <strong>Run Finance Checks</strong> to validate this statement.
          </AlertDescription>
        </Alert>
      )}

      {/* Stats row */}
      {activeCheck && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard
            label="Validation"
            value={activeCheck.validation_passed ? "Passed" : "Failed"}
            icon={activeCheck.validation_passed ? CheckCircle2 : XCircle}
            variant={activeCheck.validation_passed ? "success" : "danger"}
          />
          {isTB && (
            <>
              <StatCard
                label="Total Debits"
                value={`$${activeCheck.details.debit_total.toLocaleString(undefined, { minimumFractionDigits: 2 })}`}
                icon={Hash}
              />
              <StatCard
                label="Total Credits"
                value={`$${activeCheck.details.credit_total.toLocaleString(undefined, { minimumFractionDigits: 2 })}`}
                icon={Hash}
              />
              <StatCard
                label="Difference"
                value={`$${activeCheck.details.difference.toFixed(4)}`}
                icon={activeCheck.details.difference > 0.01 ? AlertTriangle : CheckCircle2}
                variant={activeCheck.details.difference > 0.01 ? "danger" : "success"}
              />
            </>
          )}
        </div>
      )}

      {/* Finance Check Result Panel */}
      {activeCheck && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  {activeCheck.validation_passed ? (
                    <CheckCircle2 className="size-4 text-emerald-500" />
                  ) : (
                    <XCircle className="size-4 text-destructive" />
                  )}
                  Finance Check Result
                </CardTitle>
                <CardDescription className="mt-1 text-xs">
                  {activeCheck.checked_at
                    ? `Last checked ${formatDistanceToNow(new Date(activeCheck.checked_at), { addSuffix: true })}`
                    : ""}
                </CardDescription>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  "font-semibold",
                  activeCheck.validation_passed
                    ? "text-emerald-700 border-emerald-300 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-950/30"
                    : "text-destructive border-destructive/30 bg-destructive/10"
                )}
              >
                {activeCheck.validation_passed ? "PASS" : "FAIL"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Summary */}
            <p className="text-sm text-muted-foreground leading-relaxed">
              {activeCheck.summary}
            </p>

            {/* Balance bar (TB only) */}
            {isTB && activeCheck.details.debit_total > 0 && (
              <div className="space-y-2">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Debit / Credit Balance</span>
                  <span>
                    {activeCheck.details.difference <= 0.01
                      ? "Balanced ✓"
                      : `Off by $${activeCheck.details.difference.toFixed(4)}`}
                  </span>
                </div>
                <Progress
                  value={
                    activeCheck.details.debit_total > 0
                      ? Math.min(
                          (Math.min(activeCheck.details.debit_total, activeCheck.details.credit_total) /
                            Math.max(activeCheck.details.debit_total, activeCheck.details.credit_total)) *
                            100,
                          100
                        )
                      : 0
                  }
                  className="h-2"
                />
              </div>
            )}

            {/* Errors */}
            {activeCheck.errors.length > 0 && (
              <Collapsible open={errorsOpen} onOpenChange={setErrorsOpen}>
                <CollapsibleTrigger asChild>
                  <button className="flex w-full items-center justify-between text-sm font-medium text-destructive cursor-pointer hover:opacity-80 transition-opacity">
                    <span className="flex items-center gap-2">
                      <XCircle className="size-3.5" />
                      {activeCheck.errors.length} Error{activeCheck.errors.length !== 1 ? "s" : ""}
                    </span>
                    <ChevronDown className={cn("size-4 transition-transform", errorsOpen && "rotate-180")} />
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent className="mt-2 space-y-2">
                  {activeCheck.errors.map((e, i) => (
                    <div key={i} className="rounded-md bg-destructive/10 border border-destructive/20 p-3 text-sm">
                      <div className="flex items-start gap-2">
                        <XCircle className="size-3.5 text-destructive mt-0.5 shrink-0" />
                        <div>
                          <p className="font-medium text-destructive">{e.message}</p>
                          {e.detail && (
                            <p className="text-xs text-destructive/70 mt-0.5">{e.detail}</p>
                          )}
                          <Badge variant="outline" className="mt-1.5 text-xs font-mono text-destructive border-destructive/30">
                            {e.code}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  ))}
                </CollapsibleContent>
              </Collapsible>
            )}

            {/* Warnings */}
            {activeCheck.warnings.length > 0 && (
              <Collapsible open={warningsOpen} onOpenChange={setWarningsOpen}>
                <CollapsibleTrigger asChild>
                  <button className="flex w-full items-center justify-between text-sm font-medium text-amber-600 dark:text-amber-400 cursor-pointer hover:opacity-80 transition-opacity">
                    <span className="flex items-center gap-2">
                      <AlertTriangle className="size-3.5" />
                      {activeCheck.warnings.length} Warning{activeCheck.warnings.length !== 1 ? "s" : ""}
                    </span>
                    <ChevronDown className={cn("size-4 transition-transform", warningsOpen && "rotate-180")} />
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent className="mt-2 space-y-2">
                  {activeCheck.warnings.map((w, i) => (
                    <div key={i} className="rounded-md bg-amber-50 border border-amber-200 dark:bg-amber-950/20 dark:border-amber-800 p-3 text-sm">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="size-3.5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                        <div>
                          <p className="font-medium text-amber-700 dark:text-amber-400">{w.message}</p>
                          {w.detail && (
                            <p className="text-xs text-amber-600/70 dark:text-amber-500/70 mt-0.5">{w.detail}</p>
                          )}
                          <Badge variant="outline" className="mt-1.5 text-xs font-mono text-amber-700 border-amber-300 dark:text-amber-400">
                            {w.code}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  ))}
                </CollapsibleContent>
              </Collapsible>
            )}

            {activeCheck.validation_passed && activeCheck.errors.length === 0 && activeCheck.warnings.length === 0 && (
              <div className="flex items-center gap-2 text-sm text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="size-4" />
                No errors or warnings. Statement is clean.
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* No checks yet */}
      {!activeCheck && !checkRunning && (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center space-y-3">
            <PlayCircle className="size-8 mx-auto text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">
              No finance checks have been run on this statement yet.
            </p>
            {canRunChecks && (
              <Button size="sm" onClick={runFinanceChecks} className="gap-2">
                <PlayCircle className="size-3.5" />
                Run Finance Checks
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {/* Audit Trail */}
      {auditEvents.length > 0 && (
        <div>
          <Separator className="mb-4" />
          <h2 className="text-sm font-semibold mb-3 flex items-center gap-2 text-muted-foreground">
            <Clock className="size-3.5" />
            Activity Log
          </h2>
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30 hover:bg-muted/30">
                <TableHead className="text-xs pl-3">Event</TableHead>
                <TableHead className="text-xs">By</TableHead>
                <TableHead className="text-xs">Result</TableHead>
                <TableHead className="text-xs">Summary</TableHead>
                <TableHead className="text-xs">Time</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {auditEvents.map((ev) => (
                <TableRow key={ev.id} className="text-sm">
                  <TableCell className="pl-3 font-mono text-xs text-muted-foreground">
                    {ev.event_type}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{ev.triggered_by}</TableCell>
                  <TableCell>
                    {ev.result && (
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-xs",
                          ev.result === "pass" || ev.result === "success"
                            ? "text-emerald-700 border-emerald-300 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-950/30"
                            : ev.result === "blocked"
                            ? "text-amber-700 border-amber-300 bg-amber-50 dark:text-amber-400"
                            : "text-destructive border-destructive/30 bg-destructive/10"
                        )}
                      >
                        {ev.result}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground max-w-xs truncate">
                    {ev.summary}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                    {format(new Date(ev.created_at), "MMM d, HH:mm")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  variant,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  variant?: "success" | "danger";
}) {
  return (
    <Card className="gap-3 py-4">
      <CardContent className="px-4 pb-0">
        <div className="flex items-center justify-between mb-1">
          <p className="text-xs text-muted-foreground">{label}</p>
          <Icon
            className={cn(
              "size-3.5",
              variant === "success"
                ? "text-emerald-500"
                : variant === "danger"
                ? "text-destructive"
                : "text-muted-foreground"
            )}
          />
        </div>
        <p
          className={cn(
            "text-lg font-semibold tracking-tight",
            variant === "success" && "text-emerald-600 dark:text-emerald-400",
            variant === "danger" && "text-destructive"
          )}
        >
          {value}
        </p>
      </CardContent>
    </Card>
  );
}
