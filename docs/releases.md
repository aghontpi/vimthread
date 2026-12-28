# Releases

The GitHub repository and initial release are private. The npm package has not been published. The `private` field in `package.json` prevents accidental publication.

## Prepare a version

1. Update `package.json` and `package-lock.json` to the same version.
2. Add a dated entry to `CHANGELOG.md` and release notes at `changelog/vX.Y.Z.md`. Include stability, minimum requirements, relevant limitations, download instructions, verification, and signing status.
3. Run `npm ci`, `npm run check`, `npm run pack:check`, and `node scripts/check-release.js vX.Y.Z`.
4. Review and merge the changes. Tag the reviewed commit with `vX.Y.Z` and push the tag.
5. Run the manual **Release** workflow with that tag. It verifies the version, runs checks, packs the package, and attaches a SHA-256 manifest to a new GitHub release. It does not publish to npm.

The release workflow refuses to create a duplicate release. If a release already exists, inspect it before making any changes. Tags and published assets should remain immutable.

## Verify a download

Download `modalstitch-X.Y.Z.tgz` and `SHA256SUMS-vX.Y.Z.txt` from the same release. In the download directory run

```sh
shasum -a 256 -c SHA256SUMS-vX.Y.Z.txt
```

The tarball and tag are unsigned. Checksums provide integrity verification without establishing publisher identity.

## Publish to npm

Publishing makes the selected package contents available to the configured registry. Review the license, package contents, repository links, and name availability first. The unscoped name can be claimed by another publisher at any time.

When public publication is authorized, remove `private: true` in a reviewed change, update the version and release notes as appropriate, and run the checks again. Authenticate to the intended registry with an account authorized for `modalstitch`. Inspect `npm pack --dry-run` and publish the reviewed version with

```sh
npm publish --access public
```

No npm token is stored in this repository. Prefer npm trusted publishing when configured for the repository and registry account. Verify the published version with `npm view modalstitch version` and install it in a clean consumer before updating Open Journal's dependency.
