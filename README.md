# PDFidelity

Express and TypeScript scaffold. A separate prototype explored PDF editing before this repository was initialized. No document processing or UI is included at this stage.

Run `npm ci`, then `npm run dev`. The server binds to localhost on port 8130 unless PORT is set in .env. All routes currently return JSON 404 responses.

Run `npm run check` for type checking, linting, formatting and Vitest. Use `npm run build` and `npm start` for the compiled server.

## PDF service contract (red phase)

Install qpdf 12 and Poppler (pdftotext) on PATH. If needed, set QPDF_BIN in .env.test to the absolute qpdf executable path. Run npm test. The app and fixture checks should pass. Six service cases should fail until editWorkshop is implemented.

The included workshop card is a synthetic test fixture from the earlier prototype. Its session label is isolated in object 24. Tests compare extracted text and all other objects including raw font streams, excluding the trailer. No bank statement is included.
