import type { Handler } from "aws-lambda";
import {
  evaluateAction,
  type ActionPayload,
  type Category,
  type PolicyRule,
} from "../../shared/policy";

interface EvaluatorArgs {
  category?: string;
  amount?: number | null;
  payload?: ActionPayload | string | null;
  rules?: PolicyRule[] | string | null;
}

function parseJson<T>(value: T | string | null | undefined, fallback: T): T {
  if (value == null) return fallback;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value;
}

const CATEGORIES: Category[] = [
  "Outbound Email",
  "Customer Refund",
  "Vendor PO",
  "Schedule Change",
  "Payment / Payout",
];

export const handler: Handler = async (event: { arguments?: EvaluatorArgs }) => {
  const args = event.arguments ?? {};
  const category = CATEGORIES.includes(args.category as Category)
    ? (args.category as Category)
    : "Outbound Email";
  const payload = parseJson<ActionPayload>(args.payload ?? {}, {});
  const rules = parseJson<PolicyRule[]>(args.rules ?? [], []);
  return evaluateAction({
    category,
    amount: args.amount ?? payload.amount,
    payload,
    rules,
  });
};
