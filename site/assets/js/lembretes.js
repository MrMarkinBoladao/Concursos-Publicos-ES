// Lembretes locais dos favoritos. Funcionam so com o site aberto no
// navegador e com a permissao de notificacoes concedida pela pessoa.

import { store } from './sessao.js';
import {
  estaAberto, tituloCargos, diasParaEncerrar, diasParaProva, nomeCurtoOrgao,
} from './modelo.js';
import { plural } from './util.js';


/**
 * Lembretes locais dos favoritos: so com o site aberto e com permissao do
 * navegador. Cada aviso sai uma vez (chave guardada na area pessoal).
 */
export async function verificarLembretes(ctx) {
  const cfg = store.estado.notificacoes;
  if (!ctx || !cfg.ativas || !('Notification' in window) || Notification.permission !== 'granted') return 0;
  const reg = await navigator.serviceWorker?.getRegistration?.().catch(() => null);
  let enviados = 0;
  for (const id of Object.keys(store.estado.favoritos)) {
    const r = ctx.porId.get(id);
    if (!r) continue;
    const avisos = [];
    const dFim = diasParaEncerrar(r, ctx.hoje);
    if (estaAberto(r, ctx.hoje) && dFim !== null && dFim >= 0 && dFim <= cfg.dias) {
      avisos.push([`${id}:fim:${r.inscricoes.fim}`, dFim === 0 ? 'Inscrições encerram hoje' : `Inscrições encerram em ${plural(dFim, 'dia')}`]);
    }
    const dProva = diasParaProva(r, ctx.hoje);
    if (dProva !== null && dProva >= 0 && dProva <= cfg.dias) {
      avisos.push([`${id}:prova:${r.prova.objetiva}`, dProva === 0 ? 'A prova é hoje' : `Prova em ${plural(dProva, 'dia')}`]);
    }
    for (const [chave, titulo] of avisos) {
      if (cfg.avisados[chave]) continue;
      const corpo = `${tituloCargos(r, 1)} · ${nomeCurtoOrgao(r)}. Confirme a data no edital.`;
      const opcoes = { body: corpo, tag: chave, icon: 'assets/icone.svg', data: { url: `#/oportunidade/${encodeURIComponent(id)}` } };
      try {
        if (reg?.showNotification) await reg.showNotification(titulo, opcoes);
        else new Notification(titulo, opcoes); // eslint-disable-line no-new
        store.registrarAviso(chave);
        enviados += 1;
      } catch { /* navegador recusou: tenta na proxima visita */ }
    }
  }
  return enviados;
}

