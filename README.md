# Vimthread

<div align="center">

<p>
  <a href="https://www.npmjs.com/package/vimthread"><img src="https://img.shields.io/npm/v/vimthread?style=flat-square" alt="npm version"></a>
  <a href="https://github.com/aghontpi/vimthread/releases/tag/v0.3.1"><img src="https://img.shields.io/badge/release-v0.3.1-blue?style=flat-square" alt="release v0.3.1"></a>
  <a href="https://github.com/aghontpi/vimthread/actions/workflows/ci.yml"><img src="https://github.com/aghontpi/vimthread/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-blue?style=flat-square" alt="license GPL-3.0"></a>
  <br>
  <img src="https://img.shields.io/badge/JavaScript-ESM-F7DF1E?style=flat-square&logo=javascript&logoColor=white" alt="JavaScript ES modules">
  <img src="https://img.shields.io/badge/TypeScript-types%20included-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript types included">
  <img src="https://img.shields.io/badge/Tiptap-3.14%2B-6A00F5?style=flat-square" alt="Tiptap 3.14 or later">
  <img src="https://img.shields.io/badge/textarea-supported-555555?style=flat-square&logo=html5&logoColor=white" alt="textarea supported">
  <img src="https://img.shields.io/badge/runtime%20dependencies-0-2EA44F?style=flat-square" alt="no runtime dependencies">
</p>

</div>

> **Lightweight Vim-style editing for textareas and Tiptap editors.**
>
> The command engine and both adapters total **10.54 kB gzipped**, excluding editor dependencies.
>
> **461 tests** cover motions, editing commands, text objects, paste, and rich-text structure. [See what’s tested](#test-coverage).

Vimthread is an independent project inspired by Vim.

Vimthread is a lightweight command engine with separate textarea and Tiptap adapters. Your application owns keyboard events, mode indicators, focus, and preferences. The engine stores deleted and yanked text in an unnamed register and preserves ProseMirror formatting when possible.

> [!NOTE]
> This README describes the `main` branch. The npm release, 0.3.1, does not yet have change commands, redo, repeat, counts, `^`, `r`, `J`, character search, `s S X Y ~`, text objects, or Visual mode commands other than `d`, `x` and `y`. See [Unreleased](CHANGELOG.md#unreleased).

## Bundle size

The full Vimthread bundle is **29.90 kB minified** and **10.54 kB gzipped**. Import only the adapter you use.

| Entry points           | Minified |  Gzipped |
| ---------------------- | -------: | -------: |
| Command engine         | 19.03 kB |  6.80 kB |
| Engine + textarea      | 20.19 kB |  7.28 kB |
| Engine + Tiptap        | 28.83 kB | 10.18 kB |
| Engine + both adapters | 29.90 kB | 10.54 kB |

Measured on the unreleased source with esbuild 0.28.2, targeting ES2023 browser ESM. Each bundle includes all exports from the listed entry points. Tiptap and ProseMirror are external dependencies. Gzip uses level 9. To reproduce the full bundle from the repository root, run

```sh
printf '%s\n' 'export * from "./src/index.js";' 'export * from "./src/textarea.js";' 'export * from "./src/tiptap.js";' |
  npx --yes esbuild@0.28.2 --bundle --format=esm --platform=browser --target=es2023 --minify '--external:@tiptap/*' > /tmp/vimthread.min.js
wc -c < /tmp/vimthread.min.js
gzip -9c < /tmp/vimthread.min.js | wc -c
```

## Requirements

- Node.js 22.13 or later in the 22.x series, or Node.js 24 or later, for development and packaging.
- A modern browser with Unicode regular expressions and the ES2023 array methods.
- Tiptap 3.14 or later in the 3.x series when using the Tiptap adapter. Install `@tiptap/core` and `@tiptap/pm` with the same version as your editor.

## Install

```sh
npm install vimthread
```

For a verified tarball, see the [GitHub releases](https://github.com/aghontpi/vimthread/releases) and [checksum instructions](docs/releases.md).

## Commands

| Keys                               | Behavior                                                          |
| ---------------------------------- | ----------------------------------------------------------------- |
| `h j k l`, `0`, `^`, `$`           | Move by character or line, or to the start or end of a line       |
| `w b e`, `gg G`                    | Move by word, or to the first or last line                        |
| `f F t T`, `;` `,`                 | Find a character on the line, then repeat the search              |
| `i a I A o O`                      | Enter Insert mode, optionally opening a line                      |
| `x X`, `dd`, `dw`, `de`, `d$`, `D` | Delete characters, lines, or motion ranges                        |
| `cc S`, `cw`, `ce`, `c$`, `C`, `s` | Change characters, lines, or motion ranges and enter Insert mode  |
| `yy Y`, `yw`, `ye`, `y$`           | Yank lines or motion ranges                                       |
| `p P`                              | Paste after or before the cursor, or below or above the line      |
| `r`, `J`, `~`                      | Replace characters, join lines, or switch case                    |
| `iw aw`, `ip ap`                   | Word and paragraph objects, after `d`, `c`, `y` or in Visual mode |
| `i" a"`, `i' a'`, `i( a(`, `i{ a{` | Quote and bracket objects, used the same way                      |
| `v V` followed by a motion         | Select characters or lines                                        |
| `y d x c p` in Visual mode         | Yank, delete, change, or paste over the selection                 |
| `o J r ~ > <` in Visual mode       | Swap ends, join, replace, switch case, indent, or outdent         |
| `.`                                | Repeat the last change                                            |
| `u`, `Ctrl-r`                      | Undo and redo in the underlying editor when supported             |

- **Operators:** `d`, `c` and `y` take the motions `h l 0 ^ $ w b e f F t T ; ,`, work linewise with `j k gg G`, and take text objects.
- **Counts:** they work before motions, operators, text objects, `x`, `X`, `s`, `S`, `Y`, `~`, `C`, `D`, `J`, `r`, `p`, `P`, `.`, `u` and `Ctrl-r`, as in `3j`, `2dd`, `d3w`, `c2aw` or `5G`. In Visual mode they also work before `p`, `>` and `<`. They do not repeat inserted text.
- **Words:** motions distinguish letters, numbers and underscores from punctuation.
- **Objects:** `)` and `b` name the same object as `(`, and `}` and `B` the same as `{`. Word and quote objects stay on one line. Bracket objects can span lines. A paragraph is a run of lines between blank lines, so adjacent rich-text paragraphs belong to one.
- **Visual changes:** `.` repeats them over an area of the same size.
- **Indenting:** `>` and `<` move lines by two spaces. In a Tiptap list they nest and lift items.

### What your key handler needs to do

- Store the result of `normalKey` and pass it back with the next key. It returns the unfinished command, such as `d2` or `cf`, until it has every key.
- Pass that pending result to `isSelectionCommand`, so that the `v` in `fv` is read as the character to find.
- Pass redo to `normalKey` as the key `"Ctrl-r"` and call `preventDefault()`.
- Call `endInsert(buffer, register)` when Insert mode ends, or `.` repeats a change without the text typed after it.
- Enter Insert mode when `visualKey` returns `"insert"`, as it does for `c`.

The [textarea example](#use-a-textarea-with-npm) does all five.

### Limits

Vimthread is a Vim-inspired subset. Named registers, search, macros, marks and `:` commands are outside the API, and so are `>` and `<` in Normal mode and tag, sentence and square bracket objects. Bracket objects need the cursor on or inside the brackets. Raw textarea undo and redo depend on browser support for native editing commands. A command that makes several edits there, such as `p` over a selection or `J`, can take more than one `u` to undo.

## Structured editing

Linewise commands preserve task checkboxes, nested items, marks, and compatible custom blocks. With a Markdown parser and serializer in editor storage, the adapters can transfer structured lines between Tiptap and a textarea. For native task copy and paste, wire the optional `copyTaskSelection` and `pasteTaskClipboard` helpers from `vimthread/tiptap` into your editor's DOM event handlers.

## Use Vimthread in plain HTML

[Download the standalone textarea example](https://raw.githubusercontent.com/aghontpi/vimthread/main/docs/textarea.html), save it as `textarea.html`, and open it in a browser with an internet connection. It uses a module script and loads Vimthread 0.3.1 from jsDelivr. No npm install or build step is required. Until the next release, the downloaded page has only the 0.3.1 commands.

Click inside the textarea. It starts in Normal mode. Press `i` to type, `Escape` to return to Normal mode, `yy` then `p` to duplicate a line, or `dd` then `p` to move it. See the [HTML guide](docs/html.md) for embedding instructions.

## Use Vimthread in React

The current component imports `endInsert`, so it needs a release newer than 0.3.1. With 0.3.1, use [the component from that release](https://github.com/aghontpi/vimthread/blob/v0.3.1/docs/VimTextarea.jsx).

After `npm install vimthread`, copy [VimTextarea.jsx](docs/VimTextarea.jsx) into your React app and render it like this

```jsx
import VimTextarea from "./VimTextarea.jsx";

export default function App() {
  return <VimTextarea initialText={"First line\nSecond line"} />;
}
```

The component keeps a separate register for each editor and shows the active mode. See the [React guide](docs/react.md) for the full component, saving changes, and using Tiptap with React.

## Use a textarea with npm

```js
import { endInsert, isSelectionCommand, normalKey, visualKey } from "vimthread";
import { rawBuffer } from "vimthread/textarea";

const register = {};
let pending = null;
let visual = null;
let inserting = false;
const buffer = () => rawBuffer(input, (value) => saveDraft(value));

input.addEventListener("keydown", (event) => {
  // Ctrl-r is redo; leave every other shortcut to the browser.
  const redo = !inserting && event.ctrlKey && event.key === "r";
  if (event.isComposing || (event.ctrlKey && !redo) || event.metaKey || event.altKey) return;
  const key = redo ? "Ctrl-r" : event.key;
  if (inserting) {
    if (event.key === "Escape") {
      event.preventDefault();
      endInsert(buffer(), register);
      inserting = false;
    }
    return;
  }
  if (!redo && key !== "Escape" && key.length !== 1 && !["Delete", "Backspace"].includes(key)) return;
  event.preventDefault();
  const current = buffer();
  if (visual || isSelectionCommand(current, key, pending)) {
    const next = visualKey(current, key, visual, register);
    inserting = next === "insert";
    visual = inserting ? null : next;
    pending = null;
    return;
  }
  if (key === "Escape") {
    pending = null;
    return;
  }
  const result = normalKey(current, key, pending, register);
  inserting = result === "insert";
  pending = result === "normal" || inserting ? null : result;
});
```

Here `input` is an `HTMLTextAreaElement` and `saveDraft` is your application callback. In a controlled UI, update the component state in the callback. Create a fresh buffer for each key because positions are snapshots. Add focus and selection handling appropriate to your UI.

## Use Tiptap

```js
import { normalKey, visualKey } from "vimthread";
import { richBuffer } from "vimthread/tiptap";

const current = richBuffer(editor);
const register = {};
const pending = normalKey(current, "e", null, register);
```

Use the same mode and key handling as the textarea example, replacing the buffer factory with `() => richBuffer(editor)`. In Tiptap, intercept keys before the editor's default handlers and allow ordinary typing in Insert mode. See [the integration guide](docs/integration.md) for migration details and adapter behavior.

## Test coverage

The [461 package tests](tests) run on Node.js 22 and 24 in CI. Run `npm test` to check these behaviors locally. `npm run check` also runs ESLint, formatting and type checks. GitHub CodeQL scans JavaScript and TypeScript on pull requests, pushes to main and a weekly schedule.

| Area                                            | What the tests verify                                                                                   |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| [Word motions](tests/end-motion.test.js)        | Word endings, punctuation, blank lines, Unicode, and `e`, `de`, `ye`, and `ve`                          |
| [Registers](tests/register.test.js)             | Character, word, and line edits, Visual selections, and paste after delete or yank with `ddp` and `yyp` |
| [Change commands](tests/change.test.js)         | `cw`, `ce`, `cc`, `C`, `D` and entering Insert mode                                                     |
| [Counts](tests/count.test.js)                   | Counted motions, operators, edits, paste and undo                                                       |
| [Find and join](tests/find.test.js)             | `^`, `f F t T`, `;`, `,`, `r` and `J`                                                                   |
| [Redo](tests/redo.test.js)                      | `Ctrl-r` in both adapters                                                                               |
| [Repeat](tests/repeat.test.js)                  | `.` after deletes, changes, inserts and pastes                                                          |
| [Rich text](tests/structure.test.js)            | Lists, task checkboxes, hard breaks, and code blocks                                                    |
| [Task editing](tests/taskPaste.test.js)         | Nested tasks, checked states, and deleting the last task in a list                                      |
| [Custom schemas](tests/schema.test.js)          | List numbering, custom attributes, inline marks, and embedded nodes                                     |
| [Substitute and case](tests/substitute.test.js) | `s`, `S`, `X`, `Y` and `~`                                                                              |
| [Visual mode](tests/visual.test.js)             | `c p o J r ~ > <`, and `.` after a Visual change                                                        |
| [Text objects](tests/objects.test.js)           | Word, quote, bracket and paragraph objects                                                              |

The 0.3.1 [React example](docs/react.md) was checked separately with React 19 for mode changes, draft updates, isolated registers, `yyp`, and `ddp`.

## Development

```sh
npm ci
npm run check
npm run pack:check
```

The package ships ESM source and TypeScript declarations directly. Tests exercise both adapters with real Tiptap documents and textarea selections. See [contributing](CONTRIBUTING.md), [release instructions](docs/releases.md), and [the changelog](CHANGELOG.md).

## License

GPL-3.0-only. See [LICENSE](LICENSE). Review the license obligations before distributing an application that incorporates this package.
