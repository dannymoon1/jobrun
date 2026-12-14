"use client";

import { useState } from "react";
import type { CvContent } from "@/server/cv";

type Cert = { code: string; title: string; company: string };
type Tpl = { id: string; label: string; locked: boolean };

const inputCls = "input py-2";

/** Client-side CV form. Sends the whole CV as one JSON field; the server validates it. */
export function CvEditor({
  initial, title, template, templates, certificates,
}: { initial: CvContent; title: string; template: string; templates: Tpl[]; certificates: Cert[] }) {
  const [cv, setCv] = useState<CvContent>(initial);
  const set = <K extends keyof CvContent>(k: K, v: CvContent[K]) => setCv((c) => ({ ...c, [k]: v }));
  const [skillsText, setSkillsText] = useState(initial.skills.join(", "));

  function list<K extends "education" | "experience" | "links">(k: K) {
    const items = cv[k] as CvContent[K];
    return {
      items,
      update: (i: number, patch: Partial<CvContent[K][number]>) =>
        set(k, items.map((it, j) => (j === i ? { ...it, ...patch } : it)) as CvContent[K]),
      remove: (i: number) => set(k, items.filter((_, j) => j !== i) as CvContent[K]),
      move: (i: number, d: -1 | 1) => {
        const next = [...items];
        const j = i + d;
        if (j < 0 || j >= next.length) return;
        [next[i], next[j]] = [next[j], next[i]];
        set(k, next as CvContent[K]);
      },
    };
  }
  const edu = list("education");
  const exp = list("experience");
  const links = list("links");

  const content = JSON.stringify({ ...cv, skills: skillsText.split(",").map((s) => s.trim()).filter(Boolean) });

  return (
    <div className="space-y-6">
      <input type="hidden" name="content" value={content} />

      <section className="card space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="title" className="label">CV name (only you see this)</label><input id="title" name="title" defaultValue={title} maxLength={60} className={inputCls} required /></div>
          <fieldset>
            <legend className="label">Template</legend>
            <div className="flex flex-wrap gap-2">
              {templates.map((t) => (
                <label key={t.id} className={`flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm ${t.locked ? "opacity-50" : "cursor-pointer"}`}>
                  <input type="radio" name="template" value={t.id} defaultChecked={template === t.id} disabled={t.locked} className="accent-brand" />
                  {t.label}{t.locked && " (Pro)"}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Contact</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="cv-name">Full name</label><input id="cv-name" className={inputCls} value={cv.name} maxLength={80} onChange={(e) => set("name", e.target.value)} /></div>
          <div><label className="label" htmlFor="cv-email">Email</label><input id="cv-email" type="email" className={inputCls} value={cv.email} maxLength={120} onChange={(e) => set("email", e.target.value)} /></div>
          <div><label className="label" htmlFor="cv-phone">Phone</label><input id="cv-phone" type="tel" inputMode="tel" className={inputCls} value={cv.phone} maxLength={30} placeholder="+234 …" onChange={(e) => set("phone", e.target.value)} /></div>
          <div><label className="label" htmlFor="cv-loc">Location</label><input id="cv-loc" className={inputCls} value={cv.location} maxLength={80} onChange={(e) => set("location", e.target.value)} /></div>
        </div>
        {links.items.map((l, i) => (
          <div key={i} className="flex gap-2">
            <input aria-label="Link label" className={`${inputCls} w-32`} value={l.label} maxLength={30} placeholder="LinkedIn" onChange={(e) => links.update(i, { label: e.target.value })} />
            <input aria-label="Link URL" type="url" className={inputCls} value={l.url} maxLength={200} placeholder="https://" onChange={(e) => links.update(i, { url: e.target.value })} />
            <button type="button" className="btn-ghost px-2" onClick={() => links.remove(i)} aria-label="Remove link">✕</button>
          </div>
        ))}
        {links.items.length < 4 && <button type="button" className="btn-ghost px-0 text-sm" onClick={() => set("links", [...cv.links, { label: "", url: "" }])}>+ Add a link</button>}
      </section>

      <section className="card space-y-2">
        <label htmlFor="cv-summary" className="font-semibold">Summary</label>
        <textarea id="cv-summary" rows={4} maxLength={800} className="input" value={cv.summary} onChange={(e) => set("summary", e.target.value)}
          placeholder="Two or three lines: who you are, what you're good at, what you want next." />
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Experience</h2>
        <p className="text-xs text-muted">Internships, NYSC, part-time work, student roles and projects all count.</p>
        {exp.items.map((x, i) => (
          <div key={i} className="space-y-2 rounded-md border border-line p-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <input aria-label="Role" className={inputCls} value={x.role} maxLength={100} placeholder="Role" onChange={(e) => exp.update(i, { role: e.target.value })} />
              <input aria-label="Organisation" className={inputCls} value={x.org} maxLength={100} placeholder="Organisation" onChange={(e) => exp.update(i, { org: e.target.value })} />
              <input aria-label="Start" className={inputCls} value={x.start} maxLength={20} placeholder="Start (e.g. Jan 2025)" onChange={(e) => exp.update(i, { start: e.target.value })} />
              <input aria-label="End" className={inputCls} value={x.end} maxLength={20} placeholder="End (or Now)" onChange={(e) => exp.update(i, { end: e.target.value })} />
            </div>
            <textarea aria-label="What you did" rows={3} maxLength={1500} className="input" value={x.bullets} placeholder="One achievement per line" onChange={(e) => exp.update(i, { bullets: e.target.value })} />
            <div className="flex gap-1 text-sm">
              <button type="button" className="btn-ghost px-2 py-1" onClick={() => exp.move(i, -1)} aria-label="Move up">↑</button>
              <button type="button" className="btn-ghost px-2 py-1" onClick={() => exp.move(i, 1)} aria-label="Move down">↓</button>
              <button type="button" className="btn-ghost px-2 py-1 text-danger" onClick={() => exp.remove(i)}>Remove</button>
            </div>
          </div>
        ))}
        {exp.items.length < 8 && <button type="button" className="btn-secondary" onClick={() => set("experience", [...cv.experience, { role: "", org: "", start: "", end: "", bullets: "" }])}>+ Add experience</button>}
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Education</h2>
        {edu.items.map((x, i) => (
          <div key={i} className="grid gap-2 rounded-md border border-line p-3 sm:grid-cols-2">
            <input aria-label="School" className={inputCls} value={x.school} maxLength={120} placeholder="School" onChange={(e) => edu.update(i, { school: e.target.value })} />
            <input aria-label="Course" className={inputCls} value={x.course} maxLength={120} placeholder="Course / qualification" onChange={(e) => edu.update(i, { course: e.target.value })} />
            <input aria-label="Start" className={inputCls} value={x.start} maxLength={20} placeholder="Start" onChange={(e) => edu.update(i, { start: e.target.value })} />
            <input aria-label="End" className={inputCls} value={x.end} maxLength={20} placeholder="End" onChange={(e) => edu.update(i, { end: e.target.value })} />
            <button type="button" className="btn-ghost justify-start px-0 text-sm text-danger sm:col-span-2" onClick={() => edu.remove(i)}>Remove</button>
          </div>
        ))}
        {edu.items.length < 5 && <button type="button" className="btn-secondary" onClick={() => set("education", [...cv.education, { school: "", course: "", start: "", end: "" }])}>+ Add education</button>}
      </section>

      <section className="card space-y-2">
        <label htmlFor="cv-skills" className="font-semibold">Skills</label>
        <input id="cv-skills" className={inputCls} value={skillsText} maxLength={800} onChange={(e) => setSkillsText(e.target.value)} placeholder="Comma-separated" />
      </section>

      {certificates.length > 0 && (
        <section className="card space-y-2">
          <h2 className="font-semibold">Verified simulations</h2>
          <p className="text-xs text-muted">Each shows its verification link, so employers can check it.</p>
          {certificates.map((c) => (
            <label key={c.code} className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={cv.certificateCodes.includes(c.code)}
                onChange={(e) => set("certificateCodes", e.target.checked ? [...cv.certificateCodes, c.code] : cv.certificateCodes.filter((x) => x !== c.code))} />
              <span>{c.title} <span className="text-muted">· {c.company}</span></span>
            </label>
          ))}
        </section>
      )}

      <section className="card space-y-2">
        <label htmlFor="cv-extras" className="font-semibold">Anything else</label>
        <textarea id="cv-extras" rows={3} maxLength={1000} className="input" value={cv.extras} onChange={(e) => set("extras", e.target.value)} placeholder="Volunteering, awards, languages…" />
      </section>
    </div>
  );
}
