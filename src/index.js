import { joinLines, replaceCharacters, toggleCharacters } from "./edits.js";
import {
  characterRight,
  cursorTarget,
  findTarget,
  isCursorMotion,
  isRangeMotion,
  lastCharacter,
  rangeTarget,
  rowIndex,
} from "./motions.js";
import { endInsert, insertAgain, recordChange, trackChanges, withCount } from "./repeat.js";

export { endInsert };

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

// Linewise pastes repeat the rows; character pastes insert the text again.
function pasteRegister(buffer, register, before, count) {
  if (!register.text && !register.linewise) return;
  const row = buffer.lines[rowIndex(buffer.lines, buffer.cursor)];
  if (register.linewise) {
    const lines = Array.from({ length: count }, () => register.lines).flat();
    const pos = buffer.pasteLines(row, { ...register, lines }, before);
    buffer.move(pos + (lines[0].text.match(/^\s*/)?.[0].length ?? 0));
  } else {
    const pos = before ? buffer.cursor : characterRight(row, buffer.cursor);
    const end = buffer.pasteText(pos, register);
    for (let i = 1; i < count; i++) buffer.pasteText(pos, register);
    const width = /[\uDC00-\uDFFF]$/.test(register.text) ? 2 : 1;
    buffer.move(Math.max(pos, pos + (end - pos) * count - width));
  }
}

// The row an operator reaches, or undefined when the key does not name one.
function lineTarget(buffer, command) {
  const { key, operator, prefix, count, explicit } = command;
  const index = rowIndex(buffer.lines, buffer.cursor);
  const last = buffer.lines.length - 1;
  const numbered = (fallback) => (explicit ? Math.min(count - 1, last) : fallback);
  // A pending g extends an operator to the start of the document.
  if (prefix === "g") return key === "g" || key === operator ? numbered(0) : undefined;
  if (key === "j") return Math.min(index + count, last);
  if (key === "k") return Math.max(index - count, 0);
  if (key === "G") return numbered(last);
  if (key === operator) return Math.min(index + count - 1, last);
}

function applyLineOperator(buffer, register, operator, target) {
  const index = rowIndex(buffer.lines, buffer.cursor);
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

function applyRangeOperator(buffer, register, command) {
  const { key, operator } = command;
  const { cursor } = buffer;
  const end = rangeTarget(key, operator, { ...command, lines: buffer.lines, cursor });
  const from = Math.min(cursor, end);
  const to = Math.max(cursor, end);
  if (!saveRange(buffer, register, from, to)) return;
  if (operator === "y") buffer.move(from);
  else buffer.remove(from, to);
}

function startsPrefix(key) {
  return key.length === 1 && "gfFtTr".includes(key);
}

function applyOperator(buffer, register, command) {
  const { key, operator, prefix, pending } = command;
  if (!prefix && startsPrefix(key) && key !== "r") return pending + key;
  const target = lineTarget(buffer, command);
  if (target !== undefined) applyLineOperator(buffer, register, operator, target);
  else if (!prefix && isRangeMotion(key)) applyRangeOperator(buffer, register, command);
  else return "normal";
  return operator === "c" ? "insert" : "normal";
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

// A pending command is typed as: count, operator, count, prefix.
// The second count only follows an operator, so digits split one way only.
const pendingShape = /^(\d*)(?:([dyc])(\d*))?([gfFtTr]?)$/;
const maxCount = 9999;

function parseCommand(key, pending) {
  const parts = (pending ?? "").match(pendingShape);
  if (!parts) return null;
  const [, before, operator = "", after = "", prefix] = parts;
  return {
    key,
    pending: pending ?? "",
    operator,
    prefix,
    digits: operator ? after : before,
    explicit: Boolean(before || after),
    count: Math.min((Number(before) || 1) * (Number(after) || 1), maxCount),
  };
}

// A leading zero is the motion to the start of the line, not a count.
function isCountDigit({ key, prefix, digits }) {
  return !prefix && /^\d$/.test(key) && (key !== "0" || digits !== "");
}

function moveCursor(buffer, command) {
  const { lines, cursor } = buffer;
  buffer.move(cursorTarget(command.key, { ...command, lines, cursor }));
}

function isFind({ key, prefix }) {
  return prefix ? "fFtT".includes(prefix) : key === ";" || key === ",";
}

// ; repeats the last search and , repeats it the other way.
function requestedFind(register, { key, prefix }) {
  if (prefix) {
    if (Array.from(key).length !== 1) return null;
    register.find = { kind: prefix, char: key };
    return register.find;
  }
  const { find } = register;
  if (!find || key === ";") return find;
  const reversed = find.kind === find.kind.toLowerCase() ? find.kind.toUpperCase() : find.kind.toLowerCase();
  return { ...find, kind: reversed };
}

function applyFind(buffer, register, command) {
  const find = requestedFind(register, command);
  if (!find) return "normal";
  const { lines, cursor } = buffer;
  const target = findTarget({ ...command, lines, cursor }, find, !command.prefix);
  if (!target) return "normal";
  const { operator } = command;
  if (!operator) buffer.move(target.position);
  else if (saveRange(buffer, register, target.from, target.to)) {
    if (operator === "y") buffer.move(target.from);
    else buffer.remove(target.from, target.to);
  }
  return operator === "c" ? "insert" : "normal";
}

// gg goes to the first row, or to the counted one.
function jumpToRow(buffer, command) {
  if (command.key !== "g") return "normal";
  moveCursor(buffer, { ...command, key: "G", explicit: true });
  return "normal";
}

// Handles a key that completes or extends a command already being typed.
function continueCommand(buffer, register, command) {
  if (command.prefix === "r") {
    replaceCharacters(buffer, command.key, command.count);
    return "normal";
  }
  if (isFind(command)) return applyFind(buffer, register, command);
  if (command.operator) return applyOperator(buffer, register, command);
  if (command.prefix) return jumpToRow(buffer, command);
}

function runKey(buffer, key, pending, register) {
  const index = rowIndex(buffer.lines, buffer.cursor);
  const command = index < 0 ? null : parseCommand(key, pending);
  if (!command) return "normal";
  if (isCountDigit(command)) return command.pending + key;
  const result = continueCommand(buffer, register, command);
  if (result !== undefined) return result;
  if (startsPrefix(key) || operators.includes(key)) return command.pending + key;
  if (insertKeys.includes(key)) return enterInsertMode(buffer, buffer.lines[index], key);
  if (isCursorMotion(key)) {
    moveCursor(buffer, command);
    return "normal";
  }
  return editAtCursor(buffer, register, command);
}

function repeatChange(buffer, register, command) {
  const { change } = register;
  if (!change) return "normal";
  change.pending = withCount(change, command.explicit ? command.count : null);
  const result = runKey(buffer, change.key, change.pending, register);
  return result === "insert" ? insertAgain(buffer, change.text) : result;
}

export function normalKey(buffer, key, pending, register = vimRegister) {
  const command = parseCommand(key, pending);
  // While an operator, f or r is waiting, "." is an ordinary character.
  if (key === "." && command && !command.operator && !command.prefix) {
    return repeatChange(buffer, register, command);
  }
  const tracked = trackChanges(buffer);
  const result = runKey(tracked, key, pending, register);
  if (command) recordChange(register, tracked, command, result);
  return result;
}

function repeatEdit(count, edit) {
  for (let i = 0; i < count; i++) edit();
}

// A key that is short for an operator and a motion, such as D for d$.
function shorthand(operator, motion) {
  return (buffer, register, command) => applyOperator(buffer, register, { ...command, key: motion, operator });
}

const edits = {
  x: shorthand("d", "l"),
  X: shorthand("d", "h"),
  s: shorthand("c", "l"),
  S: shorthand("c", "c"),
  Y: shorthand("y", "y"),
  "~": (buffer, register, { count }) => toggleCharacters(buffer, count),
  p: (buffer, register, { count }) => pasteRegister(buffer, register, false, count),
  P: (buffer, register, { count }) => pasteRegister(buffer, register, true, count),
  u: (buffer, register, { count }) => repeatEdit(count, () => buffer.undo()),
  "Ctrl-r": (buffer, register, { count }) => repeatEdit(count, () => buffer.redo?.()),
  J: (buffer, register, { count }) => joinLines(buffer, count),
  C: shorthand("c", "$"),
  D: shorthand("d", "$"),
};

// s, S and C return "insert"; the other edits stay in Normal mode.
function editAtCursor(buffer, register, command) {
  if (!Object.hasOwn(edits, command.key)) return "normal";
  return edits[command.key](buffer, register, command) ?? "normal";
}

const operators = ["d", "y", "c"];
const insertKeys = ["i", "a", "I", "A", "o", "O"];
const selectionEdits = ["d", "x", "Delete", "Backspace", "y"];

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
  // While f or t waits for its character, no key is a command.
  const typing = awaitsCharacter(visual.pending);
  if (!typing && selectionEdits.includes(key)) {
    editSelection(buffer, register, key, range, changed || !previous);
    return null;
  }
  if (!typing && (key === "Escape" || repeatsVisualMode(key, previous))) {
    buffer.move(visual.head);
    return null;
  }
  if (changed) return null;
  updateVisual(buffer, key, visual, register);
  return selectVisualRange(buffer, visual);
}

function updateVisual(buffer, key, visual, register) {
  const typing = awaitsCharacter(visual.pending);
  if (!typing && (key === "v" || key === "V")) visual.linewise = key === "V";
  else if (typing || isMotionKey(key)) moveVisualHead(buffer, key, visual, register);
}

function selectVisualRange(buffer, visual) {
  const selection = visualRange(buffer.lines, visual);
  if (!selection) return null;
  buffer.select(selection.from, selection.to);
  return visual;
}

function isMotionKey(key) {
  return /^[\dgfFtT;,]$/.test(key) || isCursorMotion(key);
}

function moveVisualHead(buffer, key, visual, register) {
  const motion = {
    ...buffer,
    cursor: visual.head,
    move: (pos) => {
      visual.head = pos;
    },
  };
  const result = normalKey(motion, key, visual.pending, register);
  visual.pending = result === "normal" ? null : result;
}

function awaitsCharacter(pending) {
  return /[fFtTr]$/.test(pending ?? "");
}

export function isSelectionCommand(buffer, key, pending) {
  if (awaitsCharacter(pending)) return false;
  return key === "v" || key === "V" || (buffer.from !== buffer.to && selectionEdits.includes(key));
}
