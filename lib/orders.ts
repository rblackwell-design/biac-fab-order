export type OrderRow = {
  id: string;
  code: string;
  job: string;
  job_num: string;
  input_by: string;
  ordered_by: string;
  need: string;
  pri: string;
  notes: string;
  items: unknown;
  status: string;
  pg_start: number | null;
  pg_end: number | null;
  chk: unknown;
  cut_by: string;
  assm_by: string;
  checked_by: string;
  created_at: string | number;
  updated_at: string | number;
  created_by: string;
};

export function jobKey(job: string, jobNum: string): string {
  const num = (jobNum || "").trim();
  if (num) return "#" + num.toLowerCase();
  return "n:" + (job || "").trim().toLowerCase();
}

export function pageSpan(items: unknown): number {
  const n = Array.isArray(items) ? items.length : 0;
  return Math.max(1, Math.ceil(n / 8));
}

export function nextJobPage(
  orders: { id: string; job: string; job_num: string; pg_start: number | null; pg_end: number | null; items: unknown }[],
  job: string,
  jobNum: string,
  excludeId?: string,
): number {
  const key = jobKey(job, jobNum);
  let used = 0;
  for (const o of orders) {
    if (excludeId && o.id === excludeId) continue;
    if (jobKey(o.job, o.job_num) !== key) continue;
    used += o.pg_start && o.pg_end ? o.pg_end - o.pg_start + 1 : pageSpan(o.items);
  }
  return used + 1;
}

export function makeCode(job: string, pgStart: number, pgEnd: number, now = new Date()): string {
  const jobPart = (job || "JOB").toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 16) || "JOB";
  const mmdd = `${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  const pg = pgEnd > pgStart ? `${pgStart}-${pgEnd}` : String(pgStart);
  return `${mmdd}-${jobPart}-PG${pg}`;
}

export function publicOrder(row: OrderRow) {
  return {
    id: row.id,
    code: row.code,
    job: row.job,
    jobNum: row.job_num,
    inputBy: row.input_by,
    by: row.ordered_by,
    need: row.need,
    pri: row.pri,
    notes: row.notes,
    items: row.items,
    status: row.status,
    pgStart: row.pg_start,
    pgEnd: row.pg_end,
    chk: row.chk || {},
    cutBy: row.cut_by,
    assmBy: row.assm_by,
    checkedBy: row.checked_by,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    createdBy: row.created_by,
  };
}

const STATUSES = new Set(["new", "in-progress", "done"]);

export function cleanText(value: unknown, max: number): string {
  return String(value ?? "").trim().slice(0, max);
}

export function validStatus(value: unknown): string | null {
  const s = String(value ?? "");
  return STATUSES.has(s) ? s : null;
}

export function sanitizeItems(raw: unknown): unknown[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 64) return null;
  const json = JSON.stringify(raw);
  if (json.length > 400_000) return null;
  return raw;
}
