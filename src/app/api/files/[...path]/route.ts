import fs from "fs";
import { NextRequest, NextResponse } from "next/server";
import { getOwnerSession, getSuperAdminSession } from "@/lib/auth";
import { getImageContentType, resolveSafeStoragePath } from "@/lib/upload";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await context.params;
  if (!segments || segments.length < 3) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const [bucket, ownerSegment] = segments;
  const ownerIdFromPath = Number.parseInt(ownerSegment, 10);
  if (!Number.isFinite(ownerIdFromPath)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const allowedBuckets = ["qris", "welcome", "broadcast", "proofs", "generated-qris"];
  if (!allowedBuckets.includes(bucket)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Strictly require authenticated Owner matching ownerId OR SuperAdmin
  const owner = await getOwnerSession(req);
  const admin = owner ? null : await getSuperAdminSession(req);
  if (!admin && (!owner || owner.ownerId !== ownerIdFromPath)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rel = segments.join("/");
  const absPath = resolveSafeStoragePath(rel);
  if (!absPath) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  const buf = fs.readFileSync(absPath);
  return new NextResponse(buf, {
    status: 200,
    headers: {
      "Content-Type": getImageContentType(absPath),
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
