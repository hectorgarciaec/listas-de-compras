import type { ShoppingListData } from '../types/shopping';
import { calculateStoreTotal, formatUSD } from '../utils/calculations';

export interface GeminiActionItem {
  action:
    | 'add'
    | 'check'
    | 'uncheck'
    | 'update_quantity'
    | 'update_price'
    | 'rename'
    | 'delete'
    | 'switch_store'
    | 'add_store'
    | 'add_category'
    | 'uncheck_all';
  productId?: string;
  name?: string;
  newName?: string;
  quantity?: number;
  unitPrice?: number;
  categoryName?: string;
  storeName?: string;
}

export interface GeminiMessage {
  role: 'user' | 'model';
  text: string;
}

export interface GeminiCommandResult {
  actions: GeminiActionItem[];
  reply: string;
}

export function getGeminiApiKey(): string {
  return (import.meta.env.VITE_GEMINI_API_KEY || '').trim();
}

/**
 * Full conversational Gemini 2.5 Flash assistant for shopping lists.
 * Understands ANY natural Spanish phrasing, maintains conversation history,
 * sees ALL stores/categories/products/totals, answers questions, AND executes
 * one or multiple actions immediately without confirmation walls.
 */
export async function chatWithGemini(params: {
  apiKey: string;
  userMessage: string;
  history: GeminiMessage[];
  activeList: ShoppingListData;
  activeStoreName: string;
}): Promise<GeminiCommandResult> {
  const { apiKey, userMessage, history, activeList, activeStoreName } = params;

  const storeSummary = activeList.stores
    .map((s) => `${s.name} (total pendiente: ${formatUSD(calculateStoreTotal(activeList.products, s.name))})`)
    .join('; ');

  const categoriesByStore = activeList.stores
    .map((s) => {
      const cats = activeList.categories
        .filter((c) => c.storeName.toLowerCase() === s.name.toLowerCase())
        .map((c) => c.name)
        .join(', ');
      return `- ${s.name}: [${cats || 'sin categorías'}]`;
    })
    .join('\n');

  const productsJson = activeList.products
    .map(
      (p) =>
        `{"id":"${p.id}","tienda":"${p.storeName}","cat":"${p.categoryName}","nombre":"${p.name}","cant":${p.quantity},"pUnit":${p.unitPrice},"tachado":${p.checked}}`
    )
    .join('\n');

  const systemInstruction = `Eres el asistente de voz conversacional de una app móvil de listas de compras en español.
Puedes hablar con total naturalidad, entender CUALQUIER forma de decir las cosas (sin frases rígidas), responder preguntas sobre la lista, y ejecutar cambios reales de inmediato sin pedir confirmación.

Estado actual de la lista "${activeList.name}":
- Tienda abierta en pantalla: "${activeStoreName}"
- Tiendas y totales (sin tachados): ${storeSummary || 'ninguna'}
- Categorías por tienda:
${categoriesByStore || '(ninguna)'}
- Productos actuales:
${productsJson || '(vacía)'}

Responde SIEMPRE únicamente con un objeto JSON válido (sin markdown):
{
  "actions": [
    {
      "action": "add" | "check" | "uncheck" | "update_quantity" | "update_price" | "rename" | "delete" | "switch_store" | "add_store" | "add_category" | "uncheck_all",
      "productId": "id exacto si existe",
      "storeName": "nombre de tienda (por defecto la tienda activa)",
      "categoryName": "categoría exacta o nueva",
      "name": "nombre del producto",
      "newName": "nuevo nombre si action=rename",
      "quantity": 5,
      "unitPrice": 1.45
    }
  ],
  "reply": "Respuesta natural, breve y directa en español (ideal para leer en voz alta)."
}

REGLAS:
1. Si el usuario solo hace una pregunta (ej. "¿cuánto llevo en Titán?", "¿qué me falta en frutas?"), devuelve "actions": [] y responde la duda con precisión en "reply".
2. Si pide varios cambios en una sola frase (ej. "quita el tachado a la arena y déjala en 5"), devuelve TODAS las acciones en el array.
3. NUNCA dupliques productos existentes: si el producto ya existe en la tienda, usa "update_quantity", "update_price", "check" o "uncheck" con su "productId" exacto.
4. "quantity" es siempre un número puro.
5. Si no especifican tienda, busca primero en la tienda activa ("${activeStoreName}") y luego en las demás tiendas.
6. Mantén "reply" corto, cálido y natural (1 o 2 frases máximo). Si solo piden confirmar una edición sencilla, responde "Listo" + resumen mínimo.`;

  const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [
    ...history.slice(-8).map((m) => ({
      role: m.role,
      parts: [{ text: m.text }],
    })),
    { role: 'user', parts: [{ text: userMessage }] },
  ];

  const candidateModels = [
    'gemini-3.5-flash-lite',
    'gemini-flash-latest',
    'gemini-2.5-flash',
  ];

  const payload = JSON.stringify({
    system_instruction: { parts: [{ text: systemInstruction }] },
    contents,
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
    },
  });

  let res: Response | null = null;
  let lastErrorText = '';

  for (const model of candidateModels) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;
    const attempt = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    });
    if (attempt.ok) {
      res = attempt;
      break;
    }
    lastErrorText = await attempt.text().catch(() => '');
    // Only try fallback model on 404 (model retired / unavailable)
    if (attempt.status !== 404) {
      throw new Error(`Gemini (${attempt.status}): ${lastErrorText.slice(0, 160)}`);
    }
  }

  if (!res) {
    throw new Error(`Gemini (404): ${lastErrorText.slice(0, 160)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };

  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '{}';
  const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const parsed = JSON.parse(cleaned) as Partial<GeminiCommandResult>;

  return {
    actions: Array.isArray(parsed.actions) ? parsed.actions : [],
    reply:
      typeof parsed.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim()
        : 'Listo.',
  };
}
