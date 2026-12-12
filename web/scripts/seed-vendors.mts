/**
 * Adds the sample sellers (100 data-cleaning, 100 laptop) to the database. Safe to run again: nothing is added twice.
 * Run from web/:  npm run seed
 * Uses DATABASE_URL if set (in the shell or .env.local), else the local folder (stop the dev server first).
 * The app must run with DEMO_MODE=1, otherwise it deletes these sellers on its next request.
 */
import { seedDemoMarket, seedLaptopMarket } from "@/lib/demo-market";
import { withDb } from "@/lib/market-store";

const added = await withDb((db, touch) => {
  const now = Date.now();
  const n = { data: seedDemoMarket(db, now), laptop: seedLaptopMarket(db, now) };
  touch();
  return { ...n, sellers: db.services.length };
});

console.log(`Added ${added.data} data-cleaning and ${added.laptop} laptop sellers. ${added.sellers} listings in ${process.env.DATABASE_URL ? "your PostgreSQL database" : "the local database"}.`);
process.exit(0);
