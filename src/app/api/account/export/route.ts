import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { exportUserData } from "@/server/privacy";

/** Downloads everything we hold about the signed-in person as JSON (NDPA right of access). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Sign in first", { status: 401 });
  try {
    const data = await exportUserData(user);
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="jobrun-data-${new Date().toISOString().slice(0, 10)}.json"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof UserError) return new NextResponse(e.message, { status: 429 });
    throw e;
  }
}
