"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Textarea/input that saves a draft to the server a moment after typing stops,
 * so progress survives a dropped connection or a closed tab.
 */
export function AutosaveField({
  name,
  defaultValue,
  save,
  kind = "textarea",
  label,
  placeholder,
  rows = 10,
  maxLength,
  draftKey,
  otherDraft,
}: {
  name: string;
  defaultValue: string;
  save: (draft: Record<string, string>) => Promise<void>;
  kind?: "textarea" | "url";
  label: string;
  placeholder?: string;
  rows?: number;
  maxLength?: number;
  draftKey: "text" | "link";
  otherDraft?: Record<string, string>;
}) {
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "offline">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(defaultValue);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  function onChange(v: string) {
    latest.current = v;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setStatus("saving");
      try {
        await save({ ...otherDraft, [draftKey]: latest.current });
        setStatus("saved");
      } catch {
        setStatus("offline");
      }
    }, 1500);
  }

  const common = {
    id: name, name, defaultValue, placeholder, maxLength,
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => onChange(e.target.value),
    className: "input",
  };
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <label htmlFor={name} className="label mb-0">{label}</label>
        <span className="text-xs text-muted" aria-live="polite">
          {status === "saving" ? "Saving draft…" : status === "saved" ? "Draft saved" : status === "offline" ? "Not saved (offline?). We'll retry as you type." : ""}
        </span>
      </div>
      {kind === "textarea" ? <textarea rows={rows} {...common} /> : <input type="url" inputMode="url" {...common} />}
    </div>
  );
}
