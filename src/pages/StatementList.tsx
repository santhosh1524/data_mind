import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import type { Statement } from "@/lib/types";
import { StatusBadge } from "@/components/finance/StatusBadge";
import { UploadStatementDialog } from "@/components/finance/UploadStatementDialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription, EmptyMedia } from "@/components/ui/empty";
import {
  Upload,
  Search,
  FileText,
  ChevronRight,
  RefreshCw,
  LayoutList,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";

interface Props {
  onOpenDetail: (id: string) => void;
}

const TYPE_LABELS: Record<string, string> = {
  trial_balance: "Trial Balance",
  income_statement: "Income Statement",
  balance_sheet: "Balance Sheet",
  cash_flow: "Cash Flow",
};

export function StatementList({ onOpenDetail }: Props) {
  const [statements, setStatements] = useState<Statement[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [uploadOpen, setUploadOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase
      .from("statements")
      .select("*")
      .order("created_at", { ascending: false });

    if (typeFilter !== "all") q = q.eq("statement_type", typeFilter);
    if (statusFilter !== "all") q = q.eq("status", statusFilter);

    const { data } = await q;
    setStatements(data ?? []);
    setLoading(false);
  }, [typeFilter, statusFilter]);

  useEffect(() => { void load(); }, [load]);

  const filtered = statements.filter((s) =>
    search
      ? s.filename.toLowerCase().includes(search.toLowerCase()) ||
        s.created_by.toLowerCase().includes(search.toLowerCase()) ||
        (s.period ?? "").toLowerCase().includes(search.toLowerCase())
      : true
  );

  return (
    <div className="space-y-5">
      {/* Page header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <LayoutList className="size-5 text-muted-foreground" />
            Financial Statements
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Upload, validate and route financial statements through the review workflow.
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={load} className="gap-1.5 cursor-pointer">
            <RefreshCw className="size-3.5" />
            Refresh
          </Button>
          <Button size="sm" onClick={() => setUploadOpen(true)} className="gap-1.5 cursor-pointer">
            <Upload className="size-3.5" />
            Upload Statement
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-48 max-w-xs">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by filename, period…"
            className="pl-8 h-8 text-sm"
          />
        </div>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="h-8 w-40 text-sm">
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="trial_balance">Trial Balance</SelectItem>
            <SelectItem value="income_statement">Income Statement</SelectItem>
            <SelectItem value="balance_sheet">Balance Sheet</SelectItem>
            <SelectItem value="cash_flow">Cash Flow</SelectItem>
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-8 w-44 text-sm">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="checks_failed">Checks Failed</SelectItem>
            <SelectItem value="checks_passed">Checks Passed</SelectItem>
            <SelectItem value="pending_review">Pending Review</SelectItem>
            <SelectItem value="reviewed">Reviewed</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
          </SelectContent>
        </Select>
        {(typeFilter !== "all" || statusFilter !== "all" || search) && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-muted-foreground cursor-pointer"
            onClick={() => { setTypeFilter("all"); setStatusFilter("all"); setSearch(""); }}
          >
            Clear filters
          </Button>
        )}
        <span className="ml-auto text-xs text-muted-foreground">
          {filtered.length} statement{filtered.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* Table */}
      <div className="border rounded-lg overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead className="pl-4">Filename</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Period</TableHead>
              <TableHead>Currency</TableHead>
              <TableHead>Uploaded By</TableHead>
              <TableHead>Uploaded</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  {Array.from({ length: 8 }).map((_, j) => (
                    <TableCell key={j}>
                      <Skeleton className="h-4 w-full" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="py-12">
                  <Empty className="border-0">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <FileText />
                      </EmptyMedia>
                      <EmptyTitle>No statements found</EmptyTitle>
                      <EmptyDescription>
                        {search || typeFilter !== "all" || statusFilter !== "all"
                          ? "Try adjusting your filters."
                          : "Upload a financial statement to get started."}
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((s) => (
                <TableRow
                  key={s.id}
                  className="cursor-pointer"
                  onClick={() => onOpenDetail(s.id)}
                >
                  <TableCell className="pl-4 font-medium text-sm max-w-48 truncate">
                    <span title={s.filename}>{s.filename}</span>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="text-xs font-normal">
                      {TYPE_LABELS[s.statement_type] ?? s.statement_type}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={s.status} />
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {s.period ?? "—"}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground font-mono">
                    {s.currency}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {s.created_by}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                    {formatDistanceToNow(new Date(s.created_at), { addSuffix: true })}
                  </TableCell>
                  <TableCell>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <UploadStatementDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onCreated={(id) => {
          setUploadOpen(false);
          void load();
          onOpenDetail(id);
        }}
      />
    </div>
  );
}
