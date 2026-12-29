function lastCharacter({ start, text, end }) {
  return Math.max(start, end - (/[\uDC00-\uDFFF]$/.test(text) ? 2 : 1));
}

// Vim's unnamed register is shared by editor instances, including Raw view.
export const vimRegister = {};

function saveRange(buffer, register, from, to) {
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

function saveLines(buffer, register, first, last) {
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

function removeLines(buffer, first, last) {
  const { lines } = buffer;
  if (buffer.removeStructures?.(lines.slice(first, last + 1))) return;
  const next = lines[last + 1];
  if (next) buffer.remove(lines[first].start, next.start);
  else if (first > 0) buffer.remove(lines[first - 1].end, lines[last].end);
  else if (lines[last].end > lines[first].start) buffer.remove(lines[first].start, lines[last].end);
}

function characterRight(row, pos) {
  return Math.min(row.end, pos + (row.text.codePointAt(pos - row.start) > 0xffff ? 2 : 1));
}

function characterLeft(row, pos) {
  return Math.max(row.start, pos - (/[\uDC00-\uDFFF]/.test(row.text[pos - row.start - 1]) ? 2 : 1));
}

// Convert between the editor's positions and a text view with one newline per row.
function textPositions(lines, cursor) {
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

function motionTarget(lines, index, cursor, key) {
  const row = lines[index];
  if (key === "0") return row.start;
  if (key === "$") return row.end;
  if (key === "h") return characterLeft(row, cursor);
  if (key === "l") return characterRight(row, cursor);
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

function pasteRegister(buffer, register, index, before) {
  if (!register.text && !register.linewise) return;
  const row = buffer.lines[index];
  if (register.linewise) {
    const pos = buffer.pasteLines(row, register, before);
    const first = register.lines[0].text;
    buffer.move(pos + (first.match(/^\s*/)?.[0].length ?? 0));
  } else {
    const pos = before ? buffer.cursor : characterRight(row, buffer.cursor);
    const end = buffer.pasteText(pos, register);
    const width = /[\uDC00-\uDFFF]$/.test(register.text) ? 2 : 1;
    buffer.move(Math.max(pos, end - width));
  }
}

export function normalKey(buffer, key, pending, register = vimRegister) {
  const { lines, cursor, move } = buffer;
  const index = lines.findIndex((line) => line.end >= cursor);
  if (index < 0) return "normal";
  const row = lines[index];
  const next = lines[index + 1];
  const prev = lines[index - 1];
  const operator = pending?.[0];
  if (operator === "d" || operator === "y") {
    if (key === "g" && pending.length === 1) return pending + "g";
    const linewise =
      key === operator || key === "j" || key === "k" || key === "G" || (pending.endsWith("g") && key === "g");
    if (linewise) {
      const target =
        key === "j"
          ? Math.min(index + 1, lines.length - 1)
          : key === "k"
            ? Math.max(index - 1, 0)
            : key === "G"
              ? lines.length - 1
              : pending.endsWith("g")
                ? 0
                : index;
      const first = Math.min(index, target);
      const last = Math.max(index, target);
      saveLines(buffer, register, first, last);
      if (operator === "d") removeLines(buffer, first, last);
      else if (first < index) {
        const col = cursor - row.start;
        move(Math.min(lines[first].start + col, lastCharacter(lines[first])));
      }
    } else if (pending.length === 1 && ["h", "l", "0", "$", "w", "b", "e"].includes(key)) {
      let target = motionTarget(lines, index, cursor, key);
      // Like Vim, dw at the end of a line leaves the line break intact.
      if (key === "w" && target > row.end) target = row.end;
      const from = Math.min(cursor, target);
      const to = Math.max(cursor, target);
      if (saveRange(buffer, register, from, to)) {
        if (operator === "d") buffer.remove(from, to);
        else move(from);
      }
    }
    return "normal";
  }
  if (pending === "g" && key === "g") move(lines[0].start);
  else if (!pending) {
    switch (key) {
      case "g":
      case "d":
      case "y":
        return key;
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
      case "h":
        move(characterLeft(row, cursor));
        break;
      case "l":
        move(Math.min(characterRight(row, cursor), lastCharacter(row)));
        break;
      case "0":
        move(row.start);
        break;
      case "$":
        move(lastCharacter(row));
        break;
      case "G":
        move(lines.at(-1).start);
        break;
      case "j":
      case "k": {
        const target = key === "j" ? next : prev;
        if (target) {
          const col = Math.max(0, cursor - row.start);
          const offset = /[\uDC00-\uDFFF]/.test(target.text[col]) ? col - 1 : col;
          move(Math.min(target.start + offset, lastCharacter(target)));
        }
        break;
      }
      case "w":
      case "b":
        move(motionTarget(lines, index, cursor, key));
        break;
      case "e": {
        const end = motionTarget(lines, index, cursor, key);
        const target = lines.find((line) => line.start <= end && line.end >= end);
        if (target) move(characterLeft(target, end));
        break;
      }
      case "x": {
        const right = characterRight(row, cursor);
        if (saveRange(buffer, register, cursor, right)) buffer.remove(cursor, right);
        break;
      }
      case "p":
      case "P":
        pasteRegister(buffer, register, index, key === "P");
        break;
      case "u":
        buffer.undo();
        break;
    }
  }
  return "normal";
}

const deleteKeys = ["d", "x", "Delete", "Backspace"];
const motions = ["h", "j", "k", "l", "0", "$", "w", "b", "e", "g", "G"];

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
    const next = lines[endRow + 1];
    const from = lines[startRow].start;
    return { from, to: next?.start ?? row.end, deleteFrom: next ? from : (lines[startRow - 1]?.end ?? from) };
  }
  const width = row.text.codePointAt(last - row.start) > 0xffff ? 2 : 1;
  return { from: first, to: Math.min(last + width, row.end), deleteFrom: first };
}

export function visualKey(buffer, key, previous, register = vimRegister) {
  const linewise = key === "V";
  const visual = previous || { anchor: buffer.cursor, head: buffer.cursor, linewise };
  const range = visualRange(buffer.lines, visual);
  if (!range) return null;
  // A mouse or native selection supersedes a previous keyboard selection.
  const changed = previous && (range.from !== buffer.from || range.to !== buffer.to);
  if (key === "y") {
    const from = changed || !previous ? buffer.from : range.from;
    const to = changed || !previous ? buffer.to : range.to;
    if (visual.linewise && !changed) {
      const first = buffer.lines.findIndex((row) => row.end >= Math.min(visual.anchor, visual.head));
      const last = buffer.lines.findIndex((row) => row.end >= Math.max(visual.anchor, visual.head));
      saveLines(buffer, register, first, last);
    } else {
      const row = buffer.lines.find((line) => line.start === from && line.end === to);
      // A full structured line retains its enclosing node and children.
      const selected = row && buffer.read(from, to);
      if (selected && (selected.structure || selected.item?.type === "taskItem")) {
        const index = buffer.lines.indexOf(row);
        saveLines(buffer, register, index, index);
      } else saveRange(buffer, register, from, to);
    }
    buffer.move(from);
    return null;
  }
  if (deleteKeys.includes(key)) {
    const from = changed || !previous ? buffer.from : range.deleteFrom;
    const to = changed || !previous ? buffer.to : range.to;
    if (visual.linewise && !changed && previous) {
      const first = buffer.lines.findIndex((row) => row.end >= Math.min(visual.anchor, visual.head));
      const last = buffer.lines.findIndex((row) => row.end >= Math.max(visual.anchor, visual.head));
      saveLines(buffer, register, first, last);
      removeLines(buffer, first, last);
    } else if (saveRange(buffer, register, from, to)) buffer.remove(from, to);
    return null;
  }
  if (key === "Escape" || (previous && (key === "v" || linewise) && linewise === visual.linewise)) {
    buffer.move(visual.head);
    return null;
  }
  if (changed) return null;
  if (key === "v" || linewise) visual.linewise = linewise;
  if (motions.includes(key)) {
    const motion = {
      ...buffer,
      cursor: visual.head,
      move: (pos) => {
        visual.head = pos;
      },
    };
    visual.pending = normalKey(motion, key, visual.pending) === "g" ? "g" : null;
  }
  const selection = visualRange(buffer.lines, visual);
  if (!selection) return null;
  buffer.select(selection.from, selection.to);
  return visual;
}

export function isSelectionCommand(buffer, key) {
  return key === "v" || key === "V" || (buffer.from !== buffer.to && [...deleteKeys, "y"].includes(key));
}
