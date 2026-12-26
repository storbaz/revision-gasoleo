// Uso: node build.mjs (antes, node update-prices.mjs para traer los precios de la semana)
import { cp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url)), dist = path.join(root, "dist");
const site = { url: "https://gasoleo.storbaz.com/", contact: "info@storbaz.com", analytics: "5cc4a79a63cc4a59b8ed8801cb92a7f7" };
const { prices, last } = JSON.parse(await readFile(path.join(root, "data/prices.json"), "utf8"));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (n, d) => n.toFixed(d).replace(".", ",");
const day = (date) => date.split("-").reverse().join("/");
const boe = { law: "https://www.boe.es/buscar/act.php?id=BOE-A-2009-18004", april: "https://www.boe.es/buscar/act.php?id=BOE-A-2026-8283", july: "https://www.boe.es/diario_boe/txt.php?id=BOE-A-2026-14112", january: "https://www.boe.es/diario_boe/txt.php?id=BOE-A-2026-26787" };
const ministry = "https://www.transportes.gob.es/transporte-terrestre/servicios-al-transportista/indice-de-variacion-semanal-de-los-precios-medios-del-gasoleo-en-espana";
const questions = "https://www.transportes.gob.es/transporte-terrestre/preguntas-frecuentes-faq/revision-del-precio-del-transporte-por-carretera-en-funcion-de-la-variacion-del-precio-del-combustible";

const title = "Cláusula del gasóleo: calcula todos tus viajes a la vez";
const description = "Abre el Excel con tus portes y calcula la revisión del precio del transporte por el gasóleo en cada viaje, con la fórmula y los precios oficiales de 2026.";
const sample = `Referencia\tFecha viaje\tPrecio\tPactado el\tMMA\tContrato
Zaragoza\t10/03/2026\t780,00\t12/01/2026\t40000\tcontinuado
Valencia\t21/05/2026\t640,00\t12/01/2026\t40000\tcontinuado
Sevilla\t08/09/2026\t1.150,00\t12/01/2026\t40000\tcontinuado
Getafe\t05/10/2026\t310,00\t02/03/2026\t12000\tcontinuado
Bilbao\t10/12/2026\t920,00\t21/09/2026\t40000\tsuelto`;

const eras = [
  ["Hasta el 21/03/2026", "Precio en surtidor, con IVA", "0,3", "Orden FOM/1882/2012"],
  ["Del 22/03 al 15/04/2026", "Precio antes de impuestos", "0,3", "RDL 7/2026"],
  ["Del 16/04 al 30/06/2026", "Precio sin IVA", "0,3 a 0,5, según el precio antes de impuestos", "RDL 9/2026"],
  ["Desde el 01/07/2026", "Precio sin IVA", "0,3 a 0,5, según el precio sin IVA", "RDL 18/2026"],
];
const coefficients = [
  ["20 t o más", "Menos de 1,18: 0,3", "Desde 1,18: 0,4", "Desde 1,73: 0,5"],
  ["Más de 3,5 t y menos de 20 t", "Menos de 1,28: 0,2", "Desde 1,28: 0,3", "Desde 2,13: 0,4"],
  ["De obras, más de 3,5 t", "Menos de 1,08: 0,2", "Desde 1,08: 0,3", "Desde 1,78: 0,4"],
  ["Hasta 3,5 t", "Menos de 1,08: 0,1", "Desde 1,08: 0,2", "Desde 2,33: 0,3"],
];
const faq = [
  ["¿Es obligatorio revisar el precio?", "Sí. La ley obliga a subirlo o bajarlo cuando cambia el gasóleo y a poner la diferencia desglosada en la factura. Un pacto en contra es nulo."],
  ["¿Las ayudas al gasóleo reducen el ajuste?", "No. El Real Decreto-ley 49/2026, en vigor desde el 23 de diciembre, prohíbe tener en cuenta las ayudas aprobadas en 2026 y la de enero de 2027, que es de 0,05 € por litro para los vehículos con derecho a gasóleo profesional. Por ejemplo, en un porte de 1.000 €, si el gasóleo ha subido un 10 % y el coeficiente es 0,4, el ajuste es de 40 €, cobre o no la ayuda el transportista."],
  ["¿Cambia la fórmula en enero de 2027?", "No. El Real Decreto-ley 49/2026 no modifica la fórmula de julio y deja en cero la devolución del gasóleo profesional hasta el 31 de enero de 2027."],
  ["¿Y si mi cliente se niega?", "Es una infracción, con multas de 401 a 6.000 € según el precio del transporte. El transportista tiene que probar que emitió la factura con el ajuste desglosado y que el cliente la rechazó, pidió cambiarla o impidió emitirla."],
  ["¿Qué diferencia hay entre un viaje suelto y un contrato continuado?", "En un viaje suelto se revisa si el gasóleo ha variado un 5 % o más, o el umbral menor que pactarais por escrito. En un contrato continuado se revisa además en cada periodo de facturación, aunque la variación sea menor."],
  ["¿Qué fecha pongo como fecha del pacto?", "La del día en que acordasteis el precio. Si después lo renegociasteis, la del último acuerdo."],
  ["¿Y si cobro una parte fija y otra variable?", "Según el Ministerio, la revisión se aplica al precio total, con todos sus conceptos."],
  ["¿Hasta cuándo puedo reclamar?", "Como norma general, un año. El plazo empieza tres meses después de celebrar el contrato, o el día en que pudiste reclamar si fue más tarde. Una reclamación por escrito lo suspende. Si hay mucho dinero en juego, consulta a tu asociación o a un abogado."],
  ["¿Qué pasa si el gasóleo ha bajado?", "Que toca descontar. El cálculo lo muestra en negativo y lo resta del total."],
  ["¿Sirve para viajes internacionales o en Canarias?", "No. La norma española es para transporte dentro de España. En Canarias se usan los precios de las islas, que no están aquí."],
  ["¿Por qué me sale algún céntimo distinto?", "El Ministerio enseña la variación con un decimal y aquí se usan todos. En un porte de 1.000 € la diferencia es de unos céntimos."],
  ["¿Mis viajes salen de mi ordenador?", "No. El archivo se lee y se calcula en tu navegador. Solo contamos visitas y cálculos, sin cookies y sin leer los datos."],
];
const plans = [
  { file: "informe.html", name: "Revisar el último año", price: "29 € una vez", items: ["PDF por cliente, con el cálculo de cada viaje y la norma que se aplica", "Carta para reclamar lo que falta por escrito", "Excel con los resultados"], button: "Me interesa por 29 €" },
  { file: "mensual.html", name: "Tenerlo al día cada mes", price: "15 € al mes", items: ["Anexo con el desglose para cada factura", "Excel con los resultados para tu programa de facturación", "Tus clientes y tarifas guardados en tu ordenador"], button: "Me interesa por 15 € al mes" },
];

const dates = Object.keys(prices), recent = dates.slice(-10).reverse();
const weekRows = recent.map((d) => {
  const before = prices[dates[dates.indexOf(d) - 1]][2], now = prices[d][2], change = (now / before - 1) * 100;
  const from = new Date(Date.parse(d) - 6 * 864e5).toISOString().slice(0, 10);
  return `<tr><th scope="row">${day(from).slice(0, 5)} al ${day(d)}</th><td>${num(now, 3)} €</td><td>${change >= 0.05 ? "+" : ""}${num(change, 1).replace("-0,0", "0,0")} %</td></tr>`;
}).join("");
if (recent.some((d) => prices[d][2] !== prices[d][3])) throw new Error("El precio de referencia vuelve a depender del vehículo: hay que mostrar las dos columnas");

// El navegador solo deja conectar con el contador de visitas: nadie puede sacar los datos de la página.
const shell = ({ title, head, body }) => `<!doctype html>
<html lang="es-ES">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' https://static.cloudflareinsights.com; connect-src https://cloudflareinsights.com; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
${head}
<link rel="icon" href="assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="assets/style.css">
</head>
<body>
<header class="top wrap"><a class="brand" href="index.html">Revisión del gasóleo</a><nav aria-label="Secciones"><a href="index.html#formula">Fórmula</a><a href="index.html#precios">Precios por semana</a><a href="index.html#preguntas">Preguntas</a></nav></header>
<main>${body}</main>
<footer class="wrap"><p>Página independiente, sin relación con el Ministerio. Es una ayuda de cálculo, no asesoramiento jurídico. <a href="mailto:${site.contact}">${site.contact}</a> · <a href="https://storbaz.com/es/">Storbaz</a></p></footer>
<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${site.analytics}"}'></script>
</body>
</html>
`;
const tableOf = (label, heads, rows) => `<div class="scroll" tabindex="0" role="region" aria-label="${esc(label)}"><table><thead><tr>${heads.map((h) => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
const cells = (rows) => rows.map(([first, ...rest]) => `<tr><th scope="row">${esc(first)}</th>${rest.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("");

const body = `
<section class="hero wrap"><h1>Lo que te deben por el gasóleo, viaje a viaje</h1><p class="lede">Abre el Excel con tus portes y mira cuánto te falta por facturar en cada uno, con la fórmula y los precios oficiales. Gratis, y el archivo no sale de tu ordenador.</p>
<noscript><p>El cálculo necesita JavaScript.</p></noscript>
<div class="grid"><form id="tool" hidden>
<div class="open"><span class="file button">Abrir Excel o CSV<input type="file" name="file" accept=".xlsx,.csv,.txt" aria-label="Abrir Excel o CSV"></span><span id="status" role="status"></span><button type="button" id="clear" hidden>Quitar archivo</button><a href="assets/plantilla-viajes.csv" download>Descargar plantilla</a></div>
<label id="paste">O pega aquí las filas, con su cabecera<textarea name="data" spellcheck="false" autocomplete="off">
${sample}</textarea></label>
<fieldset><legend>Para los viajes que no traigan el dato</legend><div class="pair"><label>Precio pactado el<input type="date" name="agreed" min="2019-01-01"></label><label>Masa máxima (MMA)<select name="vehicle"><option value="40000">20 t o más</option><option value="12000">De 7,5 t a menos de 20 t</option><option value="5000">Más de 3,5 t y menos de 7,5 t</option><option value="3500">Hasta 3,5 t</option></select></label><label>Tipo de contrato<select name="contract"><option value="continuado">Continuado</option><option value="suelto">Viaje suelto</option></select></label><label id="threshold" hidden>Umbral pactado, en %<input type="number" name="threshold" value="5" min="0" max="5" step="0.5"></label></div><label class="check"><input type="checkbox" name="works">Son vehículos de obras</label></fieldset>
<details id="columns" hidden><summary>Columnas</summary><div class="pair"></div></details>
</form>
<div class="sign" id="sign"><div aria-live="polite"><p id="label">Te falta por facturar</p><strong id="net">—</strong><p id="detail"></p><small>Sin IVA. Precios oficiales hasta el ${day(last)}.</small></div></div></div>
<div id="result" hidden><div class="scroll" tabindex="0" role="region" aria-label="Resultado por viaje"><table><thead><tr><th scope="col">Viaje</th><th scope="col">Pendiente</th><th scope="col">Precio</th><th scope="col">Gasóleo, €/l</th><th scope="col">Variación</th><th scope="col">Coeficiente</th><th scope="col">Ajuste</th></tr></thead><tbody></tbody></table></div><p class="note" id="more"></p></div></section>
<section class="paid"><div class="wrap"><h2>El documento que respalda la factura</h2><p>Para que sancionen a un cliente que se niega, tienes que probar que emitiste la factura con el ajuste desglosado. Estamos valorando preparar esos documentos a partir de tu Excel. Todavía no existen y no se cobra nada: elige el que te serviría.</p><div class="offers">${plans.map((p) => `<div><span>${esc(p.name)}</span><strong>${esc(p.price)}</strong><ul>${p.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul><a class="button" href="${p.file}" rel="nofollow">${esc(p.button)}</a></div>`).join("")}</div></div></section>
<section class="wrap" id="formula"><h2>La fórmula depende del día del viaje</h2><p class="lede">Ajuste = precio pactado × variación del gasóleo × coeficiente. En 2026 han cambiado tanto el precio que se compara como el coeficiente. Cuenta el día del viaje, aunque el contrato sea anterior.</p>
${tableOf("Fórmula según el día del viaje", ["Día del viaje", "Precio del gasóleo que se compara", "Coeficiente con 20 t o más", "Norma"], cells(eras))}
<p class="note">En vehículos de 7,5 t o más, al precio sin IVA se le resta también la devolución del gasóleo profesional: 0,049 €/l hasta marzo de 2026 y cero desde entonces, al menos hasta el 31 de enero de 2027.</p></section>
<section class="wrap tables"><div><h2>Coeficientes desde julio de 2026</h2>${tableOf("Coeficientes desde julio de 2026", ["Masa máxima", "Bajo", "Medio", "Alto"], cells(coefficients))}<p class="note">Los límites son el precio medio semanal del gasóleo sin IVA, en €/l, en la semana del viaje.</p></div>
<div id="precios"><h2>Precio del gasóleo por semana</h2>${tableOf("Precio del gasóleo por semana", ["Semana", "Sin IVA, por litro", "Cambio"], weekRows)}<p class="note">El Ministerio publica el precio con fecha del lunes y lo aplica a los siete días que terminan ese lunes. Fuente: <a href="${ministry}">Ministerio de Transportes y Movilidad Sostenible</a>, datos hasta el ${day(last)}.</p></div></section>
<section class="wrap split" id="preguntas"><div class="faq"><h2>Preguntas frecuentes</h2>${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</div><div><h2>Fuentes oficiales</h2><ul><li><a href="${boe.law}">Ley 15/2009, artículos 38 y 79</a></li><li><a href="${boe.april}">Real Decreto-ley 9/2026: fórmula de abril y sanciones</a></li><li><a href="${boe.july}">Real Decreto-ley 18/2026: fórmula desde julio</a></li><li><a href="${boe.january}">Real Decreto-ley 49/2026: ayudas y devolución en enero de 2027</a></li><li><a href="${questions}">Preguntas frecuentes del Ministerio, con ejemplos</a></li><li><a href="${ministry}">Precios semanales y calculadora oficial para un viaje</a></li></ul></div></section>
<script type="application/json" id="prices">${JSON.stringify({ prices })}</script>
<script type="module" src="assets/tool.js"></script>`;

const schema = { "@context": "https://schema.org", "@type": "FAQPage", inLanguage: "es-ES", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
const noindex = `<meta name="robots" content="noindex">\n`;
const head = (robots) => `<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${site.url}">
${robots}<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${site.url}">
<meta property="og:type" content="website">
<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, "\\u003c")}</script>`;

// Las visitas a estas páginas miden cuánta gente acepta cada precio, sin cookies ni formularios.
const interest = (p) => `
<section class="wrap thanks"><h1>Gracias por tu interés</h1><p class="lede">«${esc(p.name)}» todavía no existe. Tu visita nos ayuda a decidir si lo hacemos y no se cobra nada.</p><p>Si quieres que te avisemos, escríbenos y cuéntanos cuántos viajes facturas al mes y qué te piden tus clientes para aceptar el ajuste.</p><p><a class="button" href="mailto:${site.contact}?subject=${encodeURIComponent(`Revisión del gasóleo: ${p.price}`)}">Escribir un correo</a></p><p><a href="index.html">Volver al cálculo</a></p></section>`;

await rm(dist, { recursive: true, force: true });
await cp(path.join(root, "assets"), path.join(dist, "assets"), { recursive: true });
await writeFile(path.join(dist, "index.html"), shell({ title, head: head(""), body }));
// Misma página: la dirección cambia aquí tras el primer cálculo propio y debe seguir funcionando al recargar.
await writeFile(path.join(dist, "calculado.html"), shell({ title, head: head(noindex), body }));
for (const p of plans) await writeFile(path.join(dist, p.file), shell({ title: p.name, head: noindex, body: interest(p) }));
// Verificación de Google Search Console: si se borra, se pierde el acceso.
await writeFile(path.join(dist, "google6c0ef78450b6ee60.html"), "google-site-verification: google6c0ef78450b6ee60.html");
await writeFile(path.join(dist, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>${site.url}</loc><lastmod>${last}</lastmod></url>
</urlset>
`);
await writeFile(path.join(dist, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${site.url}sitemap.xml\n`);
console.log(`Construido en ${dist}`);
