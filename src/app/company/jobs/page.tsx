import { ComingSoon } from "@/components/coming-soon";
import { requireArea } from "@/lib/auth/session";

export const metadata = { title: "Jobs" };

export default async function Page() {
  await requireArea("company");
  return <ComingSoon title="Jobs" phase={5} what="Post internships and jobs, linked to your simulations." />;
}
