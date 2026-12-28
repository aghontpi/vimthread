import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const [pack] = JSON.parse(
  execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { encoding: "utf8" }),
);
const files = new Set(pack.files.map((file) => file.path));
for (const path of [
  "README.md",
  "LICENSE",
  "CHANGELOG.md",
  "src/index.js",
  "src/index.d.ts",
  "src/textarea.js",
  "src/textarea.d.ts",
  "src/tiptap.js",
  "src/tiptap.d.ts",
  "src/lines.js",
]) {
  if (!files.has(path)) throw new Error("Missing package file: " + path);
}
for (const path of files) {
  if (
    !["package.json", "README.md", "LICENSE", "CHANGELOG.md", "CONTRIBUTING.md", "SECURITY.md"].includes(path) &&
    !path.startsWith("src/") &&
    !path.startsWith("docs/")
  ) {
    throw new Error("Unexpected package file: " + path);
  }
}
for (const entry of Object.values(pkg.exports)) {
  for (const path of Object.values(entry)) {
    if (!files.has(path.replace(/^\.\//, ""))) throw new Error("Missing export: " + path);
  }
}
console.log(`${pkg.name}@${pkg.version} pack verified (${files.size} files)`);
