import { expect, test } from '@playwright/test';

test.describe('App Móvil Listas de Compras (390x844)', () => {
  test('flujo completo: login demo, listas, tiendas, categorías, productos, edición inline, foto, tachado y colaboración', async ({
    page,
  }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    // 1. Login screen & enter Demo Mode
    await expect(page.getByText('Listas de Compras')).toBeVisible();
    await expect(page.getByRole('button', { name: /Continuar con Google/i })).toBeVisible();
    await page.getByTestId('demo-mode-button').click();

    // 2. Header: list name, shared icon, 3-dot menu, envelope badge, + button
    await expect(page.getByTestId('list-selector-btn')).toContainText('Supermercado Semanal');
    await expect(page.getByTestId('shared-icon')).toBeVisible();
    await expect(page.getByTestId('invitations-badge')).toHaveText('1');

    // 3. Store strip with live totals excluding checked items
    // Mi Comisariato unchecked: 7.25 + 4.90 + 6.30 + 8.50 + 3.00 = $29.95 (Yogurt $5.60 is checked)
    await expect(page.getByTestId('store-total-Mi Comisariato')).toHaveText('$29.95');
    // Titán: 11.40 + 6.25 + 11.00 = $28.65
    await expect(page.getByTestId('store-total-Titán')).toHaveText('$28.65');

    // 4. Table columns check (Move handle header has NO title)
    const firstHeader = page.locator('table thead th').first();
    await expect(firstHeader).toHaveText('');

    // 5. Check (tachar) a product: row stays visible with line-through, total decreases immediately
    await page.getByTestId('check-btn-p_1').click();
    await expect(page.getByTestId('product-row-p_1')).toBeVisible();
    await expect(page.getByTestId('cell-name-p_1')).toHaveCSS('text-decoration-line', 'line-through');
    // 29.95 - 7.25 = $22.70
    await expect(page.getByTestId('store-total-Mi Comisariato')).toHaveText('$22.70');

    // Uncheck back so we test inline editing
    await page.getByTestId('check-btn-p_1').click();
    await expect(page.getByTestId('store-total-Mi Comisariato')).toHaveText('$29.95');

    // 6. Inline editing of quantity and unit price
    await page.getByTestId('cell-qty-p_2').click();
    await page.getByTestId('input-qty-p_2').fill('2');
    await page.getByTestId('input-qty-p_2').press('Enter');
    await expect(page.getByTestId('cell-total-p_2')).toHaveText('$9.80');
    // Total increased by $4.90 -> $34.85
    await expect(page.getByTestId('store-total-Mi Comisariato')).toHaveText('$34.85');

    // 7. Inline editing of product name
    await page.getByTestId('cell-name-p_2').click();
    await page.getByTestId('input-name-p_2').fill('Queso Mozzarella 400 g Light');
    await page.getByTestId('input-name-p_2').press('Enter');
    await expect(page.getByTestId('cell-name-p_2')).toHaveText('Queso Mozzarella 400 g Light');

    // 8. Expand photo thumbnail modal
    await page.getByTestId('cell-photo-p_1').click();
    await expect(page.getByTestId('photo-viewer-modal')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cambiar foto' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Eliminar foto' })).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar foto' }).click();

    // 9. Switch store to Titán & reuse category from Mi Comisariato via + Categoría
    await page.getByTestId('store-pill-Titán').click();
    await expect(page.getByTestId('category-section-Limpieza')).toBeVisible();
    await page.getByTestId('add-category-btn').click();
    await expect(page.getByTestId('add-category-modal')).toBeVisible();
    await page.getByTestId('reuse-cat-Lácteos').click();
    await expect(page.getByTestId('category-section-Lácteos')).toBeVisible();

    // 10. Add a new product inside reused category
    await page.getByTestId('add-product-btn-Lácteos').click();
    await page.getByTestId('new-product-name').fill('Mantequilla sin sal 250 g');
    await page.getByTestId('new-product-qty').fill('2');
    await page.getByTestId('new-product-price').fill('2.5');
    await page.getByTestId('new-product-submit').click();
    await expect(page.getByText('Mantequilla sin sal 250 g')).toBeVisible();
    // Titán total: 28.65 + 5.00 = $33.65
    await expect(page.getByTestId('store-total-Titán')).toHaveText('$33.65');

    // 11. Header menu -> Share list modal
    await page.getByTestId('header-menu-btn').click();
    await page.getByRole('menuitem', { name: 'Compartir lista' }).click();
    await expect(page.getByTestId('share-list-modal')).toBeVisible();
    await page.getByTestId('share-email-input').fill('invitado@gmail.com');
    await page.getByTestId('share-send-btn').click();
    await expect(page.getByTestId('share-list-modal').getByText('invitado@gmail.com')).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar' }).click();

    // 12. Invitations inbox -> Accept invitation
    await page.getByTestId('invitations-btn').click();
    await expect(page.getByTestId('invitations-modal')).toBeVisible();
    await expect(page.getByText('Asado del Sábado')).toBeVisible();
    await page.getByTestId('accept-inv-demo-sheet-asado').click();
    await page.getByRole('button', { name: 'Cerrar' }).click();
    await expect(page.getByTestId('list-selector-btn')).toContainText('Asado del Sábado');
    await expect(page.getByTestId('shared-icon')).toBeVisible();
  });
});
