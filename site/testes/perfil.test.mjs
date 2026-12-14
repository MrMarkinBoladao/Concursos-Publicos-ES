import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compatibilidade, fraseCompatibilidade, niveisAlcancados, perfilPreenchido } from '../assets/js/perfil.js';
import { registro } from './apoio.mjs';

test('quem tem superior alcança cargos de médio, mas não de técnico', () => {
  assert.deepEqual(niveisAlcancados('superior'), ['fundamental', 'medio', 'superior']);
  assert.ok(!niveisAlcancados('superior').includes('tecnico'));
  assert.deepEqual(niveisAlcancados(''), []);
});

test('compatível, com os motivos', () => {
  const r = compatibilidade(registro(), { escolaridade: 'superior', areas: ['Educação'], municipios: ['vila-velha'], remuneracao_min: 3000, tipos: [], regimes: [] });
  assert.equal(r.estado, 'compativel');
  const frase = fraseCompatibilidade(r);
  assert.match(frase, /^Compatível com seus interesses: /);
  assert.match(frase, /Vila Velha/);
  assert.deepEqual(r.cargos, [0]);
});

test('dado ausente vira "não foi possível confirmar", nunca compatível', () => {
  const reg = registro({ remuneracao_filtro: { minima: null, maxima: null }, regime: 'nao_informado' });
  const r = compatibilidade(reg, { escolaridade: 'superior', areas: [], municipios: [], remuneracao_min: 3000, tipos: [], regimes: ['estatutario'] });
  assert.equal(r.estado, 'parcial');
  assert.deepEqual(r.sem_dado, ['remuneração não informada', 'regime de contratação não informado']);
  assert.match(fraseCompatibilidade(r), /Não foi possível confirmar/);
});

test('um critério fora basta para sair dos interesses', () => {
  const r = compatibilidade(registro(), { escolaridade: 'medio', areas: [], municipios: [], remuneracao_min: null, tipos: [], regimes: [] });
  assert.equal(r.estado, 'incompativel');
  assert.match(fraseCompatibilidade(r), /^Fora dos seus interesses/);
  const outroMunicipio = compatibilidade(registro(), { escolaridade: '', areas: [], municipios: ['serra'], remuneracao_min: null, tipos: [], regimes: [] });
  assert.equal(outroMunicipio.estado, 'incompativel');
});

test('lotação estadual e perfil vazio', () => {
  const estadual = registro({ municipio_slug: null, abrangencia: 'estadual' });
  assert.equal(compatibilidade(estadual, { municipios: ['estadual'], areas: [], tipos: [], regimes: [] }).estado, 'compativel');
  assert.equal(perfilPreenchido({ areas: [], municipios: [] }), false);
  assert.equal(compatibilidade(registro(), {}).estado, 'indeterminado');
});
