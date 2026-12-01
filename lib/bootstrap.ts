import fs from "node:fs";
import { isEmpty, tx, closeDb, dbPath } from "./db";
import { seed } from "./seed";

/** Loads the demo data the first time the app starts on an empty database. */
export function ensureSeeded(): void {
  if (isEmpty()) tx(() => seed());
}

/** Demo servers only: throws away all data and loads the demo data again. */
export function resetDemo(): void {
  closeDb();
  for (const suffix of ["", "-wal", "-shm"]) fs.rmSync(dbPath() + suffix, { force: true });
  ensureSeeded();
}
