import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { fileUrlFor } from "@/server/files";

/** Checks access, then redirects to a 5-minute signed URL. Links to this route are safe to render. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL(`/signin?next=${encodeURIComponent(req.nextUrl.pathname)}`, req.url));
  const { kind, id } = await params;
  try {
    const url = await fileUrlFor(user, kind, id);
    return NextResponse.redirect(new URL(url, req.url), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof UserError) {
      return new NextResponse(e.message, { status: e.code === "forbidden" ? 403 : 404 });
    }
    throw e;
  }
}
