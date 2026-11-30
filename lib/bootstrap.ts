import { isEmpty, tx } from "./db";
import { seed } from "./seed";

/** Loads the demo data the first time the app starts on an empty database. */
export function ensureSeeded(): void {
  if (isEmpty()) tx(() => seed());
}
