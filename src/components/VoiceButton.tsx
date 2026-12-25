import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Settings, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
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

function speakSpanish(text: string, enabled: boolean) {
  if (!enabled || !('speechSynthesis' in window) || !text.trim()) return;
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

  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [speakEnabled, setSpeakEnabled] = useState(true);
  const [messages, setMessages] = useState<GeminiMessage[]>([]);
  const [textDraft, setTextDraft] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [hasKey, setHasKey] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void getGeminiApiKey().then((k) => setHasKey(k.length > 0));
  }, [open, showSettings]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, thinking]);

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

  const handleClose = () => {
    stopListening();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setOpen(false);
    setShowSettings(false);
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
      setShowSettings(true);
      setMessages((prev) => [
        ...prev,
        { role: 'user', text: clean },
        {
          role: 'model',
          text: 'Falta tu API Key de Gemini. Pégala aquí en configuración (es gratis en AI Studio) para conversar libremente.',
        },
      ]);
      return;
    }

    const nextHistory: GeminiMessage[] = [...messages, { role: 'user', text: clean }];
    setMessages(nextHistory);
    setTextDraft('');
    setThinking(true);

    try {
      const result = await chatWithGemini({
        apiKey,
        userMessage: clean,
        history: messages,
        activeList,
        activeStoreName,
      });

      // Execute all returned actions immediately (no confirmation walls!)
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

      setMessages((prev) => [...prev, { role: 'model', text: result.reply }]);
      speakSpanish(result.reply, speakEnabled);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error conectando con Gemini.';
      setMessages((prev) => [
        ...prev,
        { role: 'model', text: `No pude conectar con Gemini: ${msg}` },
      ]);
    } finally {
      setThinking(false);
    }
  };

  const startListening = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('Tu navegador no soporta voz. Puedes escribirle aquí mismo a Gemini.');
      return;
    }

    if (listening) {
      stopListening();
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
    } catch {
      setListening(false);
    }
  };

  const handleOpenAssistant = () => {
    setOpen(true);
    void getGeminiApiKey().then((key) => {
      setHasKey(key.length > 0);
      if (key.length > 0) {
        startListening();
      } else {
        setShowSettings(true);
      }
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpenAssistant}
        aria-label="Hablar con Gemini"
        title="Asistente de voz Gemini"
        data-testid="voice-command-btn"
        className="p-2 rounded-xl text-teal-700 hover:bg-teal-50 active:bg-teal-100 transition-colors"
      >
        <Mic className="w-4 h-4" />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={handleClose}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            data-testid="gemini-voice-modal"
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 max-h-[82vh] flex flex-col overflow-hidden safe-pb"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-teal-700 shrink-0" />
                <span className="text-sm font-bold text-slate-900 truncate">
                  Asistente Gemini
                </span>
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                    hasKey ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {hasKey ? 'Activo' : 'Sin key'}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSpeakEnabled((v) => !v)}
                  aria-label={speakEnabled ? 'Silenciar voz' : 'Activar voz'}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  {speakEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void getGeminiApiKey().then((k) => setApiKeyDraft(k));
                    setShowSettings((v) => !v);
                  }}
                  aria-label="Configurar API Key"
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <Settings className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Cerrar asistente"
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Settings panel for Gemini API Key */}
            {showSettings && (
              <div className="px-4 py-3 bg-teal-50/70 border-b border-teal-100 space-y-2">
                <p className="text-xs text-teal-900 leading-snug">
                  Pega tu API Key gratuita de <strong>aistudio.google.com/apikey</strong> para hablar de forma fluida con Gemini 2.5 Flash.
                </p>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={apiKeyDraft}
                    onChange={(e) => setApiKeyDraft(e.target.value)}
                    placeholder="AIzaSy..."
                    className="flex-1 rounded-xl border border-teal-300 bg-white px-3 py-2 text-xs focus:border-teal-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void setGeminiApiKey(apiKeyDraft).then(() => {
                        setHasKey(apiKeyDraft.trim().length > 0);
                        setShowSettings(false);
                        showToast('API Key guardada.');
                      });
                    }}
                    className="px-3.5 py-2 rounded-xl bg-teal-700 text-white text-xs font-semibold"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            )}

            {/* Conversation history */}
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5 min-h-[160px] max-h-[45vh]">
              {messages.length === 0 ? (
                <div className="text-center py-6 space-y-1.5">
                  <p className="text-sm font-medium text-slate-700">
                    Háblame como en una conversación normal
                  </p>
                  <p className="text-xs text-slate-400">
                    Ej: &ldquo;Quítale el tachado a la arena y súbela a 5&rdquo;, &ldquo;¿Cuánto llevo en Titán?&rdquo;, &ldquo;Agrega 2 panes&rdquo;.
                  </p>
                </div>
              ) : (
                messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] px-3.5 py-2 rounded-2xl text-xs leading-relaxed ${
                        m.role === 'user'
                          ? 'bg-teal-700 text-white rounded-br-sm'
                          : 'bg-slate-100 text-slate-800 rounded-bl-sm'
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                ))
              )}

              {thinking && (
                <div className="flex justify-start">
                  <div className="px-3.5 py-2 rounded-2xl bg-slate-100 text-slate-500 text-xs animate-pulse">
                    Pensando...
                  </div>
                </div>
              )}
              <div ref={scrollEndRef} />
            </div>

            {/* Bottom input bar: text + big mic button */}
            <div className="px-3 py-3 border-t border-slate-100 flex items-center gap-2">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendToGemini(textDraft);
                }}
                className="flex-1 flex items-center gap-1.5 bg-slate-100 rounded-2xl px-3 py-1.5"
              >
                <input
                  type="text"
                  value={textDraft}
                  onChange={(e) => setTextDraft(e.target.value)}
                  placeholder="Escribe o pulsa el micrófono..."
                  className="flex-1 bg-transparent text-xs text-slate-800 focus:outline-none py-1"
                />
                {textDraft.trim() && (
                  <button
                    type="submit"
                    aria-label="Enviar"
                    className="p-1.5 rounded-xl bg-teal-700 text-white"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                )}
              </form>

              <button
                type="button"
                onClick={startListening}
                aria-label={listening ? 'Detener' : 'Hablar'}
                className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-all shadow-sm ${
                  listening
                    ? 'bg-red-500 text-white animate-pulse scale-105'
                    : 'bg-teal-700 hover:bg-teal-800 text-white'
                }`}
              >
                {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
