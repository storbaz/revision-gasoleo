import { parseDate, review } from "./calc.js";
import { fields, parseText, readTable, toTrips } from "./sheet.js";
import { readXlsx } from "./xlsx.js";

const { prices } = JSON.parse(document.querySelector("#prices").textContent);
const form = document.querySelector("#tool"), out = document.querySelector("#result"), { data, file, agreed, vehicle, works, contract, threshold } = form.elements;
const sample = data.value, SHOWN = 300;
let opened = null, table = null, counted = location.pathname.endsWith("/calculado.html");

const el = (tag, text = "", cls = "") => Object.assign(document.createElement(tag), { textContent: text, className: cls });
const euros = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", useGrouping: "always" });
const number = (n, digits) => n.toLocaleString("es-ES", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const signed = (n) => (n > 0 ? "+" : "") + euros.format(n);
const day = (date) => (date ? date.split("-").reverse().join("/") : "—");
const yearAgo = () => { const d = new Date(); d.setFullYear(d.getFullYear() - 1); return d.toISOString().slice(0, 10); };

function load() {
  table = readTable(opened?.rows ?? parseText(data.value));
  const box = document.querySelector("#columns"), missing = fields.some((f) => f.need && table.map[f.id] === undefined);
  box.querySelector("div").replaceChildren(...fields.map((f) => {
    const label = el("label", f.label + (f.need ? "" : " (opcional)")), select = el("select");
    select.append(new Option("No está", ""), ...table.columns.map((name, i) => new Option(name, i)));
    select.value = table.map[f.id] ?? "";
    select.addEventListener("change", () => {
      if (select.value === "") delete table.map[f.id];
      else table.map[f.id] = Number(select.value);
      render();
    });
    label.append(select);
    return label;
  }));
  box.hidden = !table.body.length;
  if (missing) box.open = true;
  render();
}

function row(trip, r) {
  const tr = el("tr"), name = el("th", String(trip.ref) || "Sin referencia");
  name.scope = "row";
  name.append(el("small", day(trip.trip)));
  if (r.error) {
    const td = el("td", r.error, "error");
    td.colSpan = 6;
    tr.append(name, td);
    return tr;
  }
  if (trip.trip < yearAgo()) name.append(el("small", "Más de un año: comprueba si ha prescrito", "warn"));
  const fuel = el("td", `${number(r.before, 3)} → ${number(r.after, 3)}`), change = el("td", r.applies ? signed(r.change) : "No llega al umbral", r.applies ? "" : "quiet"), rate = el("td", number(r.c, 1));
  fuel.append(el("small", `desde el ${day(trip.agreed)}`));
  rate.append(el("small", r.rule));
  tr.append(name, el("td", signed(r.pending), r.pending < 0 ? "down" : "total"), el("td", euros.format(trip.price)), fuel, el("td", `${r.g > 0 ? "+" : ""}${number(r.g * 100, 1)} %`), rate, change);
  return tr;
}

function render() {
  const single = contract.value === "suelto";
  document.querySelector("#threshold").hidden = !single;
  const limit = Number(threshold.value), common = { agreed: parseDate(agreed.value), kg: Number(vehicle.value), works: works.checked, continuous: !single, threshold: limit >= 0 && limit < 5 && threshold.value !== "" ? limit : 5 };
  const ready = fields.every((f) => !f.need || table.map[f.id] !== undefined);
  document.querySelector("#columns summary").textContent = ready ? `Columnas: viaje en «${table.columns[table.map.trip]}» y precio en «${table.columns[table.map.price]}»` : "Columnas";
  const list = ready ? toTrips(table, common).map((trip) => [trip, trip.issue ? { error: trip.issue } : review(trip, prices)]) : [], good = list.filter(([, r]) => !r.error), bad = list.length - good.length;
  const sum = (pick) => good.reduce((n, [, r]) => n + Math.round(pick(r.pending) * 100), 0) / 100, net = sum((n) => n);
  document.querySelector("#label").textContent = !opened && data.value === sample ? "Ejemplo: falta por facturar" : net < 0 ? "A descontar a tus clientes" : "Te falta por facturar";
  document.querySelector("#net").textContent = good.length ? euros.format(Math.abs(net)) : "—";
  const parts = [`${good.length} ${good.length === 1 ? "viaje" : "viajes"}`], down = sum((n) => Math.min(n, 0));
  if (down && net !== down) parts.push(`${signed(sum((n) => Math.max(n, 0)))} al alza y ${signed(down)} a la baja`);
  const old = good.filter(([trip]) => trip.trip < yearAgo()).reduce((n, [, r]) => n + Math.round(r.pending * 100), 0) / 100;
  if (old) parts.push(`${signed(old)} son de hace más de un año y pueden haber prescrito`);
  if (bad) parts.push(`${bad} sin calcular`);
  document.querySelector("#detail").textContent = !table.body.length ? "Pega tus viajes o abre un archivo" : !ready ? "Indica en «Columnas» cuál es la fecha del viaje y cuál el precio" : parts.join(" · ");
  const body = out.querySelector("tbody");
  // Primero lo que no se ha podido calcular, para que se corrija.
  body.replaceChildren(...[...list].sort((a, b) => Boolean(b[1].error) - Boolean(a[1].error)).slice(0, SHOWN).map(([trip, r]) => row(trip, r)));
  out.querySelector(".scroll").hidden = !list.length;
  document.querySelector("#more").textContent = list.length > SHOWN ? `Aquí se ven ${SHOWN} viajes. El total los incluye todos.` : "";
  // El cambio de dirección cuenta un cálculo con datos propios; no se envía ningún dato.
  if (!counted && good.length && (opened || data.value !== sample)) {
    counted = true;
    history.pushState(null, "", "calculado.html");
  }
}

function show(message, error = false) {
  const status = document.querySelector("#status");
  status.textContent = message;
  status.className = error ? "warn" : "";
  document.querySelector("#paste").hidden = Boolean(opened);
  document.querySelector("#clear").hidden = !opened;
}

async function openFile(picked) {
  if (!picked) return;
  try {
    let rows;
    if (/\.xlsx$/i.test(picked.name)) rows = await readXlsx(await picked.arrayBuffer());
    else if (/\.(csv|txt)$/i.test(picked.name)) {
      const bytes = await picked.arrayBuffer();
      // Excel en español suele guardar los CSV en Windows-1252.
      let text;
      try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { text = new TextDecoder("windows-1252").decode(bytes); }
      rows = parseText(text);
    } else throw new Error("Guarda la hoja como .xlsx o .csv y vuelve a abrirla");
    if (!rows.some((r) => r.some((c) => String(c).trim()))) throw new Error("La primera hoja está vacía");
    opened = { rows };
    show(picked.name);
  } catch (error) {
    opened = null;
    show(error.message.startsWith("Guarda") || error.message.startsWith("La primera") ? error.message : "No se ha podido leer el archivo. Prueba a copiar y pegar las filas.", true);
  }
  file.value = "";
  load();
}

file.addEventListener("change", () => openFile(file.files[0]));
document.querySelector("#clear").addEventListener("click", () => { opened = null; show(""); load(); });
form.addEventListener("dragover", (event) => event.preventDefault());
form.addEventListener("drop", (event) => {
  if (!event.dataTransfer.files.length) return;
  event.preventDefault();
  openFile(event.dataTransfer.files[0]);
});
form.addEventListener("submit", (event) => event.preventDefault());
data.addEventListener("input", load);
for (const field of [agreed, vehicle, works, contract, threshold]) field.addEventListener("input", render);
form.hidden = out.hidden = false;
load();
