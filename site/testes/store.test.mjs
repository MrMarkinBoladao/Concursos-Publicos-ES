import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarStore, sanear, LIMITE_COMPARAR } from '../assets/js/store.js';

function memoria() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}

test('favoritos, marcações e persistência', () => {
  const arm = memoria();
  const s = criarStore(arm);
  s.alternarFavorito('a', '2026-03-10');
  s.marcar('a', 'inscrito', true, '2026-03-10');
  s.marcar('a', 'notas', 'levar RG', '2026-03-10');
  assert.equal(s.ehFavorito('a'), true);
  const outra = criarStore(arm);
  assert.deepEqual(outra.favorito('a'), { desde: '2026-03-10', inscrito: true, prioridade: false, notas: 'levar RG' });
  outra.alternarFavorito('a');
  assert.equal(outra.ehFavorito('a'), false);
});

test('comparador tem limite', () => {
  const s = criarStore(memoria());
  for (let i = 0; i < LIMITE_COMPARAR; i += 1) assert.notEqual(s.alternarComparacao(`id${i}`), false);
  assert.equal(s.alternarComparacao('mais-um'), false);
  assert.equal(s.estado.comparar.length, LIMITE_COMPARAR);
});

test('exportar e importar (mesclar e substituir)', () => {
  const a = criarStore(memoria());
  a.alternarFavorito('x', '2026-03-10');
  a.salvarBusca('Professores', '#/buscar?q=professor', '2026-03-10');
  const arquivo = a.exportar();
  const b = criarStore(memoria());
  b.alternarFavorito('y', '2026-03-10');
  b.importar(arquivo, 'mesclar');
  assert.deepEqual(Object.keys(b.estado.favoritos).sort(), ['x', 'y']);
  b.importar(arquivo, 'substituir');
  assert.deepEqual(Object.keys(b.estado.favoritos), ['x']);
  assert.equal(b.estado.buscas[0].rota, '#/buscar?q=professor');
  assert.throws(() => b.importar('não é json', 'mesclar'));
});

test('dados inválidos ou maliciosos são saneados', () => {
  const s = sanear({ favoritos: { a: { notas: 1, inscrito: 'sim' } }, buscas: [{ rota: 'javascript:alert(1)' }, { rota: '#/ok' }], comparar: [1, 'a'], notificacoes: { dias: 99 } });
  assert.equal(s.favoritos.a.notas, '');
  assert.equal(s.favoritos.a.inscrito, true);
  assert.deepEqual(s.buscas.map((b) => b.rota), ['#/ok']);
  assert.deepEqual(s.comparar, ['a']);
  assert.equal(s.notificacoes.dias, 3);
  assert.deepEqual(sanear(null).favoritos, {});
});

test('armazenamento indisponível não quebra', () => {
  const s = criarStore(null);
  s.alternarFavorito('a');
  assert.equal(s.ehFavorito('a'), true);
  const cheio = { getItem: () => null, setItem: () => { throw new Error('cheio'); } };
  const t = criarStore(cheio);
  t.alternarFavorito('b');
  assert.equal(t.ehFavorito('b'), true);
});
