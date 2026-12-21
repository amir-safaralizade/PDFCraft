# PDFidelity

Express and TypeScript editor for the supplied fictional statement. A separate prototype explored PDF editing before this repository was initialized. The workshop editing service is implemented. Open http://127.0.0.1:8130/ to edit fictional data and calculate running balances. Choose Generate PDF to preview the current form, then Download PDF. Preview original returns the supplied three-page fixture. The preview renders locally with Mozilla PDF.js 4.10.38. The two minified browser modules and Apache 2.0 license in public/pdfjs come from pdfjs-dist.

GET /api/statements/defaults loads the 49 original transactions from the local PDF using qpdf. The header defaults are fixed for the checksum-verified fixture. The editor loads these values on startup. Expand a transaction to edit it, use Clear rows to start an empty list, or Restore original to discard draft edits after confirmation. The summary requires complete data while the PDF endpoint also accepts partial overrides. Both validate the same field constraints. Positive card payments, iDEAL payments and SEPA direct debits are rejected, as are negative SEPA credit transfers. Other payment types use the supplied sign. Zero amounts do not affect balances.

Run `npm ci`, then `npm run dev`. The server binds to localhost on port 8130 unless PORT is set in .env. POST a complete JSON statement to `/api/statements/summary` (256 KiB maximum). The response contains totalInCents, totalOutCents, closingBalanceCents and runningBalancesCents. Amounts in the request are signed euros. This endpoint requires explicit data even when the transaction list is empty. Validation errors return HTTP 422 with field paths.

Run `npm run check` for type checking, linting, formatting and Vitest. Use `npm run build` and `npm start` for the compiled server.

## PDF service contract (green phase)

Install qpdf 12 and Poppler (pdftotext) on PATH. If needed, set QPDF_BIN in .env.test to the absolute qpdf executable path. Run npm test. The tests include HTTP requests on a temporary local port. The service reads QPDF_BIN at call time and falls back to qpdf on PATH.

The included workshop card is a synthetic test fixture from the earlier prototype. Its session label is isolated in object 24. Tests compare extracted text and all other objects including raw font streams, excluding the trailer. No bank statement is included.

[PDF engine experiment and decision](docs/pdf-engine-experiment.md)

## Statement PDF setup

Place the supplied fictional document at templates/source-statement.pdf before running npm test. Keep it private. Git ignores the file. Alternatively set STATEMENT_PDF in the environment or .env.test for tests and .env for the server. Use the original unmodified fixture. Its checksum identifies the supported template.

POST JSON to /api/statements/pdf. An empty object downloads the unchanged document. Optional overrides are a complete holder (prefix, firstName and lastName), a one- or two-line address, period (ISO from and to dates), Dutch IBAN, eight-character BIC and statementNo (YYYY / NN). Use printable ASCII, up to 24 characters for the combined name and 28 per address line. These are conservative limits, not measured glyph widths. The statement number also updates the margin on every page. The optional monthHeading uses the original CID mapping and widths. September and November with year digits 0, 2 and 6 are supported. The heading follows the period start. Conflicting headings and unsupported months are rejected on both endpoints. When retaining source transactions, the period must include their dates. Opening balance and signed transaction amounts are in euros. Omit transactions to retain the source rows, or provide 0–500 replacement rows. The first page fits 15 transactions and each continuation fits 19. Page count and footers follow the list. Empty grid lines remain on the final page. The reference follows the description when supplied. Rows must fit the available width. The API accepts the sample metadata keys _comment and _notes. The form uses the summary API before generating the PDF. For local setup, set QPDF_BIN in .env if qpdf is not on PATH.

Run npm test -- tests/statement-pdf.test.ts for the private fixture suite. The document checks skip when the default file is absent. An explicit invalid path fails setup. The API returns 503 with SOURCE_PDF_MISSING if the file is absent. The workshop tests still require qpdf and pdftotext.
