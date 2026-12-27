import { amplifyConfigured, amplifyOutputs } from "../generated/amplify-outputs";
import { evaluateAction, type EvaluationInput, type EvaluationResult } from "../../amplify/shared/policy";

export function backendMode(): "amplify" | "demo" {
  return amplifyConfigured && amplifyOutputs ? "amplify" : "demo";
}

export async function evaluateDraft(input: EvaluationInput): Promise<EvaluationResult & { source: "amplify" | "demo" }> {
  const local = evaluateAction(input);
  if (!amplifyConfigured || !amplifyOutputs) {
    return { ...local, source: "demo" };
  }
  try {
    const { Amplify } = await import("aws-amplify");
    const { generateClient } = await import("aws-amplify/data");
    Amplify.configure(amplifyOutputs as never, { ssr: true });
    const client = generateClient({ authMode: "apiKey" });
    const mutations = (client as unknown as {
      mutations?: {
        evaluatePolicy?: (args: Record<string, unknown>) => Promise<{ data?: unknown; errors?: unknown }>;
      };
    }).mutations;
    if (!mutations?.evaluatePolicy) return { ...local, source: "demo" };
    const response = await mutations.evaluatePolicy({
      category: input.category,
      amount: input.amount,
      payload: JSON.stringify(input.payload),
      rules: JSON.stringify(input.rules),
    });
    const data = typeof response.data === "string" ? JSON.parse(response.data) : response.data;
    if (data && typeof data === "object" && "riskTier" in data) {
      return { ...(data as EvaluationResult), source: "amplify" };
    }
  } catch {
    return { ...local, source: "demo" };
  }
  return { ...local, source: "demo" };
}
