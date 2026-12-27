// Applies pending schema migrations: npm run migrate
// The app also does this on start; use this to prepare a database beforehand.
import { migrate } from "../lib/migrate";
import { closeDb } from "../lib/db";

migrate()
  .then((applied) => console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Database is up to date"))
  .finally(closeDb)
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
