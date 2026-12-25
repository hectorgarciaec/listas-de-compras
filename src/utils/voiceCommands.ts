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

function parseSpokenNumber(raw: string): number | null {
  const clean = raw.trim().toLowerCase().replace(',', '.');
  if (clean in WORD_NUMBERS) return WORD_NUMBERS[clean];
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

function cleanText(text: string): string {
  return text.trim().replace(/[.,;:!?]+$/g, '').trim();
}

/**
 * Parses natural Spanish voice commands for shopping lists.
 * Examples:
 * - "agrega 2 leches deslactosadas a 1.45 en lácteos"
 * - "tacha el arroz" / "ya compré la leche"
 * - "desmarcar yogurt"
 * - "elimina pan"
 * - "cambia el precio de leche a 1.60"
 * - "cambia la cantidad de huevos a 2"
 */
export function parseSpanishVoiceCommand(rawTranscript: string): VoiceAction {
  const transcript = cleanText(rawTranscript);
  const lower = transcript.toLowerCase();

  // 1. Uncheck
  const uncheckMatch = lower.match(/^(?:desmarca|desmarcar|destacha|destachar|quita el tachado de)\s+(?:el |la |los |las )?(.+)$/);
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
  const deleteMatch = lower.match(/^(?:elimina|eliminar|borra|borrar|quita|quitar)\s+(?:el |la |los |las )?(.+)$/);
  if (deleteMatch?.[1]) {
    return { type: 'delete', query: cleanText(deleteMatch[1]) };
  }

  // 4. Update price
  const priceMatch = lower.match(
    /^(?:cambia|cambiar|actualiza|actualizar|pon|poner)\s+(?:el )?precio\s+(?:de |del |de la )?(.+?)\s+(?:a |en )\$?(\d+(?:[.,]\d+)?)/
  );
  if (priceMatch?.[1] && priceMatch?.[2]) {
    const price = parseSpokenNumber(priceMatch[2]);
    if (price !== null) {
      return { type: 'updatePrice', query: cleanText(priceMatch[1]), price };
    }
  }

  // 5. Update quantity
  const qtyMatch = lower.match(
    /^(?:cambia|cambiar|actualiza|actualizar|pon|poner)\s+(?:la )?cantidad\s+(?:de |del |de la )?(.+?)\s+(?:a |en )(\d+(?:[.,]\d+)?|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|medio|media)/
  );
  if (qtyMatch?.[1] && qtyMatch?.[2]) {
    const qty = parseSpokenNumber(qtyMatch[2]);
    if (qty !== null) {
      return { type: 'updateQuantity', query: cleanText(qtyMatch[1]), quantity: qty };
    }
  }

  // 6. Add product
  const addMatch = transcript.match(
    /^(?:agrega|agregar|añade|añadir|anota|anotar|pon|poner)\s+(.+)$/i
  );
  if (addMatch?.[1]) {
    let rest = cleanText(addMatch[1]);
    let categoryHint: string | undefined;
    let unitPrice = 0;
    let quantity = 1;

    // Extract optional category: "... en lácteos"
    const catMatch = rest.match(/\s+en\s+(?:la\s+categor[íi]a\s+)?(.+)$/i);
    if (catMatch?.[1]) {
      categoryHint = cleanText(catMatch[1]);
      rest = cleanText(rest.slice(0, catMatch.index));
    }

    // Extract optional price: "... a 1.45" or "... por $2.50"
    const addPriceMatch = rest.match(/\s+(?:a|por)\s+\$?(\d+(?:[.,]\d+)?)(?:\s+d[óo]lares?)?$/i);
    if (addPriceMatch?.[1]) {
      const p = parseSpokenNumber(addPriceMatch[1]);
      if (p !== null) unitPrice = p;
      rest = cleanText(rest.slice(0, addPriceMatch.index));
    }

    // Extract optional leading quantity: "2 fundas de leche" / "dos panes"
    const addQtyMatch = rest.match(
      /^(\d+(?:[.,]\d+)?|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|medio|media)\s+(.+)$/i
    );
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

export function normalizeForSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}
