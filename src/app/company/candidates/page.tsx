import { ComingSoon } from "@/components/coming-soon";
import { requireArea } from "@/lib/auth/session";

export const metadata = { title: "Candidates" };

export default async function Page() {
  await requireArea("company");
  return <ComingSoon title="Candidates" phase={5} what="Search students who opted in to recruiter visibility." />;
}
