/** Nombre de comercio legible a partir de lo que manda el banco.
 *  "COMPRA TARJ. 1234XXXXXXXX9999 BAR LA PLACA-BADALONA" → "Bar la Placa"
 *  "MERCADONA SA" → "Mercadona" · "Netflix" se queda igual. */
const PREFIX = /^(?:anul\.?\s*)?(?:compra\s+tarj(?:eta)?\.?|compra\s+en|pago\s+(?:con\s+)?tarjeta(?:\s+en)?|pago\s+tpv|pago\s+de|pago\s+a|recibo(?:\s+de)?|cargo\s+(?:recibo\s+)?|card\s+payment(?:\s+to)?|bizum\s+purchase\s+at:?|revert\s+of:?|devolucion(?:\s+tar\.?)?|to)\s+/i;
const LEGAL = /[\s,.]+(?:s\.?a\.?r\.?l\.?|s\.?\s?a\.?\s?u?|s\.?\s?l\.?\s?u?|s\.?\s?l\.?|s\.?\s?a\.?|inc|ltd|llc|gmbh|b\.?v\.?|s\.?c\.?|slne|eu)\.?$/i;
const SMALL = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'en', 'a', 'al', 'i', 'les', 'dels', 'd']);

function titleCase(s: string): string {
  return s
    .toLocaleLowerCase('es')
    .split(/(\s+)/)
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toLocaleUpperCase('es') + w.slice(1)))
    .join('');
}

export function cleanMerchant(raw: string): string {
  let s = (raw || '').trim();
  if (!s) return '';
  for (let i = 0; i < 3; i++) s = s.replace(PREFIX, '');
  s = s
    .replace(/\b\d{4}[x*]{4,}\d{0,4}\b/gi, ' ')     // tarjeta enmascarada
    .replace(/\b\d{2}[./]\d{2}(?:[./]\d{2,4})?\b/g, ' ') // fechas
    .replace(/\s+/g, ' ')
    .trim();
  // Sabadell añade «-CIUDAD» al final del comercio
  s = s.replace(/\s*-\s*[A-ZÀ-Ü' ]{3,}$/u, '').trim();
  for (let i = 0; i < 3; i++) s = s.replace(LEGAL, '').trim();
  s = s.replace(/[\s*#\-.,]+$/, '').trim();
  if (!s) return (raw || '').trim();
  // Solo se retoca lo que viene TODO EN MAYÚSCULAS; «iCloud» o «Netflix» se respetan.
  // Siglas sueltas (TMB, BBVA, EMT) se quedan como están.
  if (/^[A-ZÀ-Ü0-9&]{2,4}$/u.test(s)) return s;
  return s === s.toLocaleUpperCase('es') ? titleCase(s) : s;
}

export function merchantName(t: { counterparty?: string | null; description?: string | null }): string {
  return cleanMerchant(t.counterparty || t.description || '') || 'Movimiento';
}

export function initial(name: string): string {
  return (name.match(/\p{L}|\p{N}/u)?.[0] ?? '·').toUpperCase();
}
