import { AppShell } from "@/components/app-shell";
import { requireArea } from "@/lib/auth/session";

export default async function CompanyLayout({ children }: { children: React.ReactNode }) {
  const user = await requireArea("company");
  return (
    <AppShell
      home="/company"
      areaLabel="Company"
      userLabel={user.name ?? user.email}
      nav={[
        { href: "/company", label: "Overview" },
        { href: "/company/simulations", label: "Simulations" },
        { href: "/company/submissions", label: "Submissions" },
        { href: "/company/jobs", label: "Jobs" },
        { href: "/company/candidates", label: "Candidates" },
        { href: "/company/settings", label: "Company" },
      ]}
    >
      {children}
    </AppShell>
  );
}
