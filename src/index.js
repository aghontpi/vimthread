import { joinLines, replaceCharacters, toggleCharacters } from "./edits.js";
import {
  characterRight,
  cursorTarget,
  findTarget,
  isCursorMotion,
  isRangeMotion,
  rangeTarget,
  rowIndex,
} from "./motions.js";
import { textObject } from "./objects.js";
import { applyLineOperator, applyToObject, applyToRange, pasteRegister } from "./operators.js";
import { endInsert, insertAgain, recordChange, trackChanges, withCount } from "./repeat.js";
import { awaitsCharacter, handleVisualKey, repeatSelection, selectionEdits } from "./visual.js";

export { endInsert };

// Vim's unnamed register is shared by editor instances, including Raw view.
export const vimRegister = {};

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

function applyRangeOperator(buffer, register, command) {
  const { key, operator } = command;
  const { cursor } = buffer;
  const end = rangeTarget(key, operator, { ...command, lines: buffer.lines, cursor });
  applyToRange(buffer, register, operator, Math.min(cursor, end), Math.max(cursor, end));
}

function startsPrefix(key) {
  return key.length === 1 && "gfFtTr".includes(key);
}

// i and a after an operator wait for the object they name.
function isObjectPrefix(key) {
  return key === "i" || key === "a";
}

function applyObject(buffer, register, { key, operator, prefix, count }) {
  const area = textObject(buffer, key, prefix === "a", count);
  if (!area) return "normal";
  applyToObject(buffer, register, operator, area);
  return operator === "c" ? "insert" : "normal";
}

function applyOperator(buffer, register, command) {
  const { key, operator, prefix, pending } = command;
  if (!prefix && ((startsPrefix(key) && key !== "r") || isObjectPrefix(key))) return pending + key;
  if (isObjectPrefix(prefix)) return applyObject(buffer, register, command);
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
// The prefixes i and a only name a text object, so they follow an operator.
// The second count only follows an operator, so digits split one way only.
const pendingShape = /^(\d*)(?:([dyc])(\d*)([ia]?))?([gfFtTr]?)$/;
const maxCount = 9999;

function parseCommand(key, pending) {
  const parts = (pending ?? "").match(pendingShape);
  if (!parts) return null;
  const [, before, operator = "", after = "", object = "", motion] = parts;
  const prefix = object || motion;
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
  else applyToRange(buffer, register, operator, target.from, target.to);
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
    if (!register.change?.selection) return repeatChange(buffer, register, command);
    return repeatSelection(buffer, register, command.explicit ? command.count : null);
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

export function visualKey(buffer, key, previous, register = vimRegister) {
  return handleVisualKey(buffer, key, previous, register, normalKey);
}

export function isSelectionCommand(buffer, key, pending) {
  if (awaitsCharacter(pending)) return false;
  return key === "v" || key === "V" || (buffer.from !== buffer.to && selectionEdits.includes(key));
}
