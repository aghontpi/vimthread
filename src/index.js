function lastCharacter({ start, text, end }) {
  return Math.max(start, end - (/[\uDC00-\uDFFF]$/.test(text) ? 2 : 1));
}

// Vim's unnamed register is shared by editor instances, including Raw view.
export const vimRegister = {};

function saveRange(buffer, register, from, to) {
  if (to <= from) return false;
  Object.assign(
    register,
    { slice: undefined, item: undefined, structure: undefined, raw: undefined, lines: undefined },
    buffer.read(from, to),
    {
      linewise: false,
    },
  );
  return true;
}

function saveLines(buffer, register, first, last) {
  const lines = [];
  let coveredUntil = -1;
  for (const row of buffer.lines.slice(first, last + 1)) {
    // A copied task already contains its nested tasks.
    if (row.start < coveredUntil) continue;
    const line = buffer.read(row.start, row.end);
    lines.push(line);
    if (line.structure) coveredUntil = line.structure.end;
  }
  Object.assign(register, {
    slice: undefined,
    item: undefined,
    structure: undefined,
    raw: undefined,
    linewise: true,
    lines,
    text: lines.map((line) => line.text).join("\n"),
  });
}

function removeLines(buffer, first, last) {
  const { lines } = buffer;
  if (buffer.removeStructures?.(lines.slice(first, last + 1))) return;
  const next = lines[last + 1];
  if (next) buffer.remove(lines[first].start, next.start);
  else if (first > 0) buffer.remove(lines[first - 1].end, lines[last].end);
  else if (lines[last].end > lines[first].start) buffer.remove(lines[first].start, lines[last].end);
}

function characterRight(row, pos) {
  return Math.min(row.end, pos + (row.text.codePointAt(pos - row.start) > 0xffff ? 2 : 1));
}

function characterLeft(row, pos) {
  return Math.max(row.start, pos - (/[\uDC00-\uDFFF]/.test(row.text[pos - row.start - 1]) ? 2 : 1));
}

// Convert between the editor's positions and a text view with one newline per row.
function textPositions(lines, cursor) {
  const offsets = [];
  let text = "";
  for (const row of lines) {
    offsets.push(text.length);
    text += row.text + "\n";
  }
  text = text.slice(0, -1);
  const index = lines.findIndex((row) => row.end >= cursor);
  const offset = offsets[index] + cursor - lines[index].start;
  const position = (value) => {
    const target = Math.max(0, Math.min(value, text.length));
    let row = offsets.length - 1;
    while (row > 0 && offsets[row] > target) row--;
    return lines[row].start + Math.min(target - offsets[row], lines[row].text.length);
  };
  return { text, offset, position };
}

function motionTarget(lines, index, cursor, key) {
  const row = lines[index];
  if (key === "0") return row.start;
  if (key === "$") return row.end;
  if (key === "h") return characterLeft(row, cursor);
  if (key === "l") return characterRight(row, cursor);
  return wordTarget(lines, cursor, key);
}

function wordTarget(lines, cursor, key) {
  const { text, offset, position } = textPositions(lines, cursor);
  const words = [...text.matchAll(/[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]+/gu)];
  if (key === "w") return position(words.find((word) => word.index > offset)?.index ?? text.length);
  if (key === "b") return position(words.findLast((word) => word.index < offset)?.index ?? 0);
  if (key === "e") {
    // The operator uses an exclusive end. Skip a word when the caret is
    // already on its final character, including a surrogate pair.
    const word = words.find((word) => {
      const last = Array.from(word[0]).at(-1);
      return word.index + word[0].length - last.length > offset;
    });
    return position(word ? word.index + word[0].length : text.length);
  }
  return cursor;
}

function pasteRegister(buffer, register, index, before) {
  if (!register.text && !register.linewise) return;
  const row = buffer.lines[index];
  if (register.linewise) {
    const pos = buffer.pasteLines(row, register, before);
    const first = register.lines[0].text;
    buffer.move(pos + (first.match(/^\s*/)?.[0].length ?? 0));
  } else {
    const pos = before ? buffer.cursor : characterRight(row, buffer.cursor);
    const end = buffer.pasteText(pos, register);
    const width = /[\uDC00-\uDFFF]$/.test(register.text) ? 2 : 1;
    buffer.move(Math.max(pos, end - width));
  }
}

// A pending g extends an operator to the start of the document.
function lineTarget(key, pending, index, count) {
  if (key === "j") return Math.min(index + 1, count - 1);
  if (key === "k") return Math.max(index - 1, 0);
  if (key === "G") return count - 1;
  if (pending.endsWith("g") && (key === "g" || key === pending[0])) return 0;
  if (key === pending[0]) return index;
}

function applyLineOperator(buffer, register, operator, index, target) {
  const first = Math.min(index, target);
  const last = Math.max(index, target);
  saveLines(buffer, register, first, last);
  if (operator === "c") {
    // Keep one row to type into.
    const { start } = buffer.lines[first];
    const { end } = buffer.lines[last];
    if (end > start) buffer.remove(start, end);
    buffer.move(start);
  } else if (operator === "d") {
    removeLines(buffer, first, last);
  } else if (first < index) {
    const column = buffer.cursor - buffer.lines[index].start;
    const row = buffer.lines[first];
    buffer.move(Math.min(row.start + column, lastCharacter(row)));
  }
}

function applyOperator(buffer, key, pending, register, index) {
  const operator = pending[0];
  if (key === "g" && pending.length === 1) return pending + "g";
  const { lines } = buffer;
  const target = lineTarget(key, pending, index, lines.length);
  if (target !== undefined) {
    applyLineOperator(buffer, register, operator, index, target);
  } else if (pending.length === 1 && ["h", "l", "0", "$", "w", "b", "e"].includes(key)) {
    applyRangeOperator(buffer, register, operator, index, key);
  } else return "normal";
  return operator === "c" ? "insert" : "normal";
}

// Vim treats cw on a word like ce, leaving the following space in place.
function currentWordEnd(row, cursor) {
  const word = row.text.slice(cursor - row.start).match(/^(?:[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]+)/u);
  return word && cursor + word[0].length;
}

function applyRangeOperator(buffer, register, operator, index, key) {
  const { lines, cursor } = buffer;
  let end = operator === "c" && key === "w" ? currentWordEnd(lines[index], cursor) : null;
  end ??= motionTarget(lines, index, cursor, key);
  // Like Vim, dw at the end of a line leaves the line break intact.
  if (key === "w") end = Math.min(end, lines[index].end);
  const from = Math.min(cursor, end);
  const to = Math.max(cursor, end);
  if (!saveRange(buffer, register, from, to)) return;
  if (operator === "y") buffer.move(from);
  else buffer.remove(from, to);
}

function enterInsertMode(buffer, row, key) {
  const { move, cursor } = buffer;
  switch (key) {
    case "i":
      return "insert";
    case "a":
      move(characterRight(row, cursor));
      return "insert";
    case "I":
      move(row.start);
      return "insert";
    case "A":
      move(row.end);
      return "insert";
    case "O":
      move(row.start);
      buffer.open();
      move(row.start);
      return "insert";
    case "o":
      move(row.end);
      buffer.open();
      return "insert";
  }
}

function moveVertically(buffer, row, target) {
  if (!target) return;
  const col = Math.max(0, buffer.cursor - row.start);
  const offset = /[\uDC00-\uDFFF]/.test(target.text[col]) ? col - 1 : col;
  buffer.move(Math.min(target.start + offset, lastCharacter(target)));
}

function moveCursor(buffer, key, index) {
  const { lines, cursor, move } = buffer;
  const row = lines[index];
  switch (key) {
    case "h":
      move(characterLeft(row, cursor));
      break;
    case "l":
      move(Math.min(characterRight(row, cursor), lastCharacter(row)));
      break;
    case "0":
      move(row.start);
      break;
    case "$":
      move(lastCharacter(row));
      break;
    case "G":
      move(lines.at(-1).start);
      break;
    case "j":
      return moveVertically(buffer, row, lines[index + 1]);
    case "k":
      return moveVertically(buffer, row, lines[index - 1]);
    case "w":
    case "b":
      move(motionTarget(lines, index, cursor, key));
      break;
    case "e": {
      const end = motionTarget(lines, index, cursor, key);
      const target = lines.find((line) => line.start <= end && line.end >= end);
      if (target) move(characterLeft(target, end));
      break;
    }
  }
}

export function normalKey(buffer, key, pending, register = vimRegister) {
  const { lines, cursor } = buffer;
  const index = lines.findIndex((line) => line.end >= cursor);
  if (index < 0) return "normal";
  if (pending && operators.includes(pending[0])) {
    return applyOperator(buffer, key, pending, register, index);
  }
  if (pending) {
    if (pending === "g" && key === "g") buffer.move(lines[0].start);
    return "normal";
  }
  if (key === "g" || operators.includes(key)) return key;
  if (insertKeys.includes(key)) return enterInsertMode(buffer, lines[index], key);
  if (motions.includes(key)) {
    moveCursor(buffer, key, index);
    return "normal";
  }
  return editAtCursor(buffer, key, register, index);
}

function editAtCursor(buffer, key, register, index) {
  const { cursor, lines } = buffer;
  if (key === "x") {
    const right = characterRight(lines[index], cursor);
    if (saveRange(buffer, register, cursor, right)) buffer.remove(cursor, right);
  } else if (key === "p" || key === "P") pasteRegister(buffer, register, index, key === "P");
  else if (key === "u") buffer.undo();
  else if (key === "Ctrl-r") buffer.redo?.();
  else if (key === "C" || key === "D") return applyOperator(buffer, "$", key.toLowerCase(), register, index);
  return "normal";
}

const operators = ["d", "y", "c"];
const insertKeys = ["i", "a", "I", "A", "o", "O"];
const selectionEdits = ["d", "x", "Delete", "Backspace", "y"];
const motions = ["h", "j", "k", "l", "0", "$", "w", "b", "e", "g", "G"];

// Vim includes the character under the cursor. Both editor APIs use an
// exclusive end, so keep the logical cursor separate from the displayed range.
function visualRange(lines, { anchor, head, linewise }) {
  const first = Math.min(anchor, head);
  const last = Math.max(anchor, head);
  const startRow = lines.findIndex((row) => row.end >= first);
  const endRow = lines.findIndex((row) => row.end >= last);
  const row = lines[endRow];
  if (!row || startRow < 0) return null;
  if (linewise) {
    return { startRow, endRow, from: lines[startRow].start, to: lines[endRow + 1]?.start ?? row.end };
  }
  return { from: first, to: characterRight(row, last) };
}

function yankSelection(buffer, register, from, to) {
  const index = buffer.lines.findIndex((line) => line.start === from && line.end === to);
  // A full structured line retains its enclosing node and children.
  const selected = index >= 0 && buffer.read(from, to);
  if (selected && (selected.structure || selected.item?.type === "taskItem")) {
    saveLines(buffer, register, index, index);
  } else saveRange(buffer, register, from, to);
}

function editSelection(buffer, register, key, range, useNativeSelection) {
  const from = useNativeSelection ? buffer.from : range.from;
  const to = useNativeSelection ? buffer.to : range.to;
  if (range.startRow !== undefined && !useNativeSelection) {
    saveLines(buffer, register, range.startRow, range.endRow);
    if (key !== "y") removeLines(buffer, range.startRow, range.endRow);
  } else if (key === "y") {
    yankSelection(buffer, register, from, to);
  } else if (saveRange(buffer, register, from, to)) {
    buffer.remove(from, to);
  }
  if (key === "y") buffer.move(from);
}

function repeatsVisualMode(key, previous) {
  if (!previous) return false;
  return key === (previous.linewise ? "V" : "v");
}

function selectionChanged(buffer, range, previous) {
  return previous && (range.from !== buffer.from || range.to !== buffer.to);
}

export function visualKey(buffer, key, previous, register = vimRegister) {
  const linewise = key === "V";
  const visual = previous || { anchor: buffer.cursor, head: buffer.cursor, linewise };
  const range = visualRange(buffer.lines, visual);
  if (!range) return null;
  // A mouse or native selection supersedes a previous keyboard selection.
  const changed = selectionChanged(buffer, range, previous);
  if (selectionEdits.includes(key)) {
    editSelection(buffer, register, key, range, changed || !previous);
    return null;
  }
  if (key === "Escape" || repeatsVisualMode(key, previous)) {
    buffer.move(visual.head);
    return null;
  }
  if (changed) return null;
  if (key === "v" || linewise) visual.linewise = linewise;
  if (motions.includes(key)) moveVisualHead(buffer, key, visual);
  return selectVisualRange(buffer, visual);
}

function selectVisualRange(buffer, visual) {
  const selection = visualRange(buffer.lines, visual);
  if (!selection) return null;
  buffer.select(selection.from, selection.to);
  return visual;
}

function moveVisualHead(buffer, key, visual) {
  const motion = {
    ...buffer,
    cursor: visual.head,
    move: (pos) => {
      visual.head = pos;
    },
  };
  visual.pending = normalKey(motion, key, visual.pending) === "g" ? "g" : null;
}

export function isSelectionCommand(buffer, key) {
  return key === "v" || key === "V" || (buffer.from !== buffer.to && selectionEdits.includes(key));
}
