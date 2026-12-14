import { NextResponse, type NextRequest } from "next/server";
import { UserError } from "@/lib/errors";
import { portfolioFileUrl } from "@/server/portfolio";

/** Public download of a work sample file, only while its portfolio is published. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const url = await portfolioFileUrl((await params).id);
    return NextResponse.redirect(new URL(url, req.url), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof UserError) return new NextResponse("Not found", { status: 404 });
    throw e;
  }
}
