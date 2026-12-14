import { ComingSoon } from "@/components/coming-soon";
import { requireArea } from "@/lib/auth/session";

export const metadata = { title: "Profile" };

export default async function Page() {
  await requireArea("student");
  return <ComingSoon title="Profile" phase={6} what="Your profile, portfolio, privacy settings, data export and account deletion." />;
}
