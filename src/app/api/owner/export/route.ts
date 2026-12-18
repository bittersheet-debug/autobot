import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getOwnerSession } from "@/lib/auth";
import { escapeCsvCell } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const startDate = searchParams.get("startDate") || "";
  const endDate = searchParams.get("endDate") || "";
  const status = searchParams.get("status") || "ALL";

  const db = await getDb();
  const params: unknown[] = [owner.ownerId];
  let where = "o.owner_id = $1";
  if (status !== "ALL") {
    params.push(status);
    where += ` AND o.payment_status = $${params.length}`;
  }
  if (startDate) {
    params.push(new Date(`${startDate}T00:00:00+07:00`).toISOString());
    where += ` AND o.created_at >= $${params.length}`;
  }
  if (endDate) {
    params.push(new Date(`${endDate}T23:59:59+07:00`).toISOString());
    where += ` AND o.created_at <= $${params.length}`;
  }

  const res = await db.query<{
    order_code: string;
    buyer_name: string;
    telegram_id: string;
    product_name: string;
    product_duration: string;
    total_amount: number;
    payment_method: string;
    payment_status: string;
    delivery_status: string;
    created_at: string;
  }>(
    `SELECT o.order_code, o.buyer_name, o.telegram_id, o.product_name, o.product_duration,
            o.total_amount, o.payment_method, o.payment_status, o.delivery_status, o.created_at
     FROM orders o WHERE ${where}
     ORDER BY o.created_at DESC`,
    params
  );

  const header = [
    "ID Pesanan",
    "Nama Pembeli",
    "Telegram ID",
    "Produk",
    "Durasi",
    "Harga (IDR)",
    "Metode Pembayaran",
    "Status Pembayaran",
    "Status Pengiriman",
    "Waktu Pembelian",
  ];

  const rows = res.rows.map((r) =>
    [
      r.order_code,
      r.buyer_name,
      r.telegram_id,
      r.product_name,
      r.product_duration,
      r.total_amount,
      r.payment_method,
      r.payment_status,
      r.delivery_status,
      new Date(r.created_at).toISOString(),
    ]
      .map(escapeCsvCell)
      .join(",")
  );

  const csv = "\uFEFF" + [header.join(","), ...rows].join("\r\n");

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="laporan-transaksi-${owner.username}.csv"`,
    },
  });
}
