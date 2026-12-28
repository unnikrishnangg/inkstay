# Architecture Decision Records

Short records of decisions that shape Inkstay, so contributors can see what we chose, what we
rejected and why. Each record is immutable once accepted. A later decision supersedes it with
a new record, rather than by editing the old one.

| #                                           | Decision                                         | Status                     |
| ------------------------------------------- | ------------------------------------------------ | -------------------------- |
| [0001](0001-monorepo-with-ui-free-core.md)  | pnpm monorepo with a UI-free `@inkstay/core`     | Accepted                   |
| [0002](0002-pdf-writing-library.md)         | Use `@cantoo/pdf-lib` for writing PDFs           | Accepted                   |
| [0003](0003-text-fonts-and-scripts.md)      | Text, fonts and non-Latin scripts                | Accepted                   |
| [0004](0004-encrypted-pdfs.md)              | Encrypted PDFs go through qpdf                   | Accepted                   |
| [0005](0005-hosting-and-csp.md)             | Static hosting on GitHub Pages, CSP as a promise | Hosting superseded by 0010 |
| [0006](0006-toolchain.md)                   | Toolchain versions                               | Accepted                   |
| [0007](0007-scope-local-pdf-toolbox.md)     | Scope: a full PDF toolbox, entirely local        | Accepted                   |
| [0008](0008-rendering-with-pdfjs.md)        | Rendering pages with PDF.js                      | Accepted                   |
| [0009](0009-ocr-with-tesseract.md)          | OCR with tesseract.js, served from our origin    | Accepted                   |
| [0010](0010-hosting-on-cloudflare-pages.md) | Hosting on Cloudflare Pages, CSP as a header     | Accepted                   |
| [0011](0011-conversion-and-page-tools.md)   | Word export, greyscale and page pictures         | Accepted                   |
| [0012](0012-editing-existing-text.md)       | Editing the words already on a page              | Accepted                   |
| [0013](0013-hostile-files.md)               | Hostile files: scripts out, Stop, Trusted Types  | Accepted                   |
| [0014](0014-a-page-per-tool.md)             | A real page per tool, for search                 | Accepted                   |

New record: copy the format of an existing one (Context → Decision → Consequences), number
it next, and add it to this table in the same PR as the change it describes.
