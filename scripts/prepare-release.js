import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const tag = process.argv[2];
execFileSync(process.execPath, ["scripts/check-release.js", tag], { stdio: "inherit" });
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const directory = process.argv[3] || "release-assets";
mkdirSync(directory, { recursive: true });
const [packed] = JSON.parse(
  execFileSync("npm", ["pack", "--json", "--ignore-scripts", "--pack-destination", directory], { encoding: "utf8" }),
);
const hash = createHash("sha256")
  .update(readFileSync(join(directory, packed.filename)))
  .digest("hex");
writeFileSync(join(directory, `SHA256SUMS-${tag}.txt`), `${hash}  ${packed.filename}\n`);
const notes = readFileSync(`changelog/${tag}.md`, "utf8").trimEnd();
const checksum = `#### SHA-256\n\n\`\`\`text\n${hash}  ${packed.filename}\n\`\`\``;
const comparison = notes.match(/^\*\*Full Changelog\*\*: .+$/m)?.[0];
const body = comparison ? notes.replace(comparison, "").trimEnd() : notes;
writeFileSync(join(directory, "release-notes.md"), [body, checksum, comparison].filter(Boolean).join("\n\n") + "\n");
console.log(`Prepared ${pkg.name}@${pkg.version} in ${directory}`);
