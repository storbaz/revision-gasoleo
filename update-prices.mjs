// Descarga el Excel semanal del Ministerio y actualiza data/prices.json. Uso: node update-prices.mjs
import { readFile, writeFile } from "node:fs/promises";
import { readXlsx } from "./assets/xlsx.js";
import { parseDate } from "./assets/calc.js";

const page = "https://www.transportes.gob.es/transporte-terrestre/servicios-al-transportista/indice-de-variacion-semanal-de-los-precios-medios-del-gasoleo-en-espana";
const file = new URL("data/prices.json", import.meta.url);
const get = async (url) => {
  const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; precios-gasoleo/1.0)" }, signal: AbortSignal.timeout(45000) });
  if (!res.ok) throw new Error(`${res.status} en ${url}`);
  return res;
};
const link = /href="([^"]*preciogasoleosemanal[^"]*\.xlsx)"/i.exec(await (await get(page)).text())?.[1];
if (!link) throw new Error("No encuentro el Excel semanal en la página del Ministerio");
const buffer = await (await get(new URL(link, page))).arrayBuffer();

const round = (n) => Math.round(n * 1e6) / 1e6;
const weekly = await readXlsx(buffer, "PRECIOS_DEL_GASOLEO"), reference = await readXlsx(buffer, "PRECIOS DE REFERENCIA");
const isDate = (cell) => typeof cell === "number" && cell > 43000 && cell < 60000;
const refs = new Map(reference.flatMap((row) => { const i = row.findIndex(isDate); return i < 0 ? [] : [[parseDate(row[i]), row.slice(i + 1, i + 3)]]; }));
const prices = {};
for (const row of weekly) {
  const i = row.findIndex(isDate), date = i < 0 ? null : parseDate(row[i]), pvp = row[i + 1], pai = row[i + 6], [heavy, light] = refs.get(date) ?? [];
  if (!date || date < "2019-01-01" || !pvp) continue;
  if (new Date(date).getUTCDay() !== 1) throw new Error(`Fecha inesperada: ${date}`);
  if (![pvp, pai, heavy, light].every((n) => typeof n === "number" && n > 0.3 && n < 5)) {
    console.log(`Semana sin datos completos, no se guarda: ${date}`);
    continue;
  }
  prices[date] = [pvp, pai, heavy, light].map(round);
}
const old = JSON.parse(await readFile(file, "utf8").catch(() => '{"prices":{}}')), last = Object.keys(prices).at(-1);
if (Object.keys(prices).length < Object.keys(old.prices).length) throw new Error("El Excel nuevo trae menos semanas que el guardado");
const changed = Object.keys(old.prices).filter((d) => JSON.stringify(old.prices[d]) !== JSON.stringify(prices[d]));
if (changed.length) console.log(`El Ministerio ha corregido: ${changed.join(", ")}`);
await writeFile(file, `${JSON.stringify({ source: new URL(link, page).href, last, prices }).replace(/("\d{4}-\d\d-\d\d":)/g, "\n$1")}\n`);
console.log(`${Object.keys(prices).length} semanas, hasta ${last}`);
