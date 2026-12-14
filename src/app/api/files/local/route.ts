import { NextResponse, type NextRequest } from "next/server";
import { contentDisposition, storage, usingLocalStorage, verifyLocal } from "@/lib/storage";
import { EXTENSIONS } from "@/lib/storage/files";

/** Serves files from the local dev store, only with a valid, unexpired signature. */
export async function GET(req: NextRequest) {
  if (!usingLocalStorage()) return new NextResponse("Not found", { status: 404 });
  const p = req.nextUrl.searchParams;
  const key = p.get("key") ?? "";
  const name = p.get("name") ?? "";
  if (!verifyLocal(key, Number(p.get("exp")), name, p.get("sig") ?? "")) {
    return new NextResponse("This link has expired. Go back and try again.", { status: 403 });
  }
  try {
    const bytes = await storage().read!(key);
    const ext = key.split(".").pop() ?? "";
    const type = Object.entries(EXTENSIONS).find(([, e]) => e === ext)?.[0] ?? "application/octet-stream";
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": type,
        "Content-Disposition": contentDisposition(name || key.split("/").pop()!),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse("File not found", { status: 404 });
  }
}
