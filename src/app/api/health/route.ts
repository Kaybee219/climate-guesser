import { connection } from "next/server";
import { getDataset } from "@/server/dataset";
import { getDb } from "@/server/db";

/** Liveness + readiness: database reachable and dataset loaded. No user data. */
export async function GET() {
  await connection();
  try {
    getDb().prepare("SELECT 1").get();
    const { meta, cities } = getDataset();
    return Response.json(
      { ok: true, dataset: meta.datasetVersion, cities: cities.length, fixture: meta.fixture },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
