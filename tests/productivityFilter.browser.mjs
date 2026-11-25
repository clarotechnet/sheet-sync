// Uses the real DashboardProvider, filters and detailed table. No database traffic.
// node tests/productivityFilter.browser.mjs <playwright-module> <screenshot-directory> <base-url>
import assert from 'node:assert/strict';

const { chromium } = await import(process.argv[2] || 'playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const baseUrl = process.argv[4] || 'http://127.0.0.1:8081';
const activity = (name, fields = {}) => ({ Recurso: name, Contrato: name, Data: '18/11/2026',
  Cidade: 'RECIFE', 'Tipo de Atividade': 'Manut Drop', Tecnologia: 'HFC', ...fields });
const fixture = [
  activity('JOAO PAULO MOREIRA DA SILVA', { 'Status da Atividade': 'não concluído', 'Cód de Baixa 1': '301 - TIPO DE OS INCORRETA' }),
  activity('BAIXA COM ESPACOS', { 'Status da Atividade': 'concluído', 'Cod de Baixa 1': ' 106 - CLIENTE AUSENTE' }),
  activity('AJUSTE MANUAL', { 'Status da Atividade': 'Improdutiva' }),
  activity('MARCUS DA SILVA CAMURCA', { 'Status da Atividade': 'cancelado' }),
  activity('CANCELADO COM BAIXA', { 'Status da Atividade': 'Cancelada', 'Cód de Baixa 1': '301' }),
  activity('CANCELADO EXTERNO', { 'Cód de Baixa 1': '301', 'Motivo de Fechamento Externo': 'Cancelado no Sistema NETSMS' }),
  activity('SERVICO 409', { 'Status da Atividade': 'pendente', 'Cód de Baixa 1': '409 - SERVICO CONCLUIDO' }),
  activity('OS EXECUTADA', { 'Cód de Baixa 1': '301', 'Status da O.S 1': 'Executada' }),
  activity('FABIO DE SOUZA APOLINARIO', { 'Status da Atividade': 'pendente' }),
  activity('OUTRA CIDADE', { Cidade: 'NATAL', 'Cód de Baixa 1': '301' }),
  activity('FORA DO PERIODO', { Data: '31/10/2026', 'Cód de Baixa 1': '301' }),
];
await context.route('**/src/hooks/useAtividades.ts*', (route) => route.fulfill({
  contentType: 'application/javascript',
  body: `import React from '/node_modules/.vite/deps/react.js';
    const data = ${JSON.stringify(fixture)};
    const noop = () => {};
    export const useAtividades = () => ({ data, fetchData: noop, setData: noop, mergeNewData: noop });`,
}));
await context.route('**/src/contexts/AuthContext.tsx*', (route) => route.fulfill({
  contentType: 'application/javascript', body: 'export const useAuth = () => ({ isAdmin: false });',
}));
await context.route('**/src/integrations/supabase/externalClient.ts*', (route) => route.fulfill({
  contentType: 'application/javascript', body: 'export const externalSupabase = {};',
}));
await context.route('**/src/main.tsx*', (route) => route.fulfill({
  contentType: 'application/javascript',
  body: `import React from '/node_modules/.vite/deps/react.js';
    import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
    import '/src/index.css';
    import { DashboardProvider } from '/src/contexts/DashboardContext.tsx';
    import { Filters } from '/src/components/dashboard/Filters.tsx';
    import { DataTable } from '/src/components/dashboard/DataTable.tsx';
    ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(DashboardProvider, null,
      React.createElement('main', {style: {padding: '24px'}}, React.createElement(Filters), React.createElement(DataTable))));`,
}));
await context.route('https://**', (route) => route.abort());
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
const table = page.getByRole('table');
const rows = () => table.locator('tbody tr');
const filter = (label) => page.locator('.form-group').filter({ has: page.getByText(label, { exact: true }) });
const toggle = async (label, option) => {
  const group = filter(label);
  if (!await group.locator('.multi-select-dropdown').count()) await group.locator('.multi-select-button').click();
  await group.getByText(option, { exact: true }).click();
  await group.locator('.multi-select-button').click();
};
const expectStatuses = async (statuses, count) => {
  await page.waitForFunction((expected) => document.querySelector('tbody')?.rows.length === expected, count);
  const statusIndex = (await table.locator('thead th').allTextContents()).findIndex((label) => label.trim() === 'Status');
  assert.ok(statusIndex >= 0);
  const actual = await rows().evaluateAll((elements, index) => elements.map((row) => row.cells[index]?.textContent.trim()), statusIndex);
  assert.ok(actual.every((status) => statuses.includes(status)), JSON.stringify(actual));
};
try {
  await page.clock.setFixedTime(new Date('2026-11-19T15:00:00Z'));
  await page.goto(baseUrl);
  await page.getByRole('heading', { name: 'Análise Detalhada' }).waitFor();
  await expectStatuses(['Produtiva', 'Improdutiva', 'Cancelado', 'Pendente'], 10);
  await toggle('Produtividade', 'Improdutivas');
  await expectStatuses(['Improdutiva'], 4);
  await page.getByRole('cell', { name: 'JOAO PAULO MOREIRA DA SILVA', exact: true }).first().waitFor();
  await toggle('Cidade', 'RECIFE');
  await expectStatuses(['Improdutiva'], 3);
  if (process.argv[3]) await page.screenshot({ path: `${process.argv[3]}/filtro-improdutivas-desktop.png`, fullPage: true });
  await toggle('Produtividade', 'Produtivas');
  await expectStatuses(['Improdutiva', 'Produtiva'], 5);
  await toggle('Produtividade', 'Improdutivas');
  await expectStatuses(['Produtiva'], 2);
  await toggle('Produtividade', 'Produtivas');
  await toggle('Produtividade', 'Cancelados');
  await expectStatuses(['Cancelado'], 3);
  await toggle('Produtividade', 'Cancelados');
  await toggle('Produtividade', 'Pendentes');
  await expectStatuses(['Pendente'], 1);
  await page.getByRole('button', { name: 'Limpar Filtros' }).click();
  await expectStatuses(['Produtiva', 'Improdutiva', 'Cancelado', 'Pendente'], 10);
  await toggle('Produtividade', 'Improdutivas');
  await page.getByPlaceholder('Digite para filtrar...').fill('JOAO PAULO');
  await expectStatuses(['Improdutiva'], 1);
  await page.getByPlaceholder('Digite para filtrar...').fill('');
  await expectStatuses(['Improdutiva'], 4);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('heading', { name: 'Análise Detalhada' }).scrollIntoViewIfNeeded();
  if (process.argv[3]) await page.screenshot({ path: `${process.argv[3]}/filtro-improdutivas-mobile.png`, fullPage: true });
  assert.deepEqual(errors, []);
  console.log('Productivity filters passed: unproductive 301, aliases, manual statuses, cancellations, pending, productive, multi-select, city, period and search; no database traffic.');
} finally { await browser.close(); }
