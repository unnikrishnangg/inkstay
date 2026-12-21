# 0004: Encrypted PDFs go through qpdf

- Status: Accepted
- Date: 2026-12-21

## Context

Many forms come encrypted, often with only an _owner_ password: anyone can open them, but the
file declares restrictions such as "no modification". We tested three ways of handling them
(Node 24, December 2026), reading results back through PDF.js page annotations:

| Approach                                                                 | Result                                                                                             |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `@cantoo/pdf-lib`: open with password, fill, re-save encrypted           | PDF.js reads the new value, but the library **can't reopen its own output** ("Password incorrect") |
| Patching the library's internals to save a decrypted copy                | Broken files                                                                                       |
| **qpdf (WebAssembly)**: decrypt → fill with pdf-lib → re-encrypt AES-256 | ✔ Value kept at every step, and both readers open the result                                       |

qpdf is Apache-2.0, used through `@neslinesli93/qpdf-wasm` (ISC). The `.wasm` file is 1.3 MB,
and starting it up and encrypting a small file took 26 ms.

> An earlier draft of this record said the fork "loses filled values" on encrypted re-save.
> That was wrong: it came from a faulty check (`getFieldObjects()` returns `{}` in our test
> setup even for unencrypted files). The corrected results are above.

## Decision

- Encrypted files are decrypted with qpdf in a worker. The user is asked for the password
  when one is needed.
- They're filled and edited like any other file. When saving, the user chooses to re-protect
  the file (qpdf, AES-256) or save an unprotected copy.
- **The app respects declared permissions.** If an owner-password file forbids form filling
  or modification, the app says so and doesn't offer to fill or edit it, rather than quietly
  removing the restriction.
- qpdf is loaded only when an encrypted file is opened or a protect/unlock tool is used.

## Consequences

- Encrypted forms are fillable in v1, which removes a common real-world dead end.
- One more WebAssembly dependency (1.3 MB, cached for offline use). The licence gate checks it
  like any other dependency.
- Fixture tests cover user-password, owner-only and permission-restricted files.
