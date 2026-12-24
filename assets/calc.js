const DAY = 864e5;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

export function parseDate(value) {
  if (typeof value === "number") return value > 30000 && value < 70000 ? iso(Date.UTC(1899, 11, 30) + Math.floor(value) * DAY) : null;
  const s = String(value ?? "").trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|[T ])/.exec(s), y, mo, d;
  if (m) [, y, mo, d] = m;
  else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?:$|\s)/.exec(s))) [, d, mo, y] = m;
  else return /^\d{5}$/.test(s) ? parseDate(Number(s)) : null;
  if (y.length === 2) y = `20${y}`;
  const date = new Date(Date.UTC(+y, mo - 1, +d));
  return date.getUTCMonth() === mo - 1 && date.getUTCDate() === +d ? iso(date) : null;
}

export function parseMoney(value) {
  if (typeof value === "number") return value;
  let s = String(value ?? "").replace(/[€\s\u00a0]|EUR/gi, "");
  if (!/^-?[\d.,]*\d[\d.,]*$/.test(s)) return null;
  const comma = s.lastIndexOf(","), dot = s.lastIndexOf(".");
  if (comma > dot) s = s.replace(/\./g, "").replace(",", ".");
  else if (comma >= 0) s = s.replace(/,/g, "");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// Masa máxima en kg. Por debajo de 100 se entiende que son toneladas.
export function parseMass(value) {
  const n = parseMoney(typeof value === "string" ? value.replace(/\s*(kg|tn|t|toneladas)\.?\s*$/i, "") : value);
  return n > 0 ? (n < 100 ? n * 1000 : n) : null;
}

// El Ministerio publica el precio los lunes y lo aplica a la semana que termina ese día (de martes a lunes).
export function week(date) {
  const ms = Date.parse(date);
  return iso(ms + ((8 - new Date(ms).getUTCDay()) % 7) * DAY);
}

export const kind = (kg, works) => (kg <= 3500 ? "D" : works ? "C" : kg >= 20000 ? "A" : "B");
const fixed = { A: 0.3, B: 0.2, C: 0.2, D: 0.1 };
const steps = (limits) => (price, k) => { const [low, a, b] = limits[k]; return low + (price >= a ? 0.1 : 0) + (price >= b ? 0.1 : 0); };
const april = steps({ A: [0.3, 0.85, 1.4], B: [0.2, 0.95, 1.8], C: [0.2, 0.75, 1.45], D: [0.1, 0.7, 1.95] });
const july = steps({ A: [0.3, 1.18, 1.73], B: [0.2, 1.28, 2.13], C: [0.2, 1.08, 1.78], D: [0.1, 1.08, 2.33] });
const PVP = 0, PAI = 1, HEAVY = 2, LIGHT = 3;

// La norma depende del día del viaje, no de la fecha del contrato.
export const rules = [
  { from: "2026-07-01", name: "RDL 18/2026", price: null, c: (row, k, ref) => july(row[ref], k) },
  { from: "2026-04-16", name: "RDL 9/2026", price: null, c: (row, k) => april(row[PAI], k) },
  { from: "2026-03-22", name: "RDL 7/2026", price: PAI, c: (row, k) => fixed[k] },
  { from: "2025-01-01", name: "Orden FOM/1882/2012", price: PVP, c: (row, k) => fixed[k] },
];

const cents = (n) => Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-7) / 100;

export function review({ trip, agreed, price, kg, works = false, continuous = true, threshold = 5, charged = 0 }, prices) {
  if (!trip) return { error: "Falta la fecha del viaje o no se entiende" };
  if (!agreed) return { error: "Falta la fecha en que se pactó el precio" };
  if (!(price > 0)) return { error: "Falta el precio o no se entiende" };
  if (agreed > trip) return { error: "El precio se pactó después del viaje: revisa las fechas" };
  const rule = rules.find((r) => trip >= r.from);
  if (!rule) return { error: "Solo se calculan viajes desde 2025" };
  const weeks = [week(agreed), week(trip)], [before, after] = weeks.map((w) => prices[w]), last = Object.keys(prices).at(-1);
  if (weeks[1] > last) return { error: "El Ministerio aún no ha publicado el precio de esa semana" };
  if (!before) return { error: agreed < "2019-01-01" ? "Solo hay precios de referencia desde 2019" : "El Ministerio no publicó el precio de la semana en que se pactó" };
  if (!after) return { error: "El Ministerio no publicó el precio de esa semana" };
  const ref = kg >= 7500 ? HEAVY : LIGHT, col = rule.price ?? ref, g = after[col] / before[col] - 1;
  const applies = continuous || Math.abs(g) * 100 >= threshold - 1e-9, c = rule.c(after, kind(kg, works), ref);
  const change = applies ? cents(price * g * c) : 0;
  return { rule: rule.name, before: before[col], after: after[col], g, c: Math.round(c * 10) / 10, applies, change, pending: cents(change - charged) };
}
