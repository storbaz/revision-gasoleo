import { parseDate, parseMass, parseMoney } from "./calc.js";

const plain = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const isDate = (cell) => parseDate(cell) !== null;

// El orden importa: cada columna se asigna al primer campo que encaja. `best` gana cuando hay varias parecidas.
export const fields = [
  { id: "agreed", label: "Fecha en que se pactó el precio", match: /pactad|pacto|(fecha|dia).*(contrat|tarifa|acuerdo|firma)|contrat.*fecha/ },
  { id: "charged", label: "Ya cobrado por gasóleo", match: /^(?!.*(litro|precio|%|€\/l)).*(gasoil|gasoleo|combustible|ya cobrad|revision)/ },
  { id: "trip", label: "Fecha del viaje", need: true, best: /^(?=.*(fecha|dia)).*(viaje|servicio|carga|transporte|entrega|salida)/, match: /fecha|^dia$|^date$/ },
  { id: "mass", label: "Masa máxima (MMA)", match: /\bmma\b|\bpma\b|masa max|peso max/ },
  { id: "contract", label: "Tipo de contrato", match: /contrato|continuad/ },
  { id: "price", label: "Precio sin IVA", need: true, best: /sin iva|base imp|\bneto\b/, match: /^(?!.*(gasoil|gasoleo|combustible|\bkm)).*(precio|importe|porte|tarifa|base imp|\bneto\b|euros|€)/ },
  { id: "ref", label: "Referencia", match: /ref|albaran|factura|expedicion|pedido|viaje|servicio|cliente|\bn[.ºo°]/ },
];

export function parseText(text) {
  const first = text.split(/\r?\n/).find((line) => line.trim()) ?? "", sep = ["\t", ";", ","].find((s) => first.includes(s)) ?? "\t";
  const rows = [[]];
  let cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep || c === "\n") {
      rows.at(-1).push(cell.trim());
      cell = "";
      if (c === "\n") rows.push([]);
    } else cell += c;
  }
  rows.at(-1).push(cell.trim());
  return rows;
}

// Separa la cabecera de los datos y propone qué columna es cada campo.
export function readTable(all) {
  const rows = all.filter((row) => row.some((cell) => String(cell).trim() !== ""));
  const score = (row) => fields.filter((f) => row.some((cell) => typeof cell === "string" && !isDate(cell) && f.match.test(plain(cell)))).length;
  const at = rows.slice(0, 15).findIndex((row) => score(row) >= 2 && !row.some(isDate)), width = Math.max(0, ...rows.map((r) => r.length));
  const header = at < 0 ? [] : rows[at], body = rows.slice(at + 1), columns = Array.from({ length: width }, (_, i) => String(header[i] ?? "").trim() || `Columna ${i + 1}`);
  const map = {}, used = new Set();
  for (const f of fields) {
    const find = (re) => (re ? columns.findIndex((name, n) => header[n] && !used.has(n) && re.test(plain(name))) : -1), best = find(f.best), i = best >= 0 ? best : find(f.match);
    if (i >= 0) used.add((map[f.id] = i));
  }
  return { columns, body, map };
}

const contracts = [[/contin|fijo|anual|marco|^si$/, true], [/suelto|spot|puntual|unico|^no$|^viaje$/, false]];

// Convierte cada fila en un viaje. Lo que no venga en el archivo sale de los valores comunes.
export function toTrips({ body, map }, common) {
  const cell = (row, id) => (map[id] === undefined ? "" : row[map[id]] ?? "");
  return body.flatMap((row) => {
    const trip = parseDate(cell(row, "trip")), price = parseMoney(cell(row, "price")), own = (id, parse, fallback) => (String(cell(row, id)).trim() === "" ? fallback : parse(cell(row, id)));
    // Filas de totales o notas: sin fecha de viaje y sin referencia.
    if (!trip && !String(cell(row, "trip")).trim() && !String(cell(row, "ref")).trim()) return [];
    const kg = own("mass", parseMass, common.kg), charged = own("charged", parseMoney, 0);
    return [{
      issue: kg === null ? "No se entiende la masa: escribe los kilos" : charged === null ? "No se entiende lo ya cobrado: escribe el importe" : "",
      ref: cell(row, "ref"), trip, price,
      agreed: own("agreed", parseDate, common.agreed),
      kg,
      works: common.works,
      continuous: contracts.find(([re]) => re.test(plain(cell(row, "contract"))))?.[1] ?? common.continuous,
      threshold: common.threshold,
      charged,
    }];
  });
}
