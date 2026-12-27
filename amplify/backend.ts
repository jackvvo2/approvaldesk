import { defineBackend } from "@aws-amplify/backend";
import { auth } from "./auth/resource";
import { data } from "./data/resource";
import { storage } from "./storage/resource";
import { policyEvaluator } from "./functions/policy-evaluator/resource";

defineBackend({
  auth,
  data,
  storage,
  policyEvaluator,
});
