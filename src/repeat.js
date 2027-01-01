// The last change is kept on the register so that . can run it again.

const mutations = ["remove", "removeStructures", "open", "replace", "transform", "shift", "pasteText", "pasteLines"];

/** A copy of the buffer that notes whether a command edited anything. */
export function trackChanges(buffer) {
  const tracked = { ...buffer, changed: false };
  for (const name of mutations) {
    if (!buffer[name]) continue;
    tracked[name] = (...args) => {
      const result = buffer[name](...args);
      // removeStructures returns false when it leaves the rows alone.
      if (result !== false) tracked.changed = true;
      return result;
    };
  }
  return tracked;
}

/** Remember a finished command if it edited the text or entered Insert mode. */
export function recordChange(register, buffer, command, result) {
  const insert = result === "insert";
  if (!insert && (result !== "normal" || !buffer.changed)) return;
  const { pending, key, selection, char } = command;
  register.change = { pending, key, selection, char, text: "" };
  register.insertedAt = insert ? buffer.position?.() : undefined;
}

/** Call on leaving Insert mode so that . can type the same text again. */
export function endInsert(buffer, register) {
  const { change, insertedAt } = register;
  register.insertedAt = undefined;
  if (change && insertedAt !== undefined && buffer.cursor > insertedAt) {
    change.text = buffer.read(insertedAt, buffer.cursor).text;
  }
}

// A count given to . replaces the original one.
export function withCount(change, count) {
  return count === null ? change.pending : count + change.pending.replace(/\d/g, "");
}

export function insertAgain(buffer, text) {
  const at = buffer.position?.();
  if (at === undefined) return "insert";
  if (text) {
    const end = buffer.pasteText(at, { text });
    const width = /[\uDC00-\uDFFF]$/.test(text) ? 2 : 1;
    buffer.move(Math.max(at, end - width));
  }
  return "normal";
}
