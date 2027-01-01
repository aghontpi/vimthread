// Visual mode: a selection that motions extend and operators act on.
import { joinLines, mapText, shiftRows, toggleCase } from "./edits.js";
import { characterLeft, characterRight, isCursorMotion, rowIndex } from "./motions.js";
import { textObject } from "./objects.js";
import { applyLineOperator, pasteCharacters, pasteLinewise, removeLines, saveLines, saveRange } from "./operators.js";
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

// Put the register's lines where the selected lines were. Positions change with
// each edit, so this needs a fresh snapshot between the paste and the removal.
function replaceLines(buffer, register, incoming, area, count) {
  const cursor = pasteLinewise(buffer, buffer.lines[area.startRow], incoming, true, count);
  const current = buffer.snapshot();
  const added = current.lines.length - buffer.lines.length;
  saveLines(current, register, area.startRow + added, area.endRow + added);
  removeLines(current, area.startRow + added, area.endRow + added);
  buffer.move(cursor);
}

// Split the line where the selection was and put the register's lines between.
function splitWithLines(buffer, register, incoming, area, count) {
  remove(buffer, register, area);
  buffer.move(area.from);
  buffer.open();
  const current = buffer.snapshot();
  const row = current.lines[rowIndex(current.lines, current.cursor)];
  pasteLinewise(current, row, incoming, true, count);
}

// p swaps the selection for the register, which then holds what was selected.
function paste(buffer, register, area, count) {
  if (!register.text && !register.linewise) return;
  const incoming = { ...register };
  if (incoming.linewise) {
    // Without a snapshot there is no way to place lines after editing.
    if (!buffer.snapshot) return;
    const place = area.linewise ? replaceLines : splitWithLines;
    place(buffer, register, incoming, area, count);
    return;
  }
  if (area.linewise) change(buffer, register, area);
  else remove(buffer, register, area);
  const at = area.linewise ? buffer.lines[area.startRow].start : area.from;
  pasteCharacters(buffer, incoming, at, count);
}

function join(buffer, register, area) {
  const onFirstRow = { ...buffer, cursor: buffer.lines[area.startRow].start };
  joinLines(onFirstRow, area.endRow - area.startRow + 1);
}

// Rewrite the selected part of each row, leaving the line breaks in place.
function mapArea(buffer, area, map) {
  // Apply from the bottom so that earlier positions stay valid.
  for (let index = area.endRow; index >= area.startRow; index--) {
    const row = buffer.lines[index];
    const from = Math.max(area.from, row.start);
    const to = Math.min(area.to, row.end);
    if (to > from) mapText(buffer, row, from, to, map);
  }
  buffer.move(area.from);
}

function toggle(buffer, register, area) {
  mapArea(buffer, area, toggleCase);
}

function indent(buffer, register, area, count) {
  shiftRows(buffer, area.startRow, area.endRow, count);
}

function outdent(buffer, register, area, count) {
  shiftRows(buffer, area.startRow, area.endRow, -count);
}

// r overwrites every selected character with the one typed after it.
function replace(buffer, register, area, command) {
  mapArea(buffer, area, (text) => command.char.repeat(Array.from(text).length));
}

// Each operator returns "insert" when it leaves the editor in Insert mode.
const operators = {
  d: remove,
  x: remove,
  Delete: remove,
  Backspace: remove,
  y: yank,
  c: change,
  p: paste,
  J: join,
  "~": toggle,
  ">": indent,
  "<": outdent,
};

// r is not in the table: it waits for the character to write.
export const selectionEdits = [...Object.keys(operators), "r"];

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

function apply(buffer, register, command, area) {
  const count = Number(command.pending) || 1;
  if (command.key === "r") return replace(buffer, register, area, command);
  return operators[command.key](buffer, register, area, count);
}

function runOperator(buffer, register, command, area) {
  const tracked = trackChanges(buffer);
  const result = apply(tracked, register, command, area);
  recordChange(register, tracked, { ...command, selection: areaSize(buffer.lines, area) }, result ?? "normal");
  return result ?? null;
}

/** . after a Visual change. A count given to . replaces the original one. */
export function repeatSelection(buffer, register, count) {
  const { change } = register;
  if (count !== null) change.pending = String(count);
  const area = areaOfSize(buffer, change.selection);
  const result = apply(buffer, register, change, area);
  return result === "insert" ? insertAgain(buffer, change.text) : "normal";
}

function repeatsVisualMode(key, previous) {
  if (!previous) return false;
  return key === (previous.linewise ? "V" : "v");
}

function selectionChanged(buffer, range, previous) {
  return previous && (range.from !== buffer.from || range.to !== buffer.to);
}

// A mouse or native selection supersedes a previous keyboard selection.
function madeNatively(buffer, previous, range) {
  return !previous || selectionChanged(buffer, range, previous);
}

// The selected area a key acts on.
function currentArea(buffer, previous, range) {
  return madeNatively(buffer, previous, range) ? nativeArea(buffer) : range;
}

// r keeps the selection while it waits for the character to write.
function awaitReplacement(buffer, visual, previous, range) {
  if (madeNatively(buffer, previous, range) && buffer.from !== buffer.to) {
    const { from, to, endRow } = nativeArea(buffer);
    const row = buffer.lines[endRow];
    Object.assign(visual, { anchor: from, head: characterLeft(row, Math.min(to, row.end)), linewise: false });
  }
  visual.pending = (visual.pending ?? "") + "r";
  return selectVisualRange(buffer, visual);
}

// The key that completes r. Escape and other named keys cancel it.
function finishReplacement(buffer, register, key, visual, area) {
  const pending = visual.pending.slice(0, -1);
  if (Array.from(key).length === 1) return runOperator(buffer, register, { key: "r", char: key, pending }, area);
  visual.pending = null;
  return selectVisualRange(buffer, visual);
}

// Word objects grow the selection from its far end when it already has one.
function extendByWord(lines, visual, around, count) {
  const forward = visual.head >= visual.anchor;
  const row = lines[rowIndex(lines, visual.head)];
  const beyond = forward ? characterRight(row, visual.head) : characterLeft(row, visual.head);
  const object = textObject({ lines, cursor: beyond }, "w", around, count);
  if (object) visual.head = forward ? object.last : object.from;
}

// The Visual state that covers an object, or null for an empty one.
function selectionOf(lines, object) {
  if (!object) return null;
  if (object.linewise) {
    return { anchor: lines[object.startRow].start, head: lines[object.endRow].start, linewise: true };
  }
  if (object.to <= object.from) return null;
  return { anchor: object.from, head: object.last, linewise: false };
}

function sameSelection(visual, next) {
  const ends = ({ anchor, head }) => [Math.min(anchor, head), Math.max(anchor, head)].join();
  return visual.linewise === next.linewise && ends(visual) === ends(next);
}

// The key that completes i or a. Anything else cancels it.
function selectObject(buffer, key, visual) {
  const { lines } = buffer;
  const around = visual.pending.endsWith("a");
  const count = Number(visual.pending.slice(0, -1)) || 1;
  visual.pending = null;
  const context = { lines, cursor: visual.head };
  if (key === "w" && visual.anchor !== visual.head && !visual.linewise) {
    extendByWord(lines, visual, around, count);
  } else {
    let next = selectionOf(lines, textObject(context, key, around, count));
    // Asking for the selected block again takes the one around it.
    if (next && visual.object === key && sameSelection(visual, next)) {
      next = selectionOf(lines, textObject(context, key, around, count + 1));
    }
    if (next) Object.assign(visual, next, { object: key });
  }
  return selectVisualRange(buffer, visual);
}

// A key that arrives while no command is waiting for a character.
function commandKey(buffer, key, previous, visual, range, register, normalKey) {
  if (key === "r") return awaitReplacement(buffer, visual, previous, range);
  if (selectionEdits.includes(key)) {
    const command = { key, pending: visual.pending ?? "" };
    return runOperator(buffer, register, command, currentArea(buffer, previous, range));
  }
  if (key === "Escape" || repeatsVisualMode(key, previous)) {
    buffer.move(visual.head);
    return null;
  }
  if (selectionChanged(buffer, range, previous)) return null;
  reshape(buffer, key, visual, register, normalKey);
  return selectVisualRange(buffer, visual);
}

// Keys that change what is selected without editing it.
function reshape(buffer, key, visual, register, normalKey) {
  if (key === "v" || key === "V") visual.linewise = key === "V";
  else if (key === "o") [visual.anchor, visual.head] = [visual.head, visual.anchor];
  else if (key === "i" || key === "a") visual.pending = (visual.pending ?? "") + key;
  else if (isMotionKey(key)) moveVisualHead(buffer, key, visual, register, normalKey);
}

export function handleVisualKey(buffer, key, previous, register, normalKey) {
  const linewise = key === "V";
  const visual = previous || { anchor: buffer.cursor, head: buffer.cursor, linewise };
  const range = visualRange(buffer.lines, visual);
  if (!range) return null;
  // While f, t, r, i or a waits for its character, no key is a command.
  if (!awaitsCharacter(visual.pending)) {
    return commandKey(buffer, key, previous, visual, range, register, normalKey);
  }
  if (selectionChanged(buffer, range, previous)) return null;
  if (visual.pending.endsWith("r")) return finishReplacement(buffer, register, key, visual, range);
  if (/[ia]$/.test(visual.pending)) return selectObject(buffer, key, visual);
  moveVisualHead(buffer, key, visual, register, normalKey);
  return selectVisualRange(buffer, visual);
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
  // i and a wait for the name of a text object.
  return /[fFtTria]$/.test(pending ?? "");
}
