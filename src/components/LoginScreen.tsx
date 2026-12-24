import React from 'react';
import { ShoppingCart, Sparkles, Users, FileSpreadsheet, AlertCircle } from 'lucide-react';
import { useShoppingStore } from '../store/useShoppingStore';

export const LoginScreen: React.FC = () => {
  const { googleConfigured, loginWithGoogle, enterDemoMode, errorMessage } = useShoppingStore();

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-between px-6 py-10 safe-pt safe-pb">
      <div className="flex-1 flex flex-col items-center justify-center max-w-sm mx-auto w-full text-center">
        <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-teal-500 to-teal-700 shadow-lg shadow-teal-700/20 flex items-center justify-center mb-6">
          <ShoppingCart className="w-10 h-10 text-white" strokeWidth={2.2} />
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-slate-900 mb-2">
          Listas de Compras
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed mb-8">
          Organiza tus compras por tienda y categoría, comparte en tiempo real y deja que Gemini actualice tu hoja de Google Sheets.
        </p>

        <div className="w-full space-y-3 mb-8 text-left">
          <div className="flex items-start gap-3 bg-white border border-slate-200 rounded-2xl p-3.5">
            <FileSpreadsheet className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-slate-900">100 % en Google Sheets</p>
              <p className="text-xs text-slate-500">Cada lista es un archivo independiente en tu Google Drive.</p>
            </div>
          </div>
          <div className="flex items-start gap-3 bg-white border border-slate-200 rounded-2xl p-3.5">
            <Users className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Colaboración real</p>
              <p className="text-xs text-slate-500">Comparte solo escribiendo el correo de Google del invitado.</p>
            </div>
          </div>
          <div className="flex items-start gap-3 bg-white border border-slate-200 rounded-2xl p-3.5">
            <Sparkles className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Compatible con Gemini</p>
              <p className="text-xs text-slate-500">Agrega o edita precios y productos por voz, texto o foto.</p>
            </div>
          </div>
        </div>

        {errorMessage && (
          <div className="w-full mb-4 flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-left text-xs text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <button
          type="button"
          onClick={() => void loginWithGoogle()}
          disabled={!googleConfigured}
          className="w-full flex items-center justify-center gap-3 rounded-2xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-semibold py-3.5 px-5 shadow-sm transition-colors"
        >
          <svg className="w-5 h-5 bg-white rounded-full p-0.5" viewBox="0 0 24 24">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
          Continuar con Google
        </button>

        {!googleConfigured && (
          <div className="w-full mt-4 rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-left">
            <p className="text-xs font-semibold text-amber-900 mb-1">
              Configuración de Google pendiente
            </p>
            <p className="text-xs text-amber-800 leading-relaxed mb-3">
              Falta <code className="bg-amber-100 px-1 rounded">VITE_GOOGLE_CLIENT_ID</code> en tu archivo <code className="bg-amber-100 px-1 rounded">.env</code>. Puedes explorar la app ahora en modo demo local.
            </p>
            <button
              type="button"
              onClick={() => void enterDemoMode()}
              data-testid="demo-mode-button"
              className="w-full rounded-xl bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 font-semibold text-xs py-2.5 transition-colors"
            >
              Probar en Modo Demo Offline
            </button>
          </div>
        )}
      </div>

      <p className="text-center text-[11px] text-slate-400">
        Tus datos se guardan exclusivamente en tu Google Drive.
      </p>
    </div>
  );
};
