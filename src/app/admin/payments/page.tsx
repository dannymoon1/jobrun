import { ComingSoon } from "@/components/coming-soon";
import { requireArea } from "@/lib/auth/session";

export const metadata = { title: "Payments" };

export default async function Page() {
  await requireArea("admin");
  return <ComingSoon title="Payments" phase={4} what="Payments, receipts and the Paystack webhook log." />;
}
