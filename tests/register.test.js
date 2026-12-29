import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it, vi } from "vitest";

import { normalKey, visualKey } from "../src/index.js";
import { rawBuffer } from "../src/textarea.js";
import { richBuffer } from "../src/tiptap.js";

// Exercise the same commands against both editor coordinate systems.
function makeEditor(kind, content, register = {}) {
  const editor =
    kind === "rich"
      ? new Editor({ extensions: [StarterKit], content, parseOptions: { preserveWhitespace: "full" } })
      : null;
  const input = kind === "raw" ? document.createElement("textarea") : null;
  if (input) {
    input.value = content.replace(/<\/p><p>/g, "\n").replace(/<\/?p>/g, "");
    input.setSelectionRange(0, 0);
  }
  const update = vi.fn();
  const buffer = () => (input ? rawBuffer(input, update) : richBuffer(editor));
  const move = (row, column = 0) => {
    const line = buffer().lines[row];
    buffer().move(line.start + column);
  };
  let pending = null;
  let visual = null;
  const key = (keys) => {
    for (const key of keys) {
      if (visual || key === "v" || key === "V") {
        visual = visualKey(buffer(), key, visual, register);
      } else {
        const result = normalKey(buffer(), key, pending, register);
        pending = result === "normal" ? null : result;
      }
    }
  };
  return {
    editor,
    input,
    register,
    move,
    key,
    buffer,
    lines: () => buffer().lines.map((line) => line.text),
    destroy: () => editor?.destroy(),
  };
}

describe.each(["raw", "rich"])("Vim registers in %s mode", (kind) => {
  it.each([
    ["j", 1, "middle\nlast", ["a"], 1],
    ["k", 1, "a\nmiddle", ["last"], 0],
    ["G", 1, "middle\nlast", ["a"], 1],
    ["gg", 1, "a\nmiddle", ["last"], 0],
    ["k", 0, "a", ["middle", "last"], 0],
    ["j", 2, "last", ["a", "middle"], 2],
  ])("applies both line operators to %s starting on row %i", (motion, row, text, remaining, yankRow) => {
    const content = "<p>a</p><p>middle</p><p>last</p>";
    const yank = makeEditor(kind, content);
    const del = makeEditor(kind, content);
    try {
      const column = row === 0 ? 0 : 2;
      yank.move(row, column);
      yank.key("y" + motion);
      expect(yank.register).toMatchObject({ linewise: true, text });
      expect(yank.lines()).toEqual(["a", "middle", "last"]);
      expect(yank.buffer().cursor).toBe(yank.buffer().lines[yankRow].start + (yankRow === 0 ? 0 : column));

      del.move(row, column);
      del.key("d" + motion);
      expect(del.register).toMatchObject({ linewise: true, text });
      expect(del.lines()).toEqual(remaining);
    } finally {
      yank.destroy();
      del.destroy();
    }
  });

  it("cancels an invalid operator without changing the register or consuming the next command", () => {
    const app = makeEditor(kind, "<p>one</p><p>two</p>", { text: "saved" });
    try {
      app.key("dgx");
      expect(app.lines()).toEqual(["one", "two"]);
      expect(app.register).toEqual({ text: "saved" });
      app.key("yy");
      expect(app.register).toMatchObject({ text: "one", linewise: true });
    } finally {
      app.destroy();
    }
  });

  it("yanks a line without changing it and pastes below or above", () => {
    const app = makeEditor(kind, "<p>one</p><p>two</p><p>three</p>");
    try {
      app.move(1);
      app.key("yy");
      expect(app.lines()).toEqual(["one", "two", "three"]);
      app.key("p");
      expect(app.lines()).toEqual(["one", "two", "two", "three"]);
      app.key("P");
      expect(app.lines()).toEqual(["one", "two", "two", "two", "three"]);
    } finally {
      app.destroy();
    }
  });

  it("deletes a word into the register and pastes it at the cursor", () => {
    const app = makeEditor(kind, "<p>one two three</p>");
    try {
      app.move(0, 4);
      app.key("dw");
      expect(app.lines()).toEqual(["one three"]);
      app.key("P");
      expect(app.lines()).toEqual(["one two three"]);
    } finally {
      app.destroy();
    }
  });

  it("yanks a word without deleting and pastes it elsewhere", () => {
    const app = makeEditor(kind, "<p>one two</p>");
    try {
      app.key("yw");
      expect(app.lines()).toEqual(["one two"]);
      app.key("$p");
      expect(app.lines()).toEqual(["one twoone "]);
    } finally {
      app.destroy();
    }
  });

  it("yanks a visual selection and pastes it without deleting the original", () => {
    const app = makeEditor(kind, "<p>abcd</p>");
    try {
      app.key("vly");
      expect(app.lines()).toEqual(["abcd"]);
      app.key("$p");
      expect(app.lines()).toEqual(["abcdab"]);
    } finally {
      app.destroy();
    }
  });

  it("pastes the deleted middle line below the new current line with ddp", () => {
    const app = makeEditor(kind, "<p>one</p><p>two</p><p>three</p>");
    try {
      app.move(1);
      app.key("dd");
      expect(app.lines()).toEqual(["one", "three"]);
      app.key("p");
      expect(app.lines()).toEqual(["one", "three", "two"]);
    } finally {
      app.destroy();
    }
  });

  it("keeps the cursor on yy and places a linewise paste at the first nonblank", () => {
    const app = makeEditor(kind, "<p>one</p><p>  two</p>");
    try {
      app.move(1, 3);
      const original = app.buffer().cursor;
      app.key("yy");
      expect(app.buffer().cursor).toBe(original);
      app.key("p");
      const current = app.buffer();
      expect(current.cursor).toBe(current.lines[2].start + 2);
    } finally {
      app.destroy();
    }
  });

  it("pastes a yanked last line below the cursor with yyp", () => {
    const app = makeEditor(kind, "<p>one</p><p>two</p>");
    try {
      app.move(1);
      app.key("yyp");
      expect(app.lines()).toEqual(["one", "two", "two"]);
    } finally {
      app.destroy();
    }
  });

  it("pastes a deleted character with P and preserves Unicode", () => {
    const app = makeEditor(kind, "<p>a🙂b</p>");
    try {
      app.move(0, 1);
      app.key("x");
      expect(app.lines()).toEqual(["ab"]);
      app.key("P");
      expect(app.lines()).toEqual(["a🙂b"]);
    } finally {
      app.destroy();
    }
  });

  it("yanks and deletes visual lines, including the last line", () => {
    const app = makeEditor(kind, "<p>one</p><p>two</p><p>three</p>");
    try {
      app.move(1);
      app.key("Vjy");
      expect(app.lines()).toEqual(["one", "two", "three"]);
      app.key("p");
      expect(app.lines()).toEqual(["one", "two", "two", "three", "three"]);
      app.move(4);
      app.key("Vd");
      expect(app.lines()).toEqual(["one", "two", "two", "three"]);
      app.key("p");
      expect(app.lines()).toEqual(["one", "two", "two", "three", "three"]);
    } finally {
      app.destroy();
    }
  });

  it("retains deleted last lines as linewise text", () => {
    const app = makeEditor(kind, "<p>one</p><p>two</p>");
    try {
      app.move(1);
      app.key("dd");
      expect(app.lines()).toEqual(["one"]);
      app.key("p");
      expect(app.lines()).toEqual(["one", "two"]);
    } finally {
      app.destroy();
    }
  });
});

it("preserves rich-text marks when yanking and pasting", () => {
  const app = makeEditor("rich", "<p><strong>bold</strong> plain</p>");
  try {
    app.key("vllly$p");
    expect(app.editor.getHTML()).toBe("<p><strong>bold</strong> plain<strong>bold</strong></p>");
  } finally {
    app.destroy();
  }
});

it("replaces a rich register with raw text before pasting into rich text", () => {
  const rich = makeEditor("rich", "<p><strong>bold</strong> plain</p>");
  const raw = makeEditor("raw", "<p>raw text</p>", rich.register);
  try {
    rich.key("yl");
    raw.key("yl");
    rich.move(0, 5);
    rich.key("P");
    expect(rich.editor.getHTML()).toBe("<p><strong>bold</strong> rplain</p>");
  } finally {
    rich.destroy();
    raw.destroy();
  }
});

it("pastes multiline raw text into rich text as separate paragraphs", () => {
  const raw = makeEditor("raw", "<p>one</p><p>two</p>");
  const rich = makeEditor("rich", "<p>AB</p>", raw.register);
  try {
    raw.key("vjy");
    rich.key("P");
    expect(rich.lines()).toEqual(["one", "tAB"]);
  } finally {
    raw.destroy();
    rich.destroy();
  }
});
