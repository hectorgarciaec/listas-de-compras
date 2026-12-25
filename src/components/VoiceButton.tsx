import React, { useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
import { normalizeForSearch, parseSpanishVoiceCommand } from '../utils/voiceCommands';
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
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const handleCommand = async (transcript: string) => {
    const activeList = lists.find((l) => l.id === activeListId);
    if (!activeList || !activeStoreName) {
      showToast('Selecciona una lista y tienda primero.');
      return;
    }

    const cmd = parseSpanishVoiceCommand(transcript);
    const storeProducts = activeList.products.filter(
      (p) => p.storeName.toLowerCase() === activeStoreName.toLowerCase()
    );

    const findBestProduct = (query: string) => {
      const q = normalizeForSearch(query);
      return (
        storeProducts.find((p) => normalizeForSearch(p.name) === q) ||
        storeProducts.find((p) => normalizeForSearch(p.name).includes(q)) ||
        activeList.products.find((p) => normalizeForSearch(p.name).includes(q))
      );
    };

    if (cmd.type === 'check' || cmd.type === 'uncheck') {
      const target = findBestProduct(cmd.query);
      if (!target) {
        showToast(`No encontré "${cmd.query}".`);
        return;
      }
      updateProduct(target.id, { checked: cmd.type === 'check' });
      showToast(
        cmd.type === 'check'
          ? `Tachado: ${target.name}`
          : `Desmarcado: ${target.name}`
      );
      return;
    }

    if (cmd.type === 'delete') {
      const target = findBestProduct(cmd.query);
      if (!target) {
        showToast(`No encontré "${cmd.query}".`);
        return;
      }
      onRequestDeleteProduct(target);
      return;
    }

    if (cmd.type === 'updatePrice') {
      const target = findBestProduct(cmd.query);
      if (!target) {
        showToast(`No encontré "${cmd.query}".`);
        return;
      }
      updateProduct(target.id, { unitPrice: cmd.price });
      showToast(`Precio de ${target.name} → $${cmd.price.toFixed(2)}`);
      return;
    }

    if (cmd.type === 'updateQuantity') {
      const target = findBestProduct(cmd.query);
      if (!target) {
        showToast(`No encontré "${cmd.query}".`);
        return;
      }
      updateProduct(target.id, { quantity: cmd.quantity });
      showToast(`Cantidad de ${target.name} → ${cmd.quantity}`);
      return;
    }

    if (cmd.type === 'add') {
      const storeCats = activeList.categories.filter(
        (c) => c.storeName.toLowerCase() === activeStoreName.toLowerCase()
      );
      let categoryName = storeCats[0]?.name || 'General';
      if (cmd.categoryHint) {
        const hintNorm = normalizeForSearch(cmd.categoryHint);
        const match = storeCats.find((c) => normalizeForSearch(c.name).includes(hintNorm));
        if (match) {
          categoryName = match.name;
        } else {
          categoryName =
            cmd.categoryHint.charAt(0).toUpperCase() + cmd.categoryHint.slice(1);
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
      showToast(`Agregado: ${cmd.quantity}× ${cmd.name} (${categoryName})`);
      return;
    }

    showToast(`No entendí: "${transcript}". Ej: "tacha leche" o "agrega 2 panes"`);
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

  return (
    <button
      type="button"
      onClick={toggleListen}
      aria-label={listening ? 'Detener dictado por voz' : 'Hablar comando de voz'}
      title={listening ? 'Escuchando...' : 'Comando por voz'}
      data-testid="voice-command-btn"
      className={`p-2 rounded-xl transition-all ${
        listening
          ? 'bg-red-500 text-white animate-pulse shadow-sm'
          : 'text-slate-600 hover:bg-slate-100 active:bg-slate-200'
      }`}
    >
      {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
    </button>
  );
};
