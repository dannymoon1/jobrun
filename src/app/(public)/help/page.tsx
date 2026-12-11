import { brand } from "@/config/brand";

export const metadata = { title: "Help centre" };

const faqs = [
  ["Is it really free?", "Yes. Free simulations, certificates and job applications cost nothing. Plus and Pro unlock more simulations and career tools."],
  ["Can I pay with bank transfer or USSD?", "Yes. Choose the 30-day pass at checkout. It doesn't renew automatically."],
  ["What happens if my plan ends?", "You keep all progress and certificates. Only unfinished paid simulations lock until you renew."],
  ["How do companies see my work?", "Only when you apply to their role, or if you turn on “Visible to recruiters” in your profile."],
];

export default function Help() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-3xl font-bold">Help centre</h1>
      <div className="mt-6 space-y-3">
        {faqs.map(([q, a]) => (
          <details key={q} className="card">
            <summary className="cursor-pointer font-semibold">{q}</summary>
            <p className="mt-2 text-sm text-muted">{a}</p>
          </details>
        ))}
      </div>
      <p className="mt-6 text-sm text-muted">Still stuck? Email {brand.supportEmail}.</p>
    </div>
  );
}
