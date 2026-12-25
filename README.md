# Revisión del gasóleo

Calcula la revisión del precio del transporte por carretera según la variación del gasóleo (artículo 38 de la Ley 15/2009) en muchos viajes a la vez, a partir de un Excel, un CSV o filas pegadas. Todo se calcula en el navegador.

```
node update-prices.mjs   # trae los precios semanales del Ministerio a data/prices.json
node --test              # comprueba el cálculo con los ejemplos oficiales
node build.mjs           # genera dist/
node server.mjs          # http://localhost:4182
```

- Los precios se actualizan solos: `.github/workflows/publicar.yml` mira de martes a sábado si el Ministerio ha publicado una semana nueva, repite las pruebas y publica la página en https://gasoleo.storbaz.com/ (dominio propio puesto en los ajustes de Pages del repositorio). Si algo falla, GitHub avisa por correo y sigue publicada la versión anterior.
- La norma depende del día del viaje. Si sale un real decreto-ley nuevo, se añade en `rules` (`assets/calc.js`) y en las tablas de `build.mjs`.
- No se calculan las semanas sin datos en el Excel oficial. No incluye Canarias ni transporte internacional.
- `calculado.html`, `informe.html` y `mensual.html` sirven para medir usos e interés por cada precio. Los productos de pago todavía no existen.
