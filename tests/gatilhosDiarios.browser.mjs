// Vite local, com autenticação e dados fictícios. Nenhuma chamada ao banco de produção.
// node tests/gatilhosDiarios.browser.mjs <módulo-playwright> [pasta-capturas] [url-vite]
import { strict as assert } from 'node:assert';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';

const { chromium } = await import(process.argv[2] || 'playwright');
const output = process.argv[3];
const baseUrl = process.argv[4] || 'http://127.0.0.1:8094';
if (output) await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' });
const page = await context.newPage();
page.setDefaultTimeout(10000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await context.routeWebSocket('**/*.supabase.co/**', (ws) => ws.close());
await context.route('https://**', (route) => route.abort());
await context.route('**/src/contexts/AuthContext.tsx*', (route) => route.fulfill({
  contentType: 'application/javascript',
  body: `export const AuthProvider = ({ children }) => children;
    export const useAuth = () => ({ user: {id:'admin'}, isAdmin:true, isApproved:true, isLoading:false,
       profile:{ approved:true, role:'admin', display_name:'Teste' } });`,
}));
await context.route('**/src/integrations/supabase/externalClient.ts*', (route) => route.fulfill({
  contentType: 'application/javascript',
  body: `import { createClient } from '/node_modules/.vite/deps/@supabase_supabase-js.js';
    export const externalSupabase = createClient('${baseUrl}/mock-supabase', 'test-only-key');`,
}));
const tipos = ['INDIVIDUAL_CARRO', 'DUPLA', 'MOTO', 'DESCONEXAO'];
const faixas = tipos.flatMap((tipo, t) => [1, 2, 3, 4].map((nivel) => ({
  id: tipo + nivel, nivel, tipo, pontos: [6000, 7000, 4000, 4000][t] + nivel * 1000,
  premio: [[300,400,600,700],[300,400,500,600],[150,250,350,450],[150,250,350,450]][t][nivel-1],
})));
const resultados = [], vinculos = [];
const add = (nome, valor, cidade = 'MOSSORÓ', tipo = 'INDIVIDUAL_CARRO', valor_ajustado = null) => {
  const id = String(15000 + resultados.length);
  resultados.push({ id_externo:id, valor, valor_ajustado, periodo_inicio:'2026-12-01', periodo_fim:'2026-12-27' });
  if (cidade) nome.split(' / ').forEach((nome,i) => vinculos.push({
    id: id + '-' + i, id_externo:id, tipo, cidade, papel:i ? 'AUXILIAR' : 'INSTALADOR',
    colaborador_id: id + '-' + i, colaborador:{ id: id + '-' + i, nome },
  }));
};
add('RAFAEL OLIVEIRA', 4581.83);
add('ANDRÉ LIMA', 3894.41);
add('MARCELO FERREIRA', 3501.63);
add('DANIEL MORAIS', 2750.38);
add('JOÃO BARBOSA', 2113.02);
add('SAMUEL ALVES', 858.33);
add('TÉCNICO SEM CLASSIFICAÇÃO', 15000, null);
add('BRUNO SANTOS / LUIZ SOUZA', 9000, 'FORTALEZA', 'DUPLA', 8000);
add('DIEGO PEREIRA / JOSÉ LIMA', 7999.99, 'FORTALEZA', 'DUPLA');
add('LUCIANO VIEIRA / MARCOS FERREIRA DE ALBUQUERQUE E SILVA', 6050.5, 'FORTALEZA', 'DUPLA');
add('GUSTAVO LUCAS / IVO SOARES', 3020, 'FORTALEZA', 'DUPLA');
add('JONAS BARROS / FRANCISCO NEVES', 0, 'FORTALEZA', 'DUPLA');
add('ANDRÉ OLIVEIRA SANTOS', 6100, 'FORTALEZA', 'DESCONEXAO');
add('PAULO LIMA', 8000, 'NATAL/PARNAMIRIM', 'MOTO');
for (let i=1; i<=55; i++) add((i % 3 ? 'TÉCNICO TESTE ' : 'TÉCNICO TESTE DE NOME E SOBRENOME COMPOSTO ') + i, 9960 - i * 100, 'RECIFE');
const historico = { periodo_inicio: '2026-11-01', periodo_fim:'2026-11-30', fechado_em:'2026-12-01T12:00:00Z',
  total_ids:1, faixas:faixas.filter((f)=>f.tipo==='DUPLA').map((f)=>({...f, premio:f.premio + 15})) };
const retrato = { periodo_inicio:historico.periodo_inicio, id_externo:'0011', vinculos:[], resultado:{
  id_externo:'0011', periodo_inicio:historico.periodo_inicio, periodo_fim:historico.periodo_fim,
  cidade:'RECIFE', tipo:'DUPLA', nomes:['TÉCNICO FECHADO','AUXILIAR FECHADO'], vinculado:true, pontuacao:8000, premio:315,
} };
const dados = { gatilhos_resultados:resultados, gatilhos_vinculos:vinculos, gatilhos_faixas:faixas,
  gatilhos_fechamentos:[historico], gatilhos_resultados_fechados:[retrato] };
await context.route(baseUrl + '/mock-supabase/**', (route) => {
  const req = route.request();
  if (req.method() !== 'GET') errors.push('Escrita indevida: ' + req.method());
  const tabela = new URL(req.url()).pathname.split('/').at(-1);
  return route.fulfill({ contentType:'application/json', body:JSON.stringify(dados[tabela] || []) });
});
const escolher = async (label, value) => {
  await page.getByRole('combobox', {name:label,exact:true}).click();
  await page.getByRole('option',{name:value}).click();
};
const baixar = async (botao) => {
  const evento = page.waitForEvent('download',{timeout:30000});
  await botao.click();
  const arquivo = await evento;
  if (output) await arquivo.saveAs(output + '/' + arquivo.suggestedFilename());
  return { nome: arquivo.suggestedFilename(), dados: await readFile(await arquivo.path()) };
};
const validarPng = (img) => {
  assert.equal(img.subarray(0,8).toString('hex'), '89504e470d0a1a0a');
  assert.ok(img.readUInt32BE(16) >= 1800 && img.readUInt32BE(16) <= 2400);
  assert.ok(img.readUInt32BE(20) > 700);
  assert.ok(img.length > 30000);
};
async function compararPng(arquivo, noZip) {
  if (arquivo.equals(noZip)) return;
  // A rasterização de texto do Chrome pode deslocar a linha de base em 1px conforme a tela.
  const diferenca = await page.evaluate(async (imagens) => {
    const [a,b] = await Promise.all(imagens.map(async (base64) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + base64;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 150; canvas.height = 100;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img,0,0,150,100);
      return ctx.getImageData(0,0,150,100).data;
    }));
    return a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
  }, [arquivo.toString('base64'), Buffer.from(noZip).toString('base64')]);
  assert.ok(diferenca < 3, 'A imagem do ZIP não corresponde ao PNG individual: ' + diferenca);
}
try {
  await page.clock.setFixedTime(new Date('2026-12-28T13:30:00Z'));
  await page.goto(baseUrl + '/gatilhos');
  const tab = page.getByRole('button',{name:'Gatilhos diários',exact:true});
  await tab.click();
  const preview = page.getByRole('article');
  await preview.getByText('BRUNO SANTOS / LUIZ SOUZA').first().waitFor();
  const pontos = page.getByRole('table',{name:'Pontuação e premiação'});
  const projecao = page.getByRole('table',{name:'Projeção para gatilhos'});
  assert.equal(await pontos.locator('tbody tr').count(),5);
  assert.equal(await projecao.locator('tbody tr').count(),5);
  assert.match(await pontos.locator('tbody tr').first().innerText(), /8\.000.*300,00/s);
  // O arredondamento visual não antecipa a premiação de quem ainda não bateu a meta.
  assert.match(await pontos.locator('tbody tr').nth(1).innerText(), /8\.000.*0,00/s);
  assert.equal(await projecao.locator('tbody tr').nth(1).locator('td').nth(3).innerText(), 'PROJETADO');
  assert.deepEqual(await projecao.locator('tbody tr').first().locator('td').allTextContents().then((r)=>r.slice(-4)), ['BATEU','PROJETADO','500/DIA','750/DIA']);
  assert.equal(await preview.getByRole('img',{name:'TechNet'}).evaluate((img) => img.complete && img.naturalWidth > 0),true);
  assert.equal(await preview.getByText('TÉCNICO SEM CLASSIFICAÇÃO').count(),0);
  await page.getByText(/1 ID sem classificação/).waitFor();
  if (output) await page.screenshot({path:output + '/diarios-desktop.png',fullPage:true});
  const png = page.getByRole('button',{name:'Baixar PNG',exact:true});
  const dupla = await baixar(png);
  assert.match(dupla.nome,/fortaleza-dupla-/);
  validarPng(dupla.dados);
  const lote = page.getByRole('button',{name:'Baixar em lote'});
  await lote.click();
  const cidade = await baixar(page.getByRole('menuitem',{name:/FORTALEZA/}));
  assert.deepEqual(Object.keys(unzipSync(cidade.dados)).sort(), [
    'gatilhos-fortaleza-desconexao-2026-12-01-a-2026-12-27.png',dupla.nome,
  ]);
  await escolher('Tipo de equipe', /Desconexão/);
  assert.equal(await pontos.locator('tbody tr').count(),1);
  assert.match(await pontos.innerText(),/ANDRÉ OLIVEIRA SANTOS/);
  await escolher('Cidade', /MOSSORÓ/);
  assert.match(await preview.innerText(), /23 de 27 dias produtivos/);
  assert.deepEqual(await pontos.locator('tbody td:nth-child(2)').allTextContents(),
    ['4.582', '3.894', '3.502', '2.750', '2.113', '858']);
  assert.deepEqual(await projecao.locator('tbody tr').first().locator('td').allTextContents().then((r)=>r.slice(1)),
    ['199','5.379','604/DIA','854/DIA','1104/DIA','1354/DIA']);
  const carro = await baixar(png);
  validarPng(carro.dados);
  await lote.click();
  const tudo = await baixar(page.getByRole('menuitem',{name:/Todas as cidades \(8 PNG\)/}));
  const imagens = unzipSync(tudo.dados);
  assert.equal(Object.keys(imagens).length,8);
  for (const imagem of Object.values(imagens)) validarPng(Buffer.from(imagem));
  await compararPng(carro.dados, imagens[carro.nome]);
  await compararPng(dupla.dados, imagens[dupla.nome]);
  await escolher('Cidade', /RECIFE/);
  assert.equal(await pontos.locator('tbody tr').count(),55);
  const ids = await pontos.locator('tbody small').allTextContents();
  // Confere o conteúdo da folha que será capturada, antes da conversão em PNG.
  await page.evaluate(() => {
    window.partes = [];
    const observador = new MutationObserver(() => {
      const folha = document.querySelector('.diario-png article');
      if (!folha) return;
      const titulo = folha.querySelector('header p').textContent;
      if (window.partes.at(-1)?.titulo === titulo) return;
      const ids = (tabela) => Array.from(folha.querySelectorAll(tabela + ' tbody small'), el => el.textContent);
      window.partes.push({ titulo, pontos: ids('.diario-pontos'), projecao: ids('.diario-projecao') });
    });
    observador.observe(document.body, { childList:true, subtree:true, characterData:true });
    window.pararObservador = () => observador.disconnect();
  });
  const grande = await baixar(page.getByRole('button',{name:'Baixar ZIP (4 PNGs)', exact:true}));
  assert.match(grande.nome, /recife-individual-carro-.*\.zip$/);
  const partes = await page.evaluate(() => { window.pararObservador(); return window.partes; });
  assert.deepEqual(partes.map(p => p.pontos.length), [14,14,14,13]);
  assert.deepEqual(partes.flatMap(p => p.pontos), ids);
  const arquivos = unzipSync(grande.dados);
  assert.equal(Object.keys(arquivos).length, 4);
  for (const [i, parte] of partes.entries()) {
    assert.ok(parte.titulo.includes(`Parte ${i + 1} de 4`));
    assert.deepEqual(parte.pontos, parte.projecao);
    const nome = `gatilhos-recife-individual-carro-2026-12-01-a-2026-12-27-parte-0${i + 1}-de-04.png`;
    const img = Buffer.from(arquivos[nome]);
    validarPng(img);
    assert.ok(img.readUInt32BE(20) <= 3200, 'Parte muito alta: ' + nome);
    await compararPng(img, imagens[nome]);
    if (output) await writeFile(output + '/' + nome, img);
  }
  await escolher('Cidade', /MOSSORÓ/);
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(() => document.querySelector('main').getBoundingClientRect().left === 0);
  assert.equal(await pontos.evaluate(table => table.scrollWidth <= table.parentElement.clientWidth), true);
  if (output) await page.screenshot({path:output + '/diarios-mobile.png',fullPage:true});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth > innerWidth),false);
  assert.ok((await tab.boundingBox()).x < 390);
  await escolher('Cidade', /NATAL/);
  const moto = await baixar(png);
  assert.match(moto.nome,/natal-parnamirim-moto/);
  await compararPng(moto.dados, imagens[moto.nome]);
  await escolher('Período dos gatilhos', /01\/11\/2026/);
  await preview.getByText('TÉCNICO FECHADO / AUXILIAR FECHADO').first().waitFor();
  assert.match(await pontos.innerText(),/315,00/);
  assert.match(await page.getByRole('table',{name:'Faixas de premiação'}).innerText(),/315,00/);
  assert.doesNotMatch(await projecao.locator('tbody').innerText(),/\/DIA|PROJETADO|NaN|Infinity/);
  assert.equal(await lote.count(),0);
  assert.deepEqual(errors,[]);
  console.log('Prévia, nomes, calendário, PNG, ZIP por cidade e geral, celular e período fechado validados.');
} catch (e) {
  console.error(errors, (await page.locator('body').innerText()).slice(0,1000));
  throw e;
} finally { await browser.close(); }
