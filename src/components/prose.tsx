/** Plain text → paragraphs (blank line = new paragraph, single newline = line break). Never renders HTML. */
export function Prose({ text, className = "" }: { text: string; className?: string }) {
  const paras = text.trim().split(/\n\s*\n/);
  return (
    <div className={`space-y-3 leading-relaxed ${className}`}>
      {paras.map((p, i) => (
        <p key={i} className="whitespace-pre-line">{p}</p>
      ))}
    </div>
  );
}
