import { ComingSoon } from "@/components/coming-soon";
import { requireArea } from "@/lib/auth/session";

export const metadata = { title: "Plan" };

export default async function Page() {
  await requireArea("student");
  return <ComingSoon title="Plan" phase={4} what="Upgrade, downgrade, cancel, and see receipts." />;
}
