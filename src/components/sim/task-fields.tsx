"use client";

import { useState } from "react";

type Props = {
  type: string;
  prompt: string;
  modelAnswer: string;
  passMark: number;
  maxMb: number;
  hint: string;
};

const types = [
  { value: "QUIZ", label: "Quiz (auto-graded)" },
  { value: "WRITTEN", label: "Written answer" },
  { value: "FILE_UPLOAD", label: "File upload" },
  { value: "LINK_CODE", label: "Code or link submission" },
];

/** Shows only the fields that apply to the chosen task type. */
export function TaskFields(p: Props) {
  const [type, setType] = useState(p.type);
  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="type" className="label">Task type</label>
        <select id="type" name="type" value={type} onChange={(e) => setType(e.target.value)} className="input">
          {types.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        {type !== p.type && (
          <p className="mt-1 text-xs text-accent">Save to switch. {type === "QUIZ" ? "You'll add questions next." : "You'll add rubric criteria next."}</p>
        )}
      </div>
      <div>
        <label htmlFor="prompt" className="label">Instructions for the student</label>
        <textarea id="prompt" name="prompt" defaultValue={p.prompt} rows={4} maxLength={5000} required className="input" />
      </div>
      {type === "QUIZ" ? (
        <div className="max-w-40">
          <label htmlFor="passMark" className="label">Pass mark (%)</label>
          <input id="passMark" name="passMark" type="number" min={0} max={100} defaultValue={p.passMark} className="input" />
        </div>
      ) : (
        <div>
          <label htmlFor="modelAnswer" className="label">Model answer</label>
          <textarea id="modelAnswer" name="modelAnswer" defaultValue={p.modelAnswer} rows={5} maxLength={10000} className="input" />
          <p className="mt-1 text-xs text-muted">Shown to the student right after they submit, so they can compare.</p>
        </div>
      )}
      {type === "FILE_UPLOAD" && (
        <div className="max-w-40">
          <label htmlFor="maxMb" className="label">Max file size (MB)</label>
          <input id="maxMb" name="maxMb" type="number" min={1} max={10} defaultValue={p.maxMb} className="input" />
        </div>
      )}
      {type === "LINK_CODE" && (
        <div>
          <label htmlFor="hint" className="label">Example link <span className="font-normal text-muted">(optional)</span></label>
          <input id="hint" name="hint" defaultValue={p.hint} maxLength={200} placeholder="https://github.com/you/project" className="input" />
        </div>
      )}
    </div>
  );
}
