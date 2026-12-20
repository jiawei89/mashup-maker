// Call from the server's final settlement, never the browser event handler.
// Use only verified server facts, never payload claims. production, realVisitor
// and analyticsAllowed must all be true. Exclude own use, probes and tests.
// jobId is the unique logical job across retries. completedAt is ISO UTC.
// outcome is ok for a usable result, error for terminal failure.
// allowance is the free 30-day limit or null for incompatible policies.
// access is the entitlement actually consumed (or reserved on failure).
// costMicros is total actual USD millionths, including failed attempts.
// coveredFrom is the start of continuous, complete accounting for this policy.
// hit is true once per free account reaching the limit in the 30-day period.
// Leave unknown fields null. Do not substitute a price estimate.
export async function recordTrialTask(db, task) {
  if (!task || task.analyticsAllowed !== true || task.production !== true ||
      task.realVisitor !== true || task.probe || task.test || task.sample ||
      !task.projectId || typeof task.jobId !== "string" || !task.jobId.trim() ||
      !["ok","error"].includes(task.outcome)) return false;
  const time = Date.parse(task.completedAt);
  if (!Number.isFinite(time)) return false;
  const bytes = new TextEncoder().encode(JSON.stringify(["trial_task",task.projectId,task.jobId]));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  const id = "evs_" + Array.from(digest.slice(0,8),n=>n.toString(16).padStart(2,"0")).join("");
  const valid = n => Number.isSafeInteger(n) && n >= 0 && n <= 1000000000000;
  const props = {
    shipsite_project_id: task.projectId,
    access: ["free","paid"].includes(task.access) ? task.access : "unknown",
    outcome: task.outcome,
    cost_micros: valid(task.costMicros) ? task.costMicros : null,
    allowance: valid(task.allowance) ? task.allowance : null,
    hit: typeof task.hit === "boolean" ? Number(task.hit) : null,
    covered_from: typeof task.coveredFrom === "string" && Date.parse(task.coveredFrom) <= time ? new Date(task.coveredFrom).toISOString() : null
  };
  await db.prepare("INSERT INTO shipsite_events(id,name,path,props,occurred_at,sid) VALUES (?,'trial_task','/',?,?,'') ON CONFLICT(id) DO NOTHING")
    .bind(id,JSON.stringify(props),new Date(time).toISOString()).run();
  return true;
}
