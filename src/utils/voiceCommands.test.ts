import { describe, expect, it } from 'vitest';
import { parseSpanishVoiceCommand } from './voiceCommands';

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
  });

  it('parses delete commands', () => {
    expect(parseSpanishVoiceCommand('elimina el yogurt')).toEqual({
      type: 'delete',
      query: 'yogurt',
    });
  });
});
