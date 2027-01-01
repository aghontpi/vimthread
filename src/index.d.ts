/** A row in the editor's native position coordinates. End is exclusive. */
export interface VimLine {
  start: number;
  end: number;
  text: string;
}

export interface RegisterText {
  raw?: boolean;
  structure?: {
    kind: "item" | "block";
    node: Record<string, unknown>;
    container: { type: string; attrs: Record<string, unknown> } | null;
    end: number;
    offset: number;
    markdown?: string;
  } | null;
  text: string;
  /** Serialized ProseMirror slice, when the source was a rich editor. */
  slice?: unknown;
  /** List item information retained by the rich-text adapter. */
  item?: {
    type: string;
    attrs: Record<string, unknown>;
    raw?: boolean;
    markdown?: string;
    title?: string;
    node?: unknown;
  } | null;
}

export interface VimRegister extends Partial<RegisterText> {
  text?: string;
  linewise?: boolean;
  lines?: RegisterText[];
  /** The last change, repeated by . */
  change?: {
    pending: string;
    key: string;
    text: string;
    /** The replacement typed after r in Visual mode. */
    char?: string;
    /** The size of the Visual mode area the change covered. */
    selection?: { linewise: boolean; rows: number; width?: number };
  };
  insertedAt?: number;
  /** The last f, F, t or T search, repeated by ; and ,. */
  find?: { kind: "f" | "F" | "t" | "T"; char: string };
}

/** An adapter snapshots positions and supplies editing operations. Recreate it after each key. */
export interface VimBuffer {
  lines: VimLine[];
  cursor: number;
  from: number;
  to: number;
  move(position: number): void;
  select(from: number, to: number): void;
  removeStructures?(rows: VimLine[]): boolean;
  remove(from: number, to: number): void;
  /** Replaces text in place. Without it, r and J remove and then paste. */
  replace?(from: number, to: number, text: string): void;
  /** Rewrites text within one row, keeping its formatting. ~ uses replace without it. */
  transform?(from: number, to: number, map: (text: string) => string): void;
  /** Indents or outdents rows. Return false to let > and < use spaces. */
  shift?(rows: VimLine[], levels: number): boolean;
  open(): void;
  /** A fresh buffer after an edit. Visual p needs it to paste lines. */
  snapshot?(): VimBuffer;
  /** The live cursor after an edit. . needs it to type inserted text again. */
  position?(): number;
  undo(): void;
  /** Optional so that existing custom adapters keep working. */
  redo?(): void;
  read(from: number, to: number): RegisterText;
  pasteText(position: number, entry: RegisterText): number;
  pasteLines(line: VimLine, entry: VimRegister & { lines: RegisterText[] }, before: boolean): number;
}

export interface VisualState {
  anchor: number;
  head: number;
  linewise: boolean;
  pending?: string | null;
  /** The text object that made the selection, so that asking again widens it. */
  object?: string;
}

/**
 * "normal" and "insert" name the next mode. Any other string is a command that
 * is still being typed, such as "d" or "3d": pass it back with the next key.
 */
export type NormalResult = "normal" | "insert" | (string & {});

/** Default shared register. Supply your own object to isolate editor sessions. */
export const vimRegister: VimRegister;

/** Handle one key in Normal mode. Pass the previous pending result on the next call. */
export function normalKey(
  buffer: VimBuffer,
  key: string,
  pending?: string | null,
  register?: VimRegister,
): NormalResult;

/** Call when Insert mode ends so that . can type the same text again. */
export function endInsert(buffer: VimBuffer, register: VimRegister): void;

/**
 * Handle one key in Visual mode. A state stays in Visual mode and null returns to
 * Normal mode. "insert" leaves Visual mode for Insert mode, as c does.
 */
export function visualKey(
  buffer: VimBuffer,
  key: string,
  previous?: VisualState | null,
  register?: VimRegister,
): VisualState | "insert" | null;

/** Pass the pending result so that a character for f, t or r is not read as a command. */
export function isSelectionCommand(buffer: VimBuffer, key: string, pending?: string | null): boolean;
