# PDFidelity

A local Express 5 and TypeScript editor for the fictional Nordhaven Bank statement. It edits the supplied template with qpdf and previews the generated file in the browser.

## Quick start

1. Install Node.js with npm, qpdf 12 and Poppler. Make sure `qpdf` and `pdftotext` are on your PATH. The latter is only needed for tests. The local development environment used Windows, Node.js 18.12.1 and qpdf 12.4.3.
2. Copy the original, unmodified `source-statement.pdf` from the assignment into `templates/source-statement.pdf`. The app checks its SHA-256 digest. Git ignores this private fixture. Use fictional data only and keep the document private.
3. Run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open [the editor](http://127.0.0.1:8130/). Select **Generate PDF** with the original values, then **Download PDF**. Change the holder's name and generate again to compare with **Preview original**. The preview and download use the same PDF. Mozilla PDF.js 4.10.38 runs locally, with its modules and Apache 2.0 license in `public/pdfjs`.

The form loads all 49 transactions from the PDF. Header defaults are fixed for this template. Expand a row to edit it, use **Clear rows** for an empty statement or **Restore original** to discard edits after confirmation.

For custom paths, set `QPDF_BIN` and `STATEMENT_PDF` in the environment or in `.env` for the server and `.env.test` for tests. Set `PORT` to override 8130. To run the compiled server, run `npm run build` followed by `npm start`.

## Verification

```sh
npm run check
npm test -- tests/statement-pdf.test.ts
```

The first command runs TypeScript, ESLint, Prettier and the full Vitest suite. The second isolates the statement tests. **Without the default fixture, the private document tests skip** and requests that need it return HTTP 503. An explicitly configured missing path fails test setup.

## How the PDF stays intact

Unchanged input returns the original bytes directly. For edits, [the PDF service](src/services/statement-pdf.ts) reads decoded page content streams (objects 7, 9 and 10) through qpdf. It replaces encoded text operands and adjusts positions and colors where needed. It uses the original glyph widths for alignment. Pagination can also change the page tree and add continuation pages that reuse existing resources.

Only the required objects go into qpdf's JSON update. Font dictionaries, embedded font programs and character maps stay out of the update. Rebuilding the document would require recreating those mappings, font subsets and layout decisions. qpdf can rewrite compression, cross-reference offsets and trailer identifiers, so edited files can differ at the byte level outside the visible edits.

A **font subset tag** is the six-letter uppercase prefix before the plus sign in a name such as `ABCDEF+Example`. A changed tag suggests that a producer may have generated a new subset. The tag alone cannot prove font identity. Tests compare embedded font streams and unchanged PDF objects, check validity with `qpdf --check` and inspect extracted text with `pdftotext`.

[Read the qpdf and MuPDF experiment](docs/pdf-engine-experiment.md).

## Scope and limitations

- **Core** — Edit the holder, address, period, IBAN, BIC and statement number. The combined name is limited to 24 printable ASCII characters and each of the one or two address lines to 28.
- **Tier 2** — Replace up to 500 transactions and recalculate totals and running balances in integer cents. Long rows are rejected instead of wrapped.
- **Tier 3** — The first page holds 15 rows and continuation pages hold 19 each. Page numbers follow the list. Unused grid lines remain on the last page.
- **Tier 4** — Shared validation checks dates, Dutch IBAN checksums, field formats and amount signs. Card payments, iDEAL and SEPA direct debits cannot be positive. SEPA credit transfers cannot be negative. Other types use the supplied sign.
- **Tier 5 (partial)** — The month heading follows the period start using the original CID font mapping. Only September and November and years composed of 0, 2 and 6 are supported. Other headings are rejected. The bank name and title remain fixed.

Next, I would add automated visual comparisons for edited pages and measure header text using glyph widths to replace conservative character limits.

## HTTP API

| Method and path                | Behavior                                                                                                                                                               |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/statements/defaults` | Load the original form values.                                                                                                                                         |
| `POST /api/statements/summary` | Submit a complete statement with signed euro amounts. Returns totals, closing balance and running balances in cents.                                                   |
| `POST /api/statements/pdf`     | Submit `{}` for the original PDF or supply top-level overrides. Omit `transactions` to retain the original rows, send `[]` to clear them or supply a replacement list. |

POST requests accept JSON up to 256 KiB. Validation errors return HTTP 422 with field paths. Retained transactions must fall within the selected period.

## Time and AI assistance

Approximately **2 hours** including research, implementation and testing. An exploratory prototype preceded this repository. OpenAI Codex helped interpret the requirements, prototype and compare PDF engines, write tests, implement the TypeScript service and browser UI, debug issues and prepare this README.
