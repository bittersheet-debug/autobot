import { NextRequest, NextResponse } from "next/server";
import { getOwnerSession, verifyCsrfOrigin } from "@/lib/auth";
import { parseAccountsTxt } from "@/lib/txt-parser";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: "CSRF validation failed" }, { status: 403 });
  }
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const contentType = req.headers.get("content-type") || "";
    let textContent = "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      if (!file || !(file instanceof File)) {
        return NextResponse.json({ error: "File TXT tidak ditemukan." }, { status: 400 });
      }
      if (!file.name.toLowerCase().endsWith(".txt") && file.type && file.type !== "text/plain") {
        return NextResponse.json({ error: "Hanya file .txt yang diizinkan." }, { status: 400 });
      }
      if (file.size > 2 * 1024 * 1024) {
        return NextResponse.json({ error: "Ukuran file TXT maksimal 2 MB." }, { status: 400 });
      }
      textContent = await file.text();
    } else {
      const json = (await req.json()) as { content?: string };
      textContent = String(json.content || "");
    }

    const result = parseAccountsTxt(textContent);
    return NextResponse.json({
      count: result.accounts.length,
      accounts: result.accounts,
      warnings: result.warnings,
      skippedLines: result.skippedLines,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal membaca file TXT." },
      { status: 400 }
    );
  }
}
