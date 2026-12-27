import type { ActionPayload, Category, EvaluationResult, PolicyCheck, PolicyRule, RiskTier } from "../../amplify/shared/policy";

export type { ActionPayload, Category, EvaluationResult, PolicyCheck, PolicyRule, RiskTier };

export type ActionStatus = "pending" | "approved" | "rejected";

export interface LineItem {
  label: string;
  qty?: string;
  before?: string;
  after?: string;
  amount?: string;
}

export interface DraftAction {
  id: string;
  title: string;
  summary: string;
  category: Category;
  agentSource: string;
  amount?: number;
  recipient: string;
  ageMinutes: number;
  slaMinutes: number;
  status: ActionStatus;
  payload: ActionPayload;
  before: ActionPayload;
  previewKind: "email" | "refund" | "po" | "schedule" | "payment";
  lines: LineItem[];
  emailBody?: string;
  emailSubject?: string;
  shiftBefore?: string;
  shiftAfter?: string;
  evaluation?: EvaluationResult;
  decisionReason?: string;
  edited?: boolean;
}

export interface AuditEvent {
  id: string;
  actionId: string;
  actionTitle: string;
  decision: string;
  actor: string;
  agentSource: string;
  riskTier: RiskTier;
  reason: string;
  diffSnapshot: string;
  policySnapshot: string;
  prevHash: string;
  entryHash: string;
  occurredAt: string;
}
