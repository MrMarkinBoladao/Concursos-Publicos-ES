// Pecas de interface reutilizadas pelas telas. Todo texto vindo dos dados
// passa por escapar(); links externos passam por urlSegura().

import { icone } from './icones.js';
import {
  escapar, ausente, texto, dataCurta, dataBR, faixa, relativo, urlSegura, dominio, NAO_INFORMADO, plural,
} from './util.js';
import {
  situacao, ROTULOS_STATUS, ROTULOS_TIPO, urgencia, diasParaEncerrar, estaAberto, tituloCargos, resumoVagas,
  realcar, diasParaProva, ROTULOS_NIVEL,
} from './modelo.js';
import { compatibilidade, perfilPreenchido } from './perfil.js';
import { store } from './sessao.js';

export { icone, escapar };

/** Monta HTML a partir de uma lista, ignorando vazios. */
export function juntar(partes, sep = '') {
  return partes.filter((p) => p !== null && p !== undefined && p !== false && p !== '').join(sep);
}

export function valorOuNao(valor, formato = (v) => escapar(v)) {
  if (valor === null || valor === undefined || ausente(valor)) return `<span class="nao-informado">${NAO_INFORMADO}</span>`;
  return formato(valor);
}

export function seloSituacao(sit) {
  return `<span class="selo selo--${escapar(sit)}">${escapar(ROTULOS_STATUS[sit] || sit)}</span>`;
}

export function textoPrazo(reg, hoje) {
  const d = diasParaEncerrar(reg, hoje);
  if (d === null) return '';
  if (d === 0) return 'Encerra hoje';
  if (d === 1) return 'Encerra amanhã';
  return `Encerra em ${d} dias`;
}

export function seloUrgencia(reg, hoje) {
  const u = urgencia(reg, hoje);
  if (!u || u === 'normal') return '';
  return `<span class="selo selo--${u}">${icone('relogio', 'ic--p')}${escapar(textoPrazo(reg, hoje))}</span>`;
}

export function seloTipo(reg) {
  return `<span class="selo selo--tipo">${escapar(ROTULOS_TIPO[reg.tipo] || reg.tipo)}</span>`;
}

/** Iniciais para o "avatar" do orgao (sigla, ou iniciais do nome). */
export function iniciais(reg) {
  if (!ausente(reg.orgao_sigla) && reg.orgao_sigla.length <= 6) return reg.orgao_sigla;
  const ignorar = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'municipal', 'prefeitura', 'secretaria']);
  const palavras = String(reg.orgao || '').split(/\s+/).filter((p) => p && !ignorar.has(p.toLowerCase()));
  return (palavras.slice(0, 2).map((p) => p[0]).join('') || '?').toUpperCase();
}

export function remuneracaoTexto(reg) {
  const r = reg.remuneracao_filtro || {};
  return faixa(r.minima ?? null, r.maxima ?? null);
}

/** Terceiro dado do cartao: o prazo que importa agora. */
function dadoPrazo(reg, hoje) {
  const sit = situacao(reg, hoje);
  const ini = reg.inscricoes?.inicio;
  const fim = reg.inscricoes?.fim;
  if (sit === 'edital_publicado' && ini && relativo(ini, hoje).startsWith('em')) {
    return ['Inscrições abrem', dataCurta(ini, false)];
  }
  if (estaAberto(reg, hoje)) return ['Inscrições até', fim ? dataCurta(fim, false) : NAO_INFORMADO];
  const dp = diasParaProva(reg, hoje);
  if (dp !== null && dp >= 0) return ['Prova', dataCurta(reg.prova.objetiva, false)];
  if (sit === 'previsto' || sit === 'autorizado') return ['Atualizado', dataCurta(reg.ultima_atualizacao)];
  if (fim) return ['Inscrições até', dataCurta(fim)];
  return ['Prazo', NAO_INFORMADO];
}

function dado(rotulo, valor) {
  const nao = valor === NAO_INFORMADO;
  return `<div class="op__dado"><dt>${escapar(rotulo)}</dt><dd class="${nao ? 'nao-informado' : ''}" title="${escapar(valor)}">${escapar(valor)}</dd></div>`;
}

export function botaoFavorito(id, compacto = true) {
  const ativo = store.ehFavorito(id);
  const rotulo = ativo ? 'Remover dos favoritos' : 'Adicionar aos favoritos';
  if (compacto) {
    return `<button type="button" class="botao-icone botao-icone--p favorito" data-acao="favoritar" data-id="${escapar(id)}" aria-pressed="${ativo}" aria-label="${rotulo}" title="${rotulo}">${icone(ativo ? 'estrelaCheia' : 'estrela')}</button>`;
  }
  return `<button type="button" class="botao favorito" data-acao="favoritar" data-id="${escapar(id)}" aria-pressed="${ativo}">${icone(ativo ? 'estrelaCheia' : 'estrela')}<span>${ativo ? 'Favoritado' : 'Favoritar'}</span></button>`;
}

export function botaoComparar(id, compacto = true) {
  const ativo = store.naComparacao(id);
  const rotulo = ativo ? 'Tirar do comparador' : 'Adicionar ao comparador';
  if (compacto) {
    return `<button type="button" class="botao-icone botao-icone--p comparar" data-acao="comparar" data-id="${escapar(id)}" aria-pressed="${ativo}" aria-label="${rotulo}" title="${rotulo}">${icone('comparar')}</button>`;
  }
  return `<button type="button" class="botao comparar" data-acao="comparar" data-id="${escapar(id)}" aria-pressed="${ativo}">${icone('comparar')}<span>${ativo ? 'No comparador' : 'Comparar'}</span></button>`;
}

/**
 * Cartao de oportunidade.
 * opcoes: {destaque: radicais a realcar, cargos: indices casados na busca, compat: true para mostrar o perfil}
 */
export function cartaoOportunidade(reg, ctx, opcoes = {}) {
  const hoje = ctx.hoje;
  const sit = situacao(reg, hoje);
  const u = urgencia(reg, hoje);
  const destaque = opcoes.destaque || [];
  const titulo = realcar(tituloCargos(reg, 2), destaque, escapar);
  const orgao = realcar(reg.orgao, destaque, escapar);
  const local = realcar(reg.municipio || '', destaque, escapar);
  const [rotuloPrazo, valorPrazo] = dadoPrazo(reg, hoje);
  const seletivo = reg.tipo !== 'concurso_publico';
  const fav = store.favorito(reg.id);

  let compat = '';
  const perfil = store.estado.perfil;
  if (opcoes.compat !== false && perfilPreenchido(perfil)) {
    const c = compatibilidade(reg, perfil);
    if (c.estado === 'compativel' || c.estado === 'parcial') {
      compat = `<p class="op__compat ${c.estado === 'parcial' ? 'op__compat--parcial' : ''}">${icone('checkCirculo')}<span>${c.estado === 'compativel' ? 'Compatível' : 'Compatível em parte'} com seu perfil: ${escapar(c.casa.slice(0, 3).join(', '))}</span></p>`;
    }
  }

  let casou = '';
  if (opcoes.cargos?.length && destaque.length && (reg.cargos || []).length > 2) {
    const nomes = opcoes.cargos.slice(0, 3).map((i) => reg.cargos[i]?.nome).filter(Boolean);
    if (nomes.length) {
      casou = `<p class="op__casou">Cargos encontrados: ${nomes.map((n) => `<b>${realcar(n, destaque, escapar)}</b>`).join(', ')}${opcoes.cargos.length > 3 ? ` e mais ${opcoes.cargos.length - 3}` : ''}</p>`;
    }
  }

  const alertaFonte = (reg.alertas || []).some((a) => a.tipo === 'sem_fonte_primaria')
    ? `<span class="selo selo--alerta selo--sem-ponto" title="Dados só de portais ou imprensa">${icone('alerta', 'ic--p')}Sem fonte oficial</span>` : '';

  return `<article class="op ${u === 'critico' || u === 'alerta' ? `op--${u}` : ''}" data-id="${escapar(reg.id)}">
    <div class="op__topo">
      <div class="op__avatar ${seletivo ? 'op__avatar--seletivo' : ''}" aria-hidden="true">${escapar(iniciais(reg))}</div>
      <div class="op__cabeca">
        <div class="op__orgao"><span>${orgao}</span>${local ? `<span aria-hidden="true">·</span><span>${local}</span>` : ''}</div>
        <h3 class="op__titulo"><a href="#/oportunidade/${encodeURIComponent(reg.id)}">${titulo}</a></h3>
      </div>
      <div class="op__acoes">${botaoComparar(reg.id)}${botaoFavorito(reg.id)}</div>
    </div>
    <div class="op__selos">${seloSituacao(sit)}${seloUrgencia(reg, hoje)}${seloTipo(reg)}${alertaFonte}${fav?.inscrito ? `<span class="selo selo--ok">${icone('check', 'ic--p')}Inscrito</span>` : ''}${fav?.prioridade ? '<span class="selo selo--previsto">Prioridade</span>' : ''}</div>
    ${casou}
    <dl class="op__dados">
      ${dado('Vagas', resumoVagas(reg))}
      ${dado('Remuneração', remuneracaoTexto(reg))}
      ${dado(rotuloPrazo, valorPrazo)}
    </dl>
    ${compat}
    <div class="op__rodape">
      ${!ausente(reg.banca) ? `<span>${icone('orgao')}${escapar(nomeBanca(reg.banca))}</span>` : ''}
      <span>${icone('escolaridade')}${escapar(resumoNiveis(reg))}</span>
      <span title="Data da última conferência das fontes deste registro">${icone('checkCirculo')}Verificado em ${escapar(dataBR(reg.ultima_verificacao))}</span>
    </div>
  </article>`;
}

export function nomeBanca(banca) {
  const t = String(banca || '');
  const curto = t.split(/\s[-–—]\s|\s\(/)[0];
  return curto.length > 40 ? `${curto.slice(0, 38)}…` : curto;
}

export function resumoNiveis(reg) {
  const n = reg.niveis || [];
  if (!n.length) return 'Escolaridade não informada';
  const rotulos = { fundamental: 'Fundamental', medio: 'Médio', tecnico: 'Técnico', superior: 'Superior', pos: 'Pós' };
  return n.map((x) => rotulos[x] || ROTULOS_NIVEL[x]).join(', ');
}

/** Linha compacta para listas de prazos (inicio). */
export function linhaData(reg, ctx, data, rotulo, classe = '') {
  const [, m, d] = data.split('-').map(Number);
  const meses = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  return `<a class="linha" href="#/oportunidade/${encodeURIComponent(reg.id)}">
    <span class="linha__data ${classe ? `linha__data--${classe}` : ''}"><b>${d}</b><small>${meses[m - 1]}</small></span>
    <span class="linha__corpo">
      <span class="linha__titulo">${escapar(tituloCargos(reg, 1))}</span>
      <span class="linha__meta">${escapar(reg.orgao)}${reg.municipio ? ` · ${escapar(reg.municipio)}` : ''}</span>
    </span>
    <span class="linha__fim">${escapar(rotulo)}<br><small class="discreto">${escapar(relativo(data, ctx.hoje))}</small></span>
  </a>`;
}

export function vazio({ icone: nomeIcone = 'busca', titulo, texto: corpo = '', acao = '' }) {
  return `<div class="vazio"><div class="vazio__icone">${icone(nomeIcone)}</div><h3>${escapar(titulo)}</h3>${corpo ? `<p>${corpo}</p>` : ''}${acao}</div>`;
}

export function aviso(tipo, corpoHtml, nomeIcone) {
  const ic = nomeIcone || (tipo === 'ok' ? 'checkCirculo' : tipo === 'neutro' || tipo === 'info' ? 'info' : 'alerta');
  return `<div class="aviso ${tipo && tipo !== 'info' ? `aviso--${tipo}` : ''}">${icone(ic)}<div>${corpoHtml}</div></div>`;
}

/** Link externo seguro. Devolve '' quando a URL nao e http(s). */
export function linkExterno(url, rotulo, classe = '') {
  const u = urlSegura(url);
  if (!u) return '';
  return `<a href="${escapar(u)}" target="_blank" rel="noopener noreferrer" class="${classe}">${rotulo ?? escapar(dominio(u))}</a>`;
}

let contadorToast = 0;
export function toast(mensagem, opcoes = {}) {
  const area = document.getElementById('avisos');
  if (!area) return;
  const id = `toast-${++contadorToast}`;
  const el = document.createElement('div');
  el.className = 'toast';
  el.id = id;
  el.innerHTML = `${icone(opcoes.icone || 'check')}<span>${escapar(mensagem)}</span>${opcoes.acao ? `<a href="${escapar(opcoes.acao.href)}">${escapar(opcoes.acao.rotulo)}</a>` : ''}`;
  area.appendChild(el);
  while (area.children.length > 3) area.firstElementChild.remove();
  setTimeout(() => {
    el.classList.add('saindo');
    setTimeout(() => el.remove(), 220);
  }, opcoes.duracao || 3200);
}

export function anunciar(mensagem) {
  const el = document.getElementById('anuncio');
  if (!el) return;
  el.textContent = '';
  setTimeout(() => { el.textContent = mensagem; }, 30);
}

export function baixarArquivo(nome, conteudo, tipo) {
  const blob = new Blob([conteudo], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Abre um <dialog> modal. Devolve o elemento (fecha sozinho ao clicar fora). */
export function abrirModal({ titulo, corpo, rodape = '' }) {
  const d = document.createElement('dialog');
  d.className = 'modal';
  d.setAttribute('aria-labelledby', 'modal-titulo');
  d.innerHTML = `<div class="modal__cabeca"><h2 id="modal-titulo">${escapar(titulo)}</h2><button type="button" class="botao-icone" data-fechar aria-label="Fechar">${icone('fechar')}</button></div>
    <div class="modal__corpo">${corpo}</div>${rodape ? `<div class="modal__rodape">${rodape}</div>` : ''}`;
  document.body.appendChild(d);
  d.addEventListener('click', (e) => {
    if (e.target === d || e.target.closest('[data-fechar]')) d.close();
  });
  d.addEventListener('close', () => d.remove());
  d.showModal();
  return d;
}

export function cabecalhoPagina({ titulo, descricao = '', acoes = '', migalhas = '' }) {
  return `<header class="cabecalho">
    <div class="cabecalho__texto">${migalhas}<h1>${escapar(titulo)}</h1>${descricao ? `<p>${descricao}</p>` : ''}</div>
    ${acoes ? `<div class="cabecalho__acoes">${acoes}</div>` : ''}
  </header>`;
}

export function contagem(n, singular, pluralTxt) {
  return plural(n, singular, pluralTxt);
}

export { texto };
