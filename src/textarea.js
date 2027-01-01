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
    snapshot: () => rawBuffer(input, update),
    from: input.selectionStart,
    to: input.selectionEnd,
    select: (from, to) => input.setSelectionRange(from, to),
    remove: (from, to) => replace(from, to, ""),
    position: () => input.selectionStart,
    replace,
    open: () => replace(input.selectionStart, input.selectionEnd, "\n"),
    undo: () => document.execCommand?.("undo"),
    redo: () => document.execCommand?.("redo"),
    read: (from, to) => {
      const text = input.value.slice(from, to);
      const match =
        (from === 0 || input.value[from - 1] === "\n") &&
        (to === input.value.length || input.value[to] === "\n") &&
        text.match(/^(\s*)[-*+] \[([ xX])\](?:[ \t]+|$)(.*)$/);
      return match
        ? {
            text,
            item: {
              type: "taskItem",
              attrs: { checked: match[2].toLowerCase() === "x" },
              raw: true,
              markdown: text,
              title: match[3],
            },
          }
        : { text, raw: true };
    },
    pasteText: (pos, entry) => {
      replace(pos, pos, entry.text);
      return pos + entry.text.length;
    },
    pasteLines: (row, entry, before) => {
      const pos = before ? row.start : row.end;
      const text = entry.lines.map((line) => line.structure?.markdown ?? line.item?.markdown ?? line.text).join("\n");
      replace(pos, pos, before ? text + "\n" : "\n" + text);
      return before ? pos : pos + 1;
    },
  };
}
