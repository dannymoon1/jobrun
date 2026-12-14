import { brand } from "@/config/brand";
import type { CvContent, TemplateId } from "@/server/cv";

type Cert = { code: string; simulation: { title: string; company: { name: string } } };

const lines = (s: string) => s.split("\n").map((l) => l.replace(/^[-•*]\s*/, "").trim()).filter(Boolean);
const range = (a: string, b: string) => [a, b].filter(Boolean).join(" – ");

function CvSection({ title, accent, small, children }: { title: string; accent: string; small: boolean; children: React.ReactNode }) {
  return (
    <section className={small ? "mt-3" : "mt-5"} style={{ breakInside: "avoid-page" }}>
      <h2 className={`border-b border-line pb-1 text-xs font-bold uppercase tracking-wide ${accent}`}>{title}</h2>
      <div className={small ? "mt-1.5 space-y-1.5" : "mt-2 space-y-3"}>{children}</div>
    </section>
  );
}

/** The printable CV. Plain HTML + CSS so "Print → Save as PDF" gives a clean, selectable A4 document. */
export function CvDocument({ cv, template, certificates }: { cv: CvContent; template: TemplateId; certificates: Cert[] }) {
  const contact = [cv.email, cv.phone, cv.location].filter(Boolean);
  const accent = template === "modern" ? "text-brand" : "text-ink";
  const small = template === "compact";


  const main = (
    <>
      {cv.summary && <CvSection title="Summary" accent={accent} small={small}><p>{cv.summary}</p></CvSection>}
      {cv.experience.some((x) => x.role || x.org) && (
        <CvSection title="Experience" accent={accent} small={small}>
          {cv.experience.filter((x) => x.role || x.org).map((x, i) => (
            <div key={i}>
              <div className="flex flex-wrap justify-between gap-x-3">
                <p className="font-semibold">{x.role}{x.org && <span className="font-normal">, {x.org}</span>}</p>
                <p className="text-muted">{range(x.start, x.end)}</p>
              </div>
              {lines(x.bullets).length > 0 && <ul className="mt-0.5 list-disc pl-5">{lines(x.bullets).map((b, j) => <li key={j}>{b}</li>)}</ul>}
            </div>
          ))}
        </CvSection>
      )}
      {certificates.length > 0 && (
        <CvSection title="Verified job simulations" accent={accent} small={small}>
          {certificates.map((c) => (
            <div key={c.code} className="flex flex-wrap justify-between gap-x-3">
              <p><span className="font-semibold">{c.simulation.title}</span>, {c.simulation.company.name}</p>
              <p className="text-muted">{brand.domain}/verify/{c.code}</p>
            </div>
          ))}
        </CvSection>
      )}
      {cv.education.some((x) => x.school) && (
        <CvSection title="Education" accent={accent} small={small}>
          {cv.education.filter((x) => x.school).map((x, i) => (
            <div key={i} className="flex flex-wrap justify-between gap-x-3">
              <p><span className="font-semibold">{x.school}</span>{x.course && `, ${x.course}`}</p>
              <p className="text-muted">{range(x.start, x.end)}</p>
            </div>
          ))}
        </CvSection>
      )}
      {cv.extras && <CvSection title="Other" accent={accent} small={small}><p className="whitespace-pre-line">{cv.extras}</p></CvSection>}
    </>
  );

  const side = (
    <>
      {cv.skills.length > 0 && (
        <CvSection title="Skills" accent={accent} small={small}>
          {template === "modern" ? (
            <ul className="space-y-0.5">{cv.skills.map((s) => <li key={s}>{s}</li>)}</ul>
          ) : (
            <p>{cv.skills.join(" · ")}</p>
          )}
        </CvSection>
      )}
      {cv.links.some((l) => l.url) && (
        <CvSection title="Links" accent={accent} small={small}>
          <ul className="space-y-0.5">{cv.links.filter((l) => l.url).map((l, i) => <li key={i} className="break-all">{l.label ? `${l.label}: ` : ""}{l.url.replace(/^https:\/\//, "")}</li>)}</ul>
        </CvSection>
      )}
    </>
  );

  return (
    <article className={`cv-page mx-auto bg-white text-ink ${small ? "text-[12px] leading-snug" : "text-[13.5px] leading-relaxed"}`}>
      <header className={template === "modern" ? "border-l-4 border-brand pl-4" : "text-center"}>
        <h1 className={`${small ? "text-2xl" : "text-3xl"} font-bold tracking-tight ${accent}`}>{cv.name}</h1>
        {contact.length > 0 && <p className="mt-1 text-muted">{contact.join("  ·  ")}</p>}
      </header>
      {template === "modern" ? (
        <div className="grid grid-cols-[1fr_11rem] gap-6">
          <div>{main}</div>
          <aside>{side}</aside>
        </div>
      ) : (
        <>
          {main}
          {side}
        </>
      )}
    </article>
  );
}
