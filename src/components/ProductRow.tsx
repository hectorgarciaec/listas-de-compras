import React, { useEffect, useRef, useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Camera, Check, Menu, Trash2 } from 'lucide-react';
import type { ProductItem } from '../types/shopping';
import { formatQuantity, formatUSD, parseNumericValue } from '../utils/calculations';

interface ProductRowProps {
  product: ProductItem;
  onToggleCheck: (id: string) => void;
  onUpdate: (
    id: string,
    patch: Partial<Pick<ProductItem, 'name' | 'quantity' | 'unitPrice'>>
  ) => void;
  onRequestDelete: (product: ProductItem) => void;
  onOpenPhoto: (product: ProductItem) => void;
  onPickPhotoDirect: (product: ProductItem) => void;
}

export const ProductRow: React.FC<ProductRowProps> = ({
  product,
  onToggleCheck,
  onUpdate,
  onRequestDelete,
  onOpenPhoto,
  onPickPhotoDirect,
}) => {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: product.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 40 : undefined,
  };

  const [editingField, setEditingField] = useState<'name' | 'quantity' | 'unitPrice' | null>(null);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingField && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingField]);

  const startEdit = (field: 'name' | 'quantity' | 'unitPrice') => {
    setEditingField(field);
    if (field === 'name') setDraft(product.name);
    if (field === 'quantity') setDraft(formatQuantity(product.quantity));
    if (field === 'unitPrice') setDraft(String(product.unitPrice));
  };

  const commitEdit = () => {
    if (!editingField) return;
    if (editingField === 'name') {
      if (draft.trim() && draft.trim() !== product.name) {
        onUpdate(product.id, { name: draft.trim() });
      }
    } else if (editingField === 'quantity') {
      const nextQty = Math.max(0, parseNumericValue(draft, product.quantity));
      if (nextQty !== product.quantity) {
        onUpdate(product.id, { quantity: nextQty });
      }
    } else if (editingField === 'unitPrice') {
      const nextPrice = Math.max(0, parseNumericValue(draft, product.unitPrice));
      if (nextPrice !== product.unitPrice) {
        onUpdate(product.id, { unitPrice: nextPrice });
      }
    }
    setEditingField(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitEdit();
    } else if (e.key === 'Escape') {
      setEditingField(null);
    }
  };

  const checkedRowClass = product.checked ? 'opacity-50 bg-slate-50/70' : 'bg-white';
  const strikeClass = product.checked ? 'line-through text-slate-400' : '';

  return (
    <tr
      ref={setNodeRef}
      style={style}
      data-testid={`product-row-${product.id}`}
      className={`border-t border-slate-100 transition-colors ${checkedRowClass} ${
        isDragging ? 'shadow-lg bg-teal-50/80 relative' : ''
      }`}
    >
      {/* 1. Drag handle (NO header title) */}
      <td className="pl-1 pr-0.5 py-2.5 w-7 align-middle text-center">
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label="Reordenar producto"
          data-testid={`drag-handle-${product.id}`}
          style={{ touchAction: 'none' }}
          className="inline-flex items-center justify-center w-6 h-8 text-slate-400 hover:text-slate-700 cursor-grab active:cursor-grabbing rounded"
        >
          <Menu className="w-4 h-4" strokeWidth={2} />
        </button>
      </td>

      {/* 2. Nombre (inline edit + trash action when editing) */}
      <td className="px-1.5 py-2 align-middle min-w-[110px]">
        {editingField === 'name' ? (
          <div className="flex items-center gap-1">
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitEdit}
              onKeyDown={handleKeyDown}
              data-testid={`input-name-${product.id}`}
              className="w-full min-w-0 text-[13px] bg-white border border-teal-600 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            />
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onRequestDelete(product);
                setEditingField(null);
              }}
              aria-label="Eliminar producto"
              className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => startEdit('name')}
            data-testid={`cell-name-${product.id}`}
            className={`w-full text-left text-[13px] font-medium text-slate-900 leading-snug break-words ${strikeClass}`}
          >
            {product.name}
          </button>
        )}
      </td>

      {/* 3. Cant. (pure number, inline edit) */}
      <td className="px-1 py-2 align-middle text-center w-12">
        {editingField === 'quantity' ? (
          <input
            ref={inputRef}
            type="text"
            inputMode="decimal"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitEdit}
            onKeyDown={handleKeyDown}
            data-testid={`input-qty-${product.id}`}
            className="w-11 text-center text-[13px] tabular-nums bg-white border border-teal-600 rounded-lg px-1 py-1 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
          />
        ) : (
          <button
            type="button"
            onClick={() => startEdit('quantity')}
            data-testid={`cell-qty-${product.id}`}
            className={`w-full text-center text-[13px] font-medium tabular-nums text-slate-700 py-1 rounded hover:bg-slate-100 ${strikeClass}`}
          >
            {formatQuantity(product.quantity)}
          </button>
        )}
      </td>

      {/* 4. P. Unit. (inline edit) */}
      <td className="px-1 py-2 align-middle text-right w-16">
        {editingField === 'unitPrice' ? (
          <input
            ref={inputRef}
            type="text"
            inputMode="decimal"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitEdit}
            onKeyDown={handleKeyDown}
            data-testid={`input-unit-${product.id}`}
            className="w-15 max-w-[60px] text-right text-[12px] tabular-nums bg-white border border-teal-600 rounded-lg px-1 py-1 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
          />
        ) : (
          <button
            type="button"
            onClick={() => startEdit('unitPrice')}
            data-testid={`cell-unit-${product.id}`}
            className={`w-full text-right text-[12px] tabular-nums text-slate-600 py-1 rounded hover:bg-slate-100 ${strikeClass}`}
          >
            {formatUSD(product.unitPrice)}
          </button>
        )}
      </td>

      {/* 5. P. Total (auto calculated) */}
      <td
        data-testid={`cell-total-${product.id}`}
        className={`px-1 py-2 align-middle text-right w-16 text-[12px] font-semibold tabular-nums text-slate-900 ${strikeClass}`}
      >
        {formatUSD(product.totalPrice)}
      </td>

      {/* 6. Foto */}
      <td className="px-1 py-2 align-middle text-center w-10">
        {product.photoUrl ? (
          <button
            type="button"
            onClick={() => onOpenPhoto(product)}
            data-testid={`cell-photo-${product.id}`}
            aria-label="Ver foto del producto"
            className="inline-flex w-8 h-8 rounded-lg overflow-hidden border border-slate-200 hover:border-teal-600 transition-colors"
          >
            <img
              src={product.photoUrl}
              alt={product.name}
              className="w-full h-full object-cover"
              loading="lazy"
            />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onPickPhotoDirect(product)}
            data-testid={`cell-add-photo-${product.id}`}
            aria-label="Añadir foto"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-dashed border-slate-300 text-slate-400 hover:text-teal-700 hover:border-teal-500 transition-colors"
          >
            <Camera className="w-3.5 h-3.5" />
          </button>
        )}
      </td>

      {/* 7. Check */}
      <td className="pl-1 pr-2 py-2 align-middle text-center w-9">
        <button
          type="button"
          role="checkbox"
          aria-checked={product.checked}
          aria-label={product.checked ? 'Desmarcar producto' : 'Marcar producto como tachado'}
          data-testid={`check-btn-${product.id}`}
          onClick={() => onToggleCheck(product.id)}
          className={`inline-flex items-center justify-center w-6 h-6 rounded-md border transition-colors ${
            product.checked
              ? 'bg-teal-700 border-teal-700 text-white'
              : 'bg-white border-slate-300 hover:border-teal-600'
          }`}
        >
          {product.checked && <Check className="w-4 h-4" strokeWidth={3} />}
        </button>
      </td>
    </tr>
  );
};
