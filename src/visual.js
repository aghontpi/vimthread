// Visual mode: a selection that motions extend and operators act on.
import { characterRight, isCursorMotion, rowIndex } from "./motions.js";
import { applyLineOperator, removeLines, saveLines, saveRange } from "./operators.js";
import { insertAgain, recordChange, trackChanges } from "./repeat.js";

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
    return { linewise: true, startRow, endRow, from: lines[startRow].start, to: lines[endRow + 1]?.start ?? row.end };
  }
  return { linewise: false, startRow, endRow, from: first, to: characterRight(row, last) };
}

// The area a mouse or native selection covers.
function nativeArea({ lines, from, to }) {
  const endRow = rowIndex(lines, to > from ? to - 1 : to);
  return { linewise: false, startRow: rowIndex(lines, from), endRow, from, to };
}

function yankSelection(buffer, register, from, to) {
  const index = buffer.lines.findIndex((line) => line.start === from && line.end === to);
  // A full structured line retains its enclosing node and children.
  const selected = index >= 0 && buffer.read(from, to);
  if (selected && (selected.structure || selected.item?.type === "taskItem")) {
    saveLines(buffer, register, index, index);
  } else saveRange(buffer, register, from, to);
}

function yank(buffer, register, area) {
  if (area.linewise) saveLines(buffer, register, area.startRow, area.endRow);
  else yankSelection(buffer, register, area.from, area.to);
  buffer.move(area.from);
}

function remove(buffer, register, area) {
  if (area.linewise) {
    saveLines(buffer, register, area.startRow, area.endRow);
    removeLines(buffer, area.startRow, area.endRow);
  } else if (saveRange(buffer, register, area.from, area.to)) {
    buffer.remove(area.from, area.to);
  }
}

function change(buffer, register, area) {
  if (area.linewise) {
    const onFirstRow = { ...buffer, cursor: buffer.lines[area.startRow].start };
    applyLineOperator(onFirstRow, register, "c", area.endRow);
  } else {
    remove(buffer, register, area);
    buffer.move(area.from);
  }
  return "insert";
}

// Each operator returns "insert" when it leaves the editor in Insert mode.
const operators = { d: remove, x: remove, Delete: remove, Backspace: remove, y: yank, c: change };

export const selectionEdits = Object.keys(operators);

// . repeats a Visual change over an area of the same size.
function areaSize(lines, { linewise, startRow, endRow, from, to }) {
  const rows = endRow - startRow;
  if (linewise) return { linewise, rows };
  if (rows) return { linewise, rows, width: to - lines[endRow].start };
  const row = lines[startRow];
  return { linewise, rows, width: Array.from(row.text.slice(from - row.start, to - row.start)).length };
}

function areaOfSize({ lines, cursor }, { linewise, rows, width }) {
  const startRow = rowIndex(lines, cursor);
  const endRow = Math.min(startRow + rows, lines.length - 1);
  const first = lines[startRow];
  const last = lines[endRow];
  if (linewise) {
    return { linewise, startRow, endRow, from: first.start, to: lines[endRow + 1]?.start ?? last.end };
  }
  let to = cursor;
  if (endRow > startRow) to = Math.min(last.start + width, last.end);
  else for (let i = 0; i < width; i++) to = characterRight(first, to);
  return { linewise, startRow, endRow, from: cursor, to };
}

function runOperator(buffer, register, command, area) {
  const tracked = trackChanges(buffer);
  const result = operators[command.key](tracked, register, area, Number(command.pending) || 1);
  recordChange(register, tracked, { ...command, selection: areaSize(buffer.lines, area) }, result ?? "normal");
  return result ?? null;
}

/** . after a Visual change. A count given to . replaces the original one. */
export function repeatSelection(buffer, register, count) {
  const { change } = register;
  if (count !== null) change.pending = String(count);
  const area = areaOfSize(buffer, change.selection);
  const result = operators[change.key](buffer, register, area, Number(change.pending) || 1);
  return result === "insert" ? insertAgain(buffer, change.text) : "normal";
}

function repeatsVisualMode(key, previous) {
  if (!previous) return false;
  return key === (previous.linewise ? "V" : "v");
}

function selectionChanged(buffer, range, previous) {
  return previous && (range.from !== buffer.from || range.to !== buffer.to);
}

export function handleVisualKey(buffer, key, previous, register, normalKey) {
  const linewise = key === "V";
  const visual = previous || { anchor: buffer.cursor, head: buffer.cursor, linewise };
  const range = visualRange(buffer.lines, visual);
  if (!range) return null;
  // A mouse or native selection supersedes a previous keyboard selection.
  const changed = selectionChanged(buffer, range, previous);
  // While f or t waits for its character, no key is a command.
  const typing = awaitsCharacter(visual.pending);
  if (!typing && selectionEdits.includes(key)) {
    const area = changed || !previous ? nativeArea(buffer) : range;
    return runOperator(buffer, register, { key, pending: visual.pending ?? "" }, area);
  }
  if (!typing && (key === "Escape" || repeatsVisualMode(key, previous))) {
    buffer.move(visual.head);
    return null;
  }
  if (changed) return null;
  updateVisual(buffer, key, visual, register, normalKey);
  return selectVisualRange(buffer, visual);
}

function updateVisual(buffer, key, visual, register, normalKey) {
  const typing = awaitsCharacter(visual.pending);
  if (!typing && (key === "v" || key === "V")) visual.linewise = key === "V";
  else if (typing || isMotionKey(key)) moveVisualHead(buffer, key, visual, register, normalKey);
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

function moveVisualHead(buffer, key, visual, register, normalKey) {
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

export function awaitsCharacter(pending) {
  return /[fFtTr]$/.test(pending ?? "");
}
