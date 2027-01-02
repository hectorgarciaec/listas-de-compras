import React, { useEffect, useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Check, MapPin, Minus, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { CategoryItem, ProductItem, StoreGroupMode } from '../types/shopping';
import { ProductRow } from './ProductRow';

interface CategorySectionProps {
  dropId: string;
  mode?: StoreGroupMode;
  category?: CategoryItem;
  displayTitle?: string;
  collapseStorageKey?: string;
  products: ProductItem[];
  onAddProduct?: (categoryName: string) => void;
  onRenameCategory?: (categoryId: string, newName: string) => void;
  onRequestDeleteCategory?: (category: CategoryItem) => void;
  onToggleCheck: (id: string) => void;
  onUpdateProduct: (
    id: string,
    patch: Partial<
      Pick<ProductItem, 'name' | 'quantity' | 'unitPrice' | 'categoryName' | 'location'>
    >
  ) => void;
  onEditProductDetails?: (product: ProductItem) => void;
  onRequestDeleteProduct: (product: ProductItem) => void;
  onOpenPhoto: (product: ProductItem) => void;
  onPickPhotoDirect: (product: ProductItem) => void;
}

export const CategorySection: React.FC<CategorySectionProps> = ({
  dropId,
  mode = 'category',
  category,
  displayTitle,
  collapseStorageKey,
  products,
  onAddProduct,
  onRenameCategory,
  onRequestDeleteCategory,
  onToggleCheck,
  onUpdateProduct,
  onEditProductDetails,
  onRequestDeleteProduct,
  onOpenPhoto,
  onPickPhotoDirect,
}) => {
  const title = displayTitle ?? category?.name ?? 'General';
  const storageKey =
    collapseStorageKey ?? (category ? `cat_collapsed_${category.id}` : `loc_collapsed_${dropId}`);

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: dropId,
    data: {
      type: 'group',
      mode,
      groupName: title,
    },
  });

  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState(category?.name ?? title);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(storageKey) === '1';
    } catch {
      return false;
    }
  });
  const inputRef = useRef<HTMLInputElement>(null);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(storageKey, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (isEditingName && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditingName]);

  const commitRename = () => {
    if (!category || !onRenameCategory) {
      setIsEditingName(false);
      return;
    }
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== category.name) {
      onRenameCategory(category.id, trimmed);
    } else {
      setDraftName(category.name);
    }
    setIsEditingName(false);
  };

  const sorted = products.slice().sort((a, b) => a.order - b.order);

  return (
    <section
      ref={setDropRef}
      data-testid={
        mode === 'location' ? `location-section-${title}` : `category-section-${title}`
      }
      className={`bg-white rounded-2xl border shadow-sm overflow-hidden transition-colors ${
        isOver ? 'border-teal-500 ring-2 ring-teal-500/20' : 'border-slate-200'
      }`}
    >
      {/* Header with collapse (-/+), Title, Edit, Delete and Add Product (+) buttons */}
      <div
        className={`flex items-center justify-between gap-2 px-3 py-2.5 bg-slate-50/70 ${
          collapsed ? '' : 'border-b border-slate-100'
        }`}
      >
        <button
          type="button"
          onClick={toggleCollapsed}
          data-testid={`toggle-category-btn-${title}`}
          aria-label={collapsed ? `Expandir ${title}` : `Contraer ${title}`}
          title={collapsed ? 'Expandir' : 'Contraer'}
          className="inline-flex items-center justify-center w-6 h-6 rounded-md border border-slate-300 bg-white text-slate-600 hover:border-teal-600 hover:text-teal-700 transition-colors shrink-0"
        >
          {collapsed ? (
            <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
          ) : (
            <Minus className="w-3.5 h-3.5" strokeWidth={2.5} />
          )}
        </button>

        {mode === 'category' && category && isEditingName ? (
          <div className="flex-1 flex items-center gap-1.5 min-w-0">
            <input
              ref={inputRef}
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitRename();
                } else if (e.key === 'Escape') {
                  setDraftName(category.name);
                  setIsEditingName(false);
                }
              }}
              data-testid={`input-cat-name-${category.id}`}
              className="flex-1 min-w-0 text-sm font-bold text-slate-900 bg-white border border-teal-600 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            />
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                commitRename();
              }}
              aria-label="Guardar nombre de categoría"
              className="p-1.5 rounded-lg bg-teal-700 text-white shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                setDraftName(category.name);
                setIsEditingName(false);
              }}
              aria-label="Cancelar"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <h2 className="text-sm font-bold text-slate-900 tracking-tight truncate flex-1 flex items-center gap-1.5">
            {mode === 'location' && <MapPin className="w-3.5 h-3.5 text-teal-700 shrink-0" />}
            <span className="truncate">{title}</span>
            <span className="text-[11px] font-medium text-slate-400 shrink-0">
              ({sorted.length})
            </span>
          </h2>
        )}

        {mode === 'category' && category && (
          <div className="flex items-center gap-1 shrink-0">
            {!isEditingName && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setDraftName(category.name);
                    setIsEditingName(true);
                  }}
                  data-testid={`edit-category-btn-${category.name}`}
                  aria-label={`Editar categoría ${category.name}`}
                  className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                {onRequestDeleteCategory && (
                  <button
                    type="button"
                    onClick={() => onRequestDeleteCategory(category)}
                    data-testid={`delete-category-btn-${category.name}`}
                    aria-label={`Eliminar categoría ${category.name}`}
                    className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}
            {onAddProduct && (
              <button
                type="button"
                onClick={() => onAddProduct(category.name)}
                data-testid={`add-product-btn-${category.name}`}
                aria-label={`Agregar producto en ${category.name}`}
                className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-teal-700 hover:bg-teal-800 text-white transition-colors shrink-0 ml-0.5"
              >
                <Plus className="w-4 h-4" strokeWidth={2.5} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Products grid (hidden when collapsed so only the header shows) */}
      {collapsed ? null : sorted.length === 0 ? (
        <div className="px-4 py-4 text-center">
          {mode === 'category' && onAddProduct && category ? (
            <button
              type="button"
              onClick={() => onAddProduct(category.name)}
              className="text-xs font-medium text-teal-700 hover:underline"
            >
              + Agregar primer producto en {category.name}
            </button>
          ) : (
            <p className="text-xs text-slate-400">Arrastra productos aquí</p>
          )}
        </div>
      ) : (
        <div className="w-full overflow-x-hidden">
          {/* Header row (Column 1 intentionally has NO title) */}
          <div
            role="row"
            className="grid grid-cols-[28px_minmax(0,1fr)_44px_60px_60px_38px_32px] items-center text-[10px] font-semibold uppercase tracking-wide text-slate-400 bg-white border-b border-slate-100 py-2"
          >
            <div role="columnheader" aria-label="Mover" />
            <div role="columnheader" className="px-1.5 text-left">
              Nombre
            </div>
            <div role="columnheader" className="px-1 text-center">
              Cant.
            </div>
            <div role="columnheader" className="px-1 text-right">
              P. Unit.
            </div>
            <div role="columnheader" className="px-1 text-right">
              P. Total
            </div>
            <div role="columnheader" className="px-0.5 text-center">
              Foto
            </div>
            <div role="columnheader" aria-label="Marcar" />
          </div>

          <SortableContext items={sorted.map((p) => p.id)} strategy={verticalListSortingStrategy}>
            <div>
              {sorted.map((prod) => (
                <ProductRow
                  key={prod.id}
                  product={prod}
                  groupMode={mode}
                  onToggleCheck={onToggleCheck}
                  onUpdate={onUpdateProduct}
                  onEditDetails={onEditProductDetails}
                  onRequestDelete={onRequestDeleteProduct}
                  onOpenPhoto={onOpenPhoto}
                  onPickPhotoDirect={onPickPhotoDirect}
                />
              ))}
            </div>
          </SortableContext>
        </div>
      )}
    </section>
  );
};
