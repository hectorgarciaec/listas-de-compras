import { describe, expect, it } from 'vitest';
import {
  calculateProductTotal,
  calculateStoreTotal,
  getAvailableCategoriesAcrossStores,
  getStoreLocations,
  healSheetData,
  isListActivelyShared,
  normalizePhotoUrl,
  parseBooleanValue,
  parseNumericValue,
} from './calculations';
import type { CategoryItem, ProductItem, ShareEntry } from '../types/shopping';

describe('calculations', () => {
  it('calculates product total accurately', () => {
    expect(calculateProductTotal(5, 1.45)).toBe(7.25);
    expect(calculateProductTotal(3, 0.33)).toBe(0.99);
    expect(calculateProductTotal(0, 12.5)).toBe(0);
    expect(calculateProductTotal(2.5, 4)).toBe(10);
  });

  it('calculates store total EXCLUDING checked (tachados) products', () => {
    const products: ProductItem[] = [
      {
        id: 'p1',
        storeName: 'Mi Comisariato',
        categoryName: 'Lácteos',
        order: 1,
        name: 'Leche 1 L',
        quantity: 2,
        unitPrice: 1.5,
        totalPrice: 3,
        photoUrl: '',
        checked: false,
        updatedAt: '',
      },
      {
        id: 'p2',
        storeName: 'Mi Comisariato',
        categoryName: 'Lácteos',
        order: 2,
        name: 'Yogurt',
        quantity: 1,
        unitPrice: 5,
        totalPrice: 5,
        photoUrl: '',
        checked: true, // Tachado -> excluded!
        updatedAt: '',
      },
      {
        id: 'p3',
        storeName: 'Titán',
        categoryName: 'Limpieza',
        order: 1,
        name: 'Jabón',
        quantity: 1,
        unitPrice: 10,
        totalPrice: 10,
        photoUrl: '',
        checked: false,
        updatedAt: '',
      },
    ];

    expect(calculateStoreTotal(products, 'Mi Comisariato')).toBe(3);
    expect(calculateStoreTotal(products, 'Titán')).toBe(10);
    expect(calculateStoreTotal(products, 'Otra Tienda')).toBe(0);
  });

  it('merges categories across stores and marks existing ones in current store', () => {
    const categories: CategoryItem[] = [
      { id: 'c1', storeName: 'Mi Comisariato', name: 'Lácteos', order: 1 },
      { id: 'c2', storeName: 'Mi Comisariato', name: 'Despensa', order: 2 },
      { id: 'c3', storeName: 'Titán', name: 'Limpieza', order: 1 },
      { id: 'c4', storeName: 'Titán', name: 'Despensa', order: 2 },
    ];

    const availableForTitan = getAvailableCategoriesAcrossStores(categories, 'Titán');
    expect(availableForTitan).toHaveLength(3);

    const lacteos = availableForTitan.find((c) => c.name === 'Lácteos');
    expect(lacteos?.existsInCurrentStore).toBe(false);
    expect(lacteos?.stores).toEqual(['Mi Comisariato']);

    const despensa = availableForTitan.find((c) => c.name === 'Despensa');
    expect(despensa?.existsInCurrentStore).toBe(true);
    expect(despensa?.stores).toContain('Mi Comisariato');
    expect(despensa?.stores).toContain('Titán');
  });

  it('auto-heals rows added by Gemini without ID, Orden, Tachado, or existing Tienda/Categoria', () => {
    const result = healSheetData({
      rawStores: [],
      rawCategories: [],
      rawProducts: [
        [
          '', // missing ID_Prod
          'Supermaxi', // store did not exist
          'Panadería', // category did not exist
          '', // missing Orden
          'Pan integral 500 g',
          '2',
          '$2.25',
          '', // missing Precio_Total
          '',
          '', // empty Tachado
          '', // empty Actualizado_En
        ],
      ],
      rawShares: [['maria@gmail.com', '', 'Héctor', 'hector@gmail.com', 'Aceptada', '']],
    });

    expect(result.wasHealed).toBe(true);
    expect(result.stores).toHaveLength(1);
    expect(result.stores[0].name).toBe('Supermaxi');
    expect(result.categories).toHaveLength(1);
    expect(result.categories[0].name).toBe('Panadería');
    expect(result.categories[0].storeName).toBe('Supermaxi');
    expect(result.products).toHaveLength(1);
    expect(result.products[0].id).toMatch(/^p_/);
    expect(result.products[0].order).toBe(1);
    expect(result.products[0].quantity).toBe(2);
    expect(result.products[0].unitPrice).toBe(2.25);
    expect(result.products[0].totalPrice).toBe(4.5);
    expect(result.products[0].checked).toBe(false);
    expect(result.shares[0].status).toBe('Aceptada');
  });

  it('parses numbers and booleans resiliently', () => {
    expect(parseNumericValue('$12.50')).toBe(12.5);
    expect(parseNumericValue('3,5')).toBe(3.5);
    expect(parseBooleanValue('TRUE')).toBe(true);
    expect(parseBooleanValue('sí')).toBe(true);
    expect(parseBooleanValue('FALSE')).toBe(false);
    expect(parseBooleanValue('')).toBe(false);
  });

  it('detects active shared state only when at least one share is Aceptada', () => {
    const pending: ShareEntry[] = [
      {
        invitedEmail: 'a@b.com',
        invitedName: 'A',
        invitedByName: 'H',
        invitedByEmail: 'h@b.com',
        status: 'Pendiente',
        date: '',
      },
    ];
    expect(isListActivelyShared(pending)).toBe(false);

    const accepted: ShareEntry[] = [
      ...pending,
      {
        invitedEmail: 'c@d.com',
        invitedName: 'C',
        invitedByName: 'H',
        invitedByEmail: 'h@b.com',
        status: 'Aceptada',
        date: '',
      },
    ];
    expect(isListActivelyShared(accepted)).toBe(true);
  });

  it('normalizes Google Drive photo links and rejects accidental .gdoc links', () => {
    expect(
      normalizePhotoUrl('https://drive.google.com/file/d/1AbCdEf123456/view?usp=sharing')
    ).toBe('https://lh3.googleusercontent.com/d/1AbCdEf123456=w1024');
    expect(
      normalizePhotoUrl('https://drive.google.com/open?id=1AbCdEf123456')
    ).toBe('https://lh3.googleusercontent.com/d/1AbCdEf123456=w1024');
    expect(
      normalizePhotoUrl('https://docs.google.com/document/d/1FakeDocId/edit')
    ).toBe('');
    expect(normalizePhotoUrl('https://lh3.googleusercontent.com/d/xyz=w1024')).toBe(
      'https://lh3.googleusercontent.com/d/xyz=w1024'
    );
  });

  it('reads optional Ubicacion column L and sorts store locations naturally', () => {
    const healed = healSheetData({
      rawStores: [['t1', 'Supermaxi', 1]],
      rawCategories: [['c1', 'Supermaxi', 'Despensa', 1]],
      rawProducts: [
        ['p1', 'Supermaxi', 'Despensa', 1, 'Arroz', 1, 2, 2, '', 'FALSE', '2027-01-01', 'Pasillo 10'],
        ['p2', 'Supermaxi', 'Despensa', 2, 'Leche', 1, 1.5, 1.5, '', 'FALSE', '2027-01-01', 'Pasillo 2'],
        ['p3', 'Supermaxi', 'Despensa', 3, 'Sal', 1, 0.8, 0.8, '', 'FALSE', '2027-01-01'],
      ],
      rawShares: [],
    });

    expect(healed.wasHealed).toBe(false);
    expect(healed.products[0].location).toBe('Pasillo 10');
    expect(healed.products[2].location).toBe('');
    expect(getStoreLocations(healed.products, 'Supermaxi')).toEqual(['Pasillo 2', 'Pasillo 10']);
  });
});
