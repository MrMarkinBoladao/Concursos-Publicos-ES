import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  situacao, estaAberto, diasParaEncerrar, urgencia, indicadores, inscricoesAbertas,
} from '../assets/js/modelo.js';
import { diasEntre, somarDias, dataBR, faixa } from '../assets/js/util.js';
import { HOJE, registro } from './apoio.mjs';

test('contagem de dias sem efeito de fuso horário', () => {
  assert.equal(diasEntre('2026-03-10', '2026-03-20'), 10);
  assert.equal(diasEntre('2026-03-08', '2026-03-09'), 1); // fim do horário de verão em outros fusos
  assert.equal(somarDias('2026-02-28', 1), '2026-03-01');
  assert.equal(dataBR('2026-03-05'), '05/03/2026');
  assert.equal(dataBR(null), 'Não informado');
});

test('urgência do prazo', () => {
  assert.equal(urgencia(registro({ inscricoes: { fim: '2026-03-12' } }), HOJE), 'critico');
  assert.equal(urgencia(registro({ inscricoes: { fim: '2026-03-16' } }), HOJE), 'alerta');
  assert.equal(urgencia(registro({ inscricoes: { fim: '2026-04-30' } }), HOJE), 'normal');
  assert.equal(urgencia(registro({ inscricoes: { fim: '2026-03-01' } }), HOJE), null);
  assert.equal(diasParaEncerrar(registro({ inscricoes: { fim: '2026-03-10' } }), HOJE), 0);
});

test('situação muda com a data', () => {
  const futuro = registro({ status: 'edital_publicado', inscricoes: { inicio: '2026-03-15', fim: '2026-03-30' } });
  assert.equal(situacao(futuro, HOJE), 'edital_publicado');
  assert.equal(situacao(futuro, '2026-03-15'), 'inscricoes_abertas');
  assert.equal(situacao(futuro, '2026-03-31'), 'inscricoes_encerradas');
  assert.equal(estaAberto(futuro, HOJE), true); // mesma regra de comum.esta_aberto
  assert.equal(inscricoesAbertas(futuro, HOJE), false);
  const semPrazo = registro({ inscricoes: { inicio: null, fim: null } });
  assert.equal(estaAberto(semPrazo, HOJE), true);
  assert.equal(situacao(registro({ status: 'previsto' }), HOJE), 'previsto');
});

test('faixa salarial com dado ausente', () => {
  assert.equal(faixa(null, null), 'Não informado');
  assert.match(faixa(1000, 2000), /1\.000.*2\.000/);
  assert.match(faixa(null, 2000), /^até/i);
});

test('indicadores do navegador batem com os do gerador (mesmos dados, mesma data)', () => {
  const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const saida = mkdtempSync(join(tmpdir(), 'site-dados-'));
  try {
    execFileSync('python3', ['ferramentas/gerar_site.py', '--somente-dados', '--sem-git', '--saida', saida], {
      cwd: raiz, env: { ...process.env, DATA_REFERENCIA: '2026-12-14' }, stdio: 'pipe',
    });
    const ler = (n) => JSON.parse(readFileSync(join(saida, 'dados', n), 'utf8'));
    const regs = [...ler('concursos.json').registros, ...ler('processos-seletivos.json').registros];
    const resumo = ler('resumo.json');
    const js = indicadores(regs, resumo.referencia);
    for (const chave of Object.keys(js)) assert.equal(js[chave], resumo[chave], chave);
  } finally {
    rmSync(saida, { recursive: true, force: true });
  }
});
