import { env } from 'node:process';
import { expect, test } from '@playwright/test';

test('customer places an order and finds it in history', async ({ page }) => {
  const {
    PORTAL_URL,
    TEST_CUSTOMER_EMAIL,
    TEST_CUSTOMER_PASSWORD,
    TEST_PRODUCT_NAME,
  } = env;

  if (!PORTAL_URL || !TEST_CUSTOMER_EMAIL || !TEST_CUSTOMER_PASSWORD || !TEST_PRODUCT_NAME) {
    throw new Error('Set the portal URL, test customer email and password, and product name.');
  }

  await page.goto(new URL('/login', PORTAL_URL).href);
  await page.getByLabel('Email').fill(TEST_CUSTOMER_EMAIL);
  await page.getByLabel('Password').fill(TEST_CUSTOMER_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await page.getByRole('spinbutton', { name: TEST_PRODUCT_NAME }).fill('1');
  await page.getByRole('button', { name: 'Place order', exact: true }).click();

  const orderHeading = page.getByRole('heading', { name: /^Order \d+$/ });
  await expect(orderHeading).toBeVisible({ timeout: 25_000 });
  const orderName = await orderHeading.innerText();

  await page.getByRole('link', { name: 'Orders', exact: true }).click();
  await expect(page.getByRole('link', { name: orderName, exact: true })).toBeVisible();
});