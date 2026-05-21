import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    if (req.method !== "POST") {
      return new Response(
        JSON.stringify({ error: "Method not allowed" }),
        { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { statement_id, action, triggered_by = "system" } = body;

    if (!statement_id || !action) {
      return new Response(
        JSON.stringify({ error: "statement_id and action are required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Fetch statement with latest validation result
    const { data: statement, error: stmtError } = await supabase
      .from("statements")
      .select("*")
      .eq("id", statement_id)
      .maybeSingle();

    if (stmtError || !statement) {
      return new Response(
        JSON.stringify({ error: "Statement not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Get latest validation result
    const { data: latestValidation } = await supabase
      .from("validation_results")
      .select("*")
      .eq("statement_id", statement_id)
      .order("checked_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let newStatus: string;
    let auditResult: string;
    let responseMessage: string;

    if (action === "send_to_review") {
      // Workflow guard: trial_balance must pass finance checks first
      if (statement.statement_type === "trial_balance") {
        if (!latestValidation || latestValidation.validation_passed !== true) {
          // Block the transition
          await supabase.from("audit_events").insert({
            statement_id,
            event_type: "send_to_review",
            triggered_by,
            result: "blocked",
            summary: "Review submission blocked: finance checks have not passed.",
            metadata: {
              statement_type: statement.statement_type,
              current_status: statement.status,
              validation_passed: latestValidation?.validation_passed ?? null,
            },
          });

          return new Response(
            JSON.stringify({
              status: "blocked",
              action,
              message: "Cannot send to review: Trial Balance finance checks must pass before review submission.",
              detail: latestValidation
                ? `Last check result: ${latestValidation.validation_passed ? "passed" : "failed"}. ${latestValidation.summary}`
                : "No finance checks have been run on this statement. Run finance checks first.",
              current_status: statement.status,
            }),
            { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
      }

      newStatus = "pending_review";
      auditResult = "success";
      responseMessage = "Statement successfully submitted for review.";

    } else if (action === "approve") {
      if (statement.status !== "pending_review") {
        return new Response(
          JSON.stringify({ error: "Statement is not in pending_review status" }),
          { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      newStatus = "reviewed";
      auditResult = "success";
      responseMessage = "Statement approved and marked as reviewed.";

    } else if (action === "reject") {
      newStatus = "rejected";
      auditResult = "fail";
      responseMessage = "Statement has been rejected.";

    } else if (action === "reopen") {
      newStatus = "draft";
      auditResult = "success";
      responseMessage = "Statement reopened to draft status.";

    } else {
      return new Response(
        JSON.stringify({ error: `Unknown action: ${action}` }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Update statement status
    const { error: updateError } = await supabase
      .from("statements")
      .update({ status: newStatus })
      .eq("id", statement_id);

    if (updateError) {
      return new Response(
        JSON.stringify({ error: "Failed to update statement status", detail: updateError.message }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Record audit event
    await supabase.from("audit_events").insert({
      statement_id,
      event_type: action,
      triggered_by,
      result: auditResult,
      summary: responseMessage,
      metadata: {
        previous_status: statement.status,
        new_status: newStatus,
        statement_type: statement.statement_type,
      },
    });

    return new Response(
      JSON.stringify({
        status: "success",
        action,
        message: responseMessage,
        statement_id,
        previous_status: statement.status,
        new_status: newStatus,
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
