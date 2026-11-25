import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getActivityStatus } from '../src/utils/activityStatus.ts';

test('non-completed activities with closure 301 remain unproductive, not cancelled', () => {
  for (const status of ['não concluído', 'Não Concluída', 'nao concluido', 'concluído', 'pendente']) {
    assert.equal(getActivityStatus({ 'Status da Atividade': status, 'Cód de Baixa 1': '301 - TIPO DE OS INCORRETA' }), 'Improdutiva');
  }
});

test('closure codes accept whitespace and the same column aliases as the detailed table', () => {
  for (const key of ['Cód de Baixa 1', 'Cod de Baixa 1', 'CÃ³d de Baixa 1']) {
    assert.equal(getActivityStatus({ [key]: '  301 - TIPO DE OS INCORRETA ' }), 'Improdutiva');
    assert.equal(getActivityStatus({ [key]: ' 409 - SERVICO CONCLUIDO' }), 'Produtiva');
  }
});

test('explicit cancellations stay cancelled even with a closure code or executed OS', () => {
  for (const status of ['Cancelado', ' CANCELADA ']) {
    for (const code of ['', '301', '409']) {
      assert.equal(getActivityStatus({ 'Status da Atividade': status, 'Cód de Baixa 1': code, 'Status da O.S 1': 'Executada' }), 'Cancelado');
    }
  }
});

test('the existing code boundary and execution overrides are shared by filters and table', () => {
  for (const code of ['0 - CANCELADA', '103 - CHUVA', '106 - CLIENTE AUSENTE', '301 - TIPO DE OS INCORRETA', '408']) {
    assert.equal(getActivityStatus({ 'Cód de Baixa 1': code }), 'Improdutiva');
  }
  assert.equal(getActivityStatus({ 'Cód de Baixa 1': '409' }), 'Produtiva');
  assert.equal(getActivityStatus({ 'Cód de Baixa 1': '500' }), 'Produtiva');
  assert.equal(getActivityStatus({ 'Cód de Baixa 1': '301', 'Status da O.S 1': ' Executada ' }), 'Produtiva');
  assert.equal(getActivityStatus({ 'Status da O.S 1': 'Executada' }), 'Produtiva');
  assert.equal(getActivityStatus({ 'Cód de Baixa 1': '301', 'Motivo de Fechamento Externo': 'Executado no Sistema NETSMS' }), 'Produtiva');
});

test('external closure reasons keep their existing cancellation classification', () => {
  for (const reason of ['Cancelado no Sistema NETSMS', 'Liberado no Sistema NETSMS']) {
    assert.equal(getActivityStatus({ 'Cód de Baixa 1': '301', 'Motivo de Fechamento Externo': reason }), 'Cancelado');
  }
});

test('saved manual productivity statuses do not revert to pending without a code', () => {
  for (const status of ['Produtiva', 'Improdutiva', 'Pendente', 'Cancelado']) {
    assert.equal(getActivityStatus({ 'Status da Atividade': status }), status);
  }
  assert.equal(getActivityStatus({ 'Status da Atividade': 'Cancelada' }), 'Cancelado');
});

test('missing closure and unknown operational statuses remain pending', () => {
  for (const status of ['', 'pendente', 'iniciado', 'concluído']) {
    assert.equal(getActivityStatus({ 'Status da Atividade': status, 'Cód de Baixa 1': 'N/A' }), 'Pendente');
  }
  assert.equal(getActivityStatus({ 'Status da Atividade': 'não concluído' }), 'Cancelado');
});

test('classification never mutates the imported activity', () => {
  const item = Object.freeze({ 'Status da Atividade': 'não concluído', 'Cód de Baixa 1': '301 - TIPO DE OS INCORRETA' });
  assert.equal(getActivityStatus(item), 'Improdutiva');
  assert.equal(item['Status da Atividade'], 'não concluído');
});
