import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it, vi } from "vitest";

import { normalKey, visualKey } from "../src/index.js";
import { rawBuffer } from "../src/textarea.js";
import { richBuffer } from "../src/tiptap.js";

function makeMotionEditor(kind, lines) {
  const editor =
    kind === "rich"
      ? new Editor({
          extensions: [StarterKit],
          content: lines.map((line) => "<p>" + line + "</p>").join(""),
          parseOptions: { preserveWhitespace: "full" },
        })
      : null;
  const input = kind === "raw" ? document.createElement("textarea") : null;
  if (input) {
    input.value = lines.join("\n");
    input.setSelectionRange(0, 0);
  }
  const buffer = () => (input ? rawBuffer(input, vi.fn()) : richBuffer(editor));
  const move = (row, column = 0) => buffer().move(buffer().lines[row].start + column);
  const position = () => {
    const { lines, cursor } = buffer();
    const row = lines.findIndex((line) => line.end >= cursor);
    return [row, cursor - lines[row].start];
  };
  const register = {};
  let pending = null;
  let visual = null;
  const key = (keys) => {
    for (const key of keys) {
      if (visual || key === "v") visual = visualKey(buffer(), key, visual, register);
      else {
        const result = normalKey(buffer(), key, pending, register);
        pending = result === "normal" ? null : result;
      }
    }
  };
  return {
    move,
    position,
    key,
    lines: () => buffer().lines.map((line) => line.text),
    register,
    destroy: () => editor?.destroy(),
  };
}

describe.each(["raw", "rich"])("Vim e motion in %s mode", (kind) => {
  it("moves to the end of the current word, then to the next word", () => {
    const app = makeMotionEditor(kind, ["one two three"]);
    try {
      app.key("e");
      expect(app.position()).toEqual([0, 2]);
      app.key("e");
      expect(app.position()).toEqual([0, 6]);
      app.move(0, 9);
      app.key("e");
      expect(app.position()).toEqual([0, 12]);
    } finally {
      app.destroy();
    }
  });

  it("treats punctuation as a word and skips whitespace and empty lines", () => {
    const app = makeMotionEditor(kind, ["foo.bar_baz  ", "", "  café!"]);
    try {
      for (const expected of [
        [0, 2],
        [0, 3],
        [0, 10],
        [2, 5],
        [2, 6],
        [2, 6],
      ]) {
        app.key("e");
        expect(app.position()).toEqual(expected);
      }
    } finally {
      app.destroy();
    }
  });

  it("keeps the caret on a complete Unicode character", () => {
    const app = makeMotionEditor(kind, ["a🙂b"]);
    try {
      for (const expected of [
        [0, 1],
        [0, 3],
        [0, 3],
      ]) {
        app.key("e");
        expect(app.position()).toEqual(expected);
      }
    } finally {
      app.destroy();
    }
  });

  it("includes the final character for de and ye", () => {
    const app = makeMotionEditor(kind, ["one two"]);
    try {
      app.key("ye");
      expect(app.register.text).toBe("one");
      expect(app.lines()).toEqual(["one two"]);
      app.key("de");
      expect(app.lines()).toEqual([" two"]);
      expect(app.register.text).toBe("one");
      app.key("P");
      expect(app.lines()).toEqual(["one two"]);
    } finally {
      app.destroy();
    }
  });

  it("extends a visual selection through the end of the word", () => {
    const app = makeMotionEditor(kind, ["one two"]);
    try {
      app.key("vey");
      expect(app.register.text).toBe("one");
      app.move(0, 6);
      app.key("p");
      expect(app.lines()).toEqual(["one twoone"]);
    } finally {
      app.destroy();
    }
  });
});
