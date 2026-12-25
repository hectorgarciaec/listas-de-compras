import type { CategoryItem, ProductItem } from '../types/shopping';
import { loadStorageItem, saveStorageItem } from '../utils/storage';

const GEMINI_KEY_STORAGE = 'shopping_app_gemini_api_key';

export interface GeminiActionItem {
  action: 'add' | 'check' | 'uncheck' | 'update_quantity' | 'update_price' | 'rename' | 'delete';
  productId?: string;
  name?: string;
  newName?: string;
  quantity?: number;
  unitPrice?: number;
  categoryName?: string;
}

export interface GeminiCommandResult {
  actions: GeminiActionItem[];
  reply: string;
}

export async function getGeminiApiKey(): Promise<string> {
  const envKey = (import.meta.env.VITE_GEMINI_API_KEY || '').trim();
  if (envKey) return envKey;
  const saved = await loadStorageItem(GEMINI_KEY_STORAGE);
  return (saved || '').trim();
}

export async function setGeminiApiKey(key: string): Promise<void> {
  await saveStorageItem(GEMINI_KEY_STORAGE, key.trim());
}

/**
 * Sends a natural Spanish voice/text instruction to Gemini 2.5 Flash
 * with the current store's categories and products, returning structured
 * actions to apply IMMEDIATELY without confirmation walls or duplicates.
 */
export async function interpretWithGemini(params: {
  apiKey: string;
  transcript: string;
  storeName: string;
  categories: CategoryItem[];
  products: ProductItem[];
}): Promise<GeminiCommandResult> {
  const { apiKey, transcript, storeName, categories, products } = params;

  const catList = categories.map((c) => c.name).join(', ') || 'General';
  const prodList = products
    .map(
      (p) =>
        `{"id":"${p.id}","cat":"${p.categoryName}","name":"${p.name}","qty":${p.quantity},"unit":${p.unitPrice},"checked":${p.checked}}`
    )
    .join('\n');

  const prompt = `Eres el asistente de voz de una app de listas de compras en español.
Tienda activa: "${storeName}".
Categorías existentes: [${catList}].
Productos actuales en esta tienda:
${prodList || '(ninguno)'}

Instrucción del usuario: "${transcript}"

Responde ÚNICAMENTE con un objeto JSON válido (sin markdown, sin texto extra) con esta forma exacta:
{
  "actions": [
    {
      "action": "add" | "check" | "uncheck" | "update_quantity" | "update_price" | "rename" | "delete",
      "productId": "ID exacto del producto si ya existe",
      "name": "Nombre del producto (si es nuevo o para buscar)",
      "newName": "Nuevo nombre si action=rename",
      "quantity": 5,
      "unitPrice": 1.45,
      "categoryName": "Categoría exacta existente o nueva"
    }
  ],
  "reply": "Confirmación ultra corta (ej: Realizado)"
}

REGLAS CRÍTICAS:
1. Puedes devolver MÚLTIPLES acciones en el array para frases compuestas (ej: "desmarca la arena y sube la cantidad a 5" -> [uncheck, update_quantity]).
2. NUNCA dupliques un producto que ya existe. Si el usuario dice "agrega 5 arenas" y ya existe "Arena para gato NutraPro", usa "action":"update_quantity" con su "productId" exacto (o desmárcalo si corresponde).
3. Cantidad es SIEMPRE un número puro.
4. Si un producto no existe y piden agregarlo, usa "action":"add" eligiendo la categoría más lógica.`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Gemini API (${res.status}): ${text.slice(0, 140)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };

  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '{}';
  const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const parsed = JSON.parse(cleaned) as Partial<GeminiCommandResult>;

  return {
    actions: Array.isArray(parsed.actions) ? parsed.actions : [],
    reply: typeof parsed.reply === 'string' && parsed.reply.trim() ? parsed.reply.trim() : 'Realizado',
  };
}
