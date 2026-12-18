import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import os from "os";

import {
  decryptSecret,
  encryptSecret,
  generateAccessKey,
  hashPassword,
  hmacHash,
  verifyPassword,
} from "../src/lib/crypto";
import {
  calculateExpiryDate,
  evaluateAccessStatus,
  extendExpiryDate,
} from "../src/lib/access-duration";
import { parseAccountsTxt } from "../src/lib/txt-parser";
import {
  buildDynamicEmvcoQris,
  decodeQrFromImageBuffer,
  isValidEmvcoQris,
  renderQrPngBuffer,
  serializeEmvcoTlv,
  verifyMidtransSignature,
} from "../src/lib/qris";
import { getDb } from "../src/db";
import {
  createPendingOrder,
  expireStaleOrders,
  fulfillOrderPayment,
} from "../src/lib/orders";

test("Crypto: AES-256-GCM, scrypt password hashing, and access key generation", () => {
  const token = "123456789:AAF_secret_botfather_token";
  const enc = encryptSecret(token);
  assert.notEqual(enc, token);
  assert.equal(decryptSecret(enc), token);

  const hash = hashPassword("StrongPass!2026");
  assert.equal(verifyPassword("StrongPass!2026", hash), true);
  assert.equal(verifyPassword("WrongPass", hash), false);

  const key = generateAccessKey();
  assert.match(key, /^AO-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(hmacHash(key).length, 64);
});

test("Access Duration: exact calendar month/year & expiration checks", () => {
  const start = new Date("2026-12-19T00:00:00.000Z");
  const plusMonth = calculateExpiryDate(start, "PERBULAN");
  assert.ok(plusMonth);
  assert.equal(plusMonth.toISOString().slice(0, 10), "2027-01-19");

  const plusYear = calculateExpiryDate(start, "PERTAHUN");
  assert.ok(plusYear);
  assert.equal(plusYear.toISOString().slice(0, 10), "2027-12-19");

  assert.equal(calculateExpiryDate(start, "PERMANEN"), null);

  // Month-end clamping: Jan 31 -> Feb 28
  const jan31 = new Date("2027-01-31T00:00:00.000Z");
  const febEnd = calculateExpiryDate(jan31, "PERBULAN");
  assert.equal(febEnd?.toISOString().slice(0, 10), "2027-02-28");

  // Expired check
  const past = new Date("2025-01-01T00:00:00.000Z");
  const ev = evaluateAccessStatus("AKTIF", "PERBULAN", past, new Date("2026-12-19T00:00:00Z"));
  assert.equal(ev.effectiveStatus, "KEDALUWARSA");
  assert.equal(ev.isActive, false);

  // Disabled check overrides everything
  const evDisabled = evaluateAccessStatus("DINONAKTIFKAN", "PERMANEN", null);
  assert.equal(evDisabled.effectiveStatus, "DINONAKTIFKAN");
  assert.equal(evDisabled.isActive, false);

  // Extend from active future date
  const future = new Date("2027-02-19T00:00:00.000Z");
  const extended = extendExpiryDate(future, "PERBULAN", new Date("2026-12-19T00:00:00Z"));
  assert.equal(extended?.toISOString().slice(0, 10), "2027-03-19");
});

test("Safe TXT Parser: parses numbered/unnumbered/delimited accounts safely", () => {
  const sample = `
1. Username : PalePale
   Password : Orangsugeh

2. Username : AkunKedua
   Password : PasswordKedua
   Catatan : Garansi 30 Hari

thirduser:thirdpass|vip
`;
  const res = parseAccountsTxt(sample);
  assert.equal(res.accounts.length, 3);
  assert.deepEqual(res.accounts[0], {
    username: "PalePale",
    password: "Orangsugeh",
    notes: "",
  });
  assert.deepEqual(res.accounts[1], {
    username: "AkunKedua",
    password: "PasswordKedua",
    notes: "Garansi 30 Hari",
  });
  assert.deepEqual(res.accounts[2], {
    username: "thirduser",
    password: "thirdpass",
    notes: "vip",
  });
});

test("QRIS Engine: Dynamic EMVCo generation, PNG roundtrip decode, and Midtrans signature", async () => {
  // Construct valid sample static EMVCo QRIS using TLV serializer
  const basePayload = serializeEmvcoTlv([
    { tag: "00", value: "01" },
    { tag: "01", value: "11" },
    { tag: "26", value: "0014COM.TEST.QRIS101101234567890" },
    { tag: "52", value: "5812" },
    { tag: "53", value: "360" },
    { tag: "58", value: "ID" },
    { tag: "59", value: "AUTOORDER STORE" },
    { tag: "60", value: "JAKARTA" },
  ]);
  assert.equal(isValidEmvcoQris(basePayload), true);

  const dynamicPayload = buildDynamicEmvcoQris(basePayload, 15000);
  assert.equal(isValidEmvcoQris(dynamicPayload), true);
  assert.ok(dynamicPayload.includes("010212")); // Dynamic initiation flag
  assert.ok(dynamicPayload.includes("540515000")); // Exact amount Rp15.000

  const pngBuf = await renderQrPngBuffer(dynamicPayload);
  const decoded = decodeQrFromImageBuffer(pngBuf);
  assert.equal(decoded, dynamicPayload);

  // Midtrans SHA512 signature check
  const crypto = await import("crypto");
  const sig = crypto
    .createHash("sha512")
    .update("ORD-1234567820015000.00MY_SERVER_KEY")
    .digest("hex");
  assert.equal(
    verifyMidtransSignature({
      orderId: "ORD-12345678",
      statusCode: "200",
      grossAmount: "15000.00",
      serverKey: "MY_SERVER_KEY",
      signatureKey: sig,
    }),
    true
  );
  assert.equal(
    verifyMidtransSignature({
      orderId: "ORD-12345678",
      statusCode: "200",
      grossAmount: "15000.00",
      serverKey: "MY_SERVER_KEY",
      signatureKey: "0".repeat(128),
    }),
    false
  );
});

test("DB & Orders Integration: atomic stock claim, idempotent fulfillment, refund on out-of-stock, expiry", async () => {
  // Isolate DB in a temporary workspace dir if needed, or clean test rows in transaction
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "autoorder-test-"));
  const prevCwd = process.cwd();
  // Copy schema path reference before chdir? Actually getDb resolves schema relative to cwd, so stay in cwd and create a test owner + clean up at the end!
  void tmpDir;
  void prevCwd;

  const db = await getDb();
  const testUsername = `testowner_${Date.now()}`;
  const rawKey = generateAccessKey();

  let ownerId = 0;
  try {
    const ownerIns = await db.query<{ id: number }>(
      `INSERT INTO owners (username, telegram_id, store_name)
       VALUES ($1, '999000111', 'Test Store') RETURNING id`,
      [testUsername]
    );
    ownerId = ownerIns.rows[0].id;

    await db.query(
      `INSERT INTO access_keys (owner_id, key_hash, key_encrypted, key_masked, duration_type, status)
       VALUES ($1, $2, $3, 'AO-TEST', 'PERMANEN', 'PERMANEN')`,
      [ownerId, hmacHash(rawKey), encryptSecret(rawKey)]
    );

    const sampleQris = serializeEmvcoTlv([
      { tag: "00", value: "01" },
      { tag: "01", value: "11" },
      { tag: "26", value: "0014COM.TEST.QRIS101101234567890" },
      { tag: "52", value: "5812" },
      { tag: "53", value: "360" },
      { tag: "58", value: "ID" },
      { tag: "59", value: "AUTOORDER STORE" },
      { tag: "60", value: "JAKARTA" },
    ]);

    await db.query(
      `INSERT INTO qris_settings (owner_id, mode, provider, qris_payload_raw, owner_name, is_active)
       VALUES ($1, 'DYNAMIC', 'EMVCO', $2, 'Test Merchant', TRUE)`,
      [ownerId, sampleQris]
    );

    const catIns = await db.query<{ id: number }>(
      `INSERT INTO categories (owner_id, name, sort_order) VALUES ($1, 'Canva', 1) RETURNING id`,
      [ownerId]
    );
    const prodIns = await db.query<{ id: number }>(
      `INSERT INTO products (owner_id, category_id, name, duration_label, sort_number, price, snk_rules)
       VALUES ($1, $2, 'Canva Pro', '1 Hari', 1, 5000, 'Jangan ganti password') RETURNING id`,
      [ownerId, catIns.rows[0].id]
    );
    const productId = prodIns.rows[0].id;

    // Insert ONLY 1 stock account
    await db.query(
      `INSERT INTO product_accounts (owner_id, product_id, username, password_encrypted, status)
       VALUES ($1, $2, 'PalePale', $3, 'available')`,
      [ownerId, productId, encryptSecret("Orangsugeh")]
    );

    // Buyer 1 and Buyer 2 both create pending orders while 1 stock is available
    const order1 = await createPendingOrder({
      ownerId,
      customerId: null,
      telegramId: "111111",
      buyerName: "Buyer One",
      buyerUsername: "buyer1",
      productId,
    });
    const order2 = await createPendingOrder({
      ownerId,
      customerId: null,
      telegramId: "222222",
      buyerName: "Buyer Two",
      buyerUsername: "buyer2",
      productId,
    });
    const order3 = await createPendingOrder({
      ownerId,
      customerId: null,
      telegramId: "333333",
      buyerName: "Buyer Three",
      buyerUsername: "buyer3",
      productId,
    });

    assert.equal(order1.totalAmount, 5000);
    assert.ok(fs.existsSync(order1.qrisImageAbsolutePath));

    // Fulfill order1 -> claims PalePale
    const f1 = await fulfillOrderPayment({
      orderCode: order1.orderCode,
      ownerId,
      verifiedBy: "WEBHOOK:EMVCO",
      paidAmount: 5000,
    });
    assert.equal(f1.status, "DELIVERED_READY");
    assert.equal(f1.accountUsername, "PalePale");
    assert.equal(f1.accountPassword, "Orangsugeh");

    // Duplicate webhook for order1 -> idempotent ALREADY_PROCESSED (never delivers twice!)
    const f1Dup = await fulfillOrderPayment({
      orderCode: order1.orderCode,
      ownerId,
      verifiedBy: "WEBHOOK:EMVCO",
      paidAmount: 5000,
    });
    assert.equal(f1Dup.status, "ALREADY_PROCESSED");

    // Fulfill order2 -> stock is now 0 -> safely transitions to OUT_OF_STOCK_REFUND!
    const f2 = await fulfillOrderPayment({
      orderCode: order2.orderCode,
      ownerId,
      verifiedBy: "WEBHOOK:EMVCO",
      paidAmount: 5000,
    });
    assert.equal(f2.status, "OUT_OF_STOCK_REFUND");

    // Force order3 expiration -> expires without affecting sold stock
    await db.query("UPDATE orders SET expires_at = NOW() - INTERVAL '1 minute' WHERE order_code = $1", [
      order3.orderCode,
    ]);
    const expired = await expireStaleOrders();
    assert.ok(expired.some((e) => e.orderCode === order3.orderCode));

    const o3Check = await db.query<{ payment_status: string }>(
      "SELECT payment_status FROM orders WHERE order_code = $1",
      [order3.orderCode]
    );
    assert.equal(o3Check.rows[0].payment_status, "EXPIRED");
  } finally {
    if (ownerId) {
      await db.query("DELETE FROM owners WHERE id = $1", [ownerId]);
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await db.close();
  }
});
