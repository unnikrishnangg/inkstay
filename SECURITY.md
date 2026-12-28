# Security policy

Inkstay opens files from people's own devices, often sensitive ones, and its core promise is
that those files never leave the device. We treat anything that breaks that promise as a
security issue, including:

- a way for page content, a dependency or a crafted PDF to send data to another origin
- a crafted PDF that runs script in the app, or reads data the user didn't open in it
- stored profiles or signatures leaking across origins
- a script, launch or other auto-run action surviving into a file Inkstay saved

## Reporting a vulnerability

**Please don't open a public issue.** Use GitHub's private reporting instead:
**Security → Report a vulnerability** on this repository. Only maintainers can see the report.

Please include steps to reproduce and, if possible, a sample file. **Don't send real personal
documents.** A minimal file you made yourself is enough.

We aim to acknowledge reports within 7 days and will credit you in the fix's release notes
unless you'd rather stay anonymous.

## Supported versions

Inkstay has no numbered releases yet. Fixes go to the `main` branch and the live site, so
only those are supported.
