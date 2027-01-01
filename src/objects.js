// Text objects: the area that iw, aw and the others cover. Nothing here edits.
import { characterLeft, rowIndex } from "./motions.js";

const runs = /\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]+/gu;

function isSpace(run) {
  return /^\s/.test(run?.[0] ?? "");
}

// aw takes count words with the space after them, or else the space before.
function aroundWords(words, first, count) {
  let next = first;
  let spaced = false;
  for (let i = 0; i < count && next < words.length; i++) {
    const leading = isSpace(words[next]);
    if (leading) next++;
    next++;
    spaced = leading || isSpace(words[next]);
    if (!leading && spaced) next++;
  }
  // Space at the start of a line is indentation, which aw leaves alone.
  const takeBefore = !spaced && first > 1 && isSpace(words[first - 1]);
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
  const [first, last] = around ? aroundWords(words, at, count) : [at, at + count - 1];
  const end = words[Math.min(last, words.length - 1)];
  const from = row.start + words[first].index;
  const to = row.start + end.index + end[0].length;
  return { linewise: false, from, to, last: characterLeft(row, to) };
}

const objects = { w: word };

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
