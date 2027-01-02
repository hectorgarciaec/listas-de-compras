import React, { useEffect, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { arrayMove } from '@dnd-kit/sortable';
import { ArrowUp, RefreshCw, ShoppingBag, Store, WifiOff } from 'lucide-react';
import type { CategoryItem, ProductItem } from './types/shopping';
import { getStoreLocations, normalizeName } from './utils/calculations';
import { useShoppingStore } from './store/useShoppingStore';
import { Header } from './components/Header';
import { StoreStrip } from './components/StoreStrip';
import { CategorySection } from './components/CategorySection';
import {
  AddCategoryModal,
  AddProductModal,
  AddStoreModal,
  ConfirmModal,
  EditProductModal,
  InvitationsModal,
  ListSelectorModal,
  ManageStoresModal,
  NewListModal,
  PhotoSourceModal,
  PhotoViewerModal,
  RenameListModal,
  ShareListModal,
} from './components/Modals';

type ModalType =
  | null
  | 'listSelector'
  | 'newList'
  | 'renameList'
  | 'deleteList'
  | 'addStore'
  | 'manageStores'
  | 'shareList'
  | 'invitations'
  | 'addCategory';

export default function App() {
  const {
    initialized,
    user,
    sessionExpired,
    isDemoMode,
    lists,
    activeListId,
    activeStoreName,
    syncState,
    toastMessage,
    initialize,
    loginWithGoogle,
    syncNow,
    getStoreGroupMode,
    toggleProductChecked,
    updateProduct,
    deleteProduct,
    renameCategory,
    deleteCategory,
    reorderProductsInCategory,
    moveProductToCategory,
    moveProductToLocation,
    deleteList,
    showToast,
  } = useShoppingStore();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 8 } })
  );

  const [modal, setModal] = useState<ModalType>(null);
  const [addProductCategory, setAddProductCategory] = useState<string | null>(null);
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
  const [activeDragProduct, setActiveDragProduct] = useState<ProductItem | null>(null);
  const [viewingPhotoProduct, setViewingPhotoProduct] = useState<ProductItem | null>(null);
  const [pickingPhotoProduct, setPickingPhotoProduct] = useState<ProductItem | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<ProductItem | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<CategoryItem | null>(null);
  const [pullDistance, setPullDistance] = useState(0);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const touchStartY = useRef<number | null>(null);

  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 360);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  // Ultra-fast non-overlapping polling every 2.5s + instant sync when returning from Gemini/background
  useEffect(() => {
    if (!user || isDemoMode || sessionExpired) return;
    const syncIfVisible = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void syncNow();
      }
    };
    const interval = setInterval(syncIfVisible, 2_500);
    window.addEventListener('focus', syncIfVisible);
    document.addEventListener('visibilitychange', syncIfVisible);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', syncIfVisible);
      document.removeEventListener('visibilitychange', syncIfVisible);
    };
  }, [user, isDemoMode, sessionExpired, syncNow]);

  // Online/offline reconnect sync
  useEffect(() => {
    const handleOnline = () => {
      if (user && !isDemoMode) void syncNow();
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [user, isDemoMode, syncNow]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (window.scrollY === 0) {
      touchStartY.current = e.touches[0].clientY;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartY.current === null) return;
    const delta = e.touches[0].clientY - touchStartY.current;
    if (delta > 0 && window.scrollY === 0) {
      setPullDistance(Math.min(72, delta * 0.5));
    }
  };

  const handleTouchEnd = () => {
    if (pullDistance >= 56) {
      void syncNow();
    }
    setPullDistance(0);
    touchStartY.current = null;
  };

  const handlePickPhotoDirect = (product: ProductItem) => {
    setPickingPhotoProduct(product);
  };

  if (!initialized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC]">
        <RefreshCw className="w-6 h-6 text-teal-700 animate-spin" />
      </div>
    );
  }

  const activeList = lists.find((l) => l.id === activeListId) ?? null;
  const groupMode = activeStoreName ? getStoreGroupMode(activeStoreName) : 'category';
  const storeCategories = activeList && activeStoreName
    ? activeList.categories
        .filter((c) => c.storeName.toLowerCase() === activeStoreName.toLowerCase())
        .sort((a, b) => a.order - b.order)
    : [];
  const storeProducts = activeList && activeStoreName
    ? activeList.products.filter(
        (p) => p.storeName.toLowerCase() === activeStoreName.toLowerCase()
      )
    : [];
  const storeLocations =
    activeList && activeStoreName ? getStoreLocations(activeList.products, activeStoreName) : [];
  const unlocatedProducts = storeProducts.filter((p) => !normalizeName(p.location ?? ''));

  const handleDragStart = (event: DragStartEvent) => {
    const prod = storeProducts.find((p) => p.id === event.active.id) ?? null;
    setActiveDragProduct(prod);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragProduct(null);
    const { active, over } = event;
    if (!over || !activeStoreName) return;

    const draggedProd = storeProducts.find((p) => p.id === active.id);
    if (!draggedProd) return;

    const overData = over.data.current as
      | { type?: string; mode?: string; groupName?: string; product?: ProductItem }
      | undefined;

    if (groupMode === 'category') {
      const targetCategoryName =
        overData?.type === 'group'
          ? overData.groupName
          : overData?.type === 'product'
          ? overData.product?.categoryName
          : undefined;
      if (!targetCategoryName) return;

      const sameCategory =
        draggedProd.categoryName.toLowerCase() === targetCategoryName.toLowerCase();
      const targetItems = storeProducts
        .filter((p) => p.categoryName.toLowerCase() === targetCategoryName.toLowerCase())
        .sort((a, b) => a.order - b.order);

      if (sameCategory) {
        if (active.id === over.id) return;
        const oldIndex = targetItems.findIndex((p) => p.id === active.id);
        const newIndex = targetItems.findIndex((p) => p.id === over.id);
        if (oldIndex === -1 || newIndex === -1) return;
        const reordered = arrayMove(targetItems, oldIndex, newIndex);
        reorderProductsInCategory(
          activeStoreName,
          targetCategoryName,
          reordered.map((p) => p.id)
        );
      } else {
        const destWithout = targetItems.filter((p) => p.id !== draggedProd.id);
        const overIndex =
          overData?.type === 'product'
            ? destWithout.findIndex((p) => p.id === over.id)
            : -1;
        const targetOrder = overIndex >= 0 ? overIndex + 1 : destWithout.length + 1;
        moveProductToCategory(draggedProd.id, targetCategoryName, targetOrder);
        showToast(`Movido a "${targetCategoryName}".`);
      }
      return;
    }

    // Location grouping mode
    const rawTargetLoc =
      overData?.type === 'group'
        ? overData.groupName
        : overData?.type === 'product'
        ? normalizeName(overData.product?.location ?? '') || 'Sin ubicación'
        : undefined;
    if (rawTargetLoc === undefined) return;
    const normalizedTargetLoc = rawTargetLoc === 'Sin ubicación' ? '' : rawTargetLoc;
    const targetItems = storeProducts
      .filter(
        (p) => normalizeName(p.location ?? '').toLowerCase() === normalizedTargetLoc.toLowerCase()
      )
      .sort((a, b) => a.order - b.order);
    const destWithout = targetItems.filter((p) => p.id !== draggedProd.id);
    const overIndex =
      overData?.type === 'product'
        ? destWithout.findIndex((p) => p.id === over.id)
        : -1;
    const targetOrder = overIndex >= 0 ? overIndex + 1 : destWithout.length + 1;
    moveProductToLocation(draggedProd.id, normalizedTargetLoc, targetOrder);
  };

  return (
    <div
      className="min-h-screen bg-[#F8FAFC] flex flex-col safe-pb"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Sticky Header + Store Strip stay pinned together across all safe-area heights */}
      <div className="sticky top-0 z-30 bg-white shadow-[0_1px_0_0_rgba(226,232,240,1)]">
        <Header
          onOpenListSelector={() => setModal('listSelector')}
          onOpenNewList={() => setModal('newList')}
          onOpenInvitations={() => setModal('invitations')}
          onOpenAddStore={() => setModal('addStore')}
          onOpenManageStores={() => setModal('manageStores')}
          onOpenShareList={() => setModal('shareList')}
          onOpenRenameList={() => setModal('renameList')}
          onOpenDeleteList={() => setModal('deleteList')}
          onRequestDeleteProduct={(prod) => setDeletingProduct(prod)}
        />

        {/* Expired token reconnect banner (keeps session & cached lists open!) */}
        {sessionExpired && !isDemoMode && (
          <button
            type="button"
            onClick={() => void loginWithGoogle()}
            className="w-full bg-teal-50 hover:bg-teal-100 border-b border-teal-200 px-4 py-2 flex items-center justify-center gap-2 text-xs font-semibold text-teal-900 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 text-teal-700" />
            <span>Tu sesión se mantiene abierta · Toca aquí para reconectar Google Sheets</span>
          </button>
        )}

        {/* Offline / Demo banner */}
        {syncState === 'offline' && !sessionExpired && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-1.5 flex items-center justify-center gap-2 text-xs text-amber-800">
            <WifiOff className="w-3.5 h-3.5" />
            <span>Sin conexión. Los cambios se sincronizarán al volver internet.</span>
          </div>
        )}

        <StoreStrip
          onOpenAddCategory={() => setModal('addCategory')}
          onOpenAddStore={() => setModal('addStore')}
        />
      </div>

      {/* Pull-to-refresh indicator */}
      {pullDistance > 10 && (
        <div
          style={{ height: `${pullDistance}px` }}
          className="flex items-center justify-center text-teal-700 transition-all overflow-hidden"
        >
          <RefreshCw
            className={`w-4 h-4 ${pullDistance >= 56 ? 'animate-spin' : ''}`}
          />
          <span className="ml-2 text-xs font-medium">
            {pullDistance >= 56 ? 'Suelta para sincronizar' : 'Desliza para actualizar'}
          </span>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-3 pt-3 pb-16 space-y-3">
        {!activeList ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center mt-6">
            <ShoppingBag className="w-10 h-10 text-teal-700 mx-auto mb-3 opacity-80" />
            <h2 className="text-base font-bold text-slate-900 mb-1">Aún no tienes listas</h2>
            <p className="text-xs text-slate-500 mb-4">
              Presiona el botón <strong>+</strong> arriba a la derecha para crear tu primera lista en Google Sheets.
            </p>
            <button
              type="button"
              onClick={() => setModal('newList')}
              className="px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold"
            >
              Crear primera lista
            </button>
          </div>
        ) : !activeStoreName ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center mt-6">
            <Store className="w-10 h-10 text-teal-700 mx-auto mb-3 opacity-80" />
            <h2 className="text-base font-bold text-slate-900 mb-1">Agrega tu primera tienda</h2>
            <p className="text-xs text-slate-500 mb-4">
              Ejemplo: Mi Comisariato, Titán o Supermaxi.
            </p>
            <button
              type="button"
              onClick={() => setModal('addStore')}
              className="px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold"
            >
              + Agregar tienda
            </button>
          </div>
        ) : storeCategories.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center mt-4">
            <p className="text-sm font-semibold text-slate-800 mb-1">
              Sin categorías en {activeStoreName}
            </p>
            <p className="text-xs text-slate-500 mb-4">
              Crea una categoría nueva o reutiliza una de otra tienda de esta lista.
            </p>
            <button
              type="button"
              onClick={() => setModal('addCategory')}
              className="px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold"
            >
              + Categoría
            </button>
          </div>
        ) : groupMode === 'location' ? (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            <div className="space-y-3">
              {storeLocations.map((loc) => {
                const locProducts = storeProducts.filter(
                  (p) => normalizeName(p.location ?? '').toLowerCase() === loc.toLowerCase()
                );
                return (
                  <CategorySection
                    key={`loc-${loc}`}
                    dropId={`loc::${loc}`}
                    mode="location"
                    displayTitle={loc}
                    collapseStorageKey={`loc_collapsed_${activeListId}_${activeStoreName}_${loc}`}
                    products={locProducts}
                    onToggleCheck={toggleProductChecked}
                    onUpdateProduct={updateProduct}
                    onEditProductDetails={(prod) => setEditingProduct(prod)}
                    onRequestDeleteProduct={(prod) => setDeletingProduct(prod)}
                    onOpenPhoto={(prod) => setViewingPhotoProduct(prod)}
                    onPickPhotoDirect={(prod) => handlePickPhotoDirect(prod)}
                  />
                );
              })}

              {unlocatedProducts.length > 0 && (
                <CategorySection
                  key="loc-unlocated"
                  dropId="loc::Sin ubicación"
                  mode="location"
                  displayTitle="Sin ubicación"
                  collapseStorageKey={`loc_collapsed_${activeListId}_${activeStoreName}_unlocated`}
                  products={unlocatedProducts}
                  onToggleCheck={toggleProductChecked}
                  onUpdateProduct={updateProduct}
                  onEditProductDetails={(prod) => setEditingProduct(prod)}
                  onRequestDeleteProduct={(prod) => setDeletingProduct(prod)}
                  onOpenPhoto={(prod) => setViewingPhotoProduct(prod)}
                  onPickPhotoDirect={(prod) => handlePickPhotoDirect(prod)}
                />
              )}

              {storeLocations.length === 0 && unlocatedProducts.length === 0 && (
                <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center mt-4">
                  <p className="text-sm font-semibold text-slate-800 mb-1">
                    No hay productos en {activeStoreName}
                  </p>
                </div>
              )}
            </div>
            <DragOverlay>
              {activeDragProduct ? (
                <div className="px-3 py-2 rounded-xl bg-teal-700 text-white text-xs font-semibold shadow-xl max-w-[260px] truncate">
                  {activeDragProduct.name}
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            <div className="space-y-3">
              {storeCategories.map((cat) => {
                const catProducts = storeProducts.filter(
                  (p) => p.categoryName.toLowerCase() === cat.name.toLowerCase()
                );
                return (
                  <CategorySection
                    key={cat.id}
                    dropId={`cat::${cat.id}`}
                    mode="category"
                    category={cat}
                    products={catProducts}
                    onAddProduct={(catName) => setAddProductCategory(catName)}
                    onRenameCategory={renameCategory}
                    onRequestDeleteCategory={(category) => setDeletingCategory(category)}
                    onToggleCheck={toggleProductChecked}
                    onUpdateProduct={updateProduct}
                    onEditProductDetails={(prod) => setEditingProduct(prod)}
                    onRequestDeleteProduct={(prod) => setDeletingProduct(prod)}
                    onOpenPhoto={(prod) => setViewingPhotoProduct(prod)}
                    onPickPhotoDirect={(prod) => handlePickPhotoDirect(prod)}
                  />
                );
              })}
            </div>
            <DragOverlay>
              {activeDragProduct ? (
                <div className="px-3 py-2 rounded-xl bg-teal-700 text-white text-xs font-semibold shadow-xl max-w-[260px] truncate">
                  {activeDragProduct.name}
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        )}

        {isDemoMode && (
          <p className="text-center text-[11px] text-slate-400 pt-2">
            Modo Demo activo · Configura <code className="bg-slate-200/70 px-1 rounded">VITE_GOOGLE_CLIENT_ID</code> para sincronizar con Google Sheets.
          </p>
        )}
      </main>

      {/* Floating scroll-to-top button (compact, bottom-center so it never blocks row checkboxes) */}
      {showScrollTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Ir arriba"
          data-testid="scroll-to-top-btn"
          className="fixed left-1/2 -translate-x-1/2 bottom-4 z-40 w-9 h-9 rounded-full bg-teal-700/95 hover:bg-teal-800 active:scale-95 text-white shadow-md shadow-teal-900/20 flex items-center justify-center transition-all"
          style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}
        >
          <ArrowUp className="w-4 h-4" strokeWidth={2.5} />
        </button>
      )}

      {/* Toast */}
      {toastMessage && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-slate-900/95 text-white text-xs font-medium shadow-lg max-w-[90vw] text-center safe-pb">
          {toastMessage}
        </div>
      )}

      {/* Modals */}
      {modal === 'listSelector' && (
        <ListSelectorModal
          onClose={() => setModal(null)}
          onCreateNew={() => setModal('newList')}
        />
      )}
      {modal === 'newList' && <NewListModal onClose={() => setModal(null)} />}
      {modal === 'renameList' && <RenameListModal onClose={() => setModal(null)} />}
      {modal === 'deleteList' && activeList && (
        <ConfirmModal
          title="Eliminar lista"
          message={`¿Seguro que deseas eliminar "${activeList.name}"? Esta acción borrará la hoja de Google Sheets asociada.`}
          confirmLabel="Eliminar"
          onConfirm={() => void deleteList(activeList.id)}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'addStore' && <AddStoreModal onClose={() => setModal(null)} />}
      {modal === 'manageStores' && <ManageStoresModal onClose={() => setModal(null)} />}
      {modal === 'shareList' && <ShareListModal onClose={() => setModal(null)} />}
      {modal === 'invitations' && <InvitationsModal onClose={() => setModal(null)} />}
      {modal === 'addCategory' && <AddCategoryModal onClose={() => setModal(null)} />}
      {addProductCategory && (
        <AddProductModal
          categoryName={addProductCategory}
          onClose={() => setAddProductCategory(null)}
        />
      )}
      {editingProduct && (
        <EditProductModal
          product={editingProduct}
          onClose={() => setEditingProduct(null)}
        />
      )}
      {viewingPhotoProduct && (
        <PhotoViewerModal
          product={viewingPhotoProduct}
          onClose={() => setViewingPhotoProduct(null)}
        />
      )}
      {pickingPhotoProduct && (
        <PhotoSourceModal
          product={pickingPhotoProduct}
          onClose={() => setPickingPhotoProduct(null)}
        />
      )}
      {deletingProduct && (
        <ConfirmModal
          title="Eliminar producto"
          message={`¿Eliminar "${deletingProduct.name}" de la lista?`}
          confirmLabel="Eliminar"
          onConfirm={() => deleteProduct(deletingProduct.id)}
          onClose={() => setDeletingProduct(null)}
        />
      )}
      {deletingCategory && (
        <ConfirmModal
          title="Eliminar categoría"
          message={`¿Eliminar la categoría "${deletingCategory.name}" y todos sus productos en ${deletingCategory.storeName}?`}
          confirmLabel="Eliminar"
          onConfirm={() => deleteCategory(deletingCategory.id)}
          onClose={() => setDeletingCategory(null)}
        />
      )}
    </div>
  );
}
