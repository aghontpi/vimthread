import { appendLines } from "./lines.js";

export function rawBuffer(input, update) {
  const lines = [];
  appendLines(lines, input.value, 0);
  const move = (pos) => input.setSelectionRange(pos, pos);
  function replace(from, to, value) {
    input.setSelectionRange(from, to);
    // Native editing keeps the textarea's undo stack and fires React onChange.
    if (!document.execCommand?.(value ? "insertText" : "delete", false, value)) {
      input.setRangeText(value, from, to, "end");
      update(input.value);
    }
  }
  return {
    lines,
    cursor: input.selectionStart,
    move,
    from: input.selectionStart,
    to: input.selectionEnd,
    select: (from, to) => input.setSelectionRange(from, to),
    remove: (from, to) => replace(from, to, ""),
    open: () => replace(input.selectionStart, input.selectionEnd, "\n"),
    undo: () => document.execCommand?.("undo"),
    read: (from, to) => ({ text: input.value.slice(from, to) }),
    pasteText: (pos, entry) => {
      replace(pos, pos, entry.text);
      return pos + entry.text.length;
    },
    pasteLines: (row, entry, before) => {
      const pos = before ? row.start : row.end;
      replace(pos, pos, before ? entry.text + "\n" : "\n" + entry.text);
      return before ? pos : pos + 1;
    },
  };
}
