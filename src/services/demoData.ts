import type { PendingInvitation, ShoppingListData, UserProfile } from '../types/shopping';

export const DEMO_USER: UserProfile = {
  email: 'hector@ejemplo.com',
  name: 'Héctor Gómez',
};

const now = new Date().toISOString();

// Clean SVG data URI thumbnails for demo realism (no external network dependency)
function makeThumb(emojiBg: string, label: string, color: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">
    <rect width="160" height="160" rx="24" fill="${emojiBg}"/>
    <circle cx="80" cy="64" r="34" fill="${color}" opacity="0.18"/>
    <text x="80" y="75" font-family="Inter,Arial,sans-serif" font-size="28" font-weight="700" fill="${color}" text-anchor="middle">${label}</text>
    <rect x="34" y="114" width="92" height="12" rx="6" fill="${color}" opacity="0.25"/>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function createDemoLists(): ShoppingListData[] {
  return [
    {
      id: 'demo-sheet-semanal',
      name: 'Supermercado Semanal',
      fileName: 'Lista de Compras - Supermercado Semanal',
      ownerEmail: DEMO_USER.email,
      ownerName: DEMO_USER.name,
      isSharedWithMe: false,
      lastSyncedAt: now,
      stores: [
        { id: 't_1', name: 'Mi Comisariato', order: 1 },
        { id: 't_2', name: 'Titán', order: 2 },
      ],
      categories: [
        { id: 'c_1', storeName: 'Mi Comisariato', name: 'Lácteos', order: 1 },
        { id: 'c_2', storeName: 'Mi Comisariato', name: 'Despensa', order: 2 },
        { id: 'c_3', storeName: 'Mi Comisariato', name: 'Frutas y Verduras', order: 3 },
        { id: 'c_4', storeName: 'Titán', name: 'Limpieza', order: 1 },
        { id: 'c_5', storeName: 'Titán', name: 'Despensa', order: 2 },
      ],
      products: [
        {
          id: 'p_1',
          storeName: 'Mi Comisariato',
          categoryName: 'Lácteos',
          order: 1,
          name: 'Funda de Leche Deslactosada 1 L',
          quantity: 5,
          unitPrice: 1.45,
          totalPrice: 7.25,
          photoUrl: makeThumb('#EFF6FF', '1L', '#2563EB'),
          checked: false,
          updatedAt: now,
        },
        {
          id: 'p_2',
          storeName: 'Mi Comisariato',
          categoryName: 'Lácteos',
          order: 2,
          name: 'Queso Mozzarella rallado 400 g',
          quantity: 1,
          unitPrice: 4.9,
          totalPrice: 4.9,
          photoUrl: '',
          checked: false,
          updatedAt: now,
        },
        {
          id: 'p_3',
          storeName: 'Mi Comisariato',
          categoryName: 'Lácteos',
          order: 3,
          name: 'Yogurt griego natural 500 g',
          quantity: 2,
          unitPrice: 2.8,
          totalPrice: 5.6,
          photoUrl: makeThumb('#F0FDFA', 'YG', '#0F766E'),
          checked: true,
          updatedAt: now,
        },
        {
          id: 'p_4',
          storeName: 'Mi Comisariato',
          categoryName: 'Despensa',
          order: 1,
          name: 'Arroz blanco grano largo 2 kg',
          quantity: 2,
          unitPrice: 3.15,
          totalPrice: 6.3,
          photoUrl: '',
          checked: false,
          updatedAt: now,
        },
        {
          id: 'p_5',
          storeName: 'Mi Comisariato',
          categoryName: 'Despensa',
          order: 2,
          name: 'Aceite de oliva extra virgen 500 ml',
          quantity: 1,
          unitPrice: 8.5,
          totalPrice: 8.5,
          photoUrl: makeThumb('#FEFCE8', 'AO', '#CA8A04'),
          checked: false,
          updatedAt: now,
        },
        {
          id: 'p_6',
          storeName: 'Mi Comisariato',
          categoryName: 'Frutas y Verduras',
          order: 1,
          name: 'Aguacate Hass maduro',
          quantity: 4,
          unitPrice: 0.75,
          totalPrice: 3.0,
          photoUrl: '',
          checked: false,
          updatedAt: now,
        },
        {
          id: 'p_7',
          storeName: 'Titán',
          categoryName: 'Limpieza',
          order: 1,
          name: 'Detergente líquido ropa 3 L',
          quantity: 1,
          unitPrice: 11.4,
          totalPrice: 11.4,
          photoUrl: makeThumb('#F5F3FF', 'DL', '#7C3AED'),
          checked: false,
          updatedAt: now,
        },
        {
          id: 'p_8',
          storeName: 'Titán',
          categoryName: 'Limpieza',
          order: 2,
          name: 'Papel higiénico triple hoja 12 rollos',
          quantity: 1,
          unitPrice: 6.25,
          totalPrice: 6.25,
          photoUrl: '',
          checked: false,
          updatedAt: now,
        },
        {
          id: 'p_9',
          storeName: 'Titán',
          categoryName: 'Despensa',
          order: 1,
          name: 'Café molido gourmet 400 g',
          quantity: 2,
          unitPrice: 5.5,
          totalPrice: 11.0,
          photoUrl: '',
          checked: false,
          updatedAt: now,
        },
      ],
      shares: [
        {
          invitedEmail: 'maria@ejemplo.com',
          invitedName: 'María López',
          invitedByName: DEMO_USER.name,
          invitedByEmail: DEMO_USER.email,
          status: 'Aceptada',
          date: now,
        },
      ],
    },
    {
      id: 'demo-sheet-farmacia',
      name: 'Farmacia y Casa',
      fileName: 'Lista de Compras - Farmacia y Casa',
      ownerEmail: DEMO_USER.email,
      ownerName: DEMO_USER.name,
      isSharedWithMe: false,
      lastSyncedAt: now,
      stores: [{ id: 't_f1', name: 'Fybeca', order: 1 }],
      categories: [{ id: 'c_f1', storeName: 'Fybeca', name: 'Cuidado Personal', order: 1 }],
      products: [
        {
          id: 'p_f1',
          storeName: 'Fybeca',
          categoryName: 'Cuidado Personal',
          order: 1,
          name: 'Protector solar FPS 50+',
          quantity: 1,
          unitPrice: 18.5,
          totalPrice: 18.5,
          photoUrl: '',
          checked: false,
          updatedAt: now,
        },
      ],
      shares: [],
    },
  ];
}

export function createDemoInvitations(): Array<{
  invitation: PendingInvitation;
  listData: ShoppingListData;
}> {
  return [
    {
      invitation: {
        listId: 'demo-sheet-asado',
        listName: 'Asado del Sábado',
        invitedByName: 'María López',
        invitedByEmail: 'maria@ejemplo.com',
        invitedEmail: DEMO_USER.email,
        status: 'Pendiente',
        date: now,
      },
      listData: {
        id: 'demo-sheet-asado',
        name: 'Asado del Sábado',
        fileName: 'Lista de Compras - Asado del Sábado',
        ownerEmail: 'maria@ejemplo.com',
        ownerName: 'María López',
        isSharedWithMe: true,
        lastSyncedAt: now,
        stores: [{ id: 't_a1', name: 'Mi Comisariato', order: 1 }],
        categories: [{ id: 'c_a1', storeName: 'Mi Comisariato', name: 'Carnes y Parrilla', order: 1 }],
        products: [
          {
            id: 'p_a1',
            storeName: 'Mi Comisariato',
            categoryName: 'Carnes y Parrilla',
            order: 1,
            name: 'Carbón vegetal 3 kg',
            quantity: 2,
            unitPrice: 4.5,
            totalPrice: 9.0,
            photoUrl: '',
            checked: false,
            updatedAt: now,
          },
        ],
        shares: [
          {
            invitedEmail: DEMO_USER.email,
            invitedName: DEMO_USER.name,
            invitedByName: 'María López',
            invitedByEmail: 'maria@ejemplo.com',
            status: 'Pendiente',
            date: now,
          },
        ],
      },
    },
  ];
}
