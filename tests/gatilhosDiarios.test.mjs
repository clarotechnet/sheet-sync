import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calendarioDiario, formatarMetaDiaria, montarGatilhosDiarios, nomeImagemDiaria, paginarGrupoDiario, projetarGatilhos } from '../src/utils/gatilhosDiarios.ts';
import { buildLiveGatilhosRanking, readClosedGatilhos } from '../src/utils/gatilhosHistory.ts';

const periodo = { inicio: '2026-12-01', fim: '2026-12-27' };
const faixas = [7000, 8000, 9000, 10000].map((pontos, i) =>
  ({ tipo: 'INDIVIDUAL_CARRO', pontos, premio: [300, 400, 600, 700][i], nivel: i + 1 }));
const item = (id, overrides = {}) => ({
  id_externo: id, periodo_inicio: periodo.inicio, periodo_fim: periodo.fim, nomes: ['ANA TESTE'],
  pontuacao: 4581.83, premio: 0, cidade: 'MOSSORÓ', vinculado: true, tipo: 'INDIVIDUAL_CARRO', ...overrides,
});

test('divide apenas relatórios extensos, sem perder, repetir ou reordenar equipes', () => {
  for (const [tipo, tamanhos] of [
    ['INDIVIDUAL_CARRO', [15]], ['INDIVIDUAL_CARRO', [8, 8]], ['INDIVIDUAL_CARRO', [15, 15]],
    ['INDIVIDUAL_CARRO', [14, 14, 14, 13]], ['DUPLA', [10]], ['DUPLA', [6, 5]], ['DUPLA', [10, 10, 9]],
  ]) {
    const quantidade = tamanhos.reduce((soma, n) => soma + n, 0);
    const ranking = Array.from({ length: quantidade }, (_, i) => item(String(i), {
      tipo, pontuacao: i, nomes: tipo === 'DUPLA' ? [`TITULAR ${i}`, `AUXILIAR ${i}`] : [`TÉCNICO ${i}`],
    }));
    const { grupos: [grupo] } = montarGatilhosDiarios(ranking, faixas, periodo, periodo.fim);
    const paginas = paginarGrupoDiario(grupo);
    assert.deepEqual(paginas.map(p => p.grupo.linhas.length), tamanhos);
    assert.deepEqual(paginas.flatMap(p => p.grupo.linhas), grupo.linhas);
    assert.equal(grupo.linhas.length, quantidade);
    assert.equal(new Set(paginas.map(p => p.nome)).size, paginas.length);
    for (const [i, p] of paginas.entries()) {
      assert.equal(p.grupo.calendario, grupo.calendario);
      assert.equal(p.grupo.faixas, grupo.faixas);
      if (paginas.length === 1) {
        assert.equal(p.nome, nomeImagemDiaria(grupo));
        assert.equal(p.parte, undefined);
      } else {
        assert.ok(p.nome.endsWith(`-parte-0${i + 1}-de-0${paginas.length}.png`));
        assert.deepEqual(p.parte, { numero: i + 1, total: paginas.length, equipes: quantidade });
      }
    }
  }
});

test('Mossoró: reproduz o calendário e as quatro metas da planilha, sem arredondar a média antes da projeção', () => {
  const cal = calendarioDiario(periodo.inicio, periodo.fim);
  assert.deepEqual(cal, { inicio: periodo.inicio, ate: periodo.fim, fimMes: '2026-12-31', decorridos: 23, restantes: 4, total: 27 });
  const resultado = projetarGatilhos(4581.83, cal, faixas);
  assert.equal(Math.round(resultado.media), 199);
  assert.equal(Math.round(resultado.projecao), 5379);
  assert.deepEqual(resultado.metas.map((meta) => formatarMetaDiaria(meta, false)), ['604/DIA', '854/DIA', '1104/DIA', '1354/DIA']);
});

test('BATEU prevalece sobre PROJETADO; igualdade de ritmo é suficiente', () => {
  const cal = calendarioDiario(periodo.inicio, periodo.fim);
  assert.deepEqual(projetarGatilhos(8000, cal, faixas).metas, ['BATEU', 'BATEU', 'PROJETADO', 500]);
  assert.deepEqual(projetarGatilhos(2300, cal, [{ pontos: 2700 }, { pontos: 2700.04 }]).metas, ['PROJETADO', 100.01]);
  assert.equal(projetarGatilhos(9999.99, cal, faixas).metas[3], 'PROJETADO');
});

test('sábado conta, domingo não; primeiro dia sem produção e fim de mês não dividem por zero', () => {
  assert.equal(calendarioDiario('2026-12-01', '2026-12-05').decorridos, 5);
  assert.equal(calendarioDiario('2026-12-01', '2026-12-06').decorridos, 5);
  const inicio = projetarGatilhos(0, calendarioDiario('2026-11-01', '2026-11-01'), faixas);
  assert.equal(inicio.media, null);
  assert.equal(inicio.projecao, null);
  assert.equal(inicio.metas[0], 7000 / 25);
  const encerrado = projetarGatilhos(7990, calendarioDiario('2026-12-01', '2026-12-31'), faixas);
  assert.equal(encerrado.projecao, 7990);
  assert.deepEqual(encerrado.metas, ['BATEU', 10, 1010, 2010]);
  assert.equal(formatarMetaDiaria(encerrado.metas[1], true), 'FALTAM 10');
  assert.equal(calendarioDiario('2024-02-01', '2024-02-29').total, 25);
});

test('na abertura do mês não usa dias futuros nem o calendário do mês anterior', () => {
  const { grupos: [grupo] } = montarGatilhosDiarios([item('1', { pontuacao: 0 })], faixas, periodo, '2026-11-30');
  assert.equal(grupo.calendario.ate, periodo.inicio);
  assert.equal(grupo.calendario.decorridos, 0);
  assert.equal(grupo.calendario.restantes, 27);
  assert.equal(grupo.linhas[0].media, null);
  assert.equal(grupo.linhas[0].projecao, null);
  assert.equal(grupo.linhas[0].metas[0], 7000 / 27);
});

test('cada combinação com dados gera um PNG diferente, sem misturar cidades, tipos, IDs ou períodos', () => {
  const outro = { ...faixas[0], tipo: 'DUPLA', pontos: 8100, premio: 350 };
  const { grupos, pendentes } = montarGatilhosDiarios([
    item('1'), item('1'), item('2', { cidade: 'MOSSORÓ ', pontuacao: 9000 }),
    item('3', { tipo: 'DUPLA', nomes: ['TITULAR', 'AUXILIAR'] }),
    item('4', { tipo: 'MOTO', cidade: 'NATAL/PARNAMIRIM' }), item('5', { tipo: 'DESCONEXAO', cidade: 'RECIFE' }),
    item('6', { cidade: 'FORTALEZA' }), item('7', { periodo_inicio: '2026-11-01' }),
    item('8', { tipo: null }), item('9', { cidade: '-' , vinculado: false }),
  ], [...faixas].reverse().concat(outro), periodo, periodo.fim);
  assert.equal(pendentes, 2);
  assert.equal(grupos.length, 5);
  assert.equal(new Set(grupos.map(nomeImagemDiaria)).size, 5);
  assert.deepEqual(grupos.flatMap((g) => g.linhas.map((r) => r.id)).sort(), ['1', '2', '3', '4', '5', '6']);
  const dupla = grupos.find(g => g.tipo === 'DUPLA');
  assert.equal(dupla.linhas[0].nome, 'TITULAR / AUXILIAR');
  assert.deepEqual(dupla.faixas, [outro]);
  const carros = grupos.find(g => g.cidade === 'MOSSORÓ' && g.tipo === 'INDIVIDUAL_CARRO');
  assert.deepEqual(carros.faixas, faixas);
  assert.deepEqual(carros.linhas.map(r => r.id), ['2', '1']);
  assert.match(nomeImagemDiaria(grupos.find(g => g.tipo === 'MOTO')), /natal-parnamirim-moto-/);
});

test('cortes diferentes no mês respeitam a carga de cada ID e o limite de ontem nos períodos em andamento', () => {
  const ranking = [item('1', { periodo_fim: '2026-12-05', pontuacao: 1000 }), item('2', { periodo_fim: '2026-12-31', pontuacao: 1100 })];
  const { grupos: [grupo] } = montarGatilhosDiarios(ranking, faixas, periodo, '2026-12-12');
  assert.equal(grupo.datasDiferentes, true);
  assert.equal(grupo.calendario.ate, '2026-12-12');
  assert.equal(grupo.linhas[0].media, 100);
  assert.equal(grupo.linhas[1].media, 200);
  assert.equal(grupo.linhas[1].ate, '2026-12-05');
});

test('usa ajustes, prêmio da equipe e faixas históricas, sem recalcular com valores de outro mês', () => {
  const dados = {
    resultados: [{ id_externo: '123', valor: 4200, valor_ajustado: 8150, periodo_inicio: periodo.inicio, periodo_fim: periodo.fim }],
    vinculos: [{ id_externo: '123', colaborador: { nome: 'TITULAR' }, papel: 'INSTALADOR', cidade: 'RECIFE', tipo: 'INDIVIDUAL_CARRO' }],
    faixas,
  };
  const ranking = buildLiveGatilhosRanking(dados, periodo.inicio);
  const historico = readClosedGatilhos({ periodo_inicio: periodo.inicio, total_ids: 1, faixas }, [
    { periodo_inicio: periodo.inicio, id_externo: '123', resultado: ranking[0], vinculos: dados.vinculos },
  ]);
  const { grupos: [grupo] } = montarGatilhosDiarios(historico.ranking, historico.faixas,
    { ...periodo, fechado: true }, '2026-12-05');
  assert.equal(grupo.calendario.ate, periodo.fim);
  assert.equal(grupo.linhas[0].pontos, 8150);
  assert.equal(grupo.linhas[0].premio, 400);
  assert.deepEqual(grupo.linhas[0].metas, ['BATEU', 'BATEU', 'PROJETADO', 462.5]);
  assert.equal('cpf' in grupo.linhas[0], false);
});
