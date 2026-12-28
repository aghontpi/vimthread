# Open Journal integration

Modalstitch originated in Open Journal's Vim editor. Its API matches the original command functions and buffer factories so the application can keep its existing mode state, keyboard capture, settings, and escape sequences.

## Install and replace the local module

After downloading the private release tarball, add it to the application's dependency management process. Once the npm package is published, use `modalstitch@0.1.1` and commit the application's lockfile. Private GitHub URLs require credentials in every build environment, so avoid putting tokens in dependency URLs.

Replace the implementation of the application's `TiptapEditor/vim.js` with these re-exports, retaining the local import path while migrating.

```js
export { isSelectionCommand, normalKey, visualKey, vimRegister } from "modalstitch";
export { rawBuffer } from "modalstitch/textarea";
export { richBuffer } from "modalstitch/tiptap";
```

The existing editor component can continue calling `normalKey`, `visualKey`, `isSelectionCommand`, `rawBuffer`, and `richBuffer`. Keep the application's current keyboard capture, mode indicator, mobile preferences, and Insert-mode escape sequences. Install matching Tiptap peer versions and run the application's frontend tests and production build.

## Registers and positions

The default unnamed register is shared by all consumers of the same module instance. Pass an explicit register object as the fourth argument to `normalKey` or `visualKey` to isolate sessions. A register can hold a serialized ProseMirror slice, which allows formatting to survive a rich-text yank and paste. Raw text transfers as plain text. Registers are in memory and do not read or write the system clipboard.

Adapters return snapshots. Recreate the buffer after editing or moving the caret. Tiptap positions follow ProseMirror's document coordinates. Textarea positions are UTF-16 offsets, and motions avoid splitting surrogate pairs.

The adapter uses native textarea editing commands when available and falls back to `setRangeText` plus the update callback. Browser undo behavior varies. Applications should test their supported browsers and keep their existing save and undo policies.
