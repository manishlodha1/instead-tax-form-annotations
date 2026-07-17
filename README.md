# Tax form annotations

Instead technical assessment.

Defines a data structure for mapping nested tax data onto form boxes (where the box is, where the value comes from, how to format it). There is no UI - just the schema, a W-2 example, and a small resolver to show it works.

## Run

```bash
npm install
npm run resolve
```

You should get a table of resolved W-2 fields (id, box, formatted value) from:

- `examples/w2-2024.annotations.json`
- `examples/sample-tax-data.json`

## Layout

```
src/schema.ts                      # types for the annotation model
src/resolve.ts                     # resolver + CLI demo
examples/w2-2024.annotations.json  # W-2 2024 annotations
examples/sample-tax-data.json      # sample nested tax data
docs/SPEC.md                       # design notes and decisions
```

## Short overview

| Piece | Approach |
|-------|----------|
| Position | `{ x, y, width, height }` in PDF points |
| Data | `path` / `concat` / `conditional` |
| Format | text, currency, ssn, ein, checkbox |
| Repeats | `itemsPath` + `stride` + `$item` |

Sample coordinates are approximate. In production you'd measure them from the real PDF.

More detail in [docs/SPEC.md](docs/SPEC.md).
