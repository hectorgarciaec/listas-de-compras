import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ExternalLink,
  LogOut,
  Mail,
  MoreVertical,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Store,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { isListActivelyShared } from '../utils/calculations';
import { useShoppingStore } from '../store/useShoppingStore';
import { VoiceButton } from './VoiceButton';
import type { ProductItem } from '../types/shopping';

interface HeaderProps {
  onOpenListSelector: () => void;
  onOpenNewList: () => void;
  onOpenInvitations: () => void;
  onOpenAddStore: () => void;
  onOpenManageStores: () => void;
  onOpenShareList: () => void;
  onOpenRenameList: () => void;
  onOpenDeleteList: () => void;
  onRequestDeleteProduct: (product: ProductItem) => void;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenListSelector,
  onOpenNewList,
  onOpenInvitations,
  onOpenAddStore,
  onOpenManageStores,
  onOpenShareList,
  onOpenRenameList,
  onOpenDeleteList,
  onRequestDeleteProduct,
}) => {
  const {
    user,
    isDemoMode,
    googleConfigured,
    lists,
    activeListId,
    invitations,
    syncState,
    lastSyncedAt,
    uncheckAllCheckedProducts,
    getActiveSheetUrl,
    syncNow,
    loginWithGoogle,
    logout,
    showToast,
  } = useShoppingStore();

  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const activeList = lists.find((l) => l.id === activeListId) ?? null;
  const isShared = activeList ? isListActivelyShared(activeList.shares) : false;
  const pendingCount = invitations.filter((i) => i.status === 'Pendiente').length;
  const userInitials = (user?.name || user?.email || 'U').trim().charAt(0).toUpperCase();

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    if (menuOpen || profileOpen) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen, profileOpen]);

  const formattedSyncTime = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })
    : 'Sin sincronizar';

  const handleOpenSheet = () => {
    setMenuOpen(false);
    const url = getActiveSheetUrl();
    if (!url) {
      showToast('En Modo Demo no hay hoja externa en Google Sheets.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <header className="bg-white/95 backdrop-blur border-b border-slate-200 safe-pt">
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 max-w-3xl mx-auto">
        {/* Left/Center: List name + Shared icon + 3-dots menu */}
        <div className="flex items-center gap-1 min-w-0 flex-1">
          <button
            type="button"
            onClick={onOpenListSelector}
            data-testid="list-selector-btn"
            className="flex items-center gap-1.5 min-w-0 rounded-xl px-2 py-1.5 -ml-1 hover:bg-slate-100 active:bg-slate-200 transition-colors text-left"
            title="Cambiar de lista"
          >
            <span className="text-[17px] font-bold text-slate-900 truncate">
              {activeList ? activeList.name : 'Mis Listas'}
            </span>
            {isShared && (
              <span
                className="inline-flex items-center justify-center text-teal-700 shrink-0"
                title="Lista compartida"
                data-testid="shared-icon"
              >
                <Users className="w-4 h-4" strokeWidth={2.3} />
              </span>
            )}
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          {/* 3-dot vertical menu right next to list name */}
          <div className="relative shrink-0" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Opciones de la lista"
              data-testid="header-menu-btn"
              className="p-2 rounded-xl text-slate-600 hover:bg-slate-100 active:bg-slate-200 transition-colors"
            >
              <MoreVertical className="w-5 h-5" />
            </button>

            {menuOpen && (
              <div
                className="absolute left-0 top-full mt-1 w-64 rounded-2xl bg-white shadow-xl border border-slate-200 py-1.5 z-50"
                role="menu"
              >
                {activeList && (
                  <>
                    <MenuButton
                      icon={<Store className="w-4 h-4" />}
                      label="Agregar tienda"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenAddStore();
                      }}
                    />
                    <MenuButton
                      icon={<Pencil className="w-4 h-4" />}
                      label="Gestionar tiendas"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenManageStores();
                      }}
                    />
                    <MenuButton
                      icon={<UserPlus className="w-4 h-4" />}
                      label="Compartir lista"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenShareList();
                      }}
                    />
                    <MenuButton
                      icon={<Pencil className="w-4 h-4" />}
                      label="Renombrar lista"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenRenameList();
                      }}
                    />
                    <MenuButton
                      icon={<RotateCcw className="w-4 h-4" />}
                      label="Desmarcar productos tachados"
                      onClick={() => {
                        setMenuOpen(false);
                        uncheckAllCheckedProducts();
                      }}
                    />
                    <MenuButton
                      icon={<ExternalLink className="w-4 h-4" />}
                      label="Abrir en Google Sheets"
                      onClick={handleOpenSheet}
                    />
                    <MenuButton
                      icon={<Trash2 className="w-4 h-4 text-red-600" />}
                      label="Eliminar lista"
                      danger
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenDeleteList();
                      }}
                    />
                    <div className="my-1 border-t border-slate-100" />
                  </>
                )}

                <MenuButton
                  icon={
                    <RefreshCw
                      className={`w-4 h-4 ${syncState === 'syncing' ? 'animate-spin text-teal-700' : ''}`}
                    />
                  }
                  label="Sincronizar ahora"
                  subtitle={`Última: ${formattedSyncTime}${syncState === 'offline' ? ' (Offline)' : ''}`}
                  onClick={() => {
                    setMenuOpen(false);
                    void syncNow();
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Right: Voice -> + (New List) -> Mail (invitations) -> User Google Photo */}
        <div className="flex items-center gap-1 shrink-0">
          <VoiceButton onRequestDeleteProduct={onRequestDeleteProduct} />

          <button
            type="button"
            onClick={onOpenNewList}
            aria-label="Crear nueva lista"
            data-testid="new-list-btn"
            className="p-2 rounded-xl bg-teal-700 text-white hover:bg-teal-800 active:bg-teal-900 shadow-sm transition-colors"
          >
            <Plus className="w-5 h-5" strokeWidth={2.5} />
          </button>

          <button
            type="button"
            onClick={onOpenInvitations}
            aria-label="Notificaciones de invitaciones"
            data-testid="invitations-btn"
            className="relative p-2 rounded-xl text-slate-700 hover:bg-slate-100 active:bg-slate-200 transition-colors"
          >
            <Mail className="w-5 h-5" />
            {pendingCount > 0 && (
              <span
                data-testid="invitations-badge"
                className="absolute top-1 right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center leading-none shadow-sm"
              >
                {pendingCount}
              </span>
            )}
          </button>

          <div className="relative shrink-0" ref={profileRef}>
            <button
              type="button"
              onClick={() => setProfileOpen((v) => !v)}
              aria-label="Cuenta de Google"
              data-testid="profile-menu-btn"
              className="w-9 h-9 rounded-full overflow-hidden border border-slate-200 hover:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/30 bg-teal-100 text-teal-800 font-bold text-sm flex items-center justify-center transition-colors"
            >
              {user?.picture ? (
                <img
                  src={user.picture}
                  alt={user.name || 'Usuario'}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span>{userInitials}</span>
              )}
            </button>

            {profileOpen && (
              <div
                className="absolute right-0 top-full mt-1.5 w-60 rounded-2xl bg-white shadow-xl border border-slate-200 py-2 z-50"
                role="menu"
              >
                <div className="px-3.5 pb-2 mb-1 border-b border-slate-100">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {isDemoMode ? 'Modo local' : user?.name || 'Usuario'}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {isDemoMode ? 'Sin sincronizar con Google' : user?.email}
                  </p>
                </div>
                {isDemoMode ? (
                  <MenuButton
                    icon={<RefreshCw className="w-4 h-4 text-teal-700" />}
                    label="Conectar Google Sheets"
                    subtitle={
                      googleConfigured ? 'Sincroniza tus listas en la nube' : 'Requiere Client ID'
                    }
                    onClick={() => {
                      setProfileOpen(false);
                      void loginWithGoogle();
                    }}
                  />
                ) : (
                  <MenuButton
                    icon={<LogOut className="w-4 h-4 text-red-600" />}
                    label="Cerrar sesión"
                    danger
                    onClick={() => {
                      setProfileOpen(false);
                      void logout();
                    }}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};

interface MenuButtonProps {
  icon: React.ReactNode;
  label: string;
  subtitle?: string;
  danger?: boolean;
  onClick: () => void;
}

const MenuButton: React.FC<MenuButtonProps> = ({ icon, label, subtitle, danger, onClick }) => (
  <button
    type="button"
    role="menuitem"
    onClick={onClick}
    className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-left text-sm transition-colors ${
      danger ? 'text-red-600 hover:bg-red-50' : 'text-slate-700 hover:bg-slate-50'
    }`}
  >
    <span className="shrink-0 opacity-80">{icon}</span>
    <span className="flex flex-col min-w-0">
      <span className="font-medium truncate">{label}</span>
      {subtitle && <span className="text-[11px] text-slate-400">{subtitle}</span>}
    </span>
  </button>
);
