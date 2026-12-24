import React from 'react';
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
import { Plus } from 'lucide-react';
import type { CategoryItem, ProductItem } from '../types/shopping';
import { ProductRow } from './ProductRow';

interface CategorySectionProps {
  category: CategoryItem;
  products: ProductItem[];
  onAddProduct: (categoryName: string) => void;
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
      {/* Category header + "+" button */}
      <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-50/70 border-b border-slate-100">
        <h2 className="text-sm font-bold text-slate-900 tracking-tight truncate">
          {category.name}
        </h2>
        <button
          type="button"
          onClick={() => onAddProduct(category.name)}
          data-testid={`add-product-btn-${category.name}`}
          aria-label={`Agregar producto en ${category.name}`}
          className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-teal-700 hover:bg-teal-800 text-white transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" strokeWidth={2.5} />
        </button>
      </div>

      {/* Products table with exact column order */}
      {sorted.length === 0 ? (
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
          <div className="overflow-x-auto">
            <table className="w-full table-auto border-collapse">
              <thead>
                <tr className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 bg-white border-b border-slate-100">
                  {/* Column 1: Move handle - intentionally NO title */}
                  <th className="w-7 py-2" aria-label="Mover" />
                  <th className="px-1.5 py-2 text-left">Nombre</th>
                  <th className="px-1 py-2 text-center w-12">Cant.</th>
                  <th className="px-1 py-2 text-right w-16">P. Unit.</th>
                  <th className="px-1 py-2 text-right w-16">P. Total</th>
                  <th className="px-1 py-2 text-center w-10">Foto</th>
                  <th className="pl-1 pr-2 py-2 text-center w-9" aria-label="Marcar" />
                </tr>
              </thead>
              <SortableContext items={sorted.map((p) => p.id)} strategy={verticalListSortingStrategy}>
                <tbody>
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
                </tbody>
              </SortableContext>
            </table>
          </div>
        </DndContext>
      )}
    </section>
  );
};
