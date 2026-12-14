/** Six option slots with "correct" ticks. Empty slots are ignored. */
export function QuestionFields({
  prefix,
  prompt = "",
  explanation = "",
  options = [],
}: {
  prefix: string;
  prompt?: string;
  explanation?: string;
  options?: { label: string; isCorrect: boolean }[];
}) {
  const slots = Array.from({ length: 6 }, (_, i) => options[i] ?? { label: "", isCorrect: false });
  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={`${prefix}-prompt`} className="label">Question</label>
        <textarea id={`${prefix}-prompt`} name="prompt" defaultValue={prompt} rows={2} maxLength={1000} required className="input" />
      </div>
      <fieldset>
        <legend className="label">Answer options <span className="font-normal text-muted">(tick every correct one)</span></legend>
        <div className="space-y-1.5">
          {slots.map((o, i) => (
            <div key={i} className="flex items-center gap-2">
              <input type="checkbox" name={`correct${i}`} defaultChecked={o.isCorrect} aria-label={`Option ${i + 1} is correct`}
                className="h-5 w-5 shrink-0 accent-brand" />
              <input name={`option${i}`} defaultValue={o.label} maxLength={300} placeholder={i < 2 ? `Option ${i + 1}` : `Option ${i + 1} (optional)`}
                aria-label={`Option ${i + 1}`} className="input py-2" />
            </div>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor={`${prefix}-explanation`} className="label">Explanation <span className="font-normal text-muted">(optional, shown after answering)</span></label>
        <input id={`${prefix}-explanation`} name="explanation" defaultValue={explanation} maxLength={1000} className="input" />
      </div>
    </div>
  );
}
