import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const tag = process.argv[2];
if (tag !== "v" + pkg.version) throw new Error("Tag must match package version v" + pkg.version);
const changelog = readFileSync("CHANGELOG.md", "utf8");
if (!changelog.includes("## [" + pkg.version + "]")) throw new Error("Missing version in CHANGELOG.md");
console.log("Release metadata matches " + tag);
