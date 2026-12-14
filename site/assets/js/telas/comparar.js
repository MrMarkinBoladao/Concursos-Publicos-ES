// Comparador lado a lado (2 a 4 oportunidades), com escolha do cargo em
// cada coluna e destaque das diferencas.

import {
  icone, escapar, vazio, toast, cabecalhoPagina, aviso, seloSituacao, cartaoOportunidade,
} from '../ui.js';
import {
  situacao, ROTULOS_REGIME, ROTULOS_NIVEL, tituloCargos, resumoVagas,
} from '../modelo.js';
import { store, } from '../sessao.js';
import { LIMITE_COMPARAR } from '../store.js';
import { urlBaseSite } from '../dados.js';
import {
  ausente, dataBR, faixa, lerValor, normalizar, NAO_INFORMADO,
} from '../util.js';

function valorTaxa(texto) {
  if (ausente(texto)) return null;
  if (/isent|gratuit|sem taxa|nao ha taxa|não há taxa/i.test(texto)) return 0;
  const m = String(texto).match(/R\$\s*([\d.]+(?:,\d{2})?)/);
  return m ? lerValor(m[1]) : null;
}

function linhas(reg, cargoIdx, hoje) {
  const c = cargoIdx >= 0 ? reg.cargos[cargoIdx] : null;
  const remReg = reg.remuneracao_filtro || {};
  const remMax = c ? (c.remuneracao_max ?? c.remuneracao_min ?? null) : (remReg.maxima ?? remReg.minima ?? null);
  const remTexto = c
    ? (c.remuneracao_min != null || c.remuneracao_max != null ? faixa(c.remuneracao_min ?? null, c.remuneracao_max ?? null) : (ausente(c.remuneracao) ? NAO_INFORMADO : c.remuneracao))
    : faixa(remReg.minima ?? null, remReg.maxima ?? null);
  const vagas = c ? c.vagas_imediatas : reg.vagas_imediatas_total;
  const taxa = reg.inscricoes?.taxa;
  return {
    orgao: { texto: reg.orgao },
    municipio: { texto: reg.municipio || 'Vários / estadual' },
    situacao: { html: seloSituacao(situacao(reg, hoje)), texto: situacao(reg, hoje) },
    cargo: { texto: c ? c.nome : tituloCargos(reg, 3) },
    remuneracao: { texto: remTexto, num: remMax, melhor: 'maior' },
    vagas: { texto: c ? (vagas == null ? NAO_INFORMADO : vagas === 0 ? 'Cadastro de reserva' : String(vagas)) : resumoVagas(reg), num: vagas ?? null, melhor: 'maior' },
    escolaridade: { texto: c ? (ausente(c.escolaridade) ? NAO_INFORMADO : c.escolaridade) : ((reg.niveis || []).map((n) => ROTULOS_NIVEL[n]).join(', ') || NAO_INFORMADO) },
    jornada: { texto: c && !ausente(c.jornada) ? c.jornada : (ausente(reg.jornada) ? NAO_INFORMADO : reg.jornada) },
    requisitos: { texto: c ? (ausente(c.requisitos) ? NAO_INFORMADO : c.requisitos) : 'Escolha um cargo' },
    taxa: { texto: ausente(taxa) ? NAO_INFORMADO : taxa, num: valorTaxa(taxa), melhor: 'menor' },
    fim: { texto: dataBR(reg.inscricoes?.fim) },
    prova: { texto: dataBR(reg.prova?.objetiva) },
    regime: { texto: ROTULOS_REGIME[reg.regime || 'nao_informado'] },
    banca: { texto: ausente(reg.banca) ? NAO_INFORMADO : reg.banca },
    validade: { texto: ausente(reg.validade) ? NAO_INFORMADO : reg.validade },
    verificacao: { texto: dataBR(reg.ultima_verificacao) },
  };
}

const ROTULOS = {
  orgao: 'Órgão', municipio: 'Município', situacao: 'Situação', cargo: 'Cargo', remuneracao: 'Remuneração', vagas: 'Vagas imediatas',
  escolaridade: 'Escolaridade', jornada: 'Jornada', requisitos: 'Requisitos', taxa: 'Taxa de inscrição', fim: 'Fim das inscrições',
  prova: 'Prova objetiva', regime: 'Regime', banca: 'Banca', validade: 'Validade', verificacao: 'Última verificação',
};

export async function renderizar(alvo, ctx, rota) {
  const hoje = ctx.hoje;
  const compartilhados = (rota.params.get('ids') || '').split(',').filter((id) => ctx.porId.has(id)).slice(0, LIMITE_COMPARAR);
  const usandoLink = compartilhados.length >= 2;
  const cargos = {};
  (rota.params.get('cargos') || '').split(',').forEach((par) => {
    const [i, c] = par.split(':');
    if (i !== undefined && c !== undefined) cargos[Number(i)] = Number(c);
  });

  function ids() {
    return usandoLink ? compartilhados : store.estado.comparar.filter((id) => ctx.porId.has(id));
  }

  function desenhar() {
    const lista = ids().map((id) => ctx.porId.get(id));
    const cab = cabecalhoPagina({
      titulo: 'Comparador',
      descricao: `Coloque até ${LIMITE_COMPARAR} oportunidades lado a lado. Escolha o cargo de cada uma para comparar salário, vagas e requisitos do cargo.`,
      acoes: lista.length >= 2 ? `<button type="button" class="botao botao--p" data-copiar>${icone('link', 'ic--p')}Copiar link</button>${usandoLink ? '' : `<button type="button" class="botao botao--p" data-limpar-comparacao>${icone('lixeira', 'ic--p')}Limpar</button>`}` : '',
    });
    if (lista.length < 2) {
      const favoritos = Object.keys(store.estado.favoritos).filter((id) => ctx.porId.has(id) && !lista.some((r) => r.id === id)).slice(0, 6).map((id) => ctx.porId.get(id));
      alvo.innerHTML = `${cab}
        <div class="cartao">${vazio({ icone: 'comparar', titulo: lista.length ? 'Adicione mais uma oportunidade' : 'Nada para comparar ainda', texto: `Use o botão “Comparar” nos cartões ou na página de uma oportunidade. ${lista.length ? `Já escolhida: <b>${escapar(tituloCargos(lista[0], 1))}</b> (${escapar(lista[0].orgao)}).` : ''}`, acao: '<a class="botao botao--primario" href="#/buscar?escopo=ativos">Escolher oportunidades</a>' })}</div>
        ${favoritos.length ? `<section class="secao"><div class="secao__topo"><h2>${icone('estrela')}Dos seus favoritos</h2></div><div class="grade-cartoes">${favoritos.map((r) => cartaoOportunidade(r, ctx, { compat: false })).join('')}</div></section>` : ''}`;
      return;
    }
    const colunas = lista.map((reg, i) => {
      const escolhido = Number.isInteger(cargos[i]) && cargos[i] < (reg.cargos || []).length ? cargos[i] : ((reg.cargos || []).length === 1 ? 0 : -1);
      return { reg, cargo: escolhido, dados: linhas(reg, escolhido, hoje) };
    });

    const corpo = Object.keys(ROTULOS).map((k) => {
      const valores = colunas.map((c) => c.dados[k]);
      const distintos = new Set(valores.map((v) => normalizar(v.texto)));
      const difere = distintos.size > 1;
      let melhor = null;
      const nums = valores.map((v) => v.num).filter((n) => n !== null && n !== undefined);
      if (difere && valores[0].melhor && nums.length >= 2) {
        melhor = valores[0].melhor === 'maior' ? Math.max(...nums) : Math.min(...nums);
      }
      return `<tr><th scope="row">${escapar(ROTULOS[k])}</th>${valores.map((v) => {
        const classes = [difere ? 'difere' : '', melhor !== null && v.num === melhor ? 'melhor' : ''].filter(Boolean).join(' ');
        const conteudo = v.html || (v.texto === NAO_INFORMADO ? `<span class="nao-informado">${NAO_INFORMADO}</span>` : escapar(v.texto));
        return `<td class="${classes}">${conteudo}${melhor !== null && v.num === melhor ? ` <span class="selo selo--ok selo--sem-ponto" style="height:20px;font-size:11px">${valores[0].melhor === 'maior' ? 'maior' : 'menor'}</span>` : ''}</td>`;
      }).join('')}</tr>`;
    }).join('');

    alvo.innerHTML = `${cab}
      ${usandoLink ? aviso('neutro', '<p>Você abriu uma comparação compartilhada. <button type="button" class="botao botao--p" data-adotar>Usar no meu comparador</button></p>', 'link') : ''}
      <div class="comparador mt" role="region" aria-label="Tabela de comparação" tabindex="0">
        <table>
          <thead><tr><th scope="col"><span class="sr">Critério</span></th>${colunas.map((c, i) => `<th scope="col"><div class="comparador__cab">
            <a href="#/oportunidade/${encodeURIComponent(c.reg.id)}">${escapar(c.reg.orgao_sigla && !ausente(c.reg.orgao_sigla) ? c.reg.orgao_sigla : c.reg.orgao)}</a>
            ${(c.reg.cargos || []).length > 1 ? `<label class="sr" for="cargo-${i}">Cargo</label><select class="entrada" id="cargo-${i}" data-coluna="${i}"><option value="-1">Todos os cargos (visão geral)</option>${c.reg.cargos.map((cg, j) => `<option value="${j}" ${c.cargo === j ? 'selected' : ''}>${escapar(cg.nome.length > 60 ? `${cg.nome.slice(0, 58)}…` : cg.nome)}</option>`).join('')}</select>` : ''}
            ${usandoLink ? '' : `<button type="button" class="botao botao--fantasma botao--p" data-acao="comparar" data-id="${escapar(c.reg.id)}" aria-pressed="true">${icone('fechar', 'ic--p')}Tirar</button>`}
          </div></th>`).join('')}</tr></thead>
          <tbody>${corpo}</tbody>
        </table>
      </div>
      <p class="discreto mt">Fundo amarelado: o valor muda entre as colunas. Barra verde: maior remuneração ou vagas, menor taxa. “${NAO_INFORMADO}” quando o edital ou a fonte não trazem o dado.</p>`;
  }

  desenhar();

  alvo.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-coluna]');
    if (!sel) return;
    cargos[Number(sel.dataset.coluna)] = Number(sel.value);
    desenhar();
  });
  alvo.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('[data-acao="comparar"]')) { setTimeout(desenhar, 0); return; }
    if (t.closest('[data-limpar-comparacao]')) { store.limparComparacao(); desenhar(); toast('Comparador limpo', { icone: 'comparar' }); return; }
    if (t.closest('[data-adotar]')) {
      store.limparComparacao();
      compartilhados.forEach((id) => store.alternarComparacao(id));
      location.hash = '#/comparar';
      return;
    }
    if (t.closest('[data-copiar]')) {
      const q = new URLSearchParams({ ids: ids().join(',') });
      const cg = Object.entries(cargos).filter(([, v]) => v >= 0).map(([k, v]) => `${k}:${v}`);
      if (cg.length) q.set('cargos', cg.join(','));
      const url = `${urlBaseSite()}#/comparar?${q}`;
      try { await navigator.clipboard.writeText(url); toast('Link da comparação copiado', { icone: 'link' }); } catch { toast('Não foi possível copiar', { icone: 'alerta' }); }
    }
  });

  return { titulo: 'Comparador' };
}

