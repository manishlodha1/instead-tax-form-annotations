/**
 * Resolves annotations + tax data into printable fields (position + formatted value).
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  Condition,
  DataBinding,
  FieldAnnotation,
  FieldFormat,
  FormAnnotationDocument,
  RepeatRegion,
  ResolvedField,
  DefaultTransform,
} from "./schema.js";

export interface ResolveContext {
  root: unknown;
  item?: unknown;
  index?: number;
}

export function getByPath(path: string, ctx: ResolveContext): unknown {
  if (path === "$item") return ctx.item;
  if (path === "$index") return ctx.index;

  let source: unknown;
  let remainder = path;

  if (path.startsWith("$item.")) {
    source = ctx.item;
    remainder = path.slice("$item.".length);
  } else if (path.startsWith("$index")) {
    return ctx.index;
  } else {
    source = ctx.root;
  }

  if (ctx.index !== undefined) {
    remainder = remainder.replace(/\[\$index\]/g, `[${ctx.index}]`);
  }

  const tokens = tokenizePath(remainder);
  let cur: unknown = source;
  for (const token of tokens) {
    if (cur == null) return undefined;
    if (typeof token === "number") {
      if (!Array.isArray(cur)) return undefined;
      cur = cur[token];
    } else {
      if (typeof cur !== "object") return undefined;
      cur = (cur as Record<string, unknown>)[token];
    }
  }
  return cur;
}

function tokenizePath(path: string): Array<string | number> {
  const tokens: Array<string | number> = [];
  const re = /([^[.\]]+)|\[(\d+)\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(path))) {
    if (m[1] !== undefined) tokens.push(m[1]);
    else tokens.push(Number(m[2]));
  }
  return tokens;
}

function applyDefault(value: unknown, transforms?: DefaultTransform[]): unknown {
  const fallback = transforms?.find((t) => t.op === "default");
  if (!fallback) return value;
  if (value === undefined || value === null || value === "") {
    return fallback.value;
  }
  return value;
}

function evalCondition(cond: Condition, ctx: ResolveContext): boolean {
  switch (cond.op) {
    case "exists":
      return getByPath(cond.path, ctx) != null;
    case "truthy":
      return Boolean(getByPath(cond.path, ctx));
  }
}

export function resolveBinding(binding: DataBinding, ctx: ResolveContext): unknown {
  switch (binding.kind) {
    case "literal":
      return binding.value;
    case "path":
      return applyDefault(getByPath(binding.path, ctx), binding.transforms);
    case "concat": {
      const sep = binding.separator ?? "";
      const parts = binding.parts
        .map((p) => resolveBinding(p, ctx))
        .map((v) => (v == null || v === "" ? null : String(v)))
        .filter((v): v is string => v != null);
      return parts.join(sep);
    }
    case "conditional":
      if (evalCondition(binding.when, ctx)) {
        return resolveBinding(binding.then, ctx);
      }
      return binding.else ? resolveBinding(binding.else, ctx) : null;
  }
}

function digitsOnly(value: unknown): string {
  return String(value ?? "").replace(/\D/g, "");
}

export function formatValue(raw: unknown, format: FieldFormat): string {
  if (raw === undefined) return "";

  switch (format.type) {
    case "checkbox": {
      const opts = format.checkbox ?? {};
      const truths = opts.trueValues ?? [true, "Y", "yes", 1];
      const checked = truths.some((t) => t === raw);
      return checked ? opts.mark ?? "X" : "";
    }
    case "currency": {
      const opts = format.currency ?? {};
      if (raw === null || raw === "") return opts.emptyAs ?? "";
      const n = Number(raw);
      if (Number.isNaN(n)) return opts.emptyAs ?? "";
      const showCents = opts.showCents !== false;
      const showCommas = opts.showCommas !== false;
      let body = showCents ? n.toFixed(2) : Math.round(n).toString();
      if (showCommas) {
        const [whole, frac] = body.split(".");
        const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
        body = frac !== undefined ? `${withCommas}.${frac}` : withCommas;
      }
      return (opts.showSymbol ? "$" : "") + body;
    }
    case "ssn": {
      const d = digitsOnly(raw).padStart(9, "0").slice(0, 9);
      return `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}`;
    }
    case "ein": {
      const d = digitsOnly(raw).padStart(9, "0").slice(0, 9);
      return `${d.slice(0, 2)}-${d.slice(2)}`;
    }
    case "text":
    default: {
      if (raw == null) return "";
      let s = String(raw);
      const text = format.text;
      if (text?.uppercase) s = s.toUpperCase();
      if (text?.maxLength != null && s.length > text.maxLength) {
        if (text.truncateWith === "ellipsis") {
          s = s.slice(0, Math.max(0, text.maxLength - 3)) + "...";
        } else {
          s = s.slice(0, text.maxLength);
        }
      }
      return s;
    }
  }
}

function offsetBox(
  box: FieldAnnotation["box"],
  index: number,
  stride: { x: number; y: number }
) {
  return {
    x: box.x + index * stride.x,
    y: box.y + index * stride.y,
    width: box.width,
    height: box.height,
  };
}

function resolveField(
  field: FieldAnnotation,
  ctx: ResolveContext,
  boxOverride?: FieldAnnotation["box"]
): ResolvedField {
  const raw = resolveBinding(field.data, ctx);
  return {
    fieldId: field.id,
    page: field.page,
    box: boxOverride ?? field.box,
    format: field.format,
    rawValue: raw,
    displayValue: formatValue(raw, field.format),
    overflow: field.overflow ?? "clip",
  };
}

function resolveRepeat(region: RepeatRegion, ctx: ResolveContext): ResolvedField[] {
  const items = getByPath(region.itemsPath, ctx);
  if (!Array.isArray(items)) return [];

  if (items.length > region.maxItems && region.overflowStrategy === "error") {
    throw new Error(
      `Repeat "${region.id}" has ${items.length} items but maxItems=${region.maxItems}`
    );
  }

  const limited = items.slice(0, region.maxItems);
  const out: ResolvedField[] = [];

  limited.forEach((item, index) => {
    const itemCtx: ResolveContext = { root: ctx.root, item, index };
    for (const field of region.fields) {
      const placed = offsetBox(field.box, index, region.stride);
      const resolved = resolveField(field, itemCtx, placed);
      resolved.fieldId = `${region.id}[${index}].${field.id}`;
      out.push(resolved);
    }
  });

  return out;
}

export function resolveForm(
  doc: FormAnnotationDocument,
  data: unknown
): ResolvedField[] {
  const ctx: ResolveContext = { root: data };
  const fields = doc.fields.map((f) => resolveField(f, ctx));
  const repeats = (doc.repeats ?? []).flatMap((r) => resolveRepeat(r, ctx));
  return [...fields, ...repeats];
}

function main() {
  const here = dirname(fileURLToPath(import.meta.url));
  const root = join(here, "..");
  const annotations = JSON.parse(
    readFileSync(join(root, "examples/w2-2024.annotations.json"), "utf8")
  ) as FormAnnotationDocument;
  const taxData = JSON.parse(
    readFileSync(join(root, "examples/sample-tax-data.json"), "utf8")
  ) as { wageStatements: unknown[] };

  const statement = taxData.wageStatements[0];
  const resolved = resolveForm(annotations, statement);

  const preview = resolved.map((r) => ({
    id: r.fieldId,
    box: `${r.box.x},${r.box.y} ${r.box.width}x${r.box.height}`,
    value: r.displayValue,
  }));

  console.log(
    `Resolved ${preview.length} fields for ${annotations.formId} (${annotations.formRevision})\n`
  );
  console.table(preview);
}

if (process.argv[1] && /resolve\.(ts|js)$/.test(process.argv[1])) {
  main();
}
