# PDF engine experiment

**Decision.** Keep qpdf as the only editor for now. It already passes the workshop checks. The measured delay is acceptable for a manual Generate action, and a second engine would add another implementation to maintain. Revisit this decision if profiling the full statement shows a bottleneck. Review the MuPDF.js licensing terms before adopting it.

## Scope and method

We ran a separate prototype on Windows with Node.js 18.12.1, qpdf 12.4.3 and MuPDF.js 1.28.6. Both paths changed Paper design to Color theory in the same one-page file as [the workshop fixture](../tests/fixtures/workshop.pdf). We verified the input files had identical SHA-256 hashes. The prototype and measurement scripts stayed outside this repository.

The first call included module loading. We then timed 20 sequential edits per path, alternating paths in a fixed order. The table shows the repeat run in milliseconds. These are service timings without HTTP or browser rendering.

| Path                                                    | First call | Warm median | Warm p95 |
| ------------------------------------------------------- | ---------: | ----------: | -------: |
| qpdf CLI including temporary files and validation       |     151.36 |      136.30 |   141.19 |
| MuPDF.js in memory                                      |     136.97 |        2.21 |     2.40 |
| MuPDF.js plus writing the file and running qpdf --check |          — |       38.96 |    41.84 |

MuPDF.js was faster after initialization. The qpdf path launches three commands to read, update and validate the document. The in-memory path skips subprocesses and file I/O. The difference measures those implementation choices as well as the engines.

## Resource use

In two separate runs per engine, we warmed up with three edits and measured 30 sequential edits. Windows Job Objects counted CPU time for Node and its children. We sampled Node RSS after forced garbage collection. Peak committed memory covers the entire job, including startup. RSS and commit measure different things and cannot be added.

| Path     | CPU ms per edit, both runs | Node RSS after batch (MiB) | Peak job commit (MiB) |
| -------- | -------------------------- | -------------------------- | --------------------- |
| qpdf     | 115.10, 126.56             | 38.3–38.4                  | 26.5                  |
| MuPDF.js | 7.29, 9.90                 | 84.2–84.4                  | 99.8–100.0            |

## Fidelity and limits

- Both implementations passed the same eight tests. Unchanged input returned the original bytes directly.
- For the edited title, qpdf JSON comparisons found changes only in object 24 and the trailer. Poppler rendered both outputs identically at 150 DPI for Color theory, Studio A and Paper design Studio.
- In a separate MuPDF.js trial, 24 concurrent HTTP requests returned the expected object sets. The trailer ID varied across repeated edits. This check measured correctness only.
- These results cover one fixed title on a synthetic card. They establish neither fidelity on the three-page statement nor production throughput on Linux.

Run `npm test` to verify the retained qpdf implementation. The test suite does not run the external benchmark.
