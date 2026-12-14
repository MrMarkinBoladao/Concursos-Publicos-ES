// Area pessoal: favoritos, anotacoes, buscas salvas, perfil e comparador.
// Tudo fica no localStorage DESTE navegador. Nada e enviado a servidor.

import { PERFIL_VAZIO } from './perfil.js';

const CHAVE = 'concursos-es:v1';
export const LIMITE_COMPARAR = 4;

function estadoVazio() {
  return {
    versao: 1,
    favoritos: {},     // id -> {desde, inscrito, prioridade, notas}
    buscas: [],        // [{nome, rota, criada}]
    perfil: { ...PERFIL_VAZIO },
    comparar: [],      // ids
    notificacoes: { ativas: false, dias: 3, avisados: {} },
  };
}

/** Normaliza um objeto vindo do armazenamento ou de importacao. */
export function sanear(bruto) {
  const base = estadoVazio();
  if (!bruto || typeof bruto !== 'object') return base;
  const fav = {};
  for (const [id, v] of Object.entries(bruto.favoritos || {})) {
    if (typeof id !== 'string' || !id) continue;
    fav[id] = {
      desde: typeof v?.desde === 'string' ? v.desde : null,
      inscrito: Boolean(v?.inscrito),
      prioridade: Boolean(v?.prioridade),
      notas: typeof v?.notas === 'string' ? v.notas.slice(0, 5000) : '',
    };
  }
  const buscas = Array.isArray(bruto.buscas) ? bruto.buscas
    .filter((b) => b && typeof b.rota === 'string' && b.rota.startsWith('#/'))
    .map((b) => ({ nome: String(b.nome || 'Busca salva').slice(0, 120), rota: b.rota, criada: b.criada || null }))
    .slice(0, 50) : [];
  const p = bruto.perfil || {};
  const lista = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
  const perfil = {
    escolaridade: typeof p.escolaridade === 'string' ? p.escolaridade : '',
    areas: lista(p.areas),
    municipios: lista(p.municipios),
    remuneracao_min: Number.isFinite(Number(p.remuneracao_min)) && p.remuneracao_min !== null && p.remuneracao_min !== '' ? Number(p.remuneracao_min) : null,
    tipos: lista(p.tipos),
    regimes: lista(p.regimes),
  };
  const n = bruto.notificacoes || {};
  return {
    versao: 1,
    favoritos: fav,
    buscas,
    perfil,
    comparar: lista(bruto.comparar).slice(0, LIMITE_COMPARAR),
    notificacoes: {
      ativas: Boolean(n.ativas),
      dias: [1, 3, 7].includes(Number(n.dias)) ? Number(n.dias) : 3,
      avisados: n.avisados && typeof n.avisados === 'object' ? n.avisados : {},
    },
  };
}

export function criarStore(armazenamento = globalThis.localStorage) {
  let estado;
  try {
    estado = sanear(JSON.parse(armazenamento?.getItem(CHAVE) || 'null'));
  } catch {
    estado = estadoVazio();
  }
  const ouvintes = new Set();

  function salvar() {
    try {
      armazenamento?.setItem(CHAVE, JSON.stringify(estado));
    } catch {
      // Armazenamento cheio ou bloqueado (modo privado): segue em memoria.
    }
    ouvintes.forEach((fn) => fn(estado));
  }

  return {
    get estado() { return estado; },
    assinar(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); },

    ehFavorito: (id) => Boolean(estado.favoritos[id]),
    favorito: (id) => estado.favoritos[id] || null,
    alternarFavorito(id, hoje) {
      if (estado.favoritos[id]) delete estado.favoritos[id];
      else estado.favoritos[id] = { desde: hoje || null, inscrito: false, prioridade: false, notas: '' };
      salvar();
      return Boolean(estado.favoritos[id]);
    },
    marcar(id, campo, valor, hoje) {
      if (!['inscrito', 'prioridade', 'notas'].includes(campo)) return;
      if (!estado.favoritos[id]) estado.favoritos[id] = { desde: hoje || null, inscrito: false, prioridade: false, notas: '' };
      estado.favoritos[id][campo] = campo === 'notas' ? String(valor || '').slice(0, 5000) : Boolean(valor);
      salvar();
    },

    salvarBusca(nome, rota, hoje) {
      estado.buscas = [{ nome, rota, criada: hoje || null }, ...estado.buscas.filter((b) => b.rota !== rota)].slice(0, 50);
      salvar();
    },
    removerBusca(rota) {
      estado.buscas = estado.buscas.filter((b) => b.rota !== rota);
      salvar();
    },

    salvarPerfil(perfil) {
      estado.perfil = sanear({ perfil }).perfil;
      salvar();
    },

    naComparacao: (id) => estado.comparar.includes(id),
    alternarComparacao(id) {
      if (estado.comparar.includes(id)) estado.comparar = estado.comparar.filter((x) => x !== id);
      else if (estado.comparar.length < LIMITE_COMPARAR) estado.comparar = [...estado.comparar, id];
      else return false;
      salvar();
      return true;
    },
    limparComparacao() { estado.comparar = []; salvar(); },

    configurarNotificacoes(mudancas) {
      estado.notificacoes = { ...estado.notificacoes, ...mudancas };
      salvar();
    },
    registrarAviso(chave) {
      estado.notificacoes.avisados[chave] = true;
      // Poda: mantem os 300 avisos mais recentes.
      const chaves = Object.keys(estado.notificacoes.avisados);
      if (chaves.length > 300) chaves.slice(0, chaves.length - 300).forEach((k) => delete estado.notificacoes.avisados[k]);
      salvar();
    },

    exportar(agora = new Date()) {
      return JSON.stringify({
        formato: 'concursos-es/area-pessoal',
        exportado_em: agora.toISOString(),
        dados: estado,
      }, null, 2);
    },
    /** Importa um arquivo exportado. modo: 'mesclar' ou 'substituir'. */
    importar(textoJson, modo = 'mesclar') {
      const bruto = JSON.parse(textoJson);
      if (!bruto || bruto.formato !== 'concursos-es/area-pessoal') {
        throw new Error('Arquivo não reconhecido: use um arquivo exportado por este site.');
      }
      const novo = sanear(bruto.dados);
      if (modo === 'substituir') {
        estado = novo;
      } else {
        const buscas = [...estado.buscas];
        novo.buscas.forEach((b) => { if (!buscas.some((x) => x.rota === b.rota)) buscas.push(b); });
        estado = {
          ...estado,
          favoritos: { ...estado.favoritos, ...novo.favoritos },
          buscas: buscas.slice(0, 50),
          perfil: novo.perfil && Object.values(novo.perfil).some((v) => (Array.isArray(v) ? v.length : v)) ? novo.perfil : estado.perfil,
          comparar: [...new Set([...estado.comparar, ...novo.comparar])].slice(0, LIMITE_COMPARAR),
        };
      }
      salvar();
      return { favoritos: Object.keys(novo.favoritos).length, buscas: novo.buscas.length };
    },
    limparTudo() { estado = estadoVazio(); salvar(); },
  };
}
