import type { Editor } from "@tiptap/core";
import type { VimBuffer } from "./index.js";

/** Create a snapshot of a Tiptap editor's current document and selection. */
export function richBuffer(editor: Editor): VimBuffer;

import type { Fragment } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";

export function copyTaskSelection(
  view: EditorView,
  event: ClipboardEvent,
  serializer?: { serialize(content: Fragment): string },
): boolean;
export function pasteTaskClipboard(
  view: EditorView,
  event: ClipboardEvent,
  parser?: { parse(text: string): string },
): boolean;
