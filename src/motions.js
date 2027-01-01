// Pure cursor arithmetic. Nothing here edits the buffer.
export function lastCharacter({ start, text, end }) {
  return Math.max(start, end - (/[\uDC00-\uDFFF]$/.test(text) ? 2 : 1));
}

export function characterRight(row, pos) {
  return Math.min(row.end, pos + (row.text.codePointAt(pos - row.start) > 0xffff ? 2 : 1));
}

export function characterLeft(row, pos) {
  return Math.max(row.start, pos - (/[\uDC00-\uDFFF]/.test(row.text[pos - row.start - 1]) ? 2 : 1));
}

// Convert between the editor's positions and a text view with one newline per row.
export function textPositions(lines, cursor) {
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

export function rowIndex(lines, pos) {
  return lines.findIndex((line) => line.end >= pos);
}

function clampRow(lines, index) {
  return Math.max(0, Math.min(index, lines.length - 1));
}

function repeat(count, pos, step) {
  for (let i = 0; i < count; i++) {
    const next = step(pos);
    if (next === pos) break;
    pos = next;
  }
  return pos;
}

function sameColumn(lines, cursor, index) {
  const row = lines[rowIndex(lines, cursor)];
  const target = lines[clampRow(lines, index)];
  const col = Math.max(0, cursor - row.start);
  const offset = /[\uDC00-\uDFFF]/.test(target.text[col]) ? col - 1 : col;
  return Math.min(target.start + offset, lastCharacter(target));
}

// The last character of the next word end, as the e motion lands on it.
function wordEnd(lines, pos) {
  const end = wordTarget(lines, pos, "e");
  const row = lines.find((line) => line.start <= end && line.end >= end);
  return row ? characterLeft(row, end) : pos;
}

function firstNonBlank({ lines, cursor }) {
  const row = lines[rowIndex(lines, cursor)];
  const indent = row.text.length - row.text.trimStart().length;
  return Math.min(row.start + indent, lastCharacter(row));
}

const cursorMotions = {
  "^": firstNonBlank,
  h: ({ lines, cursor, count }) => repeat(count, cursor, (pos) => characterLeft(lines[rowIndex(lines, pos)], pos)),
  l: ({ lines, cursor, count }) =>
    repeat(count, cursor, (pos) => {
      const row = lines[rowIndex(lines, pos)];
      return Math.min(characterRight(row, pos), lastCharacter(row));
    }),
  0: ({ lines, cursor }) => lines[rowIndex(lines, cursor)].start,
  $: ({ lines, cursor, count }) => lastCharacter(lines[clampRow(lines, rowIndex(lines, cursor) + count - 1)]),
  j: ({ lines, cursor, count }) => {
    const index = rowIndex(lines, cursor);
    return index + 1 < lines.length ? sameColumn(lines, cursor, index + count) : cursor;
  },
  k: ({ lines, cursor, count }) => {
    const index = rowIndex(lines, cursor);
    return index > 0 ? sameColumn(lines, cursor, index - count) : cursor;
  },
  G: ({ lines, count, explicit }) => lines[explicit ? clampRow(lines, count - 1) : lines.length - 1].start,
  w: ({ lines, cursor, count }) => repeat(count, cursor, (pos) => wordTarget(lines, pos, "w")),
  b: ({ lines, cursor, count }) => repeat(count, cursor, (pos) => wordTarget(lines, pos, "b")),
  e: ({ lines, cursor, count }) => repeat(count, cursor, (pos) => wordEnd(lines, pos)),
};

export function isCursorMotion(key) {
  return Object.hasOwn(cursorMotions, key);
}

/** Where a Normal mode motion leaves the cursor. */
export function cursorTarget(key, context) {
  return cursorMotions[key](context);
}

// Vim treats cw on a word like ce, leaving the following space in place.
function currentWordEnd({ lines, cursor }) {
  const row = lines[rowIndex(lines, cursor)];
  const word = row.text.slice(cursor - row.start).match(/^(?:[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]+)/u);
  return word ? cursor + word[0].length : null;
}

function nextEnds(lines, end, count) {
  return repeat(count, end, (pos) => wordTarget(lines, pos - 1, "e"));
}

// Operators use exclusive ends, which differ from where the cursor would land.
const rangeMotions = {
  "^": firstNonBlank,
  h: cursorMotions.h,
  l: ({ lines, cursor, count }) => repeat(count, cursor, (pos) => characterRight(lines[rowIndex(lines, pos)], pos)),
  0: cursorMotions[0],
  $: ({ lines, cursor, count }) => lines[clampRow(lines, rowIndex(lines, cursor) + count - 1)].end,
  b: cursorMotions.b,
  e: ({ lines, cursor, count }) => nextEnds(lines, wordTarget(lines, cursor, "e"), count - 1),
  // Like Vim, dw on the last word of a line leaves the line break intact.
  w: (context) => {
    const { lines, count } = context;
    const last = cursorMotions.w({ ...context, count: count - 1 });
    return Math.min(wordTarget(lines, last, "w"), lines[rowIndex(lines, last)].end);
  },
};

export function isRangeMotion(key) {
  return Object.hasOwn(rangeMotions, key);
}

/** The other end of the range an operator covers. */
export function rangeTarget(key, operator, context) {
  const end = operator === "c" && key === "w" ? currentWordEnd(context) : null;
  return end === null ? rangeMotions[key](context) : nextEnds(context.lines, end, context.count - 1);
}

// Column of the nth match on the row, or null. Repeating t or T skips the
// match already next to the cursor so that the cursor still advances.
function findColumn(text, column, { kind, char }, count, repeated) {
  const forward = kind === "f" || kind === "t";
  const skip = repeated && kind.toLowerCase() === "t" ? 1 : 0;
  let found = column + (forward ? skip : -skip);
  for (let i = 0; i < count; i++) {
    if (!forward && found <= 0) return null;
    found = forward ? text.indexOf(char, found + 1) : text.lastIndexOf(char, found - 1);
    if (found < 0) return null;
  }
  return found;
}

/** The cursor position and operator range for f, F, t and T, or null without a match. */
export function findTarget({ lines, cursor, count }, find, repeated) {
  const row = lines[rowIndex(lines, cursor)];
  const column = findColumn(row.text, cursor - row.start, find, count, repeated);
  if (column === null) return null;
  const start = row.start + column;
  const end = start + find.char.length;
  switch (find.kind) {
    case "f":
      return { position: start, from: cursor, to: end };
    case "t":
      return { position: characterLeft(row, start), from: cursor, to: start };
    case "F":
      return { position: start, from: start, to: cursor };
    default:
      return { position: end, from: end, to: cursor };
  }
}
