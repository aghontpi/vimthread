import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { vi } from "vitest";

import { endInsert, isSelectionCommand, normalKey, visualKey } from "../src/index.js";
import { rawBuffer } from "../src/textarea.js";
import { richBuffer } from "../src/tiptap.js";

// Drive the commands the way a host does, against either editor adapter.
export function makeEditor(kind, rows, extensions = [StarterKit]) {
  const editor =
    kind === "rich"
      ? new Editor({
          extensions,
          content: Array.isArray(rows) ? rows.map((row) => "<p>" + row + "</p>").join("") : rows.html,
          parseOptions: { preserveWhitespace: "full" },
        })
      : null;
  const input = kind === "raw" ? document.createElement("textarea") : null;
  if (input) {
    input.value = rows.join("\n");
    input.setSelectionRange(0, 0);
  }
  const buffer = () => (input ? rawBuffer(input, vi.fn()) : richBuffer(editor));
  const register = {};
  let pending = null;
  let visual = null;
  let mode = "normal";
  const press = (key) => {
    const current = buffer();
    if (visual || isSelectionCommand(current, key, pending)) {
      const next = visualKey(current, key, visual, register);
      if (next === "insert") mode = "insert";
      visual = next === "insert" ? null : next;
      pending = null;
      return;
    }
    const result = normalKey(current, key, pending, register);
    mode = result === "insert" ? "insert" : "normal";
    pending = result === "normal" || result === "insert" ? null : result;
  };
  return {
    editor,
    input,
    register,
    buffer,
    // A string is one key per character; pass an array for named keys.
    key: (keys) => [...keys].forEach(press),
    move: (row, column = 0) => buffer().move(buffer().lines[row].start + column),
    position: () => {
      const { lines, cursor } = buffer();
      const row = lines.findIndex((line) => line.end >= cursor);
      return [row, cursor - lines[row].start];
    },
    // Simulate typing in Insert mode, which the host leaves to the editor.
    type: (text) => {
      if (input) input.setRangeText(text, input.selectionStart, input.selectionEnd, "end");
      else editor.view.dispatch(editor.state.tr.insertText(text));
    },
    mode: () => mode,
    visual: () => visual,
    escape: () => {
      if (mode === "insert") endInsert(buffer(), register);
      mode = "normal";
    },
    lines: () => buffer().lines.map((line) => line.text),
    destroy: () => editor?.destroy(),
  };
}
