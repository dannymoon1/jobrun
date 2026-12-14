/** Labelled form fields. Server-renderable. */
type Common = { name: string; label: string; hint?: string; required?: boolean; id?: string };

export function Field({
  name, label, hint, required, defaultValue, type = "text", placeholder, maxLength, min, max, id = name,
}: Common & { defaultValue?: string | number | null; type?: string; placeholder?: string; maxLength?: number; min?: number; max?: number }) {
  return (
    <div>
      <label htmlFor={id} className="label">{label}{!required && <span className="font-normal text-muted"> (optional)</span>}</label>
      <input id={id} name={name} type={type} required={required} defaultValue={defaultValue ?? ""} placeholder={placeholder}
        maxLength={maxLength} min={min} max={max} className="input" />
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function TextArea({
  name, label, hint, required, defaultValue, rows = 4, maxLength, id = name,
}: Common & { defaultValue?: string | null; rows?: number; maxLength?: number }) {
  return (
    <div>
      <label htmlFor={id} className="label">{label}{!required && <span className="font-normal text-muted"> (optional)</span>}</label>
      <textarea id={id} name={name} required={required} defaultValue={defaultValue ?? ""} rows={rows} maxLength={maxLength} className="input" />
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Select({
  name, label, hint, defaultValue, options, id = name,
}: Common & { defaultValue?: string; options: { value: string; label: string }[] }) {
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <select id={id} name={name} defaultValue={defaultValue} className="input">
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}
