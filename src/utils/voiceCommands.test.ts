import { describe, expect, it } from 'vitest';
import {
  findBestProductMatch,
  parseSpanishVoiceCommand,
  parseSpanishVoiceCommands,
} from './voiceCommands';

describe('parseSpanishVoiceCommand', () => {
  it('parses add commands with quantity, price, and category', () => {
    expect(parseSpanishVoiceCommand('agrega 2 leches deslactosadas a 1.45 en lácteos')).toEqual({
      type: 'add',
      name: 'Leches deslactosadas',
      quantity: 2,
      unitPrice: 1.45,
      categoryHint: 'lácteos',
    });
  });

  it('parses compound commands referencing the same product', () => {
    expect(
      parseSpanishVoiceCommands('desmarca la arena y aumenta a 5 la cantidad')
    ).toEqual([
      { type: 'uncheck', query: 'arena' },
      { type: 'updateQuantity', query: 'arena', quantity: 5 },
    ]);
  });

  it('matches singular/plural product names to avoid duplicates', () => {
    const products = [
      { id: 'p8', name: 'Arena para gato NutraPro (bolsa 4 kg)' },
      { id: 'p1', name: 'DogTown Pavo (bolsa 1 kg)' },
    ];
    expect(findBestProductMatch(products, 'arenas para gato')?.id).toBe('p8');
    expect(findBestProductMatch(products, 'arena')?.id).toBe('p8');
  });

  it('parses check and uncheck commands', () => {
    expect(parseSpanishVoiceCommand('ya compré la leche')).toEqual({
      type: 'check',
      query: 'leche',
    });
    expect(parseSpanishVoiceCommand('desmarcar arroz')).toEqual({
      type: 'uncheck',
      query: 'arroz',
    });
  });

  it('parses update price and quantity commands', () => {
    expect(parseSpanishVoiceCommand('cambia el precio del pan a 2.50')).toEqual({
      type: 'updatePrice',
      query: 'pan',
      price: 2.5,
    });
    expect(parseSpanishVoiceCommand('cambia la cantidad de huevos a tres')).toEqual({
      type: 'updateQuantity',
      query: 'huevos',
      quantity: 3,
    });
    expect(parseSpanishVoiceCommand('aumente a 5 la cantidad de aguacates')).toEqual({
      type: 'updateQuantity',
      query: 'aguacates',
      quantity: 5,
    });
  });

  it('parses delete commands', () => {
    expect(parseSpanishVoiceCommand('elimina el yogurt')).toEqual({
      type: 'delete',
      query: 'yogurt',
    });
  });
});
