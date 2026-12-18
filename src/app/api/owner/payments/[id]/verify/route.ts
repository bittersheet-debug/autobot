import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { getOwnerSession, verifyCsrfOrigin } from "@/lib/auth";
import { fulfillOrderPayment, rejectOrFailOrder } from "@/lib/orders";
import { getBotManager } from "@/lib/bot-manager";

export const dynamic = "force-dynamic";

const verifySchema = z.object({
  action: z.enum(["APPROVE", "REJECT", "REFUND"]),
  notes: z.string().max(300).optional().default(""),
});

export async function POST(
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
  const paymentId = Number.parseInt(id, 10);
  if (!Number.isFinite(paymentId)) {
    return NextResponse.json({ error: "ID pembayaran tidak valid." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Aksi verifikasi tidak valid." }, { status: 400 });
  }

  const db = await getDb();
  const payRes = await db.query<{ order_code: string; telegram_id: string }>(
    `SELECT o.order_code, o.telegram_id
     FROM payments p JOIN orders o ON o.id = p.order_id
     WHERE p.id = $1 AND p.owner_id = $2`,
    [paymentId, owner.ownerId]
  );

  if (payRes.rows.length === 0) {
    return NextResponse.json({ error: "Data pembayaran tidak ditemukan." }, { status: 404 });
  }
  const { order_code: orderCode, telegram_id: telegramId } = payRes.rows[0];
  const botManager = getBotManager();

  if (parsed.data.action === "APPROVE") {
    const result = await fulfillOrderPayment({
      orderCode,
      ownerId: owner.ownerId,
      verifiedBy: `OWNER:${owner.username}`,
      notes: parsed.data.notes || "Validasi manual oleh Owner",
    });

    if (result.status === "DELIVERED_READY" || result.status === "OUT_OF_STOCK_REFUND") {
      if (process.env.SEPARATE_BOT_WORKER !== "true") {
        await botManager.sendOrderDelivery(result);
      }
      return NextResponse.json({ ok: true, resultStatus: result.status, message: result.message });
    }

    return NextResponse.json(
      { error: result.message || "Gagal memproses pembayaran.", resultStatus: result.status },
      { status: 409 }
    );
  }

  const targetStatus = parsed.data.action === "REFUND" ? "REFUNDED" : "FAILED";
  const reason =
    parsed.data.notes ||
    (targetStatus === "REFUNDED"
      ? "Dana dikembalikan oleh admin."
      : "Bukti pembayaran tidak valid atau nominal tidak sesuai.");

  const ok = await rejectOrFailOrder({
    orderCode,
    ownerId: owner.ownerId,
    status: targetStatus,
    verifiedBy: `OWNER:${owner.username}`,
    reason,
  });

  if (!ok) {
    return NextResponse.json(
      { error: "Pesanan sudah lunas atau tidak dapat diubah lagi." },
      { status: 409 }
    );
  }

  if (process.env.SEPARATE_BOT_WORKER !== "true") {
    await botManager.notifyOrderRejected(owner.ownerId, telegramId, orderCode, reason);
  }

  return NextResponse.json({ ok: true, resultStatus: targetStatus });
}
