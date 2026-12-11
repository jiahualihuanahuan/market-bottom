/**
 * Readings, pull notes, and inquiries. Rows are upserted, so a re-run replaces
 * the same day instead of duplicating it. Nothing is deleted.
 */

import { getSql } from "@/lib/db";

export type StoredPoint = { id: string; date: string; value: number };

export async function savePoints(points: StoredPoint[]): Promise<void> {
  const sql = await getSql();
  const clean = points.filter((point) => point.date && Number.isFinite(point.value));
  const size = 200;
  for (let offset = 0; offset < clean.length; offset += size) {
    const slice = clean.slice(offset, offset + size);
    const values: unknown[] = [];
    const rows = slice.map((point, index) => {
      const base = index * 3;
      values.push(point.id, point.date, point.value);
      return `($${base + 1}, $${base + 2}, $${base + 3})`;
    });
    await sql.query(
      `insert into market_point (indicator_id, obs_date, value) values ${rows.join(", ")}
       on conflict (indicator_id, obs_date) do update set value = excluded.value`,
      values,
    );
  }
}

export async function loadPoints(id: string): Promise<{ d: string; v: number }[]> {
  const sql = await getSql();
  const rows = await sql.query<{ obs_date: string; value: number }>(
    "select obs_date::text as obs_date, value from market_point where indicator_id = $1 order by obs_date",
    [id],
  );
  return rows
    .map((row) => ({ d: String(row.obs_date).slice(0, 10), v: Number(row.value) }))
    .filter((point) => Number.isFinite(point.v));
}

export async function savePull(ok: boolean, note: string): Promise<void> {
  const sql = await getSql();
  await sql.query("insert into market_pull (finished_at, ok, note) values (now(), $1, $2)", [ok, note.slice(0, 500)]);
}

export async function saveInquiry(input: { name: string; email: string; message: string }): Promise<void> {
  const sql = await getSql();
  await sql.query("insert into inquiry (name, email, message) values ($1, $2, $3)", [
    input.name,
    input.email,
    input.message,
  ]);
}
