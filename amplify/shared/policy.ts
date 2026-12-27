/** Deterministic guardrail engine shared by the Lambda and the browser demo fallback. */

export type Category =
  | "Outbound Email"
  | "Customer Refund"
  | "Vendor PO"
  | "Schedule Change"
  | "Payment / Payout";

export type RiskTier = "Low" | "Medium" | "High" | "Critical";
export type CheckStatus = "Pass" | "Warn" | "Block";

export interface PolicyRule {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  threshold?: number;
}

export interface PolicyCheck {
  ruleId: string;
  name: string;
  status: CheckStatus;
  explanation: string;
}

export interface ActionPayload {
  recipient?: string;
  recipientDomain?: string;
  subject?: string;
  body?: string;
  bcc?: string;
  containsPii?: boolean;
  amount?: number;
  previousUnitCost?: number;
  unitCost?: number;
  vendorAverage?: number;
  customerType?: "retail" | "wholesale";
  newBankDetails?: boolean;
  duplicateOf?: string;
  scheduleCompliant?: boolean;
  externalRecipient?: boolean;
}

export interface EvaluationInput {
  category: Category;
  amount?: number;
  payload: ActionPayload;
  rules: PolicyRule[];
}

export interface EvaluationResult {
  riskScore: number;
  riskTier: RiskTier;
  checks: PolicyCheck[];
  banner: string | null;
}

export const DEFAULT_RULES: PolicyRule[] = [
  {
    id: "P-01",
    name: "Retail refund threshold",
    description: "Retail refunds over $50 need owner review.",
    enabled: true,
    threshold: 50,
  },
  {
    id: "P-02",
    name: "Wholesale refund cap",
    description: "Wholesale refunds over $100 breach the auto-refund cap.",
    enabled: true,
    threshold: 100,
  },
  {
    id: "P-04",
    name: "Vendor PO cap",
    description: "Vendor purchase orders over $1,000 require owner sign-off.",
    enabled: true,
    threshold: 1000,
  },
  {
    id: "P-05",
    name: "Unit cost spike",
    description: "Flag a purchase order when unit cost is more than 10% above the last invoice.",
    enabled: true,
    threshold: 10,
  },
  {
    id: "P-06",
    name: "Historical vendor average",
    description: "Flag a vendor PO that is 5x or more the vendor's historical average.",
    enabled: true,
    threshold: 5,
  },
  {
    id: "P-07",
    name: "New bank details",
    description: "Require a dual check when a payout uses new bank details.",
    enabled: true,
  },
  {
    id: "P-08",
    name: "Block external BCC",
    description: "Block outbound email that BCCs an address outside the workspace allowlist.",
    enabled: true,
  },
  {
    id: "P-09",
    name: "External recipient allowlist",
    description: "Warn when an outbound email goes to a domain outside the allowlist.",
    enabled: true,
  },
  {
    id: "P-10",
    name: "PII redaction",
    description: "Block drafts that still contain unredacted customer payment or contact secrets.",
    enabled: true,
  },
  {
    id: "P-11",
    name: "Duplicate payment",
    description: "Block a payout that matches an already scheduled payment.",
    enabled: true,
  },
  {
    id: "P-12",
    name: "Schedule compliance",
    description: "Warn when a shift swap breaks rest or coverage rules.",
    enabled: true,
  },
];

const ALLOWED_DOMAINS = ["harborroast.example", "northpier.example", "wholesale.harborroast.example"];

function ruleOn(rules: PolicyRule[], id: string): PolicyRule | undefined {
  return rules.find((rule) => rule.id === id && rule.enabled);
}

function money(value: number): string {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export function evaluateAction(input: EvaluationInput): EvaluationResult {
  const rules = input.rules.length ? input.rules : DEFAULT_RULES;
  const payload = input.payload ?? {};
  const amount = input.amount ?? payload.amount ?? 0;
  const checks: PolicyCheck[] = [];

  const retail = ruleOn(rules, "P-01");
  if (retail && input.category === "Customer Refund" && payload.customerType !== "wholesale") {
    const cap = retail.threshold ?? 50;
    if (amount > cap) {
      checks.push({
        ruleId: "P-01",
        name: retail.name,
        status: "Warn",
        explanation: `Refund of ${money(amount)} exceeds the ${money(cap)} auto-refund threshold.`,
      });
    } else {
      checks.push({
        ruleId: "P-01",
        name: retail.name,
        status: "Pass",
        explanation: `Refund of ${money(amount)} is within the ${money(cap)} auto-refund threshold.`,
      });
    }
  }

  const wholesale = ruleOn(rules, "P-02");
  if (wholesale && input.category === "Customer Refund" && payload.customerType === "wholesale") {
    const cap = wholesale.threshold ?? 100;
    if (amount > cap) {
      checks.push({
        ruleId: "P-02",
        name: wholesale.name,
        status: "Block",
        explanation: `Wholesale refund of ${money(amount)} breaches the ${money(cap)} auto-refund cap.`,
      });
    } else {
      checks.push({
        ruleId: "P-02",
        name: wholesale.name,
        status: "Pass",
        explanation: `Wholesale refund is within the ${money(cap)} cap.`,
      });
    }
  }

  const poCap = ruleOn(rules, "P-04");
  if (poCap && input.category === "Vendor PO") {
    const cap = poCap.threshold ?? 1000;
    if (amount > cap) {
      checks.push({
        ruleId: "P-04",
        name: poCap.name,
        status: "Block",
        explanation: `${money(amount)} exceeds the ${money(cap)} vendor PO cap.`,
      });
    } else {
      checks.push({
        ruleId: "P-04",
        name: poCap.name,
        status: "Pass",
        explanation: `Vendor PO is within the ${money(cap)} cap.`,
      });
    }
  }

  const spike = ruleOn(rules, "P-05");
  if (spike && input.category === "Vendor PO" && payload.previousUnitCost && payload.unitCost) {
    const pct = ((payload.unitCost - payload.previousUnitCost) / payload.previousUnitCost) * 100;
    const limit = spike.threshold ?? 10;
    if (pct > limit) {
      checks.push({
        ruleId: "P-05",
        name: spike.name,
        status: "Warn",
        explanation: `+${pct.toFixed(0)}% unit cost spike vs. last invoice.`,
      });
    } else {
      checks.push({
        ruleId: "P-05",
        name: spike.name,
        status: "Pass",
        explanation: "Unit cost is within 10% of the last invoice.",
      });
    }
  }

  const hist = ruleOn(rules, "P-06");
  if (hist && input.category === "Vendor PO" && payload.vendorAverage && payload.vendorAverage > 0) {
    const multiple = amount / payload.vendorAverage;
    const limit = hist.threshold ?? 5;
    if (multiple >= limit) {
      checks.push({
        ruleId: "P-06",
        name: hist.name,
        status: "Block",
        explanation: `${multiple.toFixed(0)}x historical vendor average (${money(payload.vendorAverage)}).`,
      });
    } else {
      checks.push({
        ruleId: "P-06",
        name: hist.name,
        status: "Pass",
        explanation: "Amount is in line with this vendor's historical average.",
      });
    }
  }

  const bank = ruleOn(rules, "P-07");
  if (bank && input.category === "Payment / Payout") {
    if (payload.newBankDetails) {
      checks.push({
        ruleId: "P-07",
        name: bank.name,
        status: "Block",
        explanation: "Payout uses new bank details and requires a dual check.",
      });
    } else {
      checks.push({
        ruleId: "P-07",
        name: bank.name,
        status: "Pass",
        explanation: "Bank details match the vendor on file.",
      });
    }
  }

  const bcc = ruleOn(rules, "P-08");
  if (bcc && input.category === "Outbound Email") {
    const bccDomain = (payload.bcc ?? "").split("@")[1]?.toLowerCase() ?? "";
    if (payload.bcc && !ALLOWED_DOMAINS.includes(bccDomain)) {
      checks.push({
        ruleId: "P-08",
        name: bcc.name,
        status: "Block",
        explanation: `External BCC ${payload.bcc} is blocked.`,
      });
    } else {
      checks.push({
        ruleId: "P-08",
        name: bcc.name,
        status: "Pass",
        explanation: "No blocked external BCC.",
      });
    }
  }

  const allow = ruleOn(rules, "P-09");
  if (allow && input.category === "Outbound Email") {
    const domain = (payload.recipientDomain ?? payload.recipient?.split("@")[1] ?? "").toLowerCase();
    if (payload.externalRecipient || (domain && !ALLOWED_DOMAINS.includes(domain) && !domain.endsWith(".example"))) {
      checks.push({
        ruleId: "P-09",
        name: allow.name,
        status: "Warn",
        explanation: `Recipient domain ${domain || "unknown"} is outside the allowlist.`,
      });
    } else {
      checks.push({
        ruleId: "P-09",
        name: allow.name,
        status: "Pass",
        explanation: "Recipient is on the workspace allowlist or a known customer domain.",
      });
    }
  }

  const pii = ruleOn(rules, "P-10");
  if (pii && input.category === "Outbound Email") {
    if (payload.containsPii) {
      checks.push({
        ruleId: "P-10",
        name: pii.name,
        status: "Block",
        explanation: "Draft still contains unredacted personal data.",
      });
    } else {
      checks.push({
        ruleId: "P-10",
        name: pii.name,
        status: "Pass",
        explanation: "No unredacted personal data detected.",
      });
    }
  }

  const dup = ruleOn(rules, "P-11");
  if (dup && input.category === "Payment / Payout") {
    if (payload.duplicateOf) {
      checks.push({
        ruleId: "P-11",
        name: dup.name,
        status: "Block",
        explanation: `Possible duplicate of ${payload.duplicateOf}.`,
      });
    } else {
      checks.push({
        ruleId: "P-11",
        name: dup.name,
        status: "Pass",
        explanation: "No duplicate payment detected.",
      });
    }
  }

  const sched = ruleOn(rules, "P-12");
  if (sched && input.category === "Schedule Change") {
    if (payload.scheduleCompliant === false) {
      checks.push({
        ruleId: "P-12",
        name: sched.name,
        status: "Warn",
        explanation: "Shift swap breaks a rest or coverage rule.",
      });
    } else {
      checks.push({
        ruleId: "P-12",
        name: sched.name,
        status: "Pass",
        explanation: "Shift swap keeps coverage and rest rules.",
      });
    }
  }

  if (checks.length === 0) {
    checks.push({
      ruleId: "P-00",
      name: "Baseline review",
      status: "Pass",
      explanation: "No enabled guardrail applies to this draft.",
    });
  }

  const blocks = checks.filter((c) => c.status === "Block").length;
  const warns = checks.filter((c) => c.status === "Warn").length;
  let riskScore = 12 + warns * 28 + blocks * 36;
  if (blocks >= 2) riskScore = Math.max(riskScore, 92);
  riskScore = Math.min(99, riskScore);

  let riskTier: RiskTier = "Low";
  const paymentEscalation = input.category === "Payment / Payout" && blocks >= 2;
  if (paymentEscalation) riskTier = "Critical";
  else if (blocks >= 1) riskTier = "High";
  else if (warns >= 1) riskTier = "Medium";

  const firstHit = checks.find((c) => c.status === "Block") ?? checks.find((c) => c.status === "Warn");
  const banner = firstHit ? `Paused by Policy #${firstHit.ruleId} — ${firstHit.explanation}` : null;

  return { riskScore, riskTier, checks, banner };
}
