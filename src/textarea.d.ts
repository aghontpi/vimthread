import type { VimBuffer } from "./index.js";

/** Create a snapshot of a textarea, calling update after fallback edits. */
export function rawBuffer(input: HTMLTextAreaElement, update: (value: string) => void): VimBuffer;
