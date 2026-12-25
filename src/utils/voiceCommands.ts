export type VoiceAction =
  | {
      type: 'check' | 'uncheck' | 'delete';
      query: string;
    }
  | {
      type: 'updatePrice';
      query: string;
      price: number;
    }
  | {
      type: 'updateQuantity';
      query: string;
      quantity: number;
    }
  | {
      type: 'add';
      name: string;
      quantity: number;
      unitPrice: number;
      categoryHint?: string;
    }
  | {
      type: 'unknown';
      transcript: string;
    };

const WORD_NUMBERS: Record<string, number> = {
  un: 1,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  media: 0.5,
  medio: 0.5,
};

const NUM_PATTERN =
  '(\\d+(?:[.,]\\d+)?|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|medio|media)';

function parseSpokenNumber(raw: string): number | null {
  const clean = raw.trim().toLowerCase().replace(',', '.');
  if (clean in WORD_NUMBERS) return WORD_NUMBERS[clean];
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

function cleanText(text: string): string {
  return text.trim().replace(/[.,;:!?]+$/g, '').trim();
}

export function normalizeForSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/**
 * Simple Spanish singularizer + token matcher so "arenas para gato" matches
 * "Arena para gato NutraPro (bolsa 4 kg)".
 */
export function tokenizeQuery(text: string): string[] {
  const stopWords = new Set(['el', 'la', 'los', 'las', 'de', 'del', 'para', 'por', 'un', 'una', 'en', 'y']);
  return normalizeForSearch(text)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !stopWords.has(t))
    .map((t) => (t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t));
}

export function findBestProductMatch<T extends { name: string }>(
  products: T[],
  query: string
): T | undefined {
  const qNorm = normalizeForSearch(query);
  if (!qNorm) return undefined;

  const exact = products.find((p) => normalizeForSearch(p.name) === qNorm);
  if (exact) return exact;

  const includes = products.find((p) => normalizeForSearch(p.name).includes(qNorm));
  if (includes) return includes;

  const qTokens = tokenizeQuery(query);
  if (qTokens.length === 0) return undefined;

  let best: T | undefined;
  let bestScore = 0;
  for (const p of products) {
    const pTokens = tokenizeQuery(p.name);
    let matches = 0;
    for (const qt of qTokens) {
      if (pTokens.some((pt) => pt === qt || pt.includes(qt) || qt.includes(pt))) {
        matches++;
      }
    }
    const score = matches / qTokens.length;
    if (score > bestScore && score >= 0.6) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}

function parseSingleClause(rawClause: string, contextQuery?: string): VoiceAction {
  const transcript = cleanText(rawClause);
  const lower = transcript.toLowerCase();

  // 1. Uncheck ("desmarca", "quita el tachado de", "destacha")
  const uncheckMatch = lower.match(
    /^(?:desmarca|desmarcar|destacha|destachar|quita(?:r)? el tachado de|qu[íi]tale el tachado a)\s+(?:el |la |los |las )?(.+)$/
  );
  if (uncheckMatch?.[1]) {
    return { type: 'uncheck', query: cleanText(uncheckMatch[1]) };
  }

  // 2. Check ("tacha", "ya compré", "marca")
  const checkMatch = lower.match(
    /^(?:tacha|tachar|marca|marcar|ya compr[eé]|compr[eé]|listo)\s+(?:el |la |los |las )?(.+)$/
  );
  if (checkMatch?.[1]) {
    return { type: 'check', query: cleanText(checkMatch[1]) };
  }

  // 3. Delete
  const deleteMatch = lower.match(
    /^(?:elimina|eliminar|borra|borrar|quita|quitar)\s+(?:el |la |los |las )?(.+)$/
  );
  if (deleteMatch?.[1]) {
    return { type: 'delete', query: cleanText(deleteMatch[1]) };
  }

  // 4. Contextual quantity update ("aumenta a 5 la cantidad", "sube la cantidad a 5", "pon 5")
  const ctxQtyMatch = lower.match(
    new RegExp(
      `^(?:aumenta|aumentar|sube|subir|baja|bajar|cambia|cambiar|pon|poner|ajusta|ajustar)(?:\\s+(?:la\\s+)?cantidad)?\\s+(?:a|en)\\s+${NUM_PATTERN}(?:\\s+la\\s+cantidad)?$`
    )
  );
  if (ctxQtyMatch?.[1] && contextQuery) {
    const qty = parseSpokenNumber(ctxQtyMatch[1]);
    if (qty !== null) {
      return { type: 'updateQuantity', query: contextQuery, quantity: qty };
    }
  }

  // 5. Contextual price update ("cambia el precio a 2.50", "pon el precio en 3")
  const ctxPriceMatch = lower.match(
    /^(?:cambia|cambiar|actualiza|actualizar|pon|poner)\s+(?:el\s+)?precio\s+(?:a|en)\s+\$?(\d+(?:[.,]\d+)?)/
  );
  if (ctxPriceMatch?.[1] && contextQuery) {
    const price = parseSpokenNumber(ctxPriceMatch[1]);
    if (price !== null) {
      return { type: 'updatePrice', query: contextQuery, price };
    }
  }

  // 6. Explicit price update (both orders: "cambia precio de X a 2.5" and "cambia a 2.5 el precio de X")
  const priceMatch = lower.match(
    /^(?:cambia|cambiar|actualiza|actualizar|pon|poner)\s+(?:el\s+)?precio\s+(?:de|del|de la)\s+(.+?)\s+(?:a|en)\s+\$?(\d+(?:[.,]\d+)?)/
  );
  if (priceMatch?.[1] && priceMatch?.[2]) {
    const price = parseSpokenNumber(priceMatch[2]);
    if (price !== null) {
      return { type: 'updatePrice', query: cleanText(priceMatch[1]), price };
    }
  }
  const priceReversedMatch = lower.match(
    /^(?:cambia|cambiar|actualiza|actualizar|sube|subir|baja|bajar|pon|poner)\s+(?:a|en)\s+\$?(\d+(?:[.,]\d+)?)\s+(?:el\s+)?precio\s+(?:de|del|de la)\s+(.+)$/
  );
  if (priceReversedMatch?.[1] && priceReversedMatch?.[2]) {
    const price = parseSpokenNumber(priceReversedMatch[1]);
    if (price !== null) {
      return { type: 'updatePrice', query: cleanText(priceReversedMatch[2]), price };
    }
  }

  // 7. Explicit quantity update (both orders: "aumenta aguacates a 5" and "aumente a 5 la cantidad de aguacates")
  const qtyReversedMatch = lower.match(
    new RegExp(
      `^(?:cambia|cambie|cambiar|actualiza|actualice|actualizar|aumenta|aumente|aumentar|sube|suba|subir|baja|baje|bajar|pon|ponga|poner)\\s+(?:a|en)\\s+${NUM_PATTERN}\\s+(?:la\\s+cantidad\\s+(?:de|del|de la)\\s+|el\\s+n[uú]mero\\s+(?:de|del|de la)\\s+)?(.+)$`
    )
  );
  if (qtyReversedMatch?.[1] && qtyReversedMatch?.[2]) {
    const qty = parseSpokenNumber(qtyReversedMatch[1]);
    if (qty !== null) {
      return { type: 'updateQuantity', query: cleanText(qtyReversedMatch[2]), quantity: qty };
    }
  }
  const qtyMatch = lower.match(
    new RegExp(
      `^(?:cambia|cambie|cambiar|actualiza|actualice|actualizar|aumenta|aumente|aumentar|sube|suba|subir|baja|baje|bajar|pon|ponga|poner)\\s+(?:la\\s+cantidad\\s+(?:de|del|de la)\\s+)?(.+?)\\s+(?:a|en)\\s+${NUM_PATTERN}$`
    )
  );
  if (qtyMatch?.[1] && qtyMatch?.[2]) {
    const qty = parseSpokenNumber(qtyMatch[2]);
    if (qty !== null) {
      return { type: 'updateQuantity', query: cleanText(qtyMatch[1]), quantity: qty };
    }
  }

  // 8. Add product
  const addMatch = transcript.match(
    /^(?:agrega|agregar|añade|añadir|anota|anotar|pon|poner)\s+(.+)$/i
  );
  if (addMatch?.[1]) {
    let rest = cleanText(addMatch[1]);
    let categoryHint: string | undefined;
    let unitPrice = 0;
    let quantity = 1;

    const catMatch = rest.match(/\s+en\s+(?:la\s+categor[íi]a\s+)?(.+)$/i);
    if (catMatch?.[1]) {
      categoryHint = cleanText(catMatch[1]);
      rest = cleanText(rest.slice(0, catMatch.index));
    }

    const addPriceMatch = rest.match(/\s+(?:a|por)\s+\$?(\d+(?:[.,]\d+)?)(?:\s+d[óo]lares?)?$/i);
    if (addPriceMatch?.[1]) {
      const p = parseSpokenNumber(addPriceMatch[1]);
      if (p !== null) unitPrice = p;
      rest = cleanText(rest.slice(0, addPriceMatch.index));
    }

    const addQtyMatch = rest.match(new RegExp(`^${NUM_PATTERN}\\s+(.+)$`, 'i'));
    if (addQtyMatch?.[1] && addQtyMatch?.[2]) {
      const q = parseSpokenNumber(addQtyMatch[1]);
      if (q !== null) {
        quantity = q;
        rest = cleanText(addQtyMatch[2]);
      }
    }

    if (rest) {
      const capitalized = rest.charAt(0).toUpperCase() + rest.slice(1);
      return {
        type: 'add',
        name: capitalized,
        quantity,
        unitPrice,
        categoryHint,
      };
    }
  }

  return { type: 'unknown', transcript };
}

/**
 * Parses single OR compound Spanish voice commands separated by " y ", " luego ", or ",".
 * Example: "desmarca la arena y aumenta a 5 la cantidad" -> [uncheck("arena"), updateQuantity("arena", 5)]
 */
export function parseSpanishVoiceCommands(rawTranscript: string): VoiceAction[] {
  const parts = rawTranscript
    .split(/\s+(?:y|luego|despu[eé]s)\s+|,\s*/i)
    .map((p) => cleanText(p))
    .filter(Boolean);

  const actions: VoiceAction[] = [];
  let lastQuery: string | undefined;

  for (const part of parts) {
    const action = parseSingleClause(part, lastQuery);
    actions.push(action);
    if ('query' in action && action.query) {
      lastQuery = action.query;
    } else if (action.type === 'add') {
      lastQuery = action.name;
    }
  }

  return actions.length > 0 ? actions : [{ type: 'unknown', transcript: rawTranscript }];
}

export function parseSpanishVoiceCommand(rawTranscript: string): VoiceAction {
  return parseSpanishVoiceCommands(rawTranscript)[0];
}
