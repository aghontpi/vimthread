// Visual mode: a selection that motions extend and operators act on.
import { characterRight, isCursorMotion } from "./motions.js";
import { removeLines, saveLines, saveRange } from "./operators.js";

export const selectionEdits = ["d", "x", "Delete", "Backspace", "y"];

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
    editSelection(buffer, register, key, range, changed || !previous);
    return null;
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
