/**
 * Tax form annotation schema.
 * Each field maps nested data to a box on the form (position + binding + format).
 */

export type CoordinateUnit = "pt";
export type Origin = "top-left";

export interface PageSize {
  width: number;
  height: number;
  unit: CoordinateUnit;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageDefinition {
  pageNumber: number;
  label?: string;
  size: PageSize;
}

/** Paths like employee.ssn, box12[0].code, or $item.code inside a repeat */
export type DataPath = string;

export type FormatType = "text" | "currency" | "ssn" | "ein" | "checkbox";

export interface CurrencyFormatOptions {
  showSymbol?: boolean;
  showCents?: boolean;
  showCommas?: boolean;
  emptyAs?: string;
}

export interface CheckboxFormatOptions {
  trueValues?: Array<boolean | string | number>;
  mark?: "X";
}

export interface TextFormatOptions {
  uppercase?: boolean;
  maxLength?: number;
  truncateWith?: "ellipsis" | "clip";
}

export interface FieldFormat {
  type: FormatType;
  align?: "left" | "center" | "right";
  verticalAlign?: "top" | "middle" | "bottom";
  fontSizePt?: number;
  currency?: CurrencyFormatOptions;
  checkbox?: CheckboxFormatOptions;
  text?: TextFormatOptions;
}

export type DataBinding =
  | PathBinding
  | LiteralBinding
  | ConcatBinding
  | ConditionalBinding;

export interface PathBinding {
  kind: "path";
  path: DataPath;
  transforms?: DefaultTransform[];
}

export interface LiteralBinding {
  kind: "literal";
  value: string | number | boolean | null;
}

export interface ConcatBinding {
  kind: "concat";
  parts: DataBinding[];
  separator?: string;
}

export interface ConditionalBinding {
  kind: "conditional";
  when: Condition;
  then: DataBinding;
  else?: DataBinding;
}

export type Condition =
  | { op: "truthy"; path: DataPath }
  | { op: "exists"; path: DataPath };

/** Used when the path value is missing or empty */
export type DefaultTransform = { op: "default"; value: unknown };

export type OverflowBehavior = "clip" | "wrap" | "shrink-to-fit";

export interface FieldAnnotation {
  id: string;
  label: string;
  boxCode?: string;
  page: number;
  box: BoundingBox;
  data: DataBinding;
  format: FieldFormat;
  overflow?: OverflowBehavior;
}

export interface RepeatRegion {
  id: string;
  label: string;
  page: number;
  itemsPath: DataPath;
  stride: { x: number; y: number };
  maxItems: number;
  overflowStrategy?: "clip" | "error";
  fields: FieldAnnotation[];
}

export interface FormAnnotationDocument {
  schemaVersion: "1.0.0";
  formId: string;
  formRevision: string;
  title: string;
  description?: string;
  coordinateSystem: {
    unit: CoordinateUnit;
    origin: Origin;
  };
  pages: PageDefinition[];
  fields: FieldAnnotation[];
  repeats?: RepeatRegion[];
  dataContract?: {
    rootDescription: string;
    examplePath: string;
  };
}

export interface ResolvedField {
  fieldId: string;
  page: number;
  box: BoundingBox;
  format: FieldFormat;
  rawValue: unknown;
  displayValue: string;
  overflow: OverflowBehavior;
}
