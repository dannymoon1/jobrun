import { AppShell } from "@/components/app-shell";
import { requireArea } from "@/lib/auth/session";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireArea("admin");
  return (
    <AppShell
      home="/admin"
      areaLabel="Admin"
      userLabel={user.email}
      nav={[
        { href: "/admin", label: "Overview" },
        { href: "/admin/companies", label: "Companies" },
        { href: "/admin/simulations", label: "Simulations" },
        { href: "/admin/users", label: "Users" },
        { href: "/admin/plans", label: "Plans" },
        { href: "/admin/payments", label: "Payments" },
        { href: "/admin/audit", label: "Audit log" },
      ]}
    >
      {children}
    </AppShell>
  );
}
