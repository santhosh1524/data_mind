import { useState } from "react";
import { StatementList } from "@/pages/StatementList";
import { StatementDetail } from "@/pages/StatementDetail";
import { AuditTrail } from "@/pages/AuditTrail";
import { ModeToggle } from "@/components/mode-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { BarChart3, FileText, ShieldCheck, ClipboardList } from "lucide-react";
import { cn } from "@/lib/utils";

type Page = "statements" | "detail" | "audit";

export default function App() {
  const [page, setPage] = useState<Page>("statements");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  function openDetail(id: string) {
    setSelectedId(id);
    setPage("detail");
  }

  function backToList() {
    setPage("statements");
    setSelectedId(null);
  }

  return (
    <div className="min-h-svh bg-background flex flex-col">
      {/* Top nav */}
      <header className="border-b bg-card sticky top-0 z-40">
        <div className="max-w-screen-xl mx-auto px-4 h-14 flex items-center gap-4">
          <div 
            className="flex items-center gap-2 mr-4 cursor-pointer select-none hover:opacity-85 transition-opacity"
            onClick={backToList}
            title="DataMind Home"
          >
            <div className="size-7 rounded-md bg-primary flex items-center justify-center">
              <BarChart3 className="size-4 text-primary-foreground" />
            </div>
            <span className="font-semibold text-sm tracking-tight">DataMind</span>
            <Badge variant="secondary" className="text-xs hidden sm:inline-flex cursor-pointer">Finance</Badge>
          </div>

          <Separator orientation="vertical" className="h-5" />

          <nav className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => { setPage("statements"); setSelectedId(null); }}
              className={cn(
                "gap-2 cursor-pointer",
                page === "statements" || page === "detail"
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground"
              )}
            >
              <FileText className="size-3.5" />
              Statements
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setPage("audit")}
              className={cn(
                "gap-2 cursor-pointer",
                page === "audit"
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground"
              )}
            >
              <ClipboardList className="size-3.5" />
              Audit Trail
            </Button>
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground">
              <ShieldCheck className="size-3.5 text-emerald-500" />
              <span>Finance Ops</span>
            </div>
            <ModeToggle />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-screen-xl mx-auto w-full px-4 py-6">
        {page === "statements" && (
          <StatementList onOpenDetail={openDetail} />
        )}
        {page === "detail" && selectedId && (
          <StatementDetail id={selectedId} onBack={backToList} />
        )}
        {page === "audit" && (
          <AuditTrail onOpenDetail={openDetail} />
        )}
      </main>
    </div>
  );
}
