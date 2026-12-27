import { defineFunction } from "@aws-amplify/backend";

export const policyEvaluator = defineFunction({
  name: "policy-evaluator",
  entry: "./handler.ts",
  timeoutSeconds: 15,
  memoryMB: 256,
  runtime: 22,
  resourceGroupName: "data",
});
