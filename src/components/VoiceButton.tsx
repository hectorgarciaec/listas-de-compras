import React, { useRef, useState } from 'react';
import { Mic, MicOff, Sparkles } from 'lucide-react';
import {
  findBestProductMatch,
  normalizeForSearch,
  parseSpanishVoiceCommands,
} from '../utils/voiceCommands';
import { getGeminiApiKey, interpretWithGemini, setGeminiApiKey } from '../services/geminiVoice';
import { useShoppingStore } from '../store/useShoppingStore';
import type { ProductItem } from '../types/shopping';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  }
}

interface VoiceButtonProps {
  onRequestDeleteProduct: (product: ProductItem) => void;
}

export const VoiceButton: React.FC<VoiceButtonProps> = ({ onRequestDeleteProduct }) => {
  const {
    lists,
    activeListId,
    activeStoreName,
    addProduct,
    addOrReuseCategory,
    updateProduct,
    showToast,
  } = useShoppingStore();

  const [listening, setListening] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const executeLocalCommands = async (transcript: string) => {
    const activeList = lists.find((l) => l.id === activeListId);
    if (!activeList || !activeStoreName) {
      showToast('Selecciona una lista y tienda primero.');
      return;
    }

    const storeProducts = activeList.products.filter(
      (p) => p.storeName.toLowerCase() === activeStoreName.toLowerCase()
    );
    const storeCats = activeList.categories.filter(
      (c) => c.storeName.toLowerCase() === activeStoreName.toLowerCase()
    );

    const commands = parseSpanishVoiceCommands(transcript);
    let executed = 0;
    const summary: string[] = [];

    for (const cmd of commands) {
      if (cmd.type === 'check' || cmd.type === 'uncheck') {
        const target =
          findBestProductMatch(storeProducts, cmd.query) ||
          findBestProductMatch(activeList.products, cmd.query);
        if (target) {
          updateProduct(target.id, { checked: cmd.type === 'check' });
          summary.push(cmd.type === 'check' ? `✓ ${target.name}` : `↺ ${target.name}`);
          executed++;
        }
        continue;
      }

      if (cmd.type === 'delete') {
        const target =
          findBestProductMatch(storeProducts, cmd.query) ||
          findBestProductMatch(activeList.products, cmd.query);
        if (target) {
          onRequestDeleteProduct(target);
          executed++;
        }
        continue;
      }

      if (cmd.type === 'updatePrice') {
        const target =
          findBestProductMatch(storeProducts, cmd.query) ||
          findBestProductMatch(activeList.products, cmd.query);
        if (target) {
          updateProduct(target.id, { unitPrice: cmd.price });
          summary.push(`${target.name} → $${cmd.price.toFixed(2)}`);
          executed++;
        }
        continue;
      }

      if (cmd.type === 'updateQuantity') {
        const target =
          findBestProductMatch(storeProducts, cmd.query) ||
          findBestProductMatch(activeList.products, cmd.query);
        if (target) {
          updateProduct(target.id, { quantity: cmd.quantity });
          summary.push(`${target.name} → cant. ${cmd.quantity}`);
          executed++;
        }
        continue;
      }

      if (cmd.type === 'add') {
        // Smart deduplication: if a matching product already exists in this store, UPDATE it!
        const existing = findBestProductMatch(storeProducts, cmd.name);
        if (existing) {
          updateProduct(existing.id, {
            quantity: cmd.quantity,
            checked: false,
            ...(cmd.unitPrice > 0 ? { unitPrice: cmd.unitPrice } : {}),
          });
          summary.push(`Actualizado: ${existing.name} → cant. ${cmd.quantity}`);
          executed++;
          continue;
        }

        let categoryName = storeCats[0]?.name || 'General';
        if (cmd.categoryHint) {
          const hintNorm = normalizeForSearch(cmd.categoryHint);
          const match = storeCats.find((c) => normalizeForSearch(c.name).includes(hintNorm));
          if (match) {
            categoryName = match.name;
          } else {
            categoryName = cmd.categoryHint.charAt(0).toUpperCase() + cmd.categoryHint.slice(1);
            addOrReuseCategory(categoryName, activeStoreName);
          }
        } else if (storeCats.length === 0) {
          addOrReuseCategory(categoryName, activeStoreName);
        }

        await addProduct({
          storeName: activeStoreName,
          categoryName,
          name: cmd.name,
          quantity: cmd.quantity,
          unitPrice: cmd.unitPrice,
        });
        summary.push(`+ ${cmd.quantity}× ${cmd.name}`);
        executed++;
      }
    }

    if (executed > 0) {
      showToast(summary.length > 0 ? summary.join(' · ') : 'Realizado');
    } else {
      showToast(`No entendí: "${transcript}"`);
    }
  };

  const handleCommand = async (transcript: string) => {
    const activeList = lists.find((l) => l.id === activeListId);
    if (!activeList || !activeStoreName) {
      showToast('Selecciona una lista y tienda primero.');
      return;
    }

    const geminiKey = await getGeminiApiKey();
    if (!geminiKey) {
      await executeLocalCommands(transcript);
      return;
    }

    setProcessing(true);
    try {
      const storeProducts = activeList.products.filter(
        (p) => p.storeName.toLowerCase() === activeStoreName.toLowerCase()
      );
      const storeCats = activeList.categories.filter(
        (c) => c.storeName.toLowerCase() === activeStoreName.toLowerCase()
      );

      const result = await interpretWithGemini({
        apiKey: geminiKey,
        transcript,
        storeName: activeStoreName,
        categories: storeCats,
        products: storeProducts,
      });

      for (const act of result.actions) {
        const targetById = act.productId
          ? activeList.products.find((p) => p.id === act.productId)
          : undefined;
        const target =
          targetById ||
          (act.name
            ? findBestProductMatch(storeProducts, act.name) ||
              findBestProductMatch(activeList.products, act.name)
            : undefined);

        if (act.action === 'check' && target) {
          updateProduct(target.id, { checked: true });
        } else if (act.action === 'uncheck' && target) {
          updateProduct(target.id, { checked: false });
        } else if (act.action === 'update_quantity' && target && act.quantity !== undefined) {
          updateProduct(target.id, { quantity: act.quantity });
        } else if (act.action === 'update_price' && target && act.unitPrice !== undefined) {
          updateProduct(target.id, { unitPrice: act.unitPrice });
        } else if (act.action === 'rename' && target && act.newName) {
          updateProduct(target.id, { name: act.newName });
        } else if (act.action === 'delete' && target) {
          onRequestDeleteProduct(target);
        } else if (act.action === 'add' && act.name) {
          if (target) {
            updateProduct(target.id, {
              quantity: act.quantity ?? target.quantity,
              checked: false,
              ...(act.unitPrice && act.unitPrice > 0 ? { unitPrice: act.unitPrice } : {}),
            });
          } else {
            const catName = act.categoryName || storeCats[0]?.name || 'General';
            if (!storeCats.some((c) => c.name.toLowerCase() === catName.toLowerCase())) {
              addOrReuseCategory(catName, activeStoreName);
            }
            await addProduct({
              storeName: activeStoreName,
              categoryName: catName,
              name: act.name,
              quantity: act.quantity ?? 1,
              unitPrice: act.unitPrice ?? 0,
            });
          }
        }
      }

      showToast(result.reply || 'Realizado');
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Error llamando a Gemini';
      showToast(`${reason} — usando modo local.`);
      await executeLocalCommands(transcript);
    } finally {
      setProcessing(false);
    }
  };

  const toggleListen = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('Tu navegador no soporta dictado por voz. Usa Chrome o Safari.');
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'es-EC';
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        void handleCommand(transcript);
      }
    };
    rec.onerror = (err) => {
      if (err.error !== 'no-speech' && err.error !== 'aborted') {
        showToast('No se pudo escuchar el micrófono. Revisa los permisos.');
      }
      setListening(false);
    };
    rec.onend = () => {
      setListening(false);
    };

    recognitionRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const openGeminiKeyModal = async () => {
    setApiKeyDraft(await getGeminiApiKey());
    setShowKeyModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={toggleListen}
        onContextMenu={(e) => {
          e.preventDefault();
          void openGeminiKeyModal();
        }}
        onTouchStart={() => {
          longPressTimerRef.current = setTimeout(() => {
            void openGeminiKeyModal();
          }, 700);
        }}
        onTouchEnd={() => {
          if (longPressTimerRef.current) {
            clearTimeout(longPressTimerRef.current);
            longPressTimerRef.current = null;
          }
        }}
        aria-label={listening ? 'Detener dictado por voz' : 'Hablar comando con IA'}
        title="Toca para hablar · Mantén presionado para configurar Gemini API Key"
        data-testid="voice-command-btn"
        className={`p-2 rounded-xl transition-all ${
          listening
            ? 'bg-red-500 text-white animate-pulse shadow-sm'
            : processing
            ? 'bg-teal-100 text-teal-800 animate-pulse'
            : 'text-slate-600 hover:bg-slate-100 active:bg-slate-200'
        }`}
      >
        {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
      </button>

      {showKeyModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setShowKeyModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-3xl p-5 shadow-2xl border border-slate-200 space-y-3"
          >
            <div className="flex items-center gap-2 text-slate-900">
              <Sparkles className="w-5 h-5 text-teal-700" />
              <h3 className="text-base font-bold">Voz con IA de Gemini</h3>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Pega tu API Key gratuita de Google AI Studio para que el micrófono entienda lenguaje natural fluido y ejecute cambios al instante sin confirmaciones ni duplicados.
            </p>
            <input
              type="password"
              value={apiKeyDraft}
              onChange={(e) => setApiKeyDraft(e.target.value)}
              placeholder="AIzaSy..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
            />
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowKeyModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  void setGeminiApiKey(apiKeyDraft);
                  setShowKeyModal(false);
                  showToast(
                    apiKeyDraft.trim() ? 'Gemini AI activado en el micrófono.' : 'Modo voz local activo.'
                  );
                }}
                className="flex-1 py-2.5 rounded-xl bg-teal-700 text-white text-xs font-semibold"
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
