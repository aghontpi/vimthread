import { characterRight, lastCharacter, rowIndex } from "./motions.js";

function replaceText(buffer, from, to, text) {
  if (buffer.replace) buffer.replace(from, to, text);
  else {
    if (to > from) buffer.remove(from, to);
    buffer.pasteText(from, { text });
  }
}

/** r: overwrite count characters, or nothing when the row is too short. */
export function replaceCharacters(buffer, char, count) {
  if (Array.from(char).length !== 1) return;
  const { lines, cursor } = buffer;
  const row = lines[rowIndex(lines, cursor)];
  let end = cursor;
  for (let i = 0; i < count; i++) {
    if (end >= row.end) return;
    end = characterRight(row, end);
  }
  replaceText(buffer, cursor, end, char.repeat(count));
  buffer.move(cursor + char.length * (count - 1));
}

// A letter whose other case has a different length, such as İ, is left alone.
function swapCase(char) {
  const lower = char.toLowerCase();
  const swapped = char === lower ? char.toUpperCase() : lower;
  return swapped.length === char.length ? swapped : char;
}

export function toggleCase(text) {
  return Array.from(text, swapCase).join("");
}

// Rewrite part of a row. A rich adapter transforms in place to keep each mark.
export function mapText(buffer, row, from, to, map) {
  const text = row.text.slice(from - row.start, to - row.start);
  const next = map(text);
  if (next === text) return;
  if (buffer.transform) buffer.transform(from, to, map);
  else replaceText(buffer, from, to, next);
}

/** ~: switch the case of count characters and move past them. */
export function toggleCharacters(buffer, count) {
  const { lines, cursor } = buffer;
  const row = lines[rowIndex(lines, cursor)];
  let end = cursor;
  for (let i = 0; i < count && end < row.end; i++) end = characterRight(row, end);
  if (end === cursor) return;
  mapText(buffer, row, cursor, end, toggleCase);
  buffer.move(Math.min(end, lastCharacter(row)));
  // Like Vim, . repeats ~ even over characters that have no case.
  buffer.changed = true;
}

/** J: join the following rows with single spaces. */
export function joinLines(buffer, count) {
  const { lines } = buffer;
  const first = rowIndex(lines, buffer.cursor);
  const last = Math.min(first + Math.max(count - 1, 1), lines.length - 1);
  if (last === first) return;
  const joins = [];
  let joined = lines[first].text;
  let cursor = 0;
  for (let index = first + 1; index <= last; index++) {
    const { start, text } = lines[index];
    const tail = text.trimStart();
    const space = joined && tail && !/\s$/.test(joined) && !tail.startsWith(")") ? " " : "";
    joins.push({ from: lines[index - 1].end, to: start + text.length - tail.length, space });
    cursor = joined.length;
    joined += space + tail;
  }
  // Apply from the bottom so that earlier positions stay valid.
  for (const { from, to, space } of joins.reverse()) {
    buffer.remove(from, to);
    if (space) replaceText(buffer, from, from, space);
  }
  buffer.move(lines[first].start + Math.max(0, Math.min(cursor, joined.length - 1)));
}

// One level of > and <, matching how Markdown nests lists.
const indentUnit = "  ";

// Returns how far the row's first character moved.
function indentRow(buffer, row, levels) {
  if (!row.text) return 0;
  const added = indentUnit.repeat(levels);
  replaceText(buffer, row.start, row.start, added);
  return added.length;
}

function outdentRow(buffer, row, levels) {
  let width = 0;
  for (let i = 0; i < levels; i++) width += row.text.slice(width).match(/^(?: {1,2}|\t)?/)[0].length;
  if (width) buffer.remove(row.start, row.start + width);
  return -width;
}

/** > and <: indent rows, or outdent them when levels is negative. */
export function shiftRows(buffer, first, last, levels) {
  const { lines } = buffer;
  // A rich adapter can nest list items instead of adding spaces.
  if (buffer.shift?.(lines.slice(first, last + 1), levels)) return;
  const shift = levels > 0 ? indentRow : outdentRow;
  let moved = 0;
  // From the bottom, so that earlier positions stay valid.
  for (let index = last; index >= first; index--) moved = shift(buffer, lines[index], Math.abs(levels));
  const { start, text } = lines[first];
  const indent = text.length - text.trimStart().length;
  const column = Math.min(indent + moved, text.length + moved - 1);
  buffer.move(start + Math.max(0, column));
}
