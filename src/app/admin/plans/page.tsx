import { ComingSoon } from "@/components/coming-soon";
import { requireArea } from "@/lib/auth/session";

export const metadata = { title: "Plans" };

export default async function Page() {
  await requireArea("admin");
  return <ComingSoon title="Plans" phase={4} what="Edit plan prices and features without code changes." />;
}
