import React, { useEffect, useRef, useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Camera, Check, MapPin, Menu, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { ProductItem, StoreGroupMode } from '../types/shopping';
import { formatQuantity, formatUSD, parseNumericValue } from '../utils/calculations';

interface ProductRowProps {
  product: ProductItem;
  groupMode?: StoreGroupMode;
  onToggleCheck: (id: string) => void;
  onUpdate: (
    id: string,
    patch: Partial<
      Pick<ProductItem, 'name' | 'quantity' | 'unitPrice' | 'categoryName' | 'location'>
    >
  ) => void;
  onEditDetails?: (product: ProductItem) => void;
  onRequestDelete: (product: ProductItem) => void;
  onOpenPhoto: (product: ProductItem) => void;
  onPickPhotoDirect: (product: ProductItem) => void;
}

const SWIPE_THRESHOLD = 72;
const SWIPE_MAX = 112;

export const ProductRow: React.FC<ProductRowProps> = ({
  product,
  groupMode = 'category',
  onToggleCheck,
  onUpdate,
  onEditDetails,
  onRequestDelete,
  onOpenPhoto,
  onPickPhotoDirect,
}) => {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({
      id: product.id,
      data: {
        type: 'product',
        product,
      },
    });

  const sortableStyle: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 40 : undefined,
  };

  const [editingField, setEditingField] = useState<'name' | 'quantity' | 'unitPrice' | null>(null);
  const [draft, setDraft] = useState('');
  const [swipeX, setSwipeX] = useState(0);
  const [swiping, setSwiping] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const swipeStartRef = useRef<{ x: number; y: number; active: boolean; locked: boolean } | null>(
    null
  );

  useEffect(() => {
    if (editingField && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingField]);

  const startEdit = (field: 'name' | 'quantity' | 'unitPrice') => {
    if (Math.abs(swipeX) > 6) return;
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

  // Bidirectional horizontal swipe (left OR right) to reveal red delete icon
  const handleTouchStart = (e: React.TouchEvent) => {
    if (editingField || isDragging) return;
    const target = e.target as HTMLElement;
    if (target.closest(`[data-testid="drag-handle-${product.id}"]`)) return;
    const touch = e.touches[0];
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY, active: false, locked: false };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const start = swipeStartRef.current;
    if (!start || start.locked || editingField || isDragging) return;
    const touch = e.touches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;

    if (!start.active) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dy) >= Math.abs(dx) * 0.9) {
        // User is scrolling vertically; ignore swipe
        start.locked = true;
        return;
      }
      start.active = true;
      setSwiping(true);
    }

    const clamped = Math.max(-SWIPE_MAX, Math.min(SWIPE_MAX, dx));
    setSwipeX(clamped);
  };

  const handleTouchEnd = () => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || !start.active) {
      setSwiping(false);
      return;
    }
    const shouldDelete = Math.abs(swipeX) >= SWIPE_THRESHOLD;
    setSwiping(false);
    setSwipeX(0);
    if (shouldDelete) {
      onRequestDelete(product);
    }
  };

  const checkedRowClass = product.checked ? 'opacity-50 bg-slate-50/90' : 'bg-white';
  const strikeClass = product.checked ? 'line-through text-slate-400' : '';
  const revealRatio = Math.min(1, Math.abs(swipeX) / SWIPE_THRESHOLD);

  return (
    <div
      ref={setNodeRef}
      style={sortableStyle}
      data-testid={`product-row-${product.id}`}
      className={`relative overflow-hidden border-t border-slate-100 ${
        isDragging ? 'shadow-lg z-40 rounded-lg' : ''
      }`}
    >
      {/* Red delete background revealed when swiping either right or left */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 flex items-center justify-between px-4 bg-red-500 text-white transition-opacity ${
          swipeX !== 0 ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div
          className="flex items-center gap-1.5 font-semibold text-xs"
          style={{ opacity: swipeX > 0 ? Math.max(0.35, revealRatio) : 0 }}
        >
          <Trash2 className="w-5 h-5" />
          <span>Eliminar</span>
        </div>
        <div
          className="flex items-center gap-1.5 font-semibold text-xs"
          style={{ opacity: swipeX < 0 ? Math.max(0.35, revealRatio) : 0 }}
        >
          <span>Eliminar</span>
          <Trash2 className="w-5 h-5" />
        </div>
      </div>

      {/* Foreground swipeable 7-column grid row */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        style={{
          transform: `translateX(${swipeX}px)`,
          transition: swiping ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className={`relative grid grid-cols-[28px_minmax(0,1fr)_44px_60px_60px_38px_32px] items-center ${checkedRowClass} ${
          isDragging ? 'bg-teal-50/90' : ''
        }`}
      >
        {/* 1. Drag handle (NO header title) */}
        <div className="pl-1 pr-0.5 py-2.5 flex items-center justify-center">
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
        </div>

        {/* 2. Nombre (inline edit + metadata badge for location/category) */}
        <div className="px-1.5 py-2 min-w-0">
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
              {onEditDetails && (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setEditingField(null);
                    onEditDetails(product);
                  }}
                  aria-label="Editar categoría y ubicación"
                  className="p-1.5 rounded-lg text-teal-700 hover:bg-teal-50 shrink-0"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                </button>
              )}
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
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => startEdit('name')}
                data-testid={`cell-name-${product.id}`}
                className={`w-full text-left text-[13px] font-medium text-slate-900 leading-snug break-words ${strikeClass}`}
              >
                {product.name}
              </button>
              {onEditDetails && (
                <button
                  type="button"
                  onClick={() => onEditDetails(product)}
                  data-testid={`cell-meta-${product.id}`}
                  className="mt-0.5 inline-flex items-center gap-1 max-w-full text-[10px] font-medium text-slate-400 hover:text-teal-700 transition-colors"
                >
                  {groupMode === 'location' ? (
                    <span className="truncate">{product.categoryName}</span>
                  ) : product.location ? (
                    <>
                      <MapPin className="w-2.5 h-2.5 shrink-0 text-teal-600/80" />
                      <span className="truncate text-teal-700/90">{product.location}</span>
                    </>
                  ) : (
                    <>
                      <MapPin className="w-2.5 h-2.5 shrink-0 opacity-60" />
                      <span>Ubicación</span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </div>

        {/* 3. Cant. (pure number, inline edit) */}
        <div className="px-1 py-2 text-center">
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
              className="w-10 text-center text-[13px] tabular-nums bg-white border border-teal-600 rounded-lg px-1 py-1 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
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
        </div>

        {/* 4. P. Unit. (inline edit) */}
        <div className="px-1 py-2 text-right">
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
              className="w-14 text-right text-[12px] tabular-nums bg-white border border-teal-600 rounded-lg px-1 py-1 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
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
        </div>

        {/* 5. P. Total (auto calculated) */}
        <div
          data-testid={`cell-total-${product.id}`}
          className={`px-1 py-2 text-right text-[12px] font-semibold tabular-nums text-slate-900 ${strikeClass}`}
        >
          {formatUSD(product.totalPrice)}
        </div>

        {/* 6. Foto */}
        <div className="px-0.5 py-2 flex items-center justify-center">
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
        </div>

        {/* 7. Check */}
        <div className="pr-1.5 py-2 flex items-center justify-center">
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
        </div>
      </div>
    </div>
  );
};
