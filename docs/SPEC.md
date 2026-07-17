# Tax Form Annotation Spec

Schema version: `1.0.0`  
Example form: IRS W-2 (2024)

Goal: a data structure that tells an app where a value goes on a form, where to pull it from in nested tax data, and how to format it.

---

## Problem

Tax forms are fixed boxes on a PDF. Tax data is nested JSON (employer, wages, state rows, Box 12 codes, etc.).

Annotations sit in the middle:

```
tax data + annotations -> list of (box, formatted value)
```

Something else can stamp those onto a PDF later. This project stops at the mapping.

---

## Decisions

1. Annotations are JSON. The resolver just reads them - no hard-coded field logic per form.
2. One annotation file per form + year (`irs-w2` / `2024`). Next year = new file, same code.
3. Box positions are absolute (PDF points). Data is relative (path strings).
4. Repeating rows (Box 12, states) are a `RepeatRegion`, not copy-pasted fields.
5. Binding and formatting are separate. Same path can be currency on one form and plain text on another.

I used TypeScript because the main deliverable is the shape of the data. Interfaces make that explicit, and they sit well next to JSON.

---

## Document shape

Defined in `src/schema.ts` as `FormAnnotationDocument`.

| Field | What it is |
|--------|------------|
| `formId` / `formRevision` | Which form and tax year |
| `coordinateSystem` | `pt`, origin top-left |
| `pages[]` | Page size (letter = 612x792) |
| `fields[]` | One-off boxes |
| `repeats[]` | Array-driven groups |
| `dataContract` | Optional note about expected input |

### Position

```json
{ "x": 330, "y": 118, "width": 100, "height": 16 }
```

Units are PDF points. Origin is top-left (easy for overlays; convert to PDF bottom-left when drawing if needed).

Coords in the sample are approximate. Real ones should be measured off the official PDF.

### Data binding

| Kind | When |
|------|------|
| `path` | Pull a nested value, e.g. `amounts.federal.wages` |
| `literal` | Fixed value (mostly used inside conditionals) |
| `concat` | Join pieces - name, address |
| `conditional` | Only bind when something is present (e.g. allocated tips) |

Paths support dots, indexes (`box12[0].code`), and `$item.*` inside repeats.

If a path is missing, you can attach `{ "op": "default", "value": ... }`.

Conditions used: `truthy`, `exists`.

### Format

| Type | What it does |
|------|----------------|
| `text` | Optional uppercase, maxLength, clip/ellipsis |
| `currency` | Commas, cents, optional `$` |
| `ssn` | Digits -> `123-45-6789` |
| `ein` | Digits -> `12-3456789` |
| `checkbox` | Map true-ish values to `X` |

`overflow` on a field (`clip` / `wrap` / `shrink-to-fit`) is a hint for the print layer. The resolver itself truncates text when `maxLength` is set.

### Repeats

```json
{
  "id": "box_12_codes",
  "itemsPath": "box12",
  "stride": { "x": 0, "y": 22 },
  "maxItems": 4,
  "overflowStrategy": "clip",
  "fields": []
}
```

Item `i` lands at `baseBox + i * stride`.

If there are more items than `maxItems`:
- `clip` - take the first N
- `error` - throw

---

## Sample data

`examples/sample-tax-data.json` is a small return with nested `wageStatements[]`.

The W-2 annotations resolve against **one** wage statement, not the whole return. Paths stay short, and you can reuse the same annotation file for every W-2 in the return.

---

## Resolver

`src/resolve.ts` does the obvious loop:

1. Load annotations + data
2. Resolve each field's binding
3. Format it
4. For repeats, offset boxes and resolve with `$item` context
5. Return `{ fieldId, box, displayValue, ... }[]`

```bash
npm install
npm run resolve
```

---

## Edge cases I handled

| Situation | How |
|-----------|-----|
| Missing values | `default` or `conditional` |
| Long text | `maxLength` + clip/ellipsis |
| SSN / EIN | Strip non-digits, add hyphens |
| Checkboxes | Configurable `trueValues` |
| Extra Box 12 / state rows | `maxItems` + clip or error |
| New tax year | New annotation file |

---

## What I'd add later

- Pull real box coords from the PDF or a small visual editor
- Validate annotation JSON (and tax payloads) with Zod in CI
- Simple expressions for computed boxes (`wages - deferrals`)
- Spill extra rows onto a continuation page
- More format types (date, percent) if another form needs them

---

## Files

| Path | Role |
|------|------|
| `src/schema.ts` | Types |
| `src/resolve.ts` | Resolver + CLI |
| `examples/w2-2024.annotations.json` | W-2 example |
| `examples/sample-tax-data.json` | Sample nested data |
| `docs/SPEC.md` | This file |
| `README.md` | How to run it |
