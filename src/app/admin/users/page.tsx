import { ComingSoon } from "@/components/coming-soon";
import { requireArea } from "@/lib/auth/session";

export const metadata = { title: "Users" };

export default async function Page() {
  await requireArea("admin");
  return <ComingSoon title="Users" phase={7} what="Search, suspend and restore accounts." />;
}
