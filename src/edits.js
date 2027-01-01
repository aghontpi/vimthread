import { characterRight, rowIndex } from "./motions.js";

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
