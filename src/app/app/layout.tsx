import { AppShell } from "@/components/app-shell";
import { requireArea } from "@/lib/auth/session";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const user = await requireArea("student");
  return (
    <AppShell
      home="/app"
      userLabel={user.name ?? user.email}
      nav={[
        { href: "/app", label: "Dashboard" },
        { href: "/simulations", label: "Browse" },
        { href: "/app/certificates", label: "Certificates" },
        { href: "/app/jobs", label: "Applications" },
        { href: "/app/skills", label: "Skills" },
        { href: "/app/portfolio", label: "Portfolio" },
        { href: "/app/cv", label: "CV" },
        { href: "/app/profile", label: "Profile" },
        { href: "/app/billing", label: "Plan" },
      ]}
    >
      {children}
    </AppShell>
  );
}
