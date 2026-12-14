import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filtrar, lerFiltros, ordenar } from '../assets/js/modelo.js';
import { HOJE, registro } from './apoio.mjs';

const a = registro({ id: 'a', vagas_imediatas_total: 5, remuneracao_filtro: { minima: 2000, maxima: 3000 }, inscricoes: { inicio: '2026-03-01', fim: '2026-03-12' }, prova: { objetiva: '2026-05-01' }, publicacao: '2026-02-20', ultima_atualizacao: '2026-03-09' });
const b = registro({ id: 'b', tipo: 'processo_seletivo_simplificado', vagas_imediatas_total: 50, remuneracao_filtro: { minima: 5000, maxima: 9000 }, inscricoes: { inicio: '2026-03-01', fim: '2026-03-30' }, prova: { objetiva: '2026-04-01' }, publicacao: '2026-03-05', ultima_atualizacao: '2026-03-01', municipio_slug: 'serra', esfera: 'estadual', regime: 'clt', cadastro_reserva: false, area_grupos: ['Saúde'], banca: 'Outra' });
const c = registro({ id: 'c', status: 'previsto', vagas_imediatas_total: null, remuneracao_filtro: { minima: null, maxima: null }, inscricoes: {}, prova: {}, publicacao: null, primeiro_registro: '2026-01-10', ultima_atualizacao: '2026-01-10' });
const d = registro({ id: 'd', status: 'inscricoes_encerradas', vagas_imediatas_total: 2, remuneracao_filtro: { minima: 1000, maxima: 1500 }, inscricoes: { inicio: '2026-01-01', fim: '2026-02-01' }, prova: { objetiva: '2026-02-20' } });
const todos = [a, b, c, d];
const ids = (qs) => filtrar(todos, lerFiltros(qs), HOJE).itens.map((i) => i.reg.id);

test('filtros combinados', () => {
  assert.deepEqual(ids('tipo=seletivo'), ['b']);
  assert.deepEqual(ids('situacao=previsto'), ['c']);
  assert.deepEqual(ids('mun=serra'), ['b']);
  assert.deepEqual(ids('esfera=estadual&regime=clt'), ['b']);
  assert.deepEqual(ids('area=Saúde'), ['b']);
  assert.deepEqual(ids('banca=Outra'), ['b']);
  assert.deepEqual(ids('cr=nao'), ['b']);
  assert.deepEqual(ids('tipo=concurso&situacao=inscricoes_abertas'), ['a']);
});

test('faixa salarial e vagas ignoram quem não informa', () => {
  assert.deepEqual(ids('sal_min=4000').sort(), ['b']);
  assert.deepEqual(ids('sal_max=2500').sort(), ['a', 'd']);
  assert.deepEqual(ids('vagas_min=10'), ['b']);
});

test('período de inscrição e de prova', () => {
  assert.deepEqual(ids('insc_de=2026-03-15'), ['b']);
  assert.deepEqual(ids('insc_ate=2026-03-15').sort(), ['a', 'd']);
  assert.deepEqual(ids('prova_de=2026-04-15&prova_ate=2026-05-31'), ['a']);
});

test('situação efetiva segue a data, não o status gravado', () => {
  const venceu = registro({ id: 'v', inscricoes: { inicio: '2026-03-01', fim: '2026-03-09' } });
  assert.deepEqual(filtrar([venceu], lerFiltros('situacao=inscricoes_encerradas'), HOJE).itens.length, 1);
});

const ordem = (criterio) => ordenar(todos.map((reg) => ({ reg, pontos: 0, cargos: [] })), criterio, HOJE).map((i) => i.reg.id);

test('ordenações', () => {
  assert.deepEqual(ordem('prazo').slice(0, 2), ['a', 'b']);
  assert.deepEqual(ordem('maior_salario').slice(0, 3), ['b', 'a', 'd']);
  assert.equal(ordem('maior_salario').at(-1), 'c'); // sem valor vai para o fim
  assert.deepEqual(ordem('menor_salario').slice(0, 2), ['d', 'a']);
  assert.deepEqual(ordem('vagas').slice(0, 3), ['b', 'a', 'd']);
  assert.equal(ordem('vagas').at(-1), 'c');
  assert.deepEqual(ordem('recentes').slice(0, 2), ['b', 'd']);
  assert.equal(ordem('atualizacao')[0], 'a');
  assert.deepEqual(ordem('prova').slice(0, 2), ['b', 'a']);
  assert.deepEqual(ordem('padrao').slice(0, 3), ['a', 'b', 'c']);
});
