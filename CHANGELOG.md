# Changelog

All notable user-facing changes are recorded here. Releases use `vX.Y.Z` tags.

## [0.3.1] - 2026-12-30

**_Experimental patch release. Development requires Node.js 22.13 or later in the 22.x series, or Node.js 24 or later. The Tiptap adapter requires Tiptap 3.14 or later in the 3.x series._**

### Added

- **Automated scanning** — Run ESLint complexity, nesting and correctness checks in `npm run check`, and run GitHub CodeQL for pull requests, `main`, and a weekly schedule.

### Updates

- **Maintainability** — Split the command engine and Tiptap adapter into smaller functions without changing Vim behavior.
- **Regression coverage** — Add 14 regression cases for line operators, register contents, cursor placement, and cancellation.
- **Documentation** — Refresh bundle-size measurements and update the HTML and OpenTasks integration guides for the current version.

## [0.3.0] - 2026-12-30

**_Experimental release. Development requires Node.js 22 or later. The Tiptap adapter requires Tiptap 3.14 or later in the 3.x series._**

### Added

- **Clipboard** — Export optional task copy and paste helpers with TypeScript declarations.

### Updates

- **Registers** — Preserve nested content, marks and custom schema attributes across linewise edits and Markdown transfers.
- **Packaging** — Target the public npm registry and run validation before publication.

### Fixes

- **Task deletion** — Delete complete items with `dd` and position the caret on a remaining item.
- **Paste** — Restore copied or deleted tasks with their checkboxes and children intact.

## [0.2.0] - 2026-12-28

**_Experimental release. Development requires Node.js 22 or later. The Tiptap adapter requires Tiptap 3.14 or later in the 3.x series._**

### Added

- **Project identity** — Introduce the Vimthread name and package entry points.

### Updates

- **Documentation** — Update installation, integration, and release instructions for the new name.

### Fixes

- **Package references** — Align package metadata and TypeScript examples with the new package name.

## [0.1.1] - 2026-12-28

**_Experimental patch release. Development requires Node.js 22 or later. The Tiptap adapter requires Tiptap 3.14 or later in the 3.x series._**

### Added

- **Structure tests** — Cover list items, checked task items, hard breaks, and code blocks.

### Updates

- **Integration** — Update the Open Journal migration guide to use version 0.1.1.

### Fixes

- **Type declarations** — Expose the list-item metadata retained by the rich-text adapter when linewise text is yanked.

## [0.1.0] - 2026-12-28

**_Experimental initial release. Development requires Node.js 22 or later. The Tiptap adapter requires Tiptap 3.14 or later in the 3.x series._**

### Added

- **Command engine** — Extracts Vim-style motions, editing operators, visual selection, and an unnamed register.
- **Editor adapters** — Adds standalone textarea and Tiptap adapters with TypeScript declarations.
- **Release checks** — Adds tests, package validation, CI, and a manual GitHub release workflow.

### Updates

- **Integration** — Documents how Open Journal can replace its local Vim module with package imports.

### Fixes

- **Word end** — Handles `e`, `ve`, `de`, and `ye` through the final character of a word.
- **Paste** — Restores linewise and characterwise pastes after delete or yank in both adapters.

### Security

The package does not send document content over the network. The Git tag and npm tarball are unsigned. The release includes a SHA-256 checksum.

### Download

Install `modalstitch-0.1.0.tgz` from the private GitHub release with `npm install ./modalstitch-0.1.0.tgz`. Verify it using `SHA256SUMS-v0.1.0.txt`.

This is the first release, so no previous-tag comparison is available.
