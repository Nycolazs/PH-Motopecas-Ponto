import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { copyField } from './copy-field.js';

function stubClipboard(writeText: () => Promise<void>): void {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
}

function stubLegacyCopy(copy: () => boolean): void {
  Object.defineProperty(document, 'execCommand', { configurable: true, value: copy });
}

describe('copyField', () => {
  let field: HTMLInputElement;

  beforeEach(() => {
    field = document.createElement('input');
    field.value = 'ponto_abc';
    document.body.append(field);
  });

  afterEach(() => {
    field.remove();
    Reflect.deleteProperty(navigator, 'clipboard');
    Reflect.deleteProperty(document, 'execCommand');
  });

  it('uses the clipboard when the browser allows it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);

    await expect(copyField(field)).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('ponto_abc');
  });

  it('copies the selected text when the clipboard is denied, as in the desktop app', async () => {
    stubClipboard(() => Promise.reject(new DOMException('denied', 'NotAllowedError')));
    const copy = vi.fn().mockReturnValue(true);
    stubLegacyCopy(copy);

    await expect(copyField(field)).resolves.toBe(true);
    expect(copy).toHaveBeenCalledWith('copy');
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 'ponto_abc'.length]);
  });

  it('leaves the text selected when nothing can copy it', async () => {
    stubLegacyCopy(() => false);

    await expect(copyField(field)).resolves.toBe(false);
    expect(document.activeElement).toBe(field);
    expect(field.selectionEnd).toBe('ponto_abc'.length);
  });
});
