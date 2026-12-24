import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseDate, parseMass, parseMoney, review, week } from "./assets/calc.js";

const { prices } = JSON.parse(await readFile(new URL("data/prices.json", import.meta.url), "utf8"));
const calc = (agreed, trip, more) => review({ agreed, trip, price: 1000, kg: 40000, ...more }, prices);

// Ejemplos publicados en las preguntas frecuentes del Ministerio de Transportes.
test("coincide con los ejemplos del Ministerio", () => {
  const a = calc("2025-10-01", "2026-03-15"), b = calc("2025-10-01", "2026-04-10"), c = calc("2025-10-01", "2026-04-19"), d = calc("2025-10-01", "2026-07-06");
  assert.deepEqual([a.before, a.after, a.g.toFixed(2)], [1.4127, 1.83679, "0.30"]);
  assert.deepEqual([b.before, b.after.toFixed(4), b.g.toFixed(3)], [0.78852, "1.3834", "0.754"]);
  assert.deepEqual([c.before.toFixed(5), c.after, c.g.toFixed(3)], ["1.11852", 1.64335, "0.469"]);
  assert.equal(d.c, 0.4);
});
test("cada norma empieza el día que toca", () => {
  const rule = (trip) => calc("2025-10-01", trip).rule;
  assert.deepEqual(["2026-03-21", "2026-03-22", "2026-04-15", "2026-04-16", "2026-06-30", "2026-07-01"].map(rule), ["Orden FOM/1882/2012", "RDL 7/2026", "RDL 7/2026", "RDL 9/2026", "RDL 9/2026", "RDL 18/2026"]);
});
test("la semana va de martes a lunes", () => {
  assert.deepEqual(["2026-04-13", "2026-04-14", "2026-04-20"].map(week), ["2026-04-13", "2026-04-20", "2026-04-20"]);
});
test("coeficientes por vehículo desde julio", () => {
  const c = (kg, works) => calc("2025-10-01", "2026-09-01", { kg, works }).c;
  assert.deepEqual([c(40000), c(20000), c(19999), c(3501), c(3500), c(40000, true), c(3500, true)], [0.4, 0.4, 0.3, 0.3, 0.2, 0.3, 0.2]);
});
test("calcula el importe, también a la baja", () => {
  const up = calc("2025-10-01", "2026-04-19");
  assert.equal(up.change, Math.round(1000 * (1.64335 / 1.118521 - 1) * 0.4 * 100) / 100);
  assert.ok(calc("2026-09-28", "2026-12-14").change < 0);
  assert.equal(calc("2025-10-01", "2026-04-19", { charged: 50 }).pending, Math.round((up.change - 50) * 100) / 100);
});
test("el umbral solo afecta a viajes sueltos", () => {
  const small = { agreed: "2026-10-12", trip: "2026-10-26" };
  assert.equal(calc(small.agreed, small.trip, { continuous: false }).applies, false);
  assert.equal(calc(small.agreed, small.trip, { continuous: false }).change, 0);
  assert.notEqual(calc(small.agreed, small.trip).change, 0);
});
test("explica lo que no puede calcular", () => {
  assert.match(calc("2026-01-10", "2026-12-20").error, /aún no ha publicado/);
  assert.match(calc("2026-05-10", "2026-05-01").error, /después del viaje/);
  assert.match(calc("2018-05-10", "2026-05-01").error, /desde 2019/);
  assert.match(calc("2025-10-01", null).error, /fecha del viaje/);
  assert.match(calc("2024-01-10", "2024-05-01").error, /desde 2025/);
});
test("lee fechas, importes y masas como los escribe la gente", () => {
  assert.deepEqual([46127, "15/04/2026", "15-4-26", "2026-04-15", "2026-04-15T00:00:00", "15/04/2026 10:30", "31/02/2026", "hola", ""].map(parseDate), ["2026-04-15", "2026-04-15", "2026-04-15", "2026-04-15", "2026-04-15", "2026-04-15", null, null, null]);
  assert.deepEqual(["1.250,50 €", "1250,5", "1.250", "1250.50", "1,250.50", 1250.5, "abc", ""].map(parseMoney), [1250.5, 1250.5, 1250, 1250.5, 1250.5, 1250.5, null, null]);
  assert.deepEqual([40, "40 t", "40.000 kg", 3500, "3,5", ""].map(parseMass), [40000, 40000, 40000, 3500, 3500, null]);
});
