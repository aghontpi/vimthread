// Edits that move text between the buffer and the register.
import { characterRight, lastCharacter, rowIndex } from "./motions.js";

export function saveRange(buffer, register, from, to) {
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

export function saveLines(buffer, register, first, last) {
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

export function removeLines(buffer, first, last) {
  const { lines } = buffer;
  if (buffer.removeStructures?.(lines.slice(first, last + 1))) return;
  const next = lines[last + 1];
  if (next) buffer.remove(lines[first].start, next.start);
  else if (first > 0) buffer.remove(lines[first - 1].end, lines[last].end);
  else if (lines[last].end > lines[first].start) buffer.remove(lines[first].start, lines[last].end);
}

// Linewise pastes repeat the rows.
export function pasteLinewise(buffer, row, register, before, count) {
  const lines = Array.from({ length: count }, () => register.lines).flat();
  const pos = buffer.pasteLines(row, { ...register, lines }, before);
  const cursor = pos + (lines[0].text.match(/^\s*/)?.[0].length ?? 0);
  buffer.move(cursor);
  return cursor;
}

// Character pastes insert the text again and leave the cursor on its end.
export function pasteCharacters(buffer, register, pos, count) {
  const end = buffer.pasteText(pos, register);
  for (let i = 1; i < count; i++) buffer.pasteText(pos, register);
  const width = /[\uDC00-\uDFFF]$/.test(register.text) ? 2 : 1;
  buffer.move(Math.max(pos, pos + (end - pos) * count - width));
}

export function pasteRegister(buffer, register, before, count) {
  if (!register.text && !register.linewise) return;
  const row = buffer.lines[rowIndex(buffer.lines, buffer.cursor)];
  if (register.linewise) pasteLinewise(buffer, row, register, before, count);
  else pasteCharacters(buffer, register, before ? buffer.cursor : characterRight(row, buffer.cursor), count);
}

export function applyLineOperator(buffer, register, operator, target) {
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

/** Delete, change or yank a character range. Returns false for an empty one. */
export function applyToRange(buffer, register, operator, from, to) {
  if (!saveRange(buffer, register, from, to)) return false;
  if (operator === "y") buffer.move(from);
  else buffer.remove(from, to);
  return true;
}

/** Apply an operator to the area of a text object. */
export function applyToObject(buffer, register, operator, area) {
  if (area.linewise) {
    const { start } = buffer.lines[area.startRow];
    applyLineOperator({ ...buffer, cursor: start }, register, operator, area.endRow);
    if (operator === "y") buffer.move(start);
    return;
  }
  applyToRange(buffer, register, operator, area.from, area.to);
  // c types inside an empty object, such as ci( on ().
  if (operator === "c") buffer.move(area.from);
}
