import { Fragment, Slice } from "@tiptap/pm/model";

import { appendLines } from "./lines.js";

// Keep positions in the editor's own coordinate system. Inline atoms (mentions)
// occupy one ProseMirror position regardless of their displayed label.
export function richBuffer(editor) {
  const { doc, selection } = editor.state;
  const lines = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return;
    const text = node.textBetween(0, node.content.size, "", (leaf) =>
      leaf.type.name === "hardBreak" ? "\n" : "\uFFFC",
    );
    appendLines(lines, text, pos + 1);
    return false;
  });
  return {
    lines,
    cursor: selection.head,
    from: selection.from,
    to: selection.to,
    select: (from, to) => editor.commands.setTextSelection({ from, to }),
    move: (pos) => editor.commands.setTextSelection(pos),
    remove: (from, to) => editor.commands.deleteRange({ from, to }),
    open: () => editor.commands.splitBlock(),
    undo: () => editor.commands.undo(),
    read: (from, to) => {
      const resolved = doc.resolve(from);
      const item = resolved.depth > 1 ? resolved.node(resolved.depth - 1) : null;
      const itemInfo =
        item && ["listItem", "taskItem"].includes(item.type.name) ? { type: item.type.name, attrs: item.attrs } : null;
      return {
        text: doc.textBetween(from, to, "\n", (node) =>
          node.type.name === "hardBreak"
            ? "\n"
            : node.type.name === "mention"
              ? "@" + (node.attrs.label || node.attrs.id)
              : "\uFFFC",
        ),
        slice: doc.slice(from, to).toJSON(),
        item: itemInfo,
      };
    },
    pasteText: (pos, entry) => {
      const schema = doc.type.schema;
      const parts = entry.text.split("\n");
      const slice = entry.slice
        ? Slice.fromJSON(schema, entry.slice)
        : parts.length > 1
          ? new Slice(
              Fragment.fromArray(
                parts.map((part) => schema.nodes.paragraph.create(null, part ? schema.text(part) : null)),
              ),
              1,
              1,
            )
          : new Slice(Fragment.from(schema.text(entry.text)), 0, 0);
      const tr = editor.state.tr.replaceRange(pos, pos, slice);
      const end = tr.mapping.map(pos, 1);
      editor.view.dispatch(tr);
      return end;
    },
    pasteLines: (row, entry, before) => {
      const schema = doc.type.schema;
      const paragraph = schema.nodes.paragraph;
      const pos = before ? row.start : row.end;
      const resolved = doc.resolve(pos);
      const inline = (line) =>
        line.slice
          ? Slice.fromJSON(schema, line.slice).content
          : line.text
            ? Fragment.from(schema.text(line.text))
            : Fragment.empty;

      if (resolved.parent.type.name === "codeBlock") {
        const tr = editor.state.tr.insertText(before ? entry.text + "\n" : "\n" + entry.text, pos);
        editor.view.dispatch(tr);
        return before ? pos : pos + 1;
      }

      const item = resolved.depth > 1 ? resolved.node(resolved.depth - 1) : null;
      if (item && ["listItem", "taskItem"].includes(item.type.name)) {
        const depth = resolved.depth - 1;
        const insertAt = before ? resolved.before(depth) : resolved.after(depth);
        const items = entry.lines.map((line) =>
          item.type.create(
            line.item?.type === item.type.name ? line.item.attrs : null,
            paragraph.create(null, inline(line)),
          ),
        );
        editor.view.dispatch(editor.state.tr.insert(insertAt, Fragment.fromArray(items)));
        return insertAt + 2;
      }

      const hardBreak = schema.nodes.hardBreak;
      if (
        hardBreak &&
        (doc.resolve(row.start).nodeBefore?.type === hardBreak || doc.resolve(row.end).nodeAfter?.type === hardBreak)
      ) {
        let content = Fragment.empty;
        if (!before) content = content.append(Fragment.from(hardBreak.create()));
        entry.lines.forEach((line, index) => {
          if (index) content = content.append(Fragment.from(hardBreak.create()));
          content = content.append(inline(line));
        });
        if (before) content = content.append(Fragment.from(hardBreak.create()));
        editor.view.dispatch(editor.state.tr.insert(pos, content));
        return before ? pos : pos + 1;
      }

      const nodes = entry.lines.map((line) => paragraph.create(null, inline(line)));
      if (before) nodes.push(paragraph.create());
      else nodes.unshift(paragraph.create());
      const tr = editor.state.tr.replaceRange(pos, pos, new Slice(Fragment.fromArray(nodes), 1, 1));
      editor.view.dispatch(tr);
      return before ? pos : pos + 2;
    },
  };
}
