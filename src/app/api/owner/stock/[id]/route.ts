import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getClientIp, getOwnerSession, verifyCsrfOrigin } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { emitToOwner } from "@/lib/ws-hub";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: "CSRF validation failed" }, { status: 403 });
  }
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const accountId = Number.parseInt(id, 10);
  if (!Number.isFinite(accountId)) {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  const db = await getDb();
  const check = await db.query<{ id: number; status: string; product_id: number }>(
    "SELECT id, status, product_id FROM product_accounts WHERE id = $1 AND owner_id = $2",
    [accountId, owner.ownerId]
  );
  if (check.rows.length === 0) {
    return NextResponse.json({ error: "Stok akun tidak ditemukan." }, { status: 404 });
  }
  if (check.rows[0].status === "sold") {
    return NextResponse.json(
      { error: "Akun yang sudah terjual tidak boleh dihapus demi menjaga integritas riwayat pesanan." },
      { status: 409 }
    );
  }

  await db.query(
    "DELETE FROM product_accounts WHERE id = $1 AND owner_id = $2 AND status <> 'sold'",
    [accountId, owner.ownerId]
  );

  await recordAuditLog({
    actorType: "OWNER",
    actorId: owner.ownerId,
    ownerId: owner.ownerId,
    action: "STOCK_ITEM_DELETED",
    targetType: "product_account",
    targetId: accountId,
    ipAddress: getClientIp(req),
  });
  emitToOwner(owner.ownerId, "stock:updated", { productId: check.rows[0].product_id });
  emitToOwner(owner.ownerId, "stats:updated", {});

  return NextResponse.json({ ok: true });
}
