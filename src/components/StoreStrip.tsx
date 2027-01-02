import React from 'react';
import { FolderPlus, LayoutGrid, MapPin } from 'lucide-react';
import { calculateStoreTotal, formatUSD } from '../utils/calculations';
import { useShoppingStore } from '../store/useShoppingStore';

interface StoreStripProps {
  onOpenAddCategory: () => void;
  onOpenAddStore: () => void;
}

export const StoreStrip: React.FC<StoreStripProps> = ({ onOpenAddCategory, onOpenAddStore }) => {
  const {
    lists,
    activeListId,
    activeStoreName,
    selectStore,
    getStoreGroupMode,
    setStoreGroupMode,
  } = useShoppingStore();
  const activeList = lists.find((l) => l.id === activeListId) ?? null;

  if (!activeList) return null;

  const stores = activeList.stores.slice().sort((a, b) => a.order - b.order);
  const groupMode = activeStoreName ? getStoreGroupMode(activeStoreName) : 'category';

  return (
    <div className="bg-white border-b border-slate-200 px-3 py-2.5">
      <div className="max-w-3xl mx-auto flex items-center gap-2">
        {/* Scrollable store tabs */}
        <div className="flex-1 flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
          {stores.length === 0 ? (
            <button
              type="button"
              onClick={onOpenAddStore}
              className="px-3.5 py-2 rounded-2xl border border-dashed border-slate-300 text-xs font-medium text-slate-600 hover:border-teal-600 hover:text-teal-700 whitespace-nowrap"
            >
              + Agregar primera tienda
            </button>
          ) : (
            stores.map((store) => {
              const isSelected = store.name === activeStoreName;
              const storeTotal = calculateStoreTotal(activeList.products, store.name);

              return (
                <button
                  key={store.id}
                  type="button"
                  onClick={() => selectStore(store.name)}
                  data-testid={`store-pill-${store.name}`}
                  className={`shrink-0 flex flex-col items-start px-3.5 py-2 rounded-2xl border transition-all text-left min-w-[104px] ${
                    isSelected
                      ? 'bg-teal-700 border-teal-700 text-white shadow-sm'
                      : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <span className="text-xs font-semibold leading-tight whitespace-nowrap">
                    {store.name}
                  </span>
                  <span
                    data-testid={`store-total-${store.name}`}
                    className={`text-sm font-bold tabular-nums leading-tight mt-0.5 ${
                      isSelected ? 'text-teal-50' : 'text-teal-700'
                    }`}
                  >
                    {formatUSD(storeTotal)}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* + Categoría button right next to the store strip */}
        <button
          type="button"
          onClick={onOpenAddCategory}
          disabled={!activeStoreName}
          data-testid="add-category-btn"
          className="shrink-0 flex items-center gap-1.5 px-3 py-2.5 rounded-2xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 text-xs font-semibold transition-colors disabled:opacity-40 whitespace-nowrap"
        >
          <FolderPlus className="w-4 h-4" />
          <span>+ Categoría</span>
        </button>
      </div>

      {/* View mode toggle: Categoría vs Ubicación / Pasillo */}
      {activeStoreName && (
        <div className="max-w-3xl mx-auto mt-2 flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-500">Agrupar por:</span>
          <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => setStoreGroupMode(activeStoreName, 'category')}
              data-testid="group-mode-category"
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                groupMode === 'category'
                  ? 'bg-white text-teal-800 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <LayoutGrid className="w-3 h-3" />
              <span>Categoría</span>
            </button>
            <button
              type="button"
              onClick={() => setStoreGroupMode(activeStoreName, 'location')}
              data-testid="group-mode-location"
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                groupMode === 'location'
                  ? 'bg-white text-teal-800 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <MapPin className="w-3 h-3" />
              <span>Ubicación</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
