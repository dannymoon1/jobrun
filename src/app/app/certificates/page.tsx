import { ComingSoon } from "@/components/coming-soon";
import { requireArea } from "@/lib/auth/session";

export const metadata = { title: "Certificates" };

export default async function Page() {
  await requireArea("student");
  return <ComingSoon title="Certificates" phase={3} what="Your certificates and their public verification links." />;
}
