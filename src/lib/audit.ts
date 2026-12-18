import { getDb, type DbExecutor } from "@/db";

export interface AuditInput {
  actorType: "SUPERADMIN" | "OWNER" | "SYSTEM" | "WEBHOOK" | "BOT";
  actorId?: number | null;
  ownerId?: number | null;
  action: string;
  targetType?: string;
  targetId?: string | number;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}

const SENSITIVE_KEYS = /password|token|secret|access_key|key_encrypted|server_key|api_key/i;

function sanitizeMetadata(input: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!input) return {};
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (SENSITIVE_KEYS.test(k)) {
      clean[k] = "[REDACTED]";
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      clean[k] = sanitizeMetadata(v as Record<string, unknown>);
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

export async function recordAuditLog(input: AuditInput, executor?: DbExecutor): Promise<void> {
  try {
    const db = executor ?? (await getDb());
    const safeMeta = sanitizeMetadata(input.metadata);
    await db.query(
      `INSERT INTO audit_logs (actor_type, actor_id, owner_id, action, target_type, target_id, metadata, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
      [
        input.actorType,
        input.actorId ?? null,
        input.ownerId ?? null,
        input.action,
        input.targetType ?? "",
        input.targetId !== undefined ? String(input.targetId) : "",
        JSON.stringify(safeMeta),
        input.ipAddress ?? "",
      ]
    );
  } catch (err) {
    console.error("[audit_logs] Failed to record audit log:", err);
  }
}
