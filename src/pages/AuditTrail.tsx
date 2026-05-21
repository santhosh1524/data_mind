import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import type { AuditEvent } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription, EmptyMedia } from "@/components/ui/empty";
import { ClipboardList, Search, RefreshCw, ExternalLink } from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";

interface Props {
  onOpenDetail: (id: string) => void;
}

const EVENT_LABELS: Record<string, string> = {
  finance_check_run: "Finance Check",
  send_to_review: "Send to Review",
  upload: "Upload",
  approve: "Approve",
  reject: "Reject",
  reopen: "Reopen",
};

export function AuditTrail({ onOpenDetail }: Props) {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [eventFilter, setEventFilter] = useState("all");
  const [resultFilter, setResultFilter] = useState("all");

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase
      .from("audit_events")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);

    if (eventFilter !== "all") q = q.eq("event_type", eventFilter);
    if (resultFilter !== "all") q = q.eq("result", resultFilter);

    const { data } = await q;
    setEvents(data ?? []);
    setLoading(false);
  }, [eventFilter, resultFilter]);

  useEffect(() => { void load(); }, [load]);

  const filtered = events.filter((e) =>
    search
      ? e.triggered_by.toLowerCase().includes(search.toLowerCase()) ||
        (e.summary ?? "").toLowerCase().includes(search.toLowerCase()) ||
        e.event_type.toLowerCase().includes(search.toLowerCase())
      : true
  );

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <ClipboardList className="size-5 text-muted-foreground" />
            Audit Trail
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Full log of finance check runs, workflow transitions, and statement uploads.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} className="gap-1.5 shrink-0 cursor-pointer">
          <RefreshCw className="size-3.5" />
          Refresh
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-48 max-w-xs">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search events…"
            className="pl-8 h-8 text-sm"
          />
        </div>
        <Select value={eventFilter} onValueChange={setEventFilter}>
          <SelectTrigger className="h-8 w-44 text-sm">
            <SelectValue placeholder="All events" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Events</SelectItem>
            <SelectItem value="finance_check_run">Finance Check</SelectItem>
            <SelectItem value="upload">Upload</SelectItem>
            <SelectItem value="send_to_review">Send to Review</SelectItem>
            <SelectItem value="approve">Approve</SelectItem>
            <SelectItem value="reject">Reject</SelectItem>
          </SelectContent>
        </Select>
        <Select value={resultFilter} onValueChange={setResultFilter}>
          <SelectTrigger className="h-8 w-36 text-sm">
            <SelectValue placeholder="All results" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Results</SelectItem>
            <SelectItem value="pass">Pass</SelectItem>
            <SelectItem value="fail">Fail</SelectItem>
            <SelectItem value="blocked">Blocked</SelectItem>
            <SelectItem value="success">Success</SelectItem>
            <SelectItem value="error">Error</SelectItem>
          </SelectContent>
        </Select>
        {(eventFilter !== "all" || resultFilter !== "all" || search) && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-muted-foreground"
            onClick={() => { setEventFilter("all"); setResultFilter("all"); setSearch(""); }}
          >
            Clear
          </Button>
        )}
        <span className="ml-auto text-xs text-muted-foreground">
          {filtered.length} event{filtered.length !== 1 ? "s" : ""}
        </span>
      </div>

      <div className="border rounded-lg overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead className="pl-4 text-xs">Time</TableHead>
              <TableHead className="text-xs">Event</TableHead>
              <TableHead className="text-xs">Result</TableHead>
              <TableHead className="text-xs">Triggered By</TableHead>
              <TableHead className="text-xs">Summary</TableHead>
              <TableHead className="text-xs">Statement</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <TableRow key={i}>
                  {Array.from({ length: 6 }).map((_, j) => (
                    <TableCell key={j}><Skeleton className="h-4 w-full" /></TableCell>
                  ))}
                </TableRow>
              ))
            ) : filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-12">
                  <Empty className="border-0">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <ClipboardList />
                      </EmptyMedia>
                      <EmptyTitle>No audit events</EmptyTitle>
                      <EmptyDescription>
                        Events are recorded when finance checks run, statements upload, or workflow transitions occur.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((ev) => (
                <TableRow key={ev.id} className="text-sm">
                  <TableCell className="pl-4 text-xs text-muted-foreground whitespace-nowrap">
                    <div>{format(new Date(ev.created_at), "MMM d, yyyy")}</div>
                    <div className="text-muted-foreground/70">{format(new Date(ev.created_at), "HH:mm:ss")}</div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="text-xs font-normal">
                      {EVENT_LABELS[ev.event_type] ?? ev.event_type}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {ev.result ? (
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-xs capitalize",
                          ev.result === "pass" || ev.result === "success"
                            ? "text-emerald-700 border-emerald-300 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-950/30"
                            : ev.result === "blocked"
                            ? "text-amber-700 border-amber-300 bg-amber-50 dark:text-amber-400"
                            : "text-destructive border-destructive/30 bg-destructive/10"
                        )}
                      >
                        {ev.result}
                      </Badge>
                    ) : (
                      <span className="text-muted-foreground text-xs">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {ev.triggered_by}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground max-w-xs">
                    <span title={ev.summary ?? ""} className="line-clamp-2">
                      {ev.summary ?? "—"}
                    </span>
                  </TableCell>
                  <TableCell>
                    {ev.statement_id ? (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => onOpenDetail(ev.statement_id)}
                        title="View statement"
                        className="cursor-pointer"
                      >
                        <ExternalLink className="size-3" />
                      </Button>
                    ) : (
                      <span className="text-muted-foreground text-xs">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground pt-2">
        <span className="font-medium">Legend:</span>
        {[
          { result: "pass", label: "Validation passed" },
          { result: "fail", label: "Validation failed" },
          { result: "blocked", label: "Workflow blocked" },
          { result: "success", label: "Action succeeded" },
        ].map(({ result, label }) => (
          <span key={result} className="flex items-center gap-1.5">
            <Badge
              variant="outline"
              className={cn(
                "text-xs",
                result === "pass" || result === "success"
                  ? "text-emerald-700 border-emerald-300 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-950/30"
                  : result === "blocked"
                  ? "text-amber-700 border-amber-300 bg-amber-50 dark:text-amber-400"
                  : "text-destructive border-destructive/30 bg-destructive/10"
              )}
            >
              {result}
            </Badge>
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}
