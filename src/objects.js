// Text objects: the area that iw, a", i( and the others cover. Nothing here edits.
import { characterLeft, rowIndex, textPositions } from "./motions.js";

const runs = /\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]+/gu;

function isSpace(run) {
  return /^\s/.test(run?.[0] ?? "");
}

// An "a" object takes count items with the gap after them, or else the gap
// before. A gap at earliest - 1 or before is left where it is.
function aroundRuns(items, first, count, isGap, earliest) {
  let next = first;
  let gapped = false;
  for (let i = 0; i < count && next < items.length; i++) {
    const leading = isGap(items[next]);
    if (leading) next++;
    next++;
    gapped = leading || isGap(items[next]);
    if (!leading && gapped) next++;
  }
  const takeBefore = !gapped && first >= earliest && isGap(items[first - 1]);
  return [takeBefore ? first - 1 : first, next - 1];
}

// Words stay on one line. iw counts the spaces between words as well.
function word({ lines, cursor }, around, count) {
  const row = lines[rowIndex(lines, cursor)];
  const words = [...row.text.matchAll(runs)];
  if (!words.length) return null;
  const column = cursor - row.start;
  const under = words.findIndex((run) => run.index + run[0].length > column);
  const at = under < 0 ? words.length - 1 : under;
  // Space at the start of a line is indentation, which aw leaves alone.
  const [first, last] = around ? aroundRuns(words, at, count, isSpace, 2) : [at, at + count - 1];
  const end = words[Math.min(last, words.length - 1)];
  const from = row.start + words[first].index;
  const to = row.start + end.index + end[0].length;
  return { linewise: false, from, to, last: characterLeft(row, to) };
}

// Positions of the quotes on a line, ignoring those escaped with a backslash.
function quotePositions(text, quote) {
  const found = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\") i++;
    else if (text[i] === quote) found.push(i);
  }
  return found;
}

// Which quote opens the string. On a quote, pairs count from the start of the
// line. Elsewhere it is the quote before the cursor, or else the next one.
function openingQuote(quotes, column) {
  const on = quotes.indexOf(column);
  if (on >= 0) return on - (on % 2);
  return Math.max(
    0,
    quotes.findLastIndex((at) => at < column),
  );
}

// a" takes the space after the string, or else the space before it.
function withSpace(text, from, to) {
  let end = to;
  while (/[ \t]/.test(text[end] ?? "")) end++;
  if (end > to) return [from, end];
  let start = from;
  while (/[ \t]/.test(text[start - 1] ?? "")) start--;
  return [start, to];
}

// Quoted strings stay on one line.
function quoted({ lines, cursor }, around, count, quote) {
  const row = lines[rowIndex(lines, cursor)];
  const quotes = quotePositions(row.text, quote);
  const open = openingQuote(quotes, cursor - row.start);
  if (open + 1 >= quotes.length) return null;
  let from = quotes[open];
  let to = quotes[open + 1] + 1;
  if (around) [from, to] = withSpace(row.text, from, to);
  // As in Vim, a count of 2 keeps the quotes in the inner object.
  else if (count < 2) [from, to] = [from + 1, to - 1];
  const start = row.start + from;
  const end = row.start + to;
  return { linewise: false, from: start, to: end, last: Math.max(start, characterLeft(row, end)) };
}

// The index of the count-th bracket left open at the offset.
function openingBracket(text, offset, [open, close], count) {
  let depth = 0;
  let found = 0;
  for (let i = offset; i >= 0; i--) {
    if (text[i] === close && i !== offset) depth++;
    else if (text[i] !== open) continue;
    else if (depth) depth--;
    else if (++found === count) return i;
  }
  return -1;
}

function closingBracket(text, from, [open, close]) {
  let depth = 0;
  for (let i = from + 1; i < text.length; i++) {
    if (text[i] === open) depth++;
    else if (text[i] !== close) continue;
    else if (!depth) return i;
    else depth--;
  }
  return -1;
}

function textRange({ text, position }, from, to) {
  const width = /[\uDC00-\uDFFF]/.test(text[to - 1]) ? 2 : 1;
  return { linewise: false, from: position(from), to: position(to), last: position(Math.max(from, to - width)) };
}

// Inside brackets that sit on their own lines, the object is the lines between.
function innerBlock(view, lines, open, close) {
  const { text, position } = view;
  const opensLine = text[open + 1] === "\n";
  const lineStart = text.lastIndexOf("\n", close - 1) + 1;
  const closesLine = lineStart > open && !text.slice(lineStart, close).trim();
  const from = open + (opensLine ? 2 : 1);
  const to = closesLine ? lineStart - 1 : close;
  if (opensLine && closesLine && from <= to) {
    return { linewise: true, startRow: rowIndex(lines, position(from)), endRow: rowIndex(lines, position(to)) };
  }
  return textRange(view, from, Math.max(from, to));
}

function block({ lines, cursor }, around, count, pair) {
  const view = textPositions(lines, cursor);
  const open = openingBracket(view.text, view.offset, pair, count);
  const close = open < 0 ? -1 : closingBracket(view.text, open, pair);
  if (close < 0) return null;
  return around ? textRange(view, open, close + 1) : innerBlock(view, lines, open, close);
}

// Rows grouped into runs that are all blank or all text.
function paragraphRuns(lines) {
  const groups = [];
  for (const [index, row] of lines.entries()) {
    const blank = !row.text.trim();
    const group = groups.at(-1);
    if (group?.blank === blank) group.endRow = index;
    else groups.push({ blank, startRow: index, endRow: index });
  }
  return groups;
}

function paragraph({ lines, cursor }, around, count) {
  const groups = paragraphRuns(lines);
  const row = rowIndex(lines, cursor);
  const at = groups.findIndex((group) => group.endRow >= row);
  const isBlank = (group) => group?.blank ?? false;
  const [first, last] = around ? aroundRuns(groups, at, count, isBlank, 1) : [at, at + count - 1];
  const end = groups[Math.min(last, groups.length - 1)];
  return { linewise: true, startRow: groups[first].startRow, endRow: end.endRow };
}

const round = (context, around, count) => block(context, around, count, ["(", ")"]);
const curly = (context, around, count) => block(context, around, count, ["{", "}"]);

const objects = {
  w: word,
  p: paragraph,
  '"': quoted,
  "'": quoted,
  "(": round,
  ")": round,
  b: round,
  "{": curly,
  "}": curly,
  B: curly,
};

export function isTextObject(key) {
  return Object.hasOwn(objects, key);
}

/**
 * The area of a text object around the cursor, or null without one. A linewise
 * object names its rows. Others give positions, with last on the final character.
 */
export function textObject({ lines, cursor }, key, around, count) {
  return isTextObject(key) ? objects[key]({ lines, cursor }, around, count, key) : null;
}
