import { ComingSoon } from "@/components/coming-soon";
import { requireArea } from "@/lib/auth/session";

export const metadata = { title: "Jobs" };

export default async function Page() {
  await requireArea("student");
  return <ComingSoon title="Jobs" phase={5} what="Browse and apply to internships and jobs." />;
}
