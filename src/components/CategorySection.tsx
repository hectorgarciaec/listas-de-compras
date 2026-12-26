import React, { useEffect, useRef, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Check, Minus, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { CategoryItem, ProductItem } from '../types/shopping';
import { ProductRow } from './ProductRow';

interface CategorySectionProps {
  category: CategoryItem;
  products: ProductItem[];
  onAddProduct: (categoryName: string) => void;
  onRenameCategory: (categoryId: string, newName: string) => void;
  onRequestDeleteCategory: (category: CategoryItem) => void;
  onToggleCheck: (id: string) => void;
  onUpdateProduct: (
    id: string,
    patch: Partial<Pick<ProductItem, 'name' | 'quantity' | 'unitPrice'>>
  ) => void;
  onRequestDeleteProduct: (product: ProductItem) => void;
  onOpenPhoto: (product: ProductItem) => void;
  onPickPhotoDirect: (product: ProductItem) => void;
  onReorder: (categoryName: string, orderedIds: string[]) => void;
}

export const CategorySection: React.FC<CategorySectionProps> = ({
  category,
  products,
  onAddProduct,
  onRenameCategory,
  onRequestDeleteCategory,
  onToggleCheck,
  onUpdateProduct,
  onRequestDeleteProduct,
  onOpenPhoto,
  onPickPhotoDirect,
  onReorder,
}) => {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 8 } })
  );

  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState(category.name);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`cat_collapsed_${category.id}`) === '1';
    } catch {
      return false;
    }
  });
  const inputRef = useRef<HTMLInputElement>(null);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(`cat_collapsed_${category.id}`, next ? '1' : '0');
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
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== category.name) {
      onRenameCategory(category.id, trimmed);
    } else {
      setDraftName(category.name);
    }
    setIsEditingName(false);
  };

  const sorted = products.slice().sort((a, b) => a.order - b.order);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = sorted.findIndex((p) => p.id === active.id);
    const newIndex = sorted.findIndex((p) => p.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    const reordered = arrayMove(sorted, oldIndex, newIndex);
    onReorder(
      category.name,
      reordered.map((p) => p.id)
    );
  };

  return (
    <section
      data-testid={`category-section-${category.name}`}
      className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
    >
      {/* Category header with collapse (-/+), Title, Edit, Delete and Add Product (+) buttons */}
      <div
        className={`flex items-center justify-between gap-2 px-3 py-2.5 bg-slate-50/70 ${
          collapsed ? '' : 'border-b border-slate-100'
        }`}
      >
        <button
          type="button"
          onClick={toggleCollapsed}
          data-testid={`toggle-category-btn-${category.name}`}
          aria-label={collapsed ? `Expandir categoría ${category.name}` : `Contraer categoría ${category.name}`}
          title={collapsed ? 'Expandir' : 'Contraer'}
          className="inline-flex items-center justify-center w-6 h-6 rounded-md border border-slate-300 bg-white text-slate-600 hover:border-teal-600 hover:text-teal-700 transition-colors shrink-0"
        >
          {collapsed ? <Plus className="w-3.5 h-3.5" strokeWidth={2.5} /> : <Minus className="w-3.5 h-3.5" strokeWidth={2.5} />}
        </button>

        {isEditingName ? (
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
          <h2 className="text-sm font-bold text-slate-900 tracking-tight truncate flex-1">
            {category.name}
          </h2>
        )}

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
              <button
                type="button"
                onClick={() => onRequestDeleteCategory(category)}
                data-testid={`delete-category-btn-${category.name}`}
                aria-label={`Eliminar categoría ${category.name}`}
                className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => onAddProduct(category.name)}
            data-testid={`add-product-btn-${category.name}`}
            aria-label={`Agregar producto en ${category.name}`}
            className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-teal-700 hover:bg-teal-800 text-white transition-colors shrink-0 ml-0.5"
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} />
          </button>
        </div>
      </div>

      {/* Products grid (hidden when collapsed so only the category title shows) */}
      {collapsed ? null : sorted.length === 0 ? (
        <div className="px-4 py-4 text-center">
          <button
            type="button"
            onClick={() => onAddProduct(category.name)}
            className="text-xs font-medium text-teal-700 hover:underline"
          >
            + Agregar primer producto en {category.name}
          </button>
        </div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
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
                    onToggleCheck={onToggleCheck}
                    onUpdate={onUpdateProduct}
                    onRequestDelete={onRequestDeleteProduct}
                    onOpenPhoto={onOpenPhoto}
                    onPickPhotoDirect={onPickPhotoDirect}
                  />
                ))}
              </div>
            </SortableContext>
          </div>
        </DndContext>
      )}
    </section>
  );
};
