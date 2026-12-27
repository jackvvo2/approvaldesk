import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const src = path.join(root, "amplify_outputs.json");
const destDir = path.join(root, "src", "generated");
const dest = path.join(destDir, "amplify-outputs.ts");
fs.mkdirSync(destDir, { recursive: true });

if (fs.existsSync(src)) {
  const json = fs.readFileSync(src, "utf8");
  JSON.parse(json);
  fs.writeFileSync(
    dest,
    "export const amplifyOutputs: Record<string, unknown> | null = " + json + ";\nexport const amplifyConfigured = true;\n",
  );
} else {
  fs.writeFileSync(
    dest,
    "export const amplifyOutputs: Record<string, unknown> | null = null;\nexport const amplifyConfigured = false;\n",
  );
}
