# PDFidelity

Express and TypeScript scaffold. A separate prototype explored PDF editing before this repository was initialized. The workshop editing service is implemented. Open http://127.0.0.1:8130/ to edit fictional data and calculate running balances. The form does not generate PDFs yet.

Run `npm ci`, then `npm run dev`. The server binds to localhost on port 8130 unless PORT is set in .env. POST a complete JSON statement to `/api/statements/summary` (256 KiB maximum). The response contains totalInCents, totalOutCents, closingBalanceCents and runningBalancesCents. Amounts in the request are signed euros. This endpoint requires explicit data even when the transaction list is empty. Validation errors return HTTP 422 with field paths.

Run `npm run check` for type checking, linting, formatting and Vitest. Use `npm run build` and `npm start` for the compiled server.

## PDF service contract (green phase)

Install qpdf 12 and Poppler (pdftotext) on PATH. If needed, set QPDF_BIN in .env.test to the absolute qpdf executable path. Run npm test. The tests include HTTP requests on a temporary local port. The service reads QPDF_BIN at call time and falls back to qpdf on PATH.

The included workshop card is a synthetic test fixture from the earlier prototype. Its session label is isolated in object 24. Tests compare extracted text and all other objects including raw font streams, excluding the trailer. No bank statement is included.

[PDF engine experiment and decision](docs/pdf-engine-experiment.md)

## Statement acceptance tests

Set STATEMENT_PDF in the ignored .env.test file to the absolute path of the supplied fictional PDF outside the repository. Run npm test -- tests/statement-pdf.test.ts. Without this setting the suite is skipped. A configured but unreadable file fails setup.

The proposed POST /api/statements/pdf contract accepts an empty object for the original document or field overrides that leave omitted data intact. The three example JSON transactions are not the source defaults. This first test set covers the original, holder, address, resource preservation and an invalid amount. The endpoint is pending, so four HTTP tests currently fail with 404. Transaction edits and visual placement remain to be tested.
