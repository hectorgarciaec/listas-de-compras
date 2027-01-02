import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Image as ImageIcon,
  Mail,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { ProductItem } from '../types/shopping';
import {
  getAvailableCategoriesAcrossStores,
  getStoreLocations,
  isListActivelyShared,
  parseNumericValue,
} from '../utils/calculations';
import { compressImageFile, pickNativePhoto, type CompressedImage } from '../utils/image';
import { useShoppingStore } from '../store/useShoppingStore';

/* ---------- Base Modal Shell ---------- */
const ModalShell: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  testId?: string;
}> = ({ title, onClose, children, testId }) => (
  <div
    className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-0 sm:p-4"
    onClick={onClose}
  >
    <div
      data-testid={testId}
      onClick={(e) => e.stopPropagation()}
      className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 max-h-[88vh] flex flex-col overflow-hidden safe-pb"
    >
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
        <h3 className="text-base font-bold text-slate-900">{title}</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
      <div className="p-5 overflow-y-auto flex-1">{children}</div>
    </div>
  </div>
);

/* ---------- 1. List Selector Bottom Sheet ---------- */
export const ListSelectorModal: React.FC<{ onClose: () => void; onCreateNew: () => void }> = ({
  onClose,
  onCreateNew,
}) => {
  const { lists, activeListId, selectList } = useShoppingStore();

  return (
    <ModalShell title="Tus listas de compras" onClose={onClose} testId="list-selector-modal">
      <div className="space-y-2">
        {lists.map((list) => {
          const isActive = list.id === activeListId;
          const shared = isListActivelyShared(list.shares);
          return (
            <button
              key={list.id}
              type="button"
              onClick={() => {
                selectList(list.id);
                onClose();
              }}
              className={`w-full flex items-center justify-between px-4 py-3 rounded-2xl border text-left transition-colors ${
                isActive
                  ? 'bg-teal-50 border-teal-600 text-teal-900'
                  : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
              }`}
            >
              <div className="min-w-0 flex items-center gap-2">
                <span className="font-semibold text-sm truncate">{list.name}</span>
                {shared && <Users className="w-4 h-4 text-teal-700 shrink-0" />}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] text-slate-400">
                  {list.stores.length} tienda{list.stores.length === 1 ? '' : 's'}
                </span>
                {isActive && <Check className="w-4 h-4 text-teal-700" strokeWidth={2.5} />}
              </div>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => {
            onClose();
            onCreateNew();
          }}
          className="w-full mt-3 flex items-center justify-center gap-2 py-3 rounded-2xl border border-dashed border-teal-400 text-teal-700 font-semibold text-sm hover:bg-teal-50 transition-colors"
        >
          <Plus className="w-4 h-4" />
          Crear nueva lista
        </button>
      </div>
    </ModalShell>
  );
};

/* ---------- 2. New List Modal ---------- */
export const NewListModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { createList } = useShoppingStore();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    await createList(name.trim());
    setBusy(false);
    onClose();
  };

  return (
    <ModalShell title="Nueva lista de compras" onClose={onClose} testId="new-list-modal">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
            Nombre de la lista
          </label>
          <input
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Mercado del Mes"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
        </div>
        <button
          type="submit"
          disabled={!name.trim() || busy}
          className="w-full rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 text-white font-semibold text-sm py-3 transition-colors"
        >
          {busy ? 'Creando Google Sheet...' : 'Crear lista'}
        </button>
      </form>
    </ModalShell>
  );
};

/* ---------- 3. Rename List Modal ---------- */
export const RenameListModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { lists, activeListId, renameList } = useShoppingStore();
  const active = lists.find((l) => l.id === activeListId);
  const [name, setName] = useState(active?.name ?? '');

  if (!active) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await renameList(active.id, name.trim());
    onClose();
  };

  return (
    <ModalShell title="Renombrar lista" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <input
          type="text"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
        />
        <button
          type="submit"
          disabled={!name.trim()}
          className="w-full rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold text-sm py-3"
        >
          Guardar nombre
        </button>
      </form>
    </ModalShell>
  );
};

/* ---------- 4. Add Store Modal ---------- */
export const AddStoreModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { addStore } = useShoppingStore();
  const [name, setName] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    addStore(name.trim());
    onClose();
  };

  return (
    <ModalShell title="Agregar tienda" onClose={onClose} testId="add-store-modal">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
            Nombre de la tienda
          </label>
          <input
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Mi Comisariato, Titán, Supermaxi"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
        </div>
        <button
          type="submit"
          disabled={!name.trim()}
          className="w-full rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 text-white font-semibold text-sm py-3"
        >
          Agregar tienda
        </button>
      </form>
    </ModalShell>
  );
};

/* ---------- 5. Manage Stores Modal ---------- */
export const ManageStoresModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { lists, activeListId, renameStore, deleteStore } = useShoppingStore();
  const active = lists.find((l) => l.id === activeListId);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  if (!active) return null;

  const commitStoreRename = (storeId: string) => {
    const trimmed = draft.trim();
    if (trimmed) {
      renameStore(storeId, trimmed);
    }
    setEditingId(null);
    setDraft('');
  };

  const cancelStoreRename = () => {
    setEditingId(null);
    setDraft('');
  };

  return (
    <ModalShell title="Gestionar tiendas" onClose={onClose} testId="manage-stores-modal">
      <div className="space-y-2">
        {active.stores.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-4">No hay tiendas en esta lista.</p>
        ) : (
          active.stores.map((store) => (
            <div
              key={store.id}
              className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50"
            >
              {editingId === store.id ? (
                <>
                  <input
                    type="text"
                    autoFocus
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitStoreRename(store.id);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        cancelStoreRename();
                      }
                    }}
                    data-testid={`input-store-name-${store.id}`}
                    className="flex-1 min-w-0 rounded-lg border border-teal-600 px-2.5 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                  />
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      commitStoreRename(store.id);
                    }}
                    onClick={() => commitStoreRename(store.id)}
                    aria-label="Guardar nombre de tienda"
                    data-testid={`save-store-btn-${store.id}`}
                    className="p-1.5 rounded-lg bg-teal-700 text-white hover:bg-teal-800 shrink-0"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      cancelStoreRename();
                    }}
                    onClick={cancelStoreRename}
                    aria-label="Cancelar edición"
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </>
              ) : (
                <>
                  <span className="text-sm font-medium text-slate-800 truncate flex-1">
                    {store.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(store.id);
                      setDraft(store.name);
                    }}
                    aria-label="Renombrar tienda"
                    data-testid={`edit-store-btn-${store.id}`}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 shrink-0"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteStore(store.id)}
                    aria-label="Eliminar tienda"
                    data-testid={`delete-store-btn-${store.id}`}
                    className="p-1.5 rounded-lg text-red-500 hover:bg-red-100 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          ))
        )}
      </div>
    </ModalShell>
  );
};

/* ---------- 6. Share List Modal ---------- */
export const ShareListModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { lists, activeListId, shareActiveList, showToast } = useShoppingStore();
  const active = lists.find((l) => l.id === activeListId);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);

  if (!active) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim().includes('@')) return;
    setBusy(true);
    try {
      await shareActiveList(email.trim());
      setEmail('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo compartir la lista.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell title="Compartir lista" onClose={onClose} testId="share-list-modal">
      <form onSubmit={handleSubmit} className="space-y-3 mb-5">
        <p className="text-xs text-slate-500">
          Escribe el correo de Google de la persona. Recibirá permiso de Editor en el Google Sheet y en su carpeta de fotos.
        </p>
        <div className="flex gap-2">
          <input
            type="email"
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="correo@gmail.com"
            data-testid="share-email-input"
            className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
          <button
            type="submit"
            disabled={!email.trim().includes('@') || busy}
            data-testid="share-send-btn"
            className="px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 text-white font-semibold text-sm flex items-center gap-1.5"
          >
            <UserPlus className="w-4 h-4" />
            {busy ? '...' : 'Enviar'}
          </button>
        </div>
      </form>

      <div className="border-t border-slate-100 pt-3">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
          Personas en esta lista
        </p>
        {active.shares.length === 0 ? (
          <p className="text-xs text-slate-400">Aún no has compartido esta lista.</p>
        ) : (
          <div className="space-y-2">
            {active.shares.map((s) => (
              <div
                key={s.invitedEmail}
                className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800 truncate">{s.invitedName}</p>
                  <p className="text-[11px] text-slate-500 truncate">{s.invitedEmail}</p>
                </div>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                    s.status === 'Aceptada'
                      ? 'bg-emerald-100 text-emerald-800'
                      : s.status === 'Rechazada'
                      ? 'bg-red-100 text-red-700'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {s.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </ModalShell>
  );
};

/* ---------- 7. Invitations Inbox Modal (✉️) ---------- */
export const InvitationsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { invitations, acceptInvitation, rejectInvitation } = useShoppingStore();

  return (
    <ModalShell title="Invitaciones recibidas" onClose={onClose} testId="invitations-modal">
      {invitations.length === 0 ? (
        <div className="text-center py-8">
          <Mail className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-600">No tienes invitaciones pendientes</p>
        </div>
      ) : (
        <div className="space-y-3">
          {invitations.map((inv) => (
            <div
              key={inv.listId}
              data-testid={`invitation-card-${inv.listId}`}
              className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-3"
            >
              <div>
                <p className="text-sm font-bold text-slate-900">{inv.listName}</p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Invitación de <span className="font-semibold">{inv.invitedByName}</span> ({inv.invitedByEmail})
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void acceptInvitation(inv.listId)}
                  data-testid={`accept-inv-${inv.listId}`}
                  className="flex-1 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                >
                  Aceptar
                </button>
                <button
                  type="button"
                  onClick={() => void rejectInvitation(inv.listId)}
                  data-testid={`reject-inv-${inv.listId}`}
                  className="flex-1 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold"
                >
                  Rechazar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </ModalShell>
  );
};

/* ---------- 8. Add / Reuse Category Modal ---------- */
export const AddCategoryModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { lists, activeListId, activeStoreName, addOrReuseCategory } = useShoppingStore();
  const active = lists.find((l) => l.id === activeListId);
  const [newName, setNewName] = useState('');

  if (!active || !activeStoreName) return null;

  const available = getAvailableCategoriesAcrossStores(active.categories, activeStoreName);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    addOrReuseCategory(newName.trim(), activeStoreName);
    onClose();
  };

  return (
    <ModalShell
      title={`Agregar categoría en ${activeStoreName}`}
      onClose={onClose}
      testId="add-category-modal"
    >
      <form onSubmit={handleCreate} className="space-y-3 mb-5">
        <label className="block text-xs font-semibold text-slate-600">
          Crear nueva categoría
        </label>
        <div className="flex gap-2">
          <input
            type="text"
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Ej. Bebidas, Panadería..."
            data-testid="new-category-input"
            className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
          <button
            type="submit"
            disabled={!newName.trim()}
            data-testid="create-category-submit"
            className="px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 text-white text-sm font-semibold"
          >
            Crear
          </button>
        </div>
      </form>

      {available.length > 0 && (
        <div className="border-t border-slate-100 pt-3">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
            Categorías existentes en esta lista
          </p>
          <div className="space-y-1.5">
            {available.map((cat) => (
              <button
                key={cat.name}
                type="button"
                disabled={cat.existsInCurrentStore}
                data-testid={`reuse-cat-${cat.name}`}
                onClick={() => {
                  addOrReuseCategory(cat.name, activeStoreName);
                  onClose();
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-left text-sm transition-colors ${
                  cat.existsInCurrentStore
                    ? 'bg-slate-50 border-slate-100 text-slate-400 cursor-default'
                    : 'bg-white border-slate-200 hover:border-teal-600 hover:bg-teal-50/60 text-slate-800'
                }`}
              >
                <div className="min-w-0">
                  <span className="font-medium block truncate">{cat.name}</span>
                  <span className="text-[11px] text-slate-400">
                    En: {cat.stores.join(', ')}
                  </span>
                </div>
                {cat.existsInCurrentStore ? (
                  <span className="text-[11px] font-semibold text-teal-700 shrink-0">Ya aquí</span>
                ) : (
                  <span className="text-xs font-semibold text-teal-700 shrink-0">Reutilizar</span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </ModalShell>
  );
};

/* ---------- 9. Add Product Modal ---------- */
export const AddProductModal: React.FC<{
  categoryName: string;
  onClose: () => void;
}> = ({ categoryName, onClose }) => {
  const { lists, activeListId, activeStoreName, addProduct, showToast } = useShoppingStore();
  const activeList = lists.find((l) => l.id === activeListId);
  const existingLocations =
    activeList && activeStoreName ? getStoreLocations(activeList.products, activeStoreName) : [];
  const [name, setName] = useState('');
  const [qtyStr, setQtyStr] = useState('1');
  const [priceStr, setPriceStr] = useState('0');
  const [location, setLocation] = useState('');
  const [photo, setPhoto] = useState<CompressedImage | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!activeStoreName) return null;

  const handlePickPhoto = async (source: 'camera' | 'gallery') => {
    try {
      const native = await pickNativePhoto(source);
      if (native) {
        setPhoto(native);
        return;
      }
      if (fileInputRef.current) {
        if (source === 'camera') {
          fileInputRef.current.setAttribute('capture', 'environment');
        } else {
          fileInputRef.current.removeAttribute('capture');
        }
        fileInputRef.current.click();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo abrir la cámara.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setPhoto(compressed);
    } catch {
      showToast('Error al comprimir la imagen.');
    }
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    await addProduct({
      storeName: activeStoreName,
      categoryName,
      name: name.trim(),
      quantity: Math.max(0, parseNumericValue(qtyStr, 1)),
      unitPrice: Math.max(0, parseNumericValue(priceStr, 0)),
      location: location.trim(),
      photo,
    });
    setBusy(false);
    onClose();
  };

  return (
    <ModalShell
      title={`Nuevo producto · ${categoryName}`}
      onClose={onClose}
      testId="add-product-modal"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Nombre</label>
          <input
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Funda de Leche Deslactosada 1 L"
            data-testid="new-product-name"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Cantidad</label>
            <input
              type="text"
              inputMode="decimal"
              value={qtyStr}
              onChange={(e) => setQtyStr(e.target.value)}
              data-testid="new-product-qty"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm tabular-nums focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Precio por unidad ($)
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={priceStr}
              onChange={(e) => setPriceStr(e.target.value)}
              data-testid="new-product-price"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm tabular-nums focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1 flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-teal-700" />
            Ubicación / Pasillo (opcional)
          </label>
          <input
            type="text"
            list="store-locations-list"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Ej. Pasillo 4, Refrigerados, Entrada..."
            data-testid="new-product-location"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
          {existingLocations.length > 0 && (
            <datalist id="store-locations-list">
              {existingLocations.map((loc) => (
                <option key={loc} value={loc} />
              ))}
            </datalist>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Foto (opcional)</label>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void handleFileChange(e)}
          />
          {photo ? (
            <div className="flex items-center gap-3 p-2 rounded-xl border border-slate-200 bg-slate-50">
              <img
                src={photo.dataUrl}
                alt="Vista previa"
                className="w-14 h-14 rounded-lg object-cover border border-slate-200"
              />
              <button
                type="button"
                onClick={() => setPhoto(null)}
                className="text-xs font-semibold text-red-600 hover:underline"
              >
                Quitar foto
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handlePickPhoto('camera')}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700"
              >
                <Camera className="w-4 h-4" />
                Tomar foto
              </button>
              <button
                type="button"
                onClick={() => void handlePickPhoto('gallery')}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700"
              >
                <ImageIcon className="w-4 h-4" />
                Galería
              </button>
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={!name.trim() || busy}
          data-testid="new-product-submit"
          className="w-full rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 text-white font-semibold text-sm py-3 transition-colors"
        >
          {busy ? 'Guardando...' : 'Agregar producto'}
        </button>
      </form>
    </ModalShell>
  );
};

/* ---------- 9b. Edit Product Details Modal (Move category + edit location/pasillo) ---------- */
export const EditProductModal: React.FC<{
  product: ProductItem;
  onClose: () => void;
}> = ({ product, onClose }) => {
  const { lists, activeListId, updateProduct, moveProductToCategory, showToast } =
    useShoppingStore();
  const activeList = lists.find((l) => l.id === activeListId);
  const storeCategories = activeList
    ? activeList.categories
        .filter((c) => c.storeName.toLowerCase() === product.storeName.toLowerCase())
        .sort((a, b) => a.order - b.order)
    : [];
  const existingLocations = activeList
    ? getStoreLocations(activeList.products, product.storeName)
    : [];

  const [name, setName] = useState(product.name);
  const [qtyStr, setQtyStr] = useState(String(product.quantity));
  const [priceStr, setPriceStr] = useState(String(product.unitPrice));
  const [categoryName, setCategoryName] = useState(product.categoryName);
  const [location, setLocation] = useState(product.location ?? '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const categoryChanged = categoryName.toLowerCase() !== product.categoryName.toLowerCase();
    updateProduct(product.id, {
      name: name.trim(),
      quantity: Math.max(0, parseNumericValue(qtyStr, product.quantity)),
      unitPrice: Math.max(0, parseNumericValue(priceStr, product.unitPrice)),
      location: location.trim(),
    });
    if (categoryChanged) {
      moveProductToCategory(product.id, categoryName);
      showToast(`Movido a "${categoryName}".`);
    } else {
      showToast('Producto actualizado.');
    }
    onClose();
  };

  return (
    <ModalShell title="Detalles del producto" onClose={onClose} testId="edit-product-modal">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Nombre</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            data-testid="edit-product-name"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Cantidad</label>
            <input
              type="text"
              inputMode="decimal"
              value={qtyStr}
              onChange={(e) => setQtyStr(e.target.value)}
              data-testid="edit-product-qty"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm tabular-nums focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Precio por unidad ($)
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={priceStr}
              onChange={(e) => setPriceStr(e.target.value)}
              data-testid="edit-product-price"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm tabular-nums focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Categoría</label>
          <select
            value={categoryName}
            onChange={(e) => setCategoryName(e.target.value)}
            data-testid="edit-product-category"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          >
            {storeCategories.map((cat) => (
              <option key={cat.id} value={cat.name}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1 flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-teal-700" />
            Ubicación / Pasillo en {product.storeName}
          </label>
          <input
            type="text"
            list="edit-store-locations-list"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Ej. Pasillo 4, Refrigerados, Entrada..."
            data-testid="edit-product-location"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
          {existingLocations.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {existingLocations.map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => setLocation(loc)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                    location.trim().toLowerCase() === loc.toLowerCase()
                      ? 'bg-teal-700 border-teal-700 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-teal-500'
                  }`}
                >
                  {loc}
                </button>
              ))}
            </div>
          )}
          {existingLocations.length > 0 && (
            <datalist id="edit-store-locations-list">
              {existingLocations.map((loc) => (
                <option key={loc} value={loc} />
              ))}
            </datalist>
          )}
        </div>

        <button
          type="submit"
          disabled={!name.trim()}
          data-testid="edit-product-submit"
          className="w-full rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 text-white font-semibold text-sm py-3 transition-colors"
        >
          Guardar cambios
        </button>
      </form>
    </ModalShell>
  );
};

/* ---------- 10. Fullscreen Photo Viewer Modal ---------- */
export const PhotoViewerModal: React.FC<{
  product: ProductItem;
  onClose: () => void;
}> = ({ product, onClose }) => {
  const { updateProductPhoto, removeProductPhoto, showToast } = useShoppingStore();
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleChangePhoto = async (source: 'camera' | 'gallery') => {
    try {
      const native = await pickNativePhoto(source);
      if (native) {
        await updateProductPhoto(product.id, native);
        onClose();
        return;
      }
      if (fileRef.current) {
        if (source === 'camera') fileRef.current.setAttribute('capture', 'environment');
        else fileRef.current.removeAttribute('capture');
        fileRef.current.click();
      }
    } catch {
      showToast('No se pudo cambiar la foto.');
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await compressImageFile(file);
    await updateProductPhoto(product.id, compressed);
    onClose();
  };

  return (
    <div
      data-testid="photo-viewer-modal"
      className="fixed inset-0 z-50 bg-black/90 flex flex-col justify-between p-4 safe-pt safe-pb"
      onClick={onClose}
    >
      <div className="flex items-center justify-between text-white">
        <p className="text-sm font-semibold truncate pr-4">{product.name}</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar foto"
          className="p-2 rounded-full bg-white/15 hover:bg-white/25"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 flex items-center justify-center my-4" onClick={(e) => e.stopPropagation()}>
        <img
          src={product.photoUrl}
          alt={product.name}
          className="max-h-[70vh] max-w-full rounded-2xl object-contain shadow-2xl"
        />
      </div>

      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void handleFile(e)} />
      <div className="flex gap-2 max-w-md mx-auto w-full" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => void handleChangePhoto('camera')}
          className="flex-1 py-3 rounded-xl bg-white text-slate-900 text-xs font-semibold flex items-center justify-center gap-1.5"
        >
          <Camera className="w-4 h-4" />
          Cambiar foto
        </button>
        <button
          type="button"
          onClick={() => {
            removeProductPhoto(product.id);
            onClose();
          }}
          className="flex-1 py-3 rounded-xl bg-red-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
        >
          <Trash2 className="w-4 h-4" />
          Eliminar foto
        </button>
      </div>
    </div>
  );
};

/* ---------- 10b. Photo Source Picker Modal (Empty Photo Tap) ---------- */
export const PhotoSourceModal: React.FC<{
  product: ProductItem;
  onClose: () => void;
}> = ({ product, onClose }) => {
  const { updateProductPhoto, showToast } = useShoppingStore();
  const fileRef = useRef<HTMLInputElement>(null);

  const handlePick = async (source: 'camera' | 'gallery') => {
    try {
      const native = await pickNativePhoto(source);
      if (native) {
        await updateProductPhoto(product.id, native);
        onClose();
        return;
      }
      if (fileRef.current) {
        if (source === 'camera') {
          fileRef.current.setAttribute('capture', 'environment');
        } else {
          fileRef.current.removeAttribute('capture');
        }
        fileRef.current.click();
      }
    } catch {
      showToast('No se pudo abrir la cámara o galería.');
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      await updateProductPhoto(product.id, compressed);
      onClose();
    } catch {
      showToast('Error al comprimir o subir la imagen.');
    }
  };

  return (
    <ModalShell title="Agregar foto" onClose={onClose} testId="photo-source-modal">
      <p className="text-xs text-slate-500 mb-4 truncate">{product.name}</p>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleFile(e)}
      />
      <div className="space-y-2.5">
        <button
          type="button"
          onClick={() => void handlePick('camera')}
          data-testid="photo-source-camera"
          className="w-full flex items-center justify-center gap-2.5 py-3.5 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors"
        >
          <Camera className="w-5 h-5" />
          Tomar foto
        </button>
        <button
          type="button"
          onClick={() => void handlePick('gallery')}
          data-testid="photo-source-gallery"
          className="w-full flex items-center justify-center gap-2.5 py-3.5 rounded-2xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors"
        >
          <ImageIcon className="w-5 h-5" />
          Seleccionar foto
        </button>
        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100"
        >
          Cancelar
        </button>
      </div>
    </ModalShell>
  );
};

/* ---------- 11. Confirm Modal ---------- */
export const ConfirmModal: React.FC<{
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}> = ({ title, message, confirmLabel, onConfirm, onClose }) => (
  <ModalShell title={title} onClose={onClose}>
    <p className="text-sm text-slate-600 mb-5">{message}</p>
    <div className="flex gap-2">
      <button
        type="button"
        onClick={onClose}
        className="flex-1 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold"
      >
        Cancelar
      </button>
      <button
        type="button"
        onClick={() => {
          onConfirm();
          onClose();
        }}
        className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold"
      >
        {confirmLabel}
      </button>
    </div>
  </ModalShell>
);
