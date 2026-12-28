# Contributing

Use Node.js 22 or later and npm. Install dependencies with `npm ci`.

Before opening a change, run

```sh
npm run check
npm run pack:check
```

Add regression tests for command changes in both adapters. Include caret positions and register contents when relevant. Keep the command engine independent of browser and Tiptap imports.

Update the README, integration guide, and changelog when behavior changes. Keep credentials, personal editor content, and local environment files out of commits. Release steps are documented in [docs/releases.md](docs/releases.md).
