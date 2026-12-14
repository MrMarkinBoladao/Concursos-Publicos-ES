// Estado compartilhado da visita: area pessoal (localStorage) e preferencias.
import { criarStore } from './store.js';

let armazenamento = null;
try {
  armazenamento = globalThis.localStorage;
  armazenamento.setItem('concursos-es:teste', '1');
  armazenamento.removeItem('concursos-es:teste');
} catch {
  armazenamento = null; // navegacao privada restrita: tudo fica em memoria
}

export const store = criarStore(armazenamento);
export const armazenamentoDisponivel = Boolean(armazenamento);

const CHAVE_TEMA = 'concursos-es:tema';
export function temaAtual() {
  return document.documentElement.dataset.tema === 'escuro' ? 'escuro' : 'claro';
}
export function definirTema(tema) {
  document.documentElement.dataset.tema = tema;
  try { armazenamento?.setItem(CHAVE_TEMA, JSON.stringify(tema)); } catch { /* sem armazenamento */ }
}
