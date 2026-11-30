import { XMLParser } from "fast-xml-parser";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
});

export function parseXml(xml: string): Record<string, unknown> {
  return parser.parse(xml) as Record<string, unknown>;
}

/** Always returns an array, whether the node is missing, single or repeated. */
export function arr<T = any>(v: T | T[] | undefined | null): T[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

/** Text of a node that may carry attributes ({"#text": "..."}). */
export function text(v: unknown): string {
  if (v === undefined || v === null) return "";
  if (typeof v === "object" && v !== null && "#text" in v) return String((v as Record<string, unknown>)["#text"]);
  return String(v);
}
