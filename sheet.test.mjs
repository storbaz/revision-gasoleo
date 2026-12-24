import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { parseText, readTable, toTrips } from "./assets/sheet.js";
import { readXlsx } from "./assets/xlsx.js";

const common = { agreed: "2026-01-12", kg: 40000, works: false, continuous: true, threshold: 5 };
const trips = (text) => toTrips(readTable(parseText(text)), common);

test("reconoce las columnas por su nombre", () => {
  const { map } = readTable(parseText("Albarán\tFecha viaje\tFecha contrato\tImporte (€)\tMMA\tTipo contrato\tGasóleo cobrado\nA1\t01/09/2026\t12/01/2026\t800\t40000\tcontinuado\t10"));
  assert.deepEqual(map, { agreed: 2, charged: 6, trip: 1, mass: 4, contract: 5, price: 3, ref: 0 });
});
test("lee lo pegado de Excel y un CSV con punto y coma", () => {
  const [a] = trips("Ref\tFecha\tPrecio\nV1\t01/09/2026\t1.250,50"), [b] = trips('Cliente;Fecha;Precio\n"Pérez; Hijos";01/09/2026;1250,5');
  assert.deepEqual([a.ref, a.trip, a.price, a.agreed, a.kg], ["V1", "2026-09-01", 1250.5, "2026-01-12", 40000]);
  assert.deepEqual([b.ref, b.price], ["Pérez; Hijos", 1250.5]);
});
test("los datos de la fila mandan sobre los comunes", () => {
  const [a, b] = trips("Fecha\tFecha contrato\tPrecio\tMMA\tContrato\n01/09/2026\t02/03/2026\t500\t12 t\tspot\n02/09/2026\t\t500\t\t");
  assert.deepEqual([a.agreed, a.kg, a.continuous], ["2026-03-02", 12000, false]);
  assert.deepEqual([b.agreed, b.kg, b.continuous], ["2026-01-12", 40000, true]);
});
test("con varias columnas parecidas elige la del viaje y la del precio sin IVA", () => {
  const { map } = readTable(parseText("Nº factura\tFecha factura\tFecha servicio\tPrecio/km\tPrecio gasóleo\tTotal con IVA (€)\tBase imponible\tLitros gasóleo\nF1\t30/09/2026\t01/09/2026\t1,2\t1,48\t968\t800\t120"));
  assert.deepEqual(map, { trip: 2, price: 6, ref: 0 });
});
test("avisa de una masa o un importe que no se entienden", () => {
  const list = trips("Fecha\tPrecio\tMMA\tGasóleo cobrado\n01/09/2026\t500\ttráiler\t\n01/09/2026\t500\t40\tsí\n01/09/2026\t500\t40\t12,5");
  assert.deepEqual(list.map((t) => t.issue.slice(0, 25)), ["No se entiende la masa: e", "No se entiende lo ya cobr", ""]);
  assert.deepEqual([list[2].kg, list[2].charged], [40000, 12.5]);
});
test("salta títulos y totales, pero no filas con errores", () => {
  const list = trips("Viajes de septiembre\n\nRef\tFecha\tPrecio\nV1\t01/09/2026\t500\nV2\tpendiente\t300\n\t\t800");
  assert.deepEqual(list.map((t) => [t.ref, t.trip]), [["V1", "2026-09-01"], ["V2", null]]);
});
test("sin cabecera no adivina columnas", () => {
  const table = readTable(parseText("V1\t01/09/2026\t500"));
  assert.deepEqual([table.map, table.body.length, table.columns[0]], [{}, 1, "Columna 1"]);
});

function zip(files) {
  const parts = [], index = [];
  let at = 0;
  for (const [name, body] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(body)), title = Buffer.from(name), local = Buffer.alloc(30), entry = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt16LE(title.length, 26);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(data.length, 20); entry.writeUInt16LE(title.length, 28); entry.writeUInt32LE(at, 42);
    parts.push(local, title, data); index.push(entry, title); at += 30 + title.length + data.length;
  }
  const dir = Buffer.concat(index), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(index.length / 2, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}
test("lee un .xlsx con textos compartidos, celdas vacías y fechas", async () => {
  const file = zip({
    "xl/workbook.xml": '<workbook><sheets><sheet name="Oculta" sheetId="1" state="hidden" r:id="rId1"/><sheet name="Viajes" sheetId="2" r:id="rId2"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
    "xl/sharedStrings.xml": "<sst><si><t>Fecha</t></si><si><r><t>Pre</t></r><r><t>cio</t></r></si><si><t>P&#233;rez &amp; Hijos</t></si></sst>",
    "xl/worksheets/sheet1.xml": "<worksheet/>",
    "xl/worksheets/sheet2.xml": '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Cliente</t></is></c><c r="B1" t="s"><v>0</v></c><c r="D1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" s="1"><v>46266</v></c><c r="C2" s="1"/><c r="D2"><f>1+1</f><v>1250.5</v></c></row></sheetData></worksheet>',
  });
  const rows = await readXlsx(file);
  assert.deepEqual(rows, [["Cliente", "Fecha", "", "Precio"], ["Pérez & Hijos", 46266, "", 1250.5]]);
  const [trip] = toTrips(readTable(rows), common);
  assert.deepEqual([trip.ref, trip.trip, trip.price], ["Pérez & Hijos", "2026-09-01", 1250.5]);
});
test("avisa si no es un Excel moderno", async () => {
  await assert.rejects(readXlsx(Buffer.from("esto no es un zip, es un archivo cualquiera")), /xlsx/);
});
