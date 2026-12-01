import { chromium } from 'playwright-core';

const REF = 'vozkmhkxesboiggujvvh';
const TOKEN_KEY = `sb-${REF}-auth-token`;
const BASE = 'http://localhost:5188/';

const months = Array.from({ length: 36 }, (_, i) => {
  const d = new Date(Date.UTC(2023, i, 1));
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return {
    time_key: i + 1,
    month_year: `${mm}-${d.getUTCFullYear()}`,
    month_name: d.toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' }),
  };
});

const base = 1_080_000;
const monthly = months.map((m, i) => {
  const season = [0.86, 0.9, 0.98, 1.02, 1.06, 1.04, 0.96, 0.93, 1.08, 1.13, 1.2, 1.28][i % 12];
  const drift = 1 + i * 0.006;
  const net = Math.round(base * season * drift + (i % 5) * 14_000);
  const gross = Math.round(net * (1.085 + (i % 3) * 0.004));
  return {
    time_key: m.time_key,
    month_year: m.month_year,
    month_name: m.month_name,
    transactions: 410 + ((i * 37) % 90),
    net_sales: net,
    gross_sales: gross,
    anomalies: 22 + ((i * 13) % 26),
  };
});

const kpiFor = (from = 1, to = 36) => {
  const rows = monthly.filter((m) => m.time_key >= from && m.time_key <= to);
  const sum = (f) => rows.reduce((a, m) => a + f(m), 0);
  const transactions = sum((m) => m.transactions);
  const net = sum((m) => m.net_sales);
  const gross = sum((m) => m.gross_sales);
  const anomalies = sum((m) => m.anomalies);
  return {
    transactions,
    net_sales: net,
    gross_sales: gross,
    discount: gross - net,
    active_accounts: rows.length ? 25 : 0,
    active_products: rows.length ? 50 : 0,
    active_vendors: rows.length ? 15 : 0,
    active_regions: rows.length ? 10 : 0,
    avg_net: Math.round(net / transactions),
    anomalies,
    confirmed_errors: 4,
  };
};

const groups = [
  ['Beverages', 10_820_000], ['Snacks', 8_940_000], ['Dairy', 7_310_000], ['Frozen Foods', 6_480_000],
  ['Bakery', 5_760_000], ['Household', 4_920_000], ['Personal Care', 4_180_000], ['Produce', 3_620_000],
  ['Meat & Seafood', 2_880_000], ['Confectionery', 2_140_000],
];
const regions = [
  ['North', 11_640_000], ['Central', 9_820_000], ['South', 8_760_000], ['East', 7_940_000], ['West', 6_880_000],
  ['Northeast', 3_120_000], ['Southwest', 2_440_000], ['Southeast', 1_960_000], ['Northwest', 1_460_000], ['Central Metro', 920_000],
];
const accounts = ['Aurora Retail Group', 'Bayan Grocers', 'Canlaon Market', 'Dalisay Supermart', 'Eastgate Trading', 'Fortuna Stores', 'Gintong Ani Foods', 'Harbor Point Retail', 'Isla Mart', 'Jade Coast Supply'];
const products = ['Premium Arabica 1kg', 'Sparkling Water 24-pack', 'Oat Milk 1L', 'Rice Blend 5kg', 'Cold Brew Concentrate', 'Cheddar Block 500g', 'Truffle Potato Chips', 'Extra Virgin Olive Oil', 'Frozen Berry Mix', 'Dark Chocolate 85%'];
const vendors = ['Highland Roasters', 'AquaVista Beverages', 'GreenField Dairy', 'Golden Grain Co.', 'ColdChain Foods', 'Artisan Pantry', 'Sunrise Imports', 'Pacific Harvest', 'Alpine Provisions', 'Metro Wholesale'];
const breakdownFor = (dim) => {
  const data = dim === 'group' ? groups : dim === 'region' ? regions : dim === 'account' ? accounts.map((n, i) => [n, 5_100_000 - i * 340_000]) : dim === 'product' ? products.map((n, i) => [n, 3_400_000 - i * 240_000]) : vendors.map((n, i) => [n, 2_600_000 - i * 190_000]);
  return data.map(([label, net]) => ({ label, transactions: Math.round(net / 3015), net_sales: net, gross_sales: Math.round(net * 1.09) }));
};

const session = {
  access_token: 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJkZW1vLXVzZXIiLCJlbWFpbCI6ImVtbWFudWVsQG9kbWlsbG8uZGV2IiwiYXVkIjoiYXV0aGVudGljYXRlZCIsImV4cCI6NDEwMjQ0NDgwMH0.',
  refresh_token: 'demo-refresh',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  token_type: 'bearer',
  user: {
    id: 'demo-user',
    aud: 'authenticated',
    email: 'emmanuel@olmedillo.dev',
    phone: '',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { full_name: 'Emmanuel Olmedillo' },
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
  },
};

const json = (route, body, extra = {}) => route.fulfill({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body),
  headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', ...extra },
});

async function makePage(browser, { theme = 'light', width = 1440, height = 900 } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await context.addInitScript(([key, value, t]) => {
    localStorage.setItem(key, value);
    localStorage.setItem('vcd-theme', t);
  }, [TOKEN_KEY, JSON.stringify(session), theme]);
  const page = await context.newPage();
  // Order matters: Playwright resolves the most recently registered matching route first.
  await page.route('**/rest/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const table = url.pathname.split('/').pop();
    const counts = { sales_fact: 16000, product_dimension: 50, account_dimension: 25, time_dimension: 36, vendor_dimension: 15, region_dimension: 10 };
    const n = counts[table] ?? 0;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '[]',
      headers: {
        'access-control-allow-origin': '*',
        'access-control-expose-headers': 'content-range',
        'content-range': `0-0/${n}`,
      },
    });
  });
  await page.route('**/rest/v1/time_dimension**', (route) => json(route, months));
  await page.route('**/rest/v1/rpc/**', async (route) => {
    const name = route.request().url().split('/').pop().split('?')[0];
    const body = route.request().postDataJSON() ?? {};
    if (name === 'bi_kpis') return json(route, [kpiFor(body.p_from, body.p_to)]);
    if (name === 'bi_monthly') return json(route, monthly.filter((m) => m.time_key >= (body.p_from ?? 1) && m.time_key <= (body.p_to ?? 36)));
    if (name === 'bi_anomaly_summary') return json(route, [{ category: 'confirmed_error', n: 4 }, { category: 'needs_review', n: 65 }]);
    if (name === 'bi_breakdown') {
      const scale = kpiFor(body.p_from, body.p_to).net_sales / kpiFor().net_sales;
      return json(route, breakdownFor(body.p_dim).map((r) => {
        const net = Math.round(r.net_sales * scale);
        return { ...r, net_sales: net, gross_sales: Math.round(net * 1.09), transactions: Math.round(net / 3015) };
      }));
    }
    return json(route, []);
  });
  await page.route('**/auth/v1/**', (route) => json(route, {}));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1400);
  return { context, page };
}

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
});
const out = '.impeccable/review/theme-after';

for (const [name, opts] of [
  ['desktop-light', { theme: 'light', width: 1440, height: 900 }],
  ['desktop-dark', { theme: 'dark', width: 1440, height: 900 }],
  ['laptop-light', { theme: 'light', width: 1280, height: 800 }],
  ['tablet-light', { theme: 'light', width: 1024, height: 768 }],
  ['mobile-light', { theme: 'light', width: 390, height: 844 }],
  ['mobile-dark', { theme: 'dark', width: 390, height: 844 }],
  ['small-light', { theme: 'light', width: 320, height: 568 }],
]) {
  const { context, page } = await makePage(browser, opts);
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  await page.screenshot({ path: `${out}/${name}-fold.png` });
  console.log(name, await page.locator('h1').first().innerText().catch(() => 'NO H1'));
  await context.close();
}

// Exercise the 12-month range so the statement shows period-over-period deltas.
{
  const { context, page } = await makePage(browser, { theme: 'light', width: 1440, height: 900 });
  await page.locator('select[aria-label="Period preset"]').selectOption('l12');
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `${out}/desktop-light-12m.png`, fullPage: true });
  console.log('12m', await page.locator('select[aria-label="Period preset"]').inputValue());
  await page.emulateMedia({ media: 'print' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/desktop-print.png`, fullPage: true });
  await context.close();
}

// Login is public: verify the new palette keeps the committed violet/ink surface intact.
for (const theme of ['light', 'dark']) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await context.addInitScript((t) => localStorage.setItem('vcd-theme', t), theme);
  const page = await context.newPage();
  await page.goto(`${BASE}login`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/login-${theme}.png` });
  console.log(`login-${theme}`, await page.locator('h1').first().innerText().catch(() => 'NO H1'));
  await context.close();
}

await browser.close();
