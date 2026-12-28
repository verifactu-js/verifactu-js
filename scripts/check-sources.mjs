#!/usr/bin/env node
/**
 * Compara `docs/reference` con lo que la AEAT, el BOE y el W3C publican **hoy**.
 *
 * `reference-manifest.mjs --check` solo demuestra que nuestras copias no se han tocado. Con eso,
 * el RDL 43/2026 cambió los plazos del RD 1007/2023 y nada avisó.
 *
 *   node scripts/check-sources.mjs
 *
 * Códigos de salida, como en el CLI: `0` todo igual, `1` algún documento ha cambiado, `2` no se ha
 * podido comprobar alguno. No poder comprobarlo no es que esté bien.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'docs/reference';
const { files } = JSON.parse(readFileSync(join(DIR, 'sources.json'), 'utf8'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function comprobar([nombre, { url }]) {
  try {
    const respuesta = await fetch(url, { signal: AbortSignal.timeout(45_000) });
    if (!respuesta.ok) return { nombre, url, estado: 'error', detalle: `HTTP ${respuesta.status}` };

    const publicado = Buffer.from(await respuesta.arrayBuffer());
    // Una página de error servida con un 200 no es una versión nueva del documento.
    const tipo = respuesta.headers.get('content-type') ?? '';
    if (tipo.includes('text/html')) {
      return { nombre, url, estado: 'error', detalle: 'ha llegado HTML en vez del documento' };
    }

    const igual = sha256(publicado) === sha256(readFileSync(join(DIR, nombre)));
    const fecha = respuesta.headers.get('last-modified') ?? 'sin fecha';
    return { nombre, url, estado: igual ? 'igual' : 'cambiado', detalle: fecha };
  } catch (error) {
    return { nombre, url, estado: 'error', detalle: String(error) };
  }
}

const resultados = await Promise.all(Object.entries(files).map(comprobar));
const cambiados = resultados.filter((r) => r.estado === 'cambiado');
const errores = resultados.filter((r) => r.estado === 'error');

for (const r of cambiados) console.error(`CAMBIADO  ${r.nombre} (${r.detalle})\n          ${r.url}`);
for (const r of errores) console.error(`NO SE SABE  ${r.nombre}: ${r.detalle}\n            ${r.url}`);

const iguales = resultados.length - cambiados.length - errores.length;
console.log(`[sources] ${iguales} de ${resultados.length} documentos siguen siendo los publicados.`);

if (cambiados.length > 0) {
  console.error(
    '\nLee qué ha cambiado antes de sustituir nada. Después: descarga el fichero, actualiza ' +
      'sources.json y ejecuta `pnpm manifest`.',
  );
}

process.exitCode = cambiados.length > 0 ? 1 : errores.length > 0 ? 2 : 0;
