# Project conventions

The initial setup follows the release practices in [Ad-silence](https://github.com/aghontpi/ad-silence) and [Cryo Vault](https://github.com/aghontpi/cryo-vault).

- **Release naming** — Use a `vX.Y.Z` tag and a title in the form `vX.Y.Z - (Mon D, YYYY)`.
- **Release notes** — Lead with stability and minimum requirements. Include Added, Updates, and Fixes sections with concrete component descriptions.
- **Downloads** — Name the exact artifact, explain installation, and include SHA-256 verification and signing limitations.
- **Verification** — Run tests, type checks, formatting checks, and package inspection before creating a release.
- **Changelog** — Link consecutive tags in the release notes when a previous tag exists.

Both reference projects include GPLv3 license text. This project uses GPL-3.0-only. Review its effect on downstream application distribution before a public npm release.

The name `vimthread` was selected after checking GitHub repository names and the unscoped npm registry on 2026-12-28. The search returned no matching GitHub repositories and the npm registry returned 404. Availability can change. Releases before v0.2.0 used the name Modalstitch.
