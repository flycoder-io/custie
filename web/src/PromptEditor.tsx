/**
 * Plain-text prompt editor. The prompt is fed verbatim to the Claude CLI, so a
 * native <textarea> is the right tool: newlines round-trip exactly, with no
 * HTML/markdown escaping or block-separator quirks. (A rich-text editor such as
 * TipTap collapses plain-text newlines on load and rejoins blocks with `\n\n`
 * on save, corrupting multi-line prompts.)
 */
export function PromptEditor({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <textarea
      className="prompt-area"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      spellCheck={false}
      rows={10}
    />
  );
}
