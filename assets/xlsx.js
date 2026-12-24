// Lector mínimo de .xlsx: devuelve los valores de una hoja como filas de texto y números. Funciona en el navegador y en Node.
const text = new TextDecoder();
const unescape = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (_, hex, dec, name) => (name ? { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[name] : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(dec))));
const attr = (tag, name) => unescape(new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1] ?? "");
const strings = (xml) => unescape([...xml.replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(""));

function entries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), files = new Map();
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("No es un archivo .xlsx");
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    const [size, nameLength, extra, comment, local] = [view.getUint32(at + 20, true), view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true), view.getUint32(at + 42, true)];
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    files.set(text.decode(bytes.subarray(at + 46, at + 46 + nameLength)), { packed: view.getUint16(at + 10, true) === 8, data: bytes.subarray(start, start + size) });
    at += 46 + nameLength + extra + comment;
  }
  return files;
}

async function open(files, name) {
  const file = files.get(name);
  if (!file) return "";
  if (!file.packed) return text.decode(file.data);
  return new Response(new Blob([file.data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
}

const column = (ref) => [...ref.replace(/\d+/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

export async function readXlsx(buffer, sheetName) {
  const files = entries(new Uint8Array(buffer)), book = await open(files, "xl/workbook.xml"), rels = await open(files, "xl/_rels/workbook.xml.rels");
  const sheets = [...book.matchAll(/<sheet\s[^>]*>/g)].map(([tag]) => ({ name: attr(tag, "name"), id: attr(tag, "r:id"), hidden: /hidden/i.test(attr(tag, "state")) }));
  const sheet = sheetName ? sheets.find((s) => s.name === sheetName) : sheets.find((s) => !s.hidden);
  if (!sheet) throw new Error(sheetName ? `Falta la hoja ${sheetName}` : "El archivo no tiene hojas");
  const target = attr([...rels.matchAll(/<Relationship\s[^>]*>/g)].map((m) => m[0]).find((tag) => attr(tag, "Id") === sheet.id) ?? "", "Target");
  const xml = await open(files, target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  const shared = [...(await open(files, "xl/sharedStrings.xml")).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => strings(m[1]));
  const rows = [];
  for (const [, inner] of xml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const [, tag, content = ""] of inner.matchAll(/<c((?:\s[^>]*?)?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const type = attr(tag, "t"), value = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(content)?.[1], index = attr(tag, "r") ? column(attr(tag, "r")) : row.length;
      row[index] = type === "inlineStr" ? strings(content) : value === undefined ? "" : type === "s" ? shared[Number(value)] : ["str", "d", "e", "b"].includes(type) ? unescape(value) : Number(value);
    }
    rows.push(Array.from(row, (cell) => cell ?? ""));
  }
  return rows;
}
