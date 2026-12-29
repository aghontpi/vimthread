# Security

Report vulnerabilities through [GitHub private vulnerability reporting](https://github.com/aghontpi/vimthread/security/advisories/new) if available. Otherwise contact the repository owner through a private channel. Avoid posting sensitive reproductions in public issues.

The package runs in the host application's browser context. It does not send editor content to a service and only handles clipboard data passed to the optional task event handlers. Applications are responsible for sanitizing content they render and for protecting saved documents. Release checksums verify file integrity and do not authenticate the publisher.
