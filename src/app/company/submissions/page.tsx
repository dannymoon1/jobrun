import { ComingSoon } from "@/components/coming-soon";
import { requireArea } from "@/lib/auth/session";

export const metadata = { title: "Submissions" };

export default async function Page() {
  await requireArea("company");
  return <ComingSoon title="Submissions" phase={3} what="Review student submissions with your rubrics." />;
}
