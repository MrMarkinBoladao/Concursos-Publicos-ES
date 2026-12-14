import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  interpretarConsulta, filtrar, lerFiltros, escreverFiltros, contarFiltrosAtivos, realcar, radical,
} from '../assets/js/modelo.js';
import { normalizar, escapar } from '../assets/js/util.js';
import { HOJE, registro } from './apoio.mjs';

const professor = registro();
const policia = registro({
  id: 'pc-es-2026', orgao: 'Polícia Civil do Espírito Santo', orgao_sigla: 'PCES', esfera: 'estadual',
  municipio: 'Âmbito estadual (ES)', municipio_slug: null, abrangencia: 'estadual',
  escolaridade: 'Nível médio', niveis: ['medio'], areas: ['Segurança pública'], area_grupos: ['Segurança pública'],
  remuneracao_filtro: { minima: 3000, maxima: 4500 }, banca: 'Banca Y',
  cargos: [{ nome: 'Escrivão de Polícia', area: 'Segurança pública', area_grupo: 'Segurança pública', niveis: ['medio'], escolaridade: 'Ensino médio', requisitos: 'CNH B', remuneracao: 'R$ 4.500,00', remuneracao_min: 4500, remuneracao_max: 4500, jornada: '40h' }],
});
const semEscolaridade = registro({
  id: 'ps-serra-2026', tipo: 'processo_seletivo_simplificado', orgao: 'Prefeitura da Serra', orgao_sigla: 'PMS',
  municipio: 'Serra', municipio_slug: 'serra', niveis: [], escolaridade: 'não informado', remuneracao_filtro: { minima: null, maxima: null },
  vagas_imediatas_total: null, cadastro_reserva: null, regime: 'designacao_temporaria',
  cargos: [{ nome: 'Cuidador', area: 'não informado', area_grupo: null, niveis: [], escolaridade: 'não informado', requisitos: 'não informado', remuneracao: 'não informado', remuneracao_min: null, remuneracao_max: null, jornada: 'não informado' }],
});
const todos = [professor, policia, semEscolaridade];
const ids = (q, extra = '') => filtrar(todos, lerFiltros(`q=${encodeURIComponent(q)}${extra}`), HOJE).itens.map((i) => i.reg.id);

test('acentos e maiúsculas não importam', () => {
  assert.equal(normalizar('Vitória ÁGUIA Ação'), 'vitoria aguia acao');
  assert.deepEqual(ids('VILA VELHA'), ['pm-teste-2026']);
  assert.deepEqual(ids('vila velha'), ['pm-teste-2026']);
  assert.deepEqual(ids('espirito santo policia'), ['pc-es-2026']);
});

test('busca por cargo, sigla, banca e número do edital', () => {
  assert.deepEqual(ids('professor'), ['pm-teste-2026']);
  assert.deepEqual(ids('professores'), ['pm-teste-2026']);
  assert.deepEqual(ids('PCES'), ['pc-es-2026']);
  assert.deepEqual(ids('banca y'), ['pc-es-2026']);
  assert.ok(ids('001/2026').includes('pm-teste-2026'));
  assert.deepEqual(ids('cnh'), ['pc-es-2026']); // requisito
});

test('"Polícia" usa sinônimos da área de segurança', () => {
  const c = interpretarConsulta('Polícia');
  assert.ok(c.termos[0].includes('seguranca publica'));
  assert.deepEqual(ids('Polícia'), ['pc-es-2026']);
});

test('"nível médio" vira filtro de escolaridade, sem presumir quem não informa', () => {
  const c = interpretarConsulta('nível médio Vila Velha');
  assert.deepEqual(c.niveis, ['medio']);
  assert.deepEqual(ids('nível médio'), ['pc-es-2026']);
  const f = lerFiltros('nivel=nao_informado');
  assert.deepEqual(filtrar(todos, f, HOJE).itens.map((i) => i.reg.id), ['ps-serra-2026']);
});

test('valor em reais vira remuneração mínima; ano continua texto', () => {
  assert.equal(interpretarConsulta('R$ 5.000').salarioMin, 5000);
  assert.equal(interpretarConsulta('acima de 4 mil').salarioMin, 4000);
  assert.equal(interpretarConsulta('5k').salarioMin, 5000);
  const ano = interpretarConsulta('edital 2026 R$ 5.000');
  assert.equal(ano.salarioMin, 5000);
  assert.deepEqual(ano.termos.flat(), ['edital', '2026']);
  // R$ 5.000: só quem paga até pelo menos 5 mil; sem valor informado fica de fora.
  assert.deepEqual(ids('R$ 5.000'), ['pm-teste-2026']);
});

test('busca vazia não filtra nada', () => {
  assert.equal(interpretarConsulta('').vazia, true);
  assert.equal(ids('').length, 3);
});

test('realce marca o termo sem quebrar o escape', () => {
  const html = realcar('Professor <b>de</b> Artes', [radical('professor')], escapar);
  assert.match(html, /<mark>Professor<\/mark>/);
  assert.match(html, /&lt;b&gt;/);
});

test('filtros vão e voltam da URL', () => {
  const qs = 'q=professor&tipo=concurso&mun=vila-velha,estadual&sal_min=3000&ord=prazo';
  const f = lerFiltros(qs);
  assert.deepEqual(f.mun, ['vila-velha', 'estadual']);
  assert.equal(f.sal_min, 3000);
  assert.equal(new URLSearchParams(escreverFiltros(f)).toString(), new URLSearchParams(qs).toString().replace(/%2C/g, '%2C'));
  assert.equal(contarFiltrosAtivos(f), 3); // q e ord não contam
  assert.equal(lerFiltros('sal_min=abc').sal_min, null);
});
