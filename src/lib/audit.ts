import type { AuditEvent } from "./types";

export const GENESIS_HASH = "0".repeat(64);

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function appendAudit(
  chain: AuditEvent[],
  entry: Omit<AuditEvent, "prevHash" | "entryHash" | "id">,
): Promise<AuditEvent[]> {
  const prevHash = chain.length ? chain[chain.length - 1].entryHash : GENESIS_HASH;
  const canonical = JSON.stringify({
    actionId: entry.actionId,
    actionTitle: entry.actionTitle,
    decision: entry.decision,
    actor: entry.actor,
    agentSource: entry.agentSource,
    riskTier: entry.riskTier,
    reason: entry.reason,
    diffSnapshot: entry.diffSnapshot,
    policySnapshot: entry.policySnapshot,
    occurredAt: entry.occurredAt,
    prevHash,
  });
  const entryHash = await sha256Hex(canonical);
  const next: AuditEvent = {
    ...entry,
    id: entryHash.slice(0, 12),
    prevHash,
    entryHash,
  };
  return [...chain, next];
}

export async function verifyChain(chain: AuditEvent[]): Promise<boolean> {
  let prev = GENESIS_HASH;
  for (const entry of chain) {
    if (entry.prevHash !== prev) return false;
    const canonical = JSON.stringify({
      actionId: entry.actionId,
      actionTitle: entry.actionTitle,
      decision: entry.decision,
      actor: entry.actor,
      agentSource: entry.agentSource,
      riskTier: entry.riskTier,
      reason: entry.reason,
      diffSnapshot: entry.diffSnapshot,
      policySnapshot: entry.policySnapshot,
      occurredAt: entry.occurredAt,
      prevHash: entry.prevHash,
    });
    const hash = await sha256Hex(canonical);
    if (hash !== entry.entryHash) return false;
    prev = entry.entryHash;
  }
  return true;
}
