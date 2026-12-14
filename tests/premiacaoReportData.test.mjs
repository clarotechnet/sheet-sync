import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPremiacaoLinhas } from '../src/utils/premiacaoReportData.ts';

const oldInstaller = { id: 'C1', nome: 'TECNICO ORIGINAL', cpf: '001', setor: 'INSTALACAO' };
const oldAux = { id: 'C2', nome: 'AUXILIAR ORIGINAL', cpf: '002', setor: 'AUXILIAR' };
const newInstaller = { id: 'C1', nome: 'TECNICO ATUAL', cpf: '003', setor: 'NOVO SETOR' };
const newMember = { id: 'C3', nome: 'NOVO MEMBRO', cpf: '004', setor: 'INSTALACAO' };
const ranking = [{ id_externo: '100', tipo: 'DUPLA', cidade: 'MOSSORO', valor_instalador: 100, valor_auxiliar: 40, valor_deslocamento: 15, premio: 200 }];
const links = [
  { id: 'L1', id_externo: '100', colaborador_id: 'C1', papel: 'INSTALADOR', cidade: 'MOSSORO', tipo: 'DUPLA', colaborador: oldInstaller },
  { id: 'L2', id_externo: '100', colaborador_id: 'C2', papel: 'AUXILIAR', cidade: 'MOSSORO', tipo: 'DUPLA', colaborador: oldAux },
];
const commission = (nome, valores) => ({ nome, valores, status: 'CONFIRMADA', data_exec: '2026-11-20', contrato: '123', proposta: 'X' });

test('closed period preserves historic recipients, CPF, city and payout, even after registry changes', () => {
  const rows = buildPremiacaoLinhas({
    ranking, vinculos: links, fechado: true,
    colaboradores: [newInstaller, newMember],
    tecnicosFrente: [{ nome: newInstaller.nome, cidade: 'FORTALEZA' }],
    comissionamento: [commission(oldInstaller.nome, 25), commission(newInstaller.nome, 50)],
  });
  assert.equal(rows.length, 2);
  const inst = rows.find(r => r.key === 'C1'), aux = rows.find(r => r.key === 'C2');
  assert.equal(inst.nome, oldInstaller.nome); assert.equal(inst.cpf, '001'); assert.equal(inst.setor, 'INSTALACAO');
  assert.deepEqual(inst.cidades, ['MOSSORO']); assert.equal(inst.valorInstalador, 100);
  assert.equal(inst.valorDeslocamento, 15); assert.equal(inst.valorAuxiliar, 0);
  assert.equal(inst.premioGatilho, 200); assert.equal(inst.comissionamento, 75); assert.equal(inst.total, 390);
  assert.deepEqual(inst.nomesComissionamento, ['TECNICO ORIGINAL', 'TECNICO ATUAL']);
  assert.equal(aux.nome, oldAux.nome); assert.equal(aux.total, 240);
});

test('open period uses current membership and individual rule without previous month links', () => {
  const rows = buildPremiacaoLinhas({
    ranking: [{ ...ranking[0], tipo: 'INDIVIDUAL_CARRO', cidade: 'FORTALEZA', premio: 300 }],
    vinculos: [{ ...links[0], colaborador_id: 'C3', colaborador: newMember, cidade: 'FORTALEZA', tipo: 'INDIVIDUAL_CARRO' }],
    fechado: false, colaboradores: [newInstaller, newMember], tecnicosFrente: [], comissionamento: [],
  });
  assert.equal(rows.length, 1); assert.equal(rows[0].nome, newMember.nome); assert.equal(rows[0].total, 455);
});

test('commission-only collaborator remains in the consolidated period', () => {
  const rows = buildPremiacaoLinhas({ ranking: [], vinculos: [], fechado: false, colaboradores: [newMember], tecnicosFrente: [], comissionamento: [commission(newMember.nome, 25)] });
  assert.equal(rows.length, 1); assert.equal(rows[0].total, 25); assert.equal(rows[0].qtdComissionamento, 1);
});
