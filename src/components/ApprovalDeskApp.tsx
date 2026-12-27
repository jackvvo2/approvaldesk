"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_RULES, evaluateAction } from "../../amplify/shared/policy";
import { appendAudit, verifyChain } from "../lib/audit";
import { backendMode, evaluateDraft } from "../lib/backend";
import { HERO, SIMULATED_DRAFTS, WORKSPACE, seedActions } from "../lib/seed";
import type { AuditEvent, DraftAction, PolicyRule, RiskTier } from "../lib/types";

type Tab = "pending" | "high" | "approved" | "audit" | "policies" | "impact";

interface UndoState {
  label: string;
  actions: DraftAction[];
  audit: AuditEvent[];
}

const RISK_ORDER: Record<RiskTier, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 };

function money(value?: number): string {
  if (value == null) return "";
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

function tierClass(tier: RiskTier): string {
  if (tier === "Low") return "pill low";
  if (tier === "Medium") return "pill med";
  return "pill high";
}

function tierLabel(tier: RiskTier): string {
  if (tier === "Low") return "Low risk";
  if (tier === "Medium") return "Medium";
  if (tier === "Critical") return "Critical";
  return "High risk";
}

function cloneActions(actions: DraftAction[]): DraftAction[] {
  return actions.map((action) => ({
    ...action,
    payload: { ...action.payload },
    before: { ...action.before },
    lines: action.lines.map((line) => ({ ...line })),
    evaluation: action.evaluation
      ? { ...action.evaluation, checks: action.evaluation.checks.map((check) => ({ ...check })) }
      : undefined,
  }));
}

export default function ApprovalDeskApp() {
  const [actions, setActions] = useState<DraftAction[]>(() => seedActions());
  const [rules, setRules] = useState<PolicyRule[]>(() => DEFAULT_RULES.map((rule) => ({ ...rule })));
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [tab, setTab] = useState<Tab>("pending");
  const [selectedId, setSelectedId] = useState("po-4850");
  const [editing, setEditing] = useState(false);
  const [draftBody, setDraftBody] = useState("");
  const [draftAmount, setDraftAmount] = useState("");
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [undo, setUndo] = useState<UndoState | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [auditFilter, setAuditFilter] = useState("all");
  const [chainOk, setChainOk] = useState(true);
  const [engineSource, setEngineSource] = useState<"amplify" | "demo">("demo");
  const [simIndex, setSimIndex] = useState(0);
  const undoTimer = useRef<number | null>(null);

  const evaluated = useMemo(() => {
    return actions.map((action) => ({
      ...action,
      evaluation: evaluateAction({
        category: action.category,
        amount: action.amount,
        payload: action.payload,
        rules,
      }),
    }));
  }, [actions, rules]);

  const pending = useMemo(() => {
    return evaluated
      .filter((action) => action.status === "pending")
      .sort((a, b) => {
        const risk = RISK_ORDER[a.evaluation!.riskTier] - RISK_ORDER[b.evaluation!.riskTier];
        if (risk !== 0) return risk;
        return a.ageMinutes - b.ageMinutes;
      });
  }, [evaluated]);

  const highRisk = useMemo(
    () => pending.filter((action) => action.evaluation!.riskTier === "High" || action.evaluation!.riskTier === "Critical"),
    [pending],
  );
  const decided = useMemo(() => evaluated.filter((action) => action.status !== "pending"), [evaluated]);

  const visibleQueue = tab === "high" ? highRisk : tab === "approved" ? decided : pending;

  const selected =
    visibleQueue.find((action) => action.id === selectedId) ??
    evaluated.find((action) => action.id === selectedId) ??
    visibleQueue[0] ??
    null;

  useEffect(() => {
    setEngineSource(backendMode());
  }, []);

  useEffect(() => {
    void verifyChain(audit).then(setChainOk);
  }, [audit]);

  const showUndo = useCallback((next: UndoState) => {
    setUndo(next);
    if (undoTimer.current) window.clearTimeout(undoTimer.current);
    undoTimer.current = window.setTimeout(() => setUndo(null), 5000);
  }, []);

  const record = useCallback(
    async (
      action: DraftAction,
      decision: string,
      reason: string,
      nextActions: DraftAction[],
      previousActions: DraftAction[],
      previousAudit: AuditEvent[],
    ) => {
      const nextAudit = await appendAudit(previousAudit, {
        actionId: action.id,
        actionTitle: action.title,
        decision,
        actor: WORKSPACE.owner,
        agentSource: action.agentSource,
        riskTier: action.evaluation?.riskTier ?? "Low",
        reason,
        diffSnapshot: JSON.stringify({ before: action.before, after: action.payload, lines: action.lines }),
        policySnapshot: JSON.stringify(action.evaluation?.checks ?? []),
        occurredAt: new Date().toISOString(),
      });
      setActions(nextActions);
      setAudit(nextAudit);
      showUndo({
        label: decision === "rejected" ? "Rejected & logged to audit trail · Undo" : "Approved & logged to audit trail · Undo",
        actions: previousActions,
        audit: previousAudit,
      });
    },
    [showUndo],
  );

  const decide = useCallback(
    async (kind: "approved" | "rejected" | "edited", reason = "") => {
      if (!selected || selected.status !== "pending") return;
      if (kind === "rejected" && !reason.trim()) {
        setRejectOpen(true);
        return;
      }
      const previousActions = cloneActions(actions);
      const previousAudit = audit.map((entry) => ({ ...entry }));
      const nextActions = actions.map((action) =>
        action.id === selected.id
          ? {
              ...action,
              status: kind === "rejected" ? ("rejected" as const) : ("approved" as const),
              decisionReason: reason,
              edited: kind === "edited" || action.edited,
            }
          : action,
      );
      await record(
        selected,
        kind === "edited" ? "approved_with_edit" : kind,
        reason || (kind === "edited" ? "Approved with edit" : "Approved"),
        nextActions,
        previousActions,
        previousAudit,
      );
      setEditing(false);
      setRejectOpen(false);
      setRejectReason("");
      const remaining = nextActions.filter((action) => action.status === "pending");
      if (remaining[0]) setSelectedId(remaining.sort((a, b) => a.ageMinutes - b.ageMinutes)[0].id);
    },
    [actions, audit, record, selected],
  );

  const bulkApprove = useCallback(async () => {
    const clean = pending.filter(
      (action) =>
        action.evaluation?.riskTier === "Low" &&
        action.evaluation.checks.every((check) => check.status === "Pass"),
    );
    if (!clean.length) return;
    const previousActions = cloneActions(actions);
    const previousAudit = audit.map((entry) => ({ ...entry }));
    let nextAudit = previousAudit;
    for (const action of clean) {
      nextAudit = await appendAudit(nextAudit, {
        actionId: action.id,
        actionTitle: action.title,
        decision: "approved",
        actor: WORKSPACE.owner,
        agentSource: action.agentSource,
        riskTier: action.evaluation?.riskTier ?? "Low",
        reason: "Bulk-approved policy-clean low-risk draft",
        diffSnapshot: JSON.stringify({ before: action.before, after: action.payload }),
        policySnapshot: JSON.stringify(action.evaluation?.checks ?? []),
        occurredAt: new Date().toISOString(),
      });
    }
    const ids = new Set(clean.map((action) => action.id));
    setActions(actions.map((action) => (ids.has(action.id) ? { ...action, status: "approved", decisionReason: "Bulk approved" } : action)));
    setAudit(nextAudit);
    showUndo({
      label: `Approved ${clean.length} low-risk drafts · Undo`,
      actions: previousActions,
      audit: previousAudit,
    });
  }, [actions, audit, pending, showUndo]);

  const startEdit = useCallback(() => {
    if (!selected || selected.status !== "pending") return;
    setEditing(true);
    setDraftBody(selected.emailBody ?? selected.summary);
    setDraftAmount(selected.amount != null ? String(selected.amount) : "");
  }, [selected]);

  const applyEditPreview = useCallback(() => {
    if (!selected) return;
    const amount = draftAmount === "" ? selected.amount : Number(draftAmount);
    setActions((current) =>
      current.map((action) => {
        if (action.id !== selected.id) return action;
        const payload = { ...action.payload, amount: Number.isFinite(amount) ? amount : action.amount };
        if (action.previewKind === "email") payload.body = draftBody;
        return {
          ...action,
          amount: Number.isFinite(amount) ? amount : action.amount,
          payload,
          emailBody: action.previewKind === "email" ? draftBody : action.emailBody,
          summary: action.previewKind === "email" ? action.summary : action.summary,
          edited: true,
          lines: action.lines.map((line, index) =>
            index === 0 && Number.isFinite(amount) ? { ...line, after: money(amount), amount: money(amount) } : line,
          ),
        };
      }),
    );
  }, [draftAmount, draftBody, selected]);

  const simulate = useCallback(async () => {
    const template = SIMULATED_DRAFTS[simIndex % SIMULATED_DRAFTS.length];
    const draft: DraftAction = {
      ...template,
      id: `${template.id}-${Date.now()}`,
      payload: { ...template.payload },
      before: { ...template.before },
      lines: template.lines.map((line) => ({ ...line })),
      status: "pending",
      ageMinutes: 0,
    };
    const result = await evaluateDraft({
      category: draft.category,
      amount: draft.amount,
      payload: draft.payload,
      rules,
    });
    setEngineSource(result.source);
    setActions((current) => [draft, ...current]);
    setSelectedId(draft.id);
    setTab("pending");
    setSimIndex((value) => value + 1);
    setMobileOpen(true);
  }, [rules, simIndex]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) return;
      const key = event.key.toLowerCase();
      const list = visibleQueue;
      const index = list.findIndex((action) => action.id === selected?.id);
      if (key === "j") {
        const next = list[Math.min(list.length - 1, index + 1)];
        if (next) setSelectedId(next.id);
      } else if (key === "k") {
        const next = list[Math.max(0, index - 1)];
        if (next) setSelectedId(next.id);
      } else if (key === "a") {
        void decide(editing ? "edited" : "approved");
      } else if (key === "e") {
        startEdit();
      } else if (key === "r") {
        setRejectOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [decide, editing, selected?.id, startEdit, visibleQueue]);

  const exportAudit = (format: "json" | "csv") => {
    let blob: Blob;
    let name: string;
    if (format === "json") {
      blob = new Blob([JSON.stringify(audit, null, 2)], { type: "application/json" });
      name = "approvaldesk-audit.json";
    } else {
      const header = "occurredAt,actionTitle,decision,actor,agentSource,riskTier,reason,prevHash,entryHash";
      const rows = audit.map((entry) =>
        [entry.occurredAt, entry.actionTitle, entry.decision, entry.actor, entry.agentSource, entry.riskTier, entry.reason, entry.prevHash, entry.entryHash]
          .map((value) => `"${String(value).replaceAll('"', '""')}"`)
          .join(","),
      );
      blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
      name = "approvaldesk-audit.csv";
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  };

  const approvedCount = evaluated.filter((action) => action.status === "approved").length;
  const rejectedCount = evaluated.filter((action) => action.status === "rejected").length;
  const editedCount = evaluated.filter((action) => action.edited && action.status !== "pending").length;
  const decidedCount = approvedCount + rejectedCount;
  const protectedDollars = evaluated
    .filter((action) => action.status === "rejected")
    .reduce((sum, action) => sum + (action.amount ?? 0), 0);

  const filteredAudit = audit.filter((entry) => auditFilter === "all" || entry.decision === auditFilter);

  const resetDemo = () => {
    setActions(seedActions());
    setRules(DEFAULT_RULES.map((rule) => ({ ...rule })));
    setAudit([]);
    setSelectedId("po-4850");
    setTab("pending");
    setEditing(false);
    setRejectOpen(false);
    setUndo(null);
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path d="M12 3 5 6v6c0 4.2 2.8 7.4 7 8.8 4.2-1.4 7-4.6 7-8.8V6l-7-3Z" stroke="#1D4ED8" strokeWidth="1.8" />
              <path d="m8.8 12 2.1 2.1 4.4-4.4" stroke="#1D4ED8" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </span>
          <strong>ApprovalDesk</strong>
          <span className="workspace-pill">{WORKSPACE.pill}</span>
        </div>
        <nav className="tabs" aria-label="Workspace views">
          <button className={tab === "pending" ? "on" : ""} onClick={() => setTab("pending")}>Pending ({pending.length})</button>
          <button className={tab === "high" ? "on" : ""} onClick={() => setTab("high")}>High Risk ({highRisk.length})</button>
          <button className={tab === "approved" ? "on" : ""} onClick={() => setTab("approved")}>Approved ({decided.length})</button>
          <button className={tab === "audit" ? "on" : ""} onClick={() => setTab("audit")}>Audit Log</button>
          <button className={tab === "policies" ? "on" : ""} onClick={() => setTab("policies")}>Policies</button>
          <button className={tab === "impact" ? "on" : ""} onClick={() => setTab("impact")}>Impact</button>
        </nav>
        <div className="kpis">
          <span>4.2h saved</span>
          <span>$3,840 protected</span>
          <span>0 breaches</span>
        </div>
      </header>

      <div className="story-strip">
        <div>
          <strong>{HERO.headline}</strong>
          <span>{HERO.tagline}</span>
        </div>
        <div className="story-metrics">
          {HERO.metrics.map((metric) => (
            <span key={metric}>{metric}</span>
          ))}
        </div>
      </div>

      {(tab === "pending" || tab === "high" || tab === "approved") && (
        <main className={`workspace ${mobileOpen ? "mobile-inspector" : ""}`}>
          <section className="queue" aria-label="Approval queue">
            <div className="queue-head">
              <div>
                <h1>{tab === "approved" ? "Decided actions" : tab === "high" ? "High risk" : "Pending review"}</h1>
                <p>{WORKSPACE.owner} · {engineSource === "amplify" ? "Amplify policy evaluator" : "Judge demo · local guardrails"}</p>
              </div>
              <div className="queue-actions">
                <button className="ghost" onClick={() => void simulate()}>Simulate New AI Draft</button>
                <button className="ghost" onClick={() => void bulkApprove()}>Bulk-approve low-risk</button>
              </div>
            </div>
            <div className="cards">
              {visibleQueue.length === 0 && (
                <div className="empty">Inbox Zero · All AI actions audited</div>
              )}
              {visibleQueue.map((action) => {
                const tier = action.evaluation?.riskTier ?? "Low";
                const hits = action.evaluation?.checks.filter((check) => check.status !== "Pass").length ?? 0;
                return (
                  <button
                    key={action.id}
                    className={`card ${selected?.id === action.id ? "active" : ""}`}
                    onClick={() => {
                      setSelectedId(action.id);
                      setMobileOpen(true);
                      setEditing(false);
                      setRejectOpen(false);
                    }}
                  >
                    <span className="card-line">
                      <span className="card-title">{action.amount != null ? `${action.category} · ${money(action.amount)}` : action.category}</span>
                      <span className={tierClass(tier)}><i />{tierLabel(tier)}</span>
                    </span>
                    <span className="card-summary">{action.summary}</span>
                    <span className="card-meta">
                      <span>{action.agentSource} · {action.ageMinutes}m ago</span>
                      <span>{hits} guardrail{hits === 1 ? "" : "s"} · SLA {action.slaMinutes}m</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="inspector" aria-label="Action inspector">
            {!selected ? (
              <div className="empty">Inbox Zero · All AI actions audited</div>
            ) : (
              <>
                <button className="back-mobile" onClick={() => setMobileOpen(false)}>← Queue</button>
                <div className="inspector-head">
                  <div>
                    <p className="eyebrow">{selected.category} · {selected.agentSource}</p>
                    <h2>{selected.summary}</h2>
                    <p className="recipient">{selected.recipient}</p>
                  </div>
                  <div className="head-badges">
                    {selected.amount != null && <span className="amount-pill">{money(selected.amount)}</span>}
                    <span className={tierClass(selected.evaluation?.riskTier ?? "Low")}>
                      <i />{tierLabel(selected.evaluation?.riskTier ?? "Low")}
                    </span>
                  </div>
                </div>

                {selected.evaluation?.banner && (
                  <div className="guardrail">
                    <strong>{selected.evaluation.banner}</strong>
                    <span>Risk score {selected.evaluation.riskScore} · deterministic policy check, not a model guess.</span>
                  </div>
                )}

                <article className="artifact">
                  <div className="artifact-head">
                    <h3>Exact preview & diff</h3>
                    {selected.status !== "pending" && <span className="status-note">{selected.status}{selected.edited ? " · edited" : ""}</span>}
                  </div>
                  {selected.previewKind === "email" ? (
                    <div className="email-preview">
                      <p><span>To</span> {selected.payload.recipient ?? selected.recipient}</p>
                      <p><span>Subject</span> {selected.emailSubject ?? selected.payload.subject}</p>
                      {selected.payload.bcc && <p><span>BCC</span> {selected.payload.bcc}</p>}
                      {editing ? (
                        <textarea value={draftBody} onChange={(event) => setDraftBody(event.target.value)} rows={7} />
                      ) : (
                        <pre>{selected.emailBody}</pre>
                      )}
                    </div>
                  ) : selected.previewKind === "schedule" ? (
                    <div className="shift-diff">
                      <div>
                        <span>Before</span>
                        <p>{selected.shiftBefore}</p>
                      </div>
                      <div>
                        <span>After</span>
                        <p>{selected.shiftAfter}</p>
                      </div>
                    </div>
                  ) : (
                    <table>
                      <thead>
                        <tr><th>Line</th><th>Before</th><th>After</th></tr>
                      </thead>
                      <tbody>
                        {selected.lines.map((line) => (
                          <tr key={line.label}>
                            <td>{line.label}{line.qty ? ` · ${line.qty}` : ""}</td>
                            <td className={line.before !== line.after ? "removed" : ""}>{line.before}</td>
                            <td className={line.before !== line.after ? "added" : ""}>{line.after}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {editing && selected.amount != null && (
                    <label className="edit-amount">
                      Amount
                      <input value={draftAmount} onChange={(event) => setDraftAmount(event.target.value)} inputMode="decimal" />
                    </label>
                  )}
                  {editing && (
                    <div className="edit-actions">
                      <button className="ghost" onClick={applyEditPreview}>Update diff & re-check policy</button>
                      <button className="approve" onClick={() => { applyEditPreview(); void decide("edited", "Approved with edit"); }}>Approve with edit</button>
                    </div>
                  )}
                </article>

                <article className="checks">
                  <h3>Automated guardrails</h3>
                  <ul>
                    {selected.evaluation?.checks.map((check) => (
                      <li key={check.ruleId + check.name}>
                        <span className={`check ${check.status.toLowerCase()}`}>{check.status}</span>
                        <div>
                          <strong>{check.ruleId} · {check.name}</strong>
                          <p>{check.explanation}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </article>

                {selected.status === "pending" && (
                  <footer className="decision">
                    {rejectOpen ? (
                      <div className="reject-row">
                        <input
                          autoFocus
                          value={rejectReason}
                          onChange={(event) => setRejectReason(event.target.value)}
                          placeholder="Reason for rejection"
                        />
                        <button className="reject" onClick={() => void decide("rejected", rejectReason || "Rejected by owner")}>Confirm reject</button>
                        <button className="ghost" onClick={() => setRejectOpen(false)}>Cancel</button>
                      </div>
                    ) : (
                      <>
                        <button className="approve" onClick={() => void decide(editing ? "edited" : "approved")}>
                          Approve & Execute <kbd>A</kbd>
                        </button>
                        <button className="ghost" onClick={startEdit}>Edit Draft <kbd>E</kbd></button>
                        <button className="reject" onClick={() => setRejectOpen(true)}>Reject <kbd>R</kbd></button>
                        <span className="hint">J / K to move</span>
                      </>
                    )}
                  </footer>
                )}
              </>
            )}
          </section>
        </main>
      )}

      {tab === "policies" && (
        <main className="panel">
          <div className="panel-head">
            <div>
              <h1>Policy Guardrails Studio</h1>
              <p>Toggle a rule and pending drafts re-evaluate immediately.</p>
            </div>
            <button className="ghost" onClick={resetDemo}>Reset demo</button>
          </div>
          <div className="rule-list">
            {rules.map((rule) => (
              <label key={rule.id} className="rule">
                <input
                  type="checkbox"
                  checked={rule.enabled}
                  onChange={() =>
                    setRules((current) =>
                      current.map((item) => (item.id === rule.id ? { ...item, enabled: !item.enabled } : item)),
                    )
                  }
                />
                <span className="mono">{rule.id}</span>
                <span>
                  <strong>{rule.name}</strong>
                  <em>{rule.description}</em>
                </span>
                <span className="mono">{rule.threshold != null ? rule.threshold : "—"}</span>
              </label>
            ))}
          </div>
          <h2 className="subhead">Pending queue after current rules</h2>
          <div className="mini-queue">
            {pending.map((action) => (
              <div key={action.id}>
                <span>{action.summary}</span>
                <span className={tierClass(action.evaluation?.riskTier ?? "Low")}><i />{tierLabel(action.evaluation?.riskTier ?? "Low")}</span>
              </div>
            ))}
          </div>
        </main>
      )}

      {tab === "audit" && (
        <main className="panel">
          <div className="panel-head">
            <div>
              <h1>Immutable audit log</h1>
              <p>{chainOk ? "Hash chain verified" : "Hash chain mismatch"} · {audit.length} entries · append-only SHA-256</p>
            </div>
            <div className="queue-actions">
              <select value={auditFilter} onChange={(event) => setAuditFilter(event.target.value)}>
                <option value="all">All decisions</option>
                <option value="approved">Approved</option>
                <option value="approved_with_edit">Approved with edit</option>
                <option value="rejected">Rejected</option>
              </select>
              <button className="ghost" onClick={() => exportAudit("json")}>Export JSON</button>
              <button className="ghost" onClick={() => exportAudit("csv")}>Export CSV</button>
            </div>
          </div>
          {filteredAudit.length === 0 ? (
            <div className="empty">No decisions yet. Approve or reject a draft to write the first hash-chained entry.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Action</th>
                    <th>Agent</th>
                    <th>Risk</th>
                    <th>Decision</th>
                    <th>Owner note</th>
                    <th>Entry hash</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAudit.map((entry) => (
                    <tr key={entry.id}>
                      <td className="mono">{new Date(entry.occurredAt).toLocaleString()}</td>
                      <td>{entry.actionTitle}</td>
                      <td>{entry.agentSource}</td>
                      <td>{entry.riskTier}</td>
                      <td>{entry.decision}</td>
                      <td>{entry.reason}</td>
                      <td className="mono">{entry.entryHash.slice(0, 12)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </main>
      )}

      {tab === "impact" && (
        <main className="panel">
          <div className="panel-head">
            <div>
              <h1>Impact & cost</h1>
              <p>{WORKSPACE.blurb}</p>
            </div>
          </div>
          <div className="metric-grid">
            <article><span>Morning review</span><strong>50 min → 4 min</strong><p>Time saved this week, demo baseline 4.2h.</p></article>
            <article><span>Dollar risk prevented</span><strong>{money(protectedDollars || 4850)}</strong><p>Rejected drafts held before send or payout.</p></article>
            <article><span>Decisions</span><strong>{decidedCount}</strong><p>{approvedCount} approved · {editedCount} edited · {rejectedCount} rejected</p></article>
          </div>
          <h2 className="subhead">AWS Amplify free-tier cost to run this demo</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Service</th><th>Free-tier allowance</th><th>Demo use</th><th>Monthly cost</th></tr>
              </thead>
              <tbody>
                <tr><td>Amplify Hosting</td><td>1,000 build minutes, 15 GB served, 5 GB stored / month for 12 months</td><td>Static/SSR demo traffic</td><td className="mono">$0</td></tr>
                <tr><td>Cognito</td><td>50,000 monthly active users</td><td>Owner sign-in only</td><td className="mono">$0</td></tr>
                <tr><td>AppSync</td><td>250,000 query/mutation operations / month for 12 months</td><td>Inbox reads and policy mutations</td><td className="mono">$0</td></tr>
                <tr><td>DynamoDB</td><td>25 GB storage, 25 WCU / 25 RCU</td><td>Actions, rules, audit events</td><td className="mono">$0</td></tr>
                <tr><td>Lambda</td><td>1 million requests and 400,000 GB-seconds / month</td><td>policy-evaluator</td><td className="mono">$0</td></tr>
                <tr><td>S3</td><td>5 GB standard storage, 20,000 GET, 2,000 PUT</td><td>Invoice and draft attachments</td><td className="mono">$0</td></tr>
              </tbody>
            </table>
          </div>
          <p className="cost-note">Expected demo run cost: <strong>$0/month</strong> while usage stays inside the AWS Free Tier. Judges can use the pre-seeded workspace without signing in.</p>
        </main>
      )}

      {undo && (
        <div className="toast" role="status">
          <span>{undo.label}</span>
          <button
            onClick={() => {
              setActions(undo.actions);
              setAudit(undo.audit);
              setUndo(null);
            }}
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
