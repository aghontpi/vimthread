import type { Editor } from "@tiptap/core";
import type { VimBuffer } from "./index.js";

/** Create a snapshot of a Tiptap editor's current document and selection. */
export function richBuffer(editor: Editor): VimBuffer;
