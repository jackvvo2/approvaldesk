import { type ClientSchema, a, defineData } from "@aws-amplify/backend";
import { policyEvaluator } from "../functions/policy-evaluator/resource";

const schema = a.schema({
  ApprovalAction: a
    .model({
      title: a.string().required(),
      summary: a.string().required(),
      category: a.enum([
        "outbound_email",
        "customer_refund",
        "vendor_po",
        "schedule_change",
        "payment_payout",
      ]),
      agentSource: a.string().required(),
      amount: a.float(),
      status: a.enum(["pending", "approved", "rejected", "edited"]),
      riskTier: a.enum(["Low", "Medium", "High", "Critical"]),
      riskScore: a.integer(),
      payload: a.json(),
      beforeSnapshot: a.json(),
      policyChecks: a.json(),
      slaDueAt: a.datetime(),
      decisionReason: a.string(),
      decidedBy: a.string(),
      decidedAt: a.datetime(),
    })
    .authorization((allow) => [
      allow.owner(),
      allow.authenticated().to(["read", "create", "update"]),
      allow.publicApiKey().to(["read"]),
    ]),

  PolicyRule: a
    .model({
      ruleKey: a.string().required(),
      name: a.string().required(),
      description: a.string().required(),
      enabled: a.boolean().default(true),
      threshold: a.float(),
    })
    .authorization((allow) => [
      allow.owner(),
      allow.authenticated().to(["read", "update"]),
      allow.publicApiKey().to(["read"]),
    ]),

  AuditEvent: a
    .model({
      actionId: a.string().required(),
      actionTitle: a.string().required(),
      decision: a.string().required(),
      actor: a.string().required(),
      agentSource: a.string(),
      riskTier: a.string(),
      reason: a.string(),
      diffSnapshot: a.json(),
      policySnapshot: a.json(),
      prevHash: a.string().required(),
      entryHash: a.string().required(),
      occurredAt: a.datetime().required(),
    })
    .authorization((allow) => [
      allow.owner(),
      allow.authenticated().to(["read", "create"]),
      allow.publicApiKey().to(["read"]),
    ]),

  WorkspaceStats: a
    .model({
      workspaceName: a.string().required(),
      minutesSavedWeek: a.integer(),
      dollarsProtected: a.float(),
      approvalRate: a.float(),
      editRate: a.float(),
      rejectRate: a.float(),
    })
    .authorization((allow) => [
      allow.owner(),
      allow.authenticated().to(["read", "update"]),
      allow.publicApiKey().to(["read"]),
    ]),

  evaluatePolicy: a
    .mutation()
    .arguments({
      category: a.string().required(),
      amount: a.float(),
      payload: a.json().required(),
      rules: a.json(),
    })
    .returns(a.json())
    .handler(a.handler.function(policyEvaluator))
    .authorization((allow) => [allow.authenticated(), allow.publicApiKey()]),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: "userPool",
    apiKeyAuthorizationMode: {
      expiresInDays: 30,
    },
  },
});
