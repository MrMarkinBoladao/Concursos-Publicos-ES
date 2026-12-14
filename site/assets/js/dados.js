// Carrega os JSON gerados por ferramentas/gerar_site.py. Caminhos sempre
// relativos: o site roda em https://<usuario>.github.io/<repositorio>/.

import { hojeISO, diasEntre, dataValida } from './util.js';
import { indexar } from './modelo.js';

const BASE = new URL('./dados/', document.baseURI);

async function buscar(nome) {
  const resposta = await fetch(new URL(nome, BASE), { cache: 'no-cache' });
  if (!resposta.ok) throw new Error(`Falha ao carregar ${nome} (HTTP ${resposta.status})`);
  return resposta.json();
}

let principal = null;
const extras = new Map();

/** Dados que toda tela usa. Carregados uma vez por visita. */
export function carregarPrincipal() {
  if (!principal) {
    principal = Promise.all([
      buscar('concursos.json'),
      buscar('processos-seletivos.json'),
      buscar('atualizacao.json'),
      buscar('municipios.json'),
      buscar('resumo.json'),
    ]).then(([concursos, seletivos, atualizacao, municipios, resumo]) => {
      const registros = [...concursos.registros, ...seletivos.registros];
      const porId = new Map(registros.map((r) => [r.id, r]));
      const cache = new Map();
      const indice = (reg) => {
        let i = cache.get(reg.id);
        if (!i) { i = indexar(reg); cache.set(reg.id, i); }
        return i;
      };
      const hoje = hojeISO();
      return {
        registros,
        porId,
        atualizacao,
        resumo,
        municipios: municipios.municipios,
        municipioPorSlug: new Map(municipios.municipios.map((m) => [m.slug, m])),
        hoje,
        /** Indice de busca preguicoso: so calcula quando alguem busca. */
        indice,
        indices: { get: (id) => (porId.has(id) ? indice(porId.get(id)) : undefined) },
      };
    });
    principal.catch(() => { principal = null; });
  }
  return principal;
}

/** Arquivos maiores, carregados so pelas telas que precisam deles. */
export function carregarExtra(nome) {
  if (!extras.has(nome)) {
    const p = buscar(nome);
    p.catch(() => extras.delete(nome));
    extras.set(nome, p);
  }
  return extras.get(nome);
}

/**
 * Situacao da atualizacao: 'em_dia', 'atrasada' (coleta mais antiga que o
 * limite) ou 'falhas' (alguma fonte da coleta falhou).
 */
export function estadoAtualizacao(atualizacao, hoje) {
  const ultima = atualizacao.ultima_coleta;
  const dias = dataValida(ultima) ? diasEntre(ultima, hoje) : null;
  const atrasada = dias === null || dias > (atualizacao.dias_para_desatualizado ?? 2);
  const falhas = (atualizacao.fontes_coleta || []).filter((f) => f.status !== 'ok');
  return { dias, atrasada, falhas, estado: atrasada ? 'atrasada' : (falhas.length ? 'falhas' : 'em_dia') };
}

/** URL publica base do site (para .ics e compartilhamento). */
export function urlBaseSite() {
  const u = new URL(document.baseURI);
  u.hash = '';
  u.search = '';
  return u.href;
}
