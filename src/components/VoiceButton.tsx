import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Mic, MicOff, Sparkles } from 'lucide-react';
import { findBestProductMatch } from '../utils/voiceCommands';
import {
  chatWithGemini,
  getGeminiApiKey,
  setGeminiApiKey,
  type GeminiMessage,
} from '../services/geminiVoice';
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

function speakSpanish(text: string) {
  if (!('speechSynthesis' in window) || !text.trim()) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'es-US';
    utter.rate = 1.05;
    const voices = window.speechSynthesis.getVoices();
    const spanishVoice =
      voices.find((v) => v.lang.startsWith('es-EC') || v.lang.startsWith('es-MX')) ||
      voices.find((v) => v.lang.startsWith('es'));
    if (spanishVoice) utter.voice = spanishVoice;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore TTS failures gracefully
  }
}

export const VoiceButton: React.FC<VoiceButtonProps> = ({ onRequestDeleteProduct }) => {
  const {
    lists,
    activeListId,
    activeStoreName,
    selectStore,
    addStore,
    addProduct,
    addOrReuseCategory,
    updateProduct,
    uncheckAllCheckedProducts,
    showToast,
  } = useShoppingStore();

  const [listening, setListening] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState('');

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const historyRef = useRef<GeminiMessage[]>([]);
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore
        }
      }
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, []);

  const stopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }
    setListening(false);
  };

  const sendToGemini = async (userText: string) => {
    const clean = userText.trim();
    if (!clean) return;

    const activeList = lists.find((l) => l.id === activeListId);
    if (!activeList || !activeStoreName) {
      showToast('Selecciona una lista y tienda primero.');
      return;
    }

    const apiKey = await getGeminiApiKey();
    if (!apiKey) {
      setApiKeyDraft('');
      setShowKeyModal(true);
      return;
    }

    setThinking(true);
    try {
      const result = await chatWithGemini({
        apiKey,
        userMessage: clean,
        history: historyRef.current,
        activeList,
        activeStoreName,
      });

      historyRef.current = [
        ...historyRef.current.slice(-6),
        { role: 'user', text: clean },
        { role: 'model', text: result.reply },
      ];

      for (const act of result.actions) {
        const targetStore = act.storeName?.trim() || activeStoreName;
        const storeProducts = activeList.products.filter(
          (p) => p.storeName.toLowerCase() === targetStore.toLowerCase()
        );
        const storeCats = activeList.categories.filter(
          (c) => c.storeName.toLowerCase() === targetStore.toLowerCase()
        );

        if (act.action === 'switch_store' && act.storeName) {
          selectStore(act.storeName);
          continue;
        }
        if (act.action === 'add_store' && act.storeName) {
          addStore(act.storeName);
          continue;
        }
        if (act.action === 'add_category' && act.categoryName) {
          addOrReuseCategory(act.categoryName, targetStore);
          continue;
        }
        if (act.action === 'uncheck_all') {
          uncheckAllCheckedProducts();
          continue;
        }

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
              addOrReuseCategory(catName, targetStore);
            }
            await addProduct({
              storeName: targetStore,
              categoryName: catName,
              name: act.name,
              quantity: act.quantity ?? 1,
              unitPrice: act.unitPrice ?? 0,
            });
          }
        }
      }

      showToast(result.reply || 'Realizado');
      speakSpanish(result.reply);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error conectando con Gemini.';
      showToast(msg);
    } finally {
      setThinking(false);
    }
  };

  const handleTapMic = async () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('Tu navegador no soporta voz. Usa Chrome o Safari.');
      return;
    }

    if (listening) {
      stopListening();
      return;
    }

    const apiKey = await getGeminiApiKey();
    if (!apiKey) {
      setApiKeyDraft('');
      setShowKeyModal(true);
      return;
    }

    if ('speechSynthesis' in window) window.speechSynthesis.cancel();

    const rec = new SpeechRec();
    rec.lang = 'es-EC';
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        void sendToGemini(transcript);
      }
    };
    rec.onerror = (err) => {
      if (err.error !== 'no-speech' && err.error !== 'aborted') {
        showToast('Revisa el permiso del micrófono en tu navegador.');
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
      showToast('Escuchando...');
    } catch {
      setListening(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleTapMic()}
        onContextMenu={(e) => {
          e.preventDefault();
          void getGeminiApiKey().then((k) => {
            setApiKeyDraft(k);
            setShowKeyModal(true);
          });
        }}
        onTouchStart={() => {
          longPressRef.current = setTimeout(() => {
            void getGeminiApiKey().then((k) => {
              setApiKeyDraft(k);
              setShowKeyModal(true);
            });
          }, 700);
        }}
        onTouchEnd={() => {
          if (longPressRef.current) {
            clearTimeout(longPressRef.current);
            longPressRef.current = null;
          }
        }}
        aria-label={listening ? 'Detener micrófono' : 'Hablar con Gemini'}
        title={listening ? 'Escuchando...' : 'Toca para hablar con Gemini'}
        data-testid="voice-command-btn"
        className={`p-2 rounded-xl transition-all ${
          listening
            ? 'bg-red-500 text-white animate-pulse shadow-sm'
            : thinking
            ? 'bg-teal-100 text-teal-800 animate-pulse'
            : 'text-teal-700 hover:bg-teal-50 active:bg-teal-100'
        }`}
      >
        {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
      </button>

      {/* Rendered via portal directly in document.body so sticky header never clips it */}
      {showKeyModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setShowKeyModal(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-white rounded-3xl p-5 shadow-2xl border border-slate-200 space-y-3"
            >
              <div className="flex items-center gap-2 text-slate-900">
                <Sparkles className="w-5 h-5 text-teal-700" />
                <h3 className="text-base font-bold">API Key de Gemini</h3>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Pega tu llave gratuita de Google AI Studio para activar la voz directa con Gemini.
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
                    void setGeminiApiKey(apiKeyDraft).then(() => {
                      setShowKeyModal(false);
                      showToast(
                        apiKeyDraft.trim() ? 'Gemini activado en el micrófono.' : 'Llave borrada.'
                      );
                    });
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-teal-700 text-white text-xs font-semibold"
                >
                  Guardar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
