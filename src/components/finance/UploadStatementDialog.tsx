import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/lib/supabase";
import type { StatementType } from "@/lib/types";
import { Upload, FileText, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

const SAMPLE_BALANCED = `account_number,account_name,debit,credit,currency
1000,Cash and Cash Equivalents,150000.00,0.00,USD
1100,Accounts Receivable,85000.00,0.00,USD
1200,Inventory,45000.00,0.00,USD
1500,Property Plant Equipment,200000.00,0.00,USD
2000,Accounts Payable,0.00,95000.00,USD
2100,Short-term Loans,0.00,50000.00,USD
2500,Long-term Debt,0.00,180000.00,USD
3000,Common Stock,0.00,100000.00,USD
3100,Retained Earnings,0.00,55000.00,USD
4000,Revenue,0.00,125000.00,USD
5000,Cost of Goods Sold,75000.00,0.00,USD
6000,Operating Expenses,50000.00,0.00,USD`;

const SAMPLE_UNBALANCED = `account_number,account_name,debit,credit,currency
1000,Cash and Cash Equivalents,150000.00,0.00,USD
1100,Accounts Receivable,85000.00,0.00,USD
1200,Inventory,45000.00,0.00,USD
1500,Property Plant Equipment,200000.00,0.00,USD
2000,Accounts Payable,0.00,95000.00,USD
2100,Short-term Loans,0.00,50000.00,USD
2500,Long-term Debt,0.00,180000.00,USD
3000,Common Stock,0.00,100000.00,USD
3100,Retained Earnings,0.00,55000.00,USD
4000,Revenue,0.00,125000.00,USD
5000,Cost of Goods Sold,75000.00,0.00,USD
6000,Operating Expenses,55000.00,0.00,USD`;

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
}

export function UploadStatementDialog({ open, onClose, onCreated }: Props) {
  const [filename, setFilename] = useState("");
  const [statementType, setStatementType] = useState<StatementType>("trial_balance");
  const [period, setPeriod] = useState("2024-Q1");
  const [currency, setCurrency] = useState("USD");
  const [fileContent, setFileContent] = useState("");
  const [createdBy, setCreatedBy] = useState("ops@datamind.io");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFilename(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      setFileContent(ev.target?.result as string);
    };
    reader.readAsText(file);
  }

  async function handleSubmit() {
    if (!filename.trim()) { setError("Filename is required."); return; }
    if (!fileContent.trim()) { setError("File content is required. Upload a CSV or paste content."); return; }

    setLoading(true);
    setError(null);

    const { data, error: dbErr } = await supabase
      .from("statements")
      .insert({
        filename: filename.trim(),
        statement_type: statementType,
        status: "draft",
        file_content: fileContent,
        created_by: createdBy || "ops@datamind.io",
        currency,
        period: period || null,
      })
      .select("id")
      .single();

    setLoading(false);

    if (dbErr || !data) {
      setError(dbErr?.message ?? "Failed to create statement.");
      return;
    }

    // Audit event
    await supabase.from("audit_events").insert({
      statement_id: data.id,
      event_type: "upload",
      triggered_by: createdBy || "ops@datamind.io",
      result: "success",
      summary: `Statement uploaded: ${filename}`,
      metadata: { statement_type: statementType, period, currency },
    });

    onCreated(data.id);
    resetForm();
  }

  function resetForm() {
    setFilename("");
    setStatementType("trial_balance");
    setPeriod("2024-Q1");
    setCurrency("USD");
    setFileContent("");
    setError(null);
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) { onClose(); resetForm(); } }}>
      <DialogContent className="sm:max-w-lg max-h-screen flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="size-4" />
            Upload Statement
          </DialogTitle>
          <DialogDescription>
            Upload a financial statement CSV for validation and review.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 overflow-y-auto flex-1 pr-4">
          {/* Sample loaders */}
          <div className="flex gap-2">
            <p className="text-xs text-muted-foreground self-center mr-1">Load sample:</p>
            <Button
              size="xs"
              variant="outline"
              className="cursor-pointer"
              onClick={() => {
                setFilename("trial_balance_balanced.csv");
                setFileContent(SAMPLE_BALANCED);
                setStatementType("trial_balance");
              }}
            >
              Balanced TB
            </Button>
            <Button
              size="xs"
              variant="outline"
              className="cursor-pointer"
              onClick={() => {
                setFilename("trial_balance_unbalanced.csv");
                setFileContent(SAMPLE_UNBALANCED);
                setStatementType("trial_balance");
              }}
            >
              Unbalanced TB
            </Button>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="filename">Filename</Label>
            <Input
              id="filename"
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              placeholder="trial_balance_Q1_2024.csv"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label>Statement Type</Label>
              <Select value={statementType} onValueChange={(v) => setStatementType(v as StatementType)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="trial_balance">Trial Balance</SelectItem>
                  <SelectItem value="income_statement">Income Statement</SelectItem>
                  <SelectItem value="balance_sheet">Balance Sheet</SelectItem>
                  <SelectItem value="cash_flow">Cash Flow</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="period">Period</Label>
              <Input
                id="period"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                placeholder="2024-Q1"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label htmlFor="currency">Currency</Label>
              <Input
                id="currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                placeholder="USD"
                maxLength={3}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="created-by">Created By</Label>
              <Input
                id="created-by"
                value={createdBy}
                onChange={(e) => setCreatedBy(e.target.value)}
                placeholder="user@company.com"
              />
            </div>
          </div>

          {/* File upload */}
          <div className="grid gap-2">
            <Label>CSV File</Label>
            <div
              onClick={() => fileRef.current?.click()}
              className={cn(
                "border-2 border-dashed rounded-lg p-4 text-center cursor-pointer transition-colors",
                "hover:border-ring hover:bg-accent/50",
                fileContent ? "border-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/20" : "border-border"
              )}
            >
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={handleFileChange}
              />
              {fileContent ? (
                <div className="flex items-center justify-center gap-2 text-sm text-emerald-700 dark:text-emerald-400">
                  <FileText className="size-4" />
                  File loaded ({fileContent.split("\n").length - 1} data rows)
                </div>
              ) : (
                <div className="text-sm text-muted-foreground">
                  <Upload className="size-4 mx-auto mb-1" />
                  Click to upload CSV
                </div>
              )}
            </div>
          </div>

          {/* Or paste */}
          <div className="grid gap-2">
            <Label>Or paste CSV content</Label>
            <Textarea
              value={fileContent}
              onChange={(e) => setFileContent(e.target.value)}
              placeholder="account_number,account_name,debit,credit,currency&#10;1000,Cash,50000,0,USD"
              className="font-mono text-xs min-h-20 resize-y"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 text-sm text-destructive bg-destructive/10 rounded-md p-3">
              <AlertCircle className="size-4 mt-0.5 shrink-0" />
              {error}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" className="cursor-pointer" onClick={() => { onClose(); resetForm(); }}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={loading} className="cursor-pointer">
            {loading ? "Uploading…" : "Upload Statement"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
