# PDFidelity

Express and TypeScript scaffold. A separate prototype explored PDF editing before this repository was initialized. The workshop editing service is implemented. HTTP endpoints and UI are pending.

Run `npm ci`, then `npm run dev`. The server binds to localhost on port 8130 unless PORT is set in .env. All routes currently return JSON 404 responses.

Run `npm run check` for type checking, linting, formatting and Vitest. Use `npm run build` and `npm start` for the compiled server.

## PDF service contract (green phase)

Install qpdf 12 and Poppler (pdftotext) on PATH. If needed, set QPDF_BIN in .env.test to the absolute qpdf executable path. Run npm test. All eight tests should pass. The service reads QPDF_BIN at call time and falls back to qpdf on PATH.

The included workshop card is a synthetic test fixture from the earlier prototype. Its session label is isolated in object 24. Tests compare extracted text and all other objects including raw font streams, excluding the trailer. No bank statement is included.

[PDF engine experiment and decision](docs/pdf-engine-experiment.md)
