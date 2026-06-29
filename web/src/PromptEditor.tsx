import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect } from 'react';

/**
 * Plain-text prompt editor backed by TipTap. The stored value is the editor's
 * plain text (`getText()`), so newlines are preserved and no markdown/HTML is
 * introduced — the prompt is fed verbatim to the Claude CLI.
 */
export function PromptEditor({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const editor = useEditor({
    extensions: [StarterKit],
    content: value,
    // main.tsx renders under StrictMode; defer first render to avoid the
    // double-invoke hydration warning TipTap emits otherwise.
    immediatelyRender: false,
    onUpdate: ({ editor }) => onChange(editor.getText()),
  });

  // Sync external resets (e.g. loading an automation into the form).
  useEffect(() => {
    if (editor && editor.getText() !== value) {
      editor.commands.setContent(value, false);
    }
  }, [value, editor]);

  return <EditorContent className="prompt-editor" editor={editor} />;
}
