// Ponto de entrada: casca da aplicacao, rotas por hash, busca global,
// acoes compartilhadas (favoritar, comparar, tema) e lembretes locais.

import { carregarPrincipal, estadoAtualizacao } from './dados.js';
import { store, definirTema, temaAtual } from './sessao.js';
import {
  icone, escapar, toast, anunciar, botaoFavorito, botaoComparar, aviso,
} from './ui.js';
import {
  estaAberto, ehEncerrado, filtrar, FILTROS_VAZIOS, tituloCargos, nomeCurtoOrgao,
} from './modelo.js';
import {
  normalizar, debounce, dataHoraBR, dataBR, plural,
} from './util.js';
import { LIMITE_COMPARAR } from './store.js';
import { verificarLembretes } from './lembretes.js';

const TELAS = {
  '': () => import('./telas/inicio.js'),
  concursos: () => import('./telas/lista.js'),
  'processos-seletivos': () => import('./telas/lista.js'),
  previstos: () => import('./telas/lista.js'),
  buscar: () => import('./telas/lista.js'),
  novidades: () => import('./telas/lista.js'),
  historico: () => import('./telas/lista.js'),
  oportunidade: () => import('./telas/detalhe.js'),
  calendario: () => import('./telas/calendario.js'),
  favoritos: () => import('./telas/favoritos.js'),
  perfil: () => import('./telas/meu-perfil.js'),
  comparar: () => import('./telas/comparar.js'),
  descobertas: () => import('./telas/descobertas.js'),
  monitoramento: () => import('./telas/monitoramento.js'),
  alteracoes: () => import('./telas/alteracoes.js'),
  sobre: () => import('./telas/sobre.js'),
};

const NAVEGACAO = [
  {
    titulo: 'Visão geral',
    itens: [
      { rota: '', rotulo: 'Painel', icone: 'inicio' },
      { rota: 'novidades', rotulo: 'Novidades', icone: 'novidade', contagem: 'novidades' },
    ],
  },
  {
    titulo: 'Oportunidades',
    itens: [
      { rota: 'concursos', rotulo: 'Concursos', icone: 'concurso', contagem: 'concursos' },
      { rota: 'processos-seletivos', rotulo: 'Processos seletivos', icone: 'seletivo', contagem: 'seletivos' },
      { rota: 'previstos', rotulo: 'Previstos e autorizados', icone: 'previsto', contagem: 'previstos' },
      { rota: 'historico', rotulo: 'Histórico', icone: 'historico' },
    ],
  },
  {
    titulo: 'Ferramentas',
    itens: [
      { rota: 'buscar', rotulo: 'Busca avançada', icone: 'filtro' },
      { rota: 'calendario', rotulo: 'Calendário', icone: 'calendario' },
      { rota: 'favoritos', rotulo: 'Favoritos', icone: 'estrela', contagem: 'favoritos' },
      { rota: 'comparar', rotulo: 'Comparador', icone: 'comparar', contagem: 'comparar' },
      { rota: 'perfil', rotulo: 'Meu perfil', icone: 'perfil' },
    ],
  },
  {
    titulo: 'Monitoramento',
    itens: [
      { rota: 'descobertas', rotulo: 'Novas detecções', icone: 'radar', contagem: 'descobertas' },
      { rota: 'monitoramento', rotulo: 'Fontes e atualização', icone: 'atualizado' },
      { rota: 'alteracoes', rotulo: 'Alterações registradas', icone: 'camadas' },
      { rota: 'sobre', rotulo: 'Sobre o monitoramento', icone: 'info' },
    ],
  },
];

const BARRA_INFERIOR = [
  { rota: '', rotulo: 'Início', icone: 'inicio' },
  { rota: 'buscar', rotulo: 'Buscar', icone: 'busca' },
  { rota: 'calendario', rotulo: 'Calendário', icone: 'calendario' },
  { rota: 'favoritos', rotulo: 'Favoritos', icone: 'estrela', contagem: 'favoritos' },
];

let ctx = null;
let limpezaAtual = null;
let renderizacao = 0;
let primeiraTela = true;

// ---------------------------------------------------------------- rotas

export function lerRota(hash = location.hash) {
  const bruto = hash.replace(/^#\/?/, '');
  const [caminho, consulta = ''] = bruto.split('?');
  const partes = caminho.split('/').filter(Boolean).map((p) => {
    try { return decodeURIComponent(p); } catch { return p; }
  });
  return { nome: partes[0] || '', args: partes.slice(1), params: new URLSearchParams(consulta), consulta };
}

async function renderizar() {
  const minha = ++renderizacao;
  const rota = lerRota();
  const main = document.getElementById('conteudo');
  const carregar = TELAS[rota.nome];
  fecharMenu();
  marcarNavegacao(rota.nome);
  if (limpezaAtual) { try { limpezaAtual(); } catch { /* ignora */ } limpezaAtual = null; }

  if (!carregar) {
    main.innerHTML = `<div class="vazio"><div class="vazio__icone">${icone('alerta')}</div><h1>Página não encontrada</h1><p>O endereço não corresponde a nenhuma página do painel.</p><a class="botao botao--primario" href="#/">Voltar ao painel</a></div>`;
    document.title = 'Página não encontrada · Concursos ES';
    return;
  }
  try {
    const modulo = await carregar();
    if (minha !== renderizacao) return;
    // Cada tela recebe um elemento novo: ouvintes da tela anterior somem com ele.
    const tela = document.createElement('div');
    tela.className = 'tela';
    const resultado = await modulo.renderizar(tela, ctx, rota);
    if (minha !== renderizacao) return;
    main.replaceChildren(tela);
    limpezaAtual = resultado?.limpar || null;
    document.title = resultado?.titulo ? `${resultado.titulo} · Concursos ES` : 'Concursos ES · Concursos e processos seletivos do Espírito Santo';
    main.classList.remove('entrando');
    void main.offsetWidth;
    main.classList.add('entrando');
    if (!primeiraTela && !resultado?.manterRolagem) {
      window.scrollTo({ top: 0 });
      main.focus({ preventScroll: true });
    }
    primeiraTela = false;
  } catch (erro) {
    console.error(erro);
    main.innerHTML = `<div class="cartao">${aviso('perigo', `<p><strong>Não foi possível abrir esta página.</strong></p><p>${escapar(erro.message || String(erro))}</p><p><button class="botao botao--p" type="button" data-acao="recarregar">Tentar de novo</button></p>`)}</div>`;
  }
}

// ------------------------------------------------------------ navegacao

function contagens() {
  const hoje = ctx.hoje;
  const ativos = (tipo) => ctx.registros.filter((r) => r.tipo === tipo && estaAberto(r, hoje)).length;
  return {
    concursos: ativos('concurso_publico'),
    seletivos: ativos('processo_seletivo_simplificado'),
    previstos: ctx.registros.filter((r) => r.status === 'previsto' || r.status === 'autorizado').length,
    novidades: ctx.resumo.editais_recentes,
    favoritos: Object.keys(store.estado.favoritos).filter((id) => ctx.porId.has(id)).length,
    comparar: store.estado.comparar.length,
    descobertas: ctx.resumo.descobertas_pendentes || 0,
  };
}

function montarNavegacao() {
  const c = contagens();
  const nav = document.getElementById('navegacao');
  nav.innerHTML = NAVEGACAO.map((g) => `<div class="nav__grupo">
    <div class="nav__titulo">${escapar(g.titulo)}</div>
    ${g.itens.map((i) => {
    const n = i.contagem ? c[i.contagem] : 0;
    const destaque = i.contagem === 'descobertas' || i.contagem === 'comparar';
    return `<a class="nav__item" href="#/${i.rota}" data-rota="${i.rota}">${icone(i.icone)}<span>${escapar(i.rotulo)}</span>${n ? `<span class="nav__contagem ${destaque ? 'nav__contagem--destaque' : ''}" aria-label="${n}">${n}</span>` : ''}</a>`;
  }).join('')}
  </div>`).join('');

  const barra = document.getElementById('barra-inferior');
  barra.innerHTML = BARRA_INFERIOR.map((i) => {
    const n = i.contagem ? c[i.contagem] : 0;
    return `<a href="#/${i.rota}" data-rota="${i.rota}">${icone(i.icone)}<span>${i.rotulo}</span>${n ? `<span class="bolinha">${n}</span>` : ''}</a>`;
  }).join('') + `<button type="button" data-acao="abrir-menu" aria-controls="lateral">${icone('menu')}<span>Menu</span></button>`;

  const comparar = document.getElementById('topo-comparar');
  comparar.hidden = !c.comparar;
  comparar.innerHTML = `${icone('comparar')}${c.comparar ? `<span class="bolinha">${c.comparar}</span>` : ''}`;
  comparar.setAttribute('aria-label', `Comparador (${c.comparar} selecionadas)`);
  marcarNavegacao(lerRota().nome);
}

function marcarNavegacao(nome) {
  const alvo = nome === 'oportunidade' ? null : nome;
  document.querySelectorAll('[data-rota]').forEach((a) => {
    if (a.dataset.rota === alvo) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

function abrirMenu() {
  const lateral = document.getElementById('lateral');
  lateral.classList.add('aberta');
  document.getElementById('veu').hidden = false;
  document.querySelector('.topo__menu')?.setAttribute('aria-expanded', 'true');
  lateral.querySelector('a, button')?.focus();
}

function fecharMenu() {
  const lateral = document.getElementById('lateral');
  if (!lateral.classList.contains('aberta')) return;
  lateral.classList.remove('aberta');
  document.getElementById('veu').hidden = true;
  document.querySelector('.topo__menu')?.setAttribute('aria-expanded', 'false');
}

function montarRodape() {
  const a = ctx.atualizacao;
  document.getElementById('lateral-rodape').innerHTML = `<div class="estado-coleta">${icone('atualizado', 'ic--p')}<span>Coleta de ${escapar(dataBR(a.ultima_coleta))}<br>Site gerado em ${escapar(dataHoraBR(a.gerado_em))}</span></div>`;
  document.getElementById('rodape').innerHTML = `<div class="rodape__interno">
    <p>Informações reunidas de fontes públicas e conferidas por automação e revisão. <strong>Confirme sempre no edital e nos canais oficiais</strong> antes de se inscrever.</p>
    <p><a href="#/sobre">Sobre o monitoramento</a> · <a href="#/monitoramento">Fontes e atualização</a> · <a href="https://github.com/MrMarkinBoladao/Concursos-Publicos-ES" target="_blank" rel="noopener noreferrer">Código e dados no GitHub</a></p>
  </div>`;
}

function montarFaixaAviso() {
  const estado = estadoAtualizacao(ctx.atualizacao, ctx.hoje);
  const faixa = document.getElementById('faixa-aviso');
  if (estado.estado === 'atrasada') {
    faixa.innerHTML = aviso('atencao', `<p><strong>Os dados podem estar desatualizados.</strong> A última coleta automática foi em ${escapar(dataBR(ctx.atualizacao.ultima_coleta))}${estado.dias !== null ? ` (há ${plural(estado.dias, 'dia')})` : ''}. Prazos e situações podem ter mudado: confira no edital. <a href="#/monitoramento">Ver detalhes</a></p>`);
    faixa.hidden = false;
  } else if (estado.estado === 'falhas') {
    faixa.innerHTML = aviso('neutro', `<p>${estado.falhas.length === 1 ? 'Uma fonte da coleta automática não respondeu' : `${estado.falhas.length} fontes da coleta automática não responderam`} na última execução. Os dados já publicados continuam valendo. <a href="#/monitoramento">Ver fontes</a></p>`, 'info');
    faixa.hidden = false;
  } else {
    faixa.hidden = true;
  }
}

// --------------------------------------------------------- busca global

function iniciarBuscaGlobal() {
  const form = document.getElementById('busca-global');
  const campo = document.getElementById('busca-global-campo');
  const lista = document.getElementById('sugestoes');
  form.querySelector('.busca-global__icone').innerHTML = icone('busca');
  let itens = [];
  let ativo = -1;

  const fechar = () => {
    lista.hidden = true;
    campo.setAttribute('aria-expanded', 'false');
    campo.removeAttribute('aria-activedescendant');
    ativo = -1;
  };

  const irPara = (href) => {
    fechar();
    campo.blur();
    if (location.hash === href) renderizar(); else location.hash = href;
  };

  const selecionar = (i) => {
    ativo = i;
    lista.querySelectorAll('.sugestao').forEach((el, j) => el.setAttribute('aria-selected', String(j === i)));
    const el = lista.querySelector(`#sug-${i}`);
    if (el) { campo.setAttribute('aria-activedescendant', el.id); el.scrollIntoView({ block: 'nearest' }); }
  };

  const atualizar = debounce(() => {
    const q = campo.value.trim();
    if (!ctx || q.length < 2) { fechar(); return; }
    const { itens: achados, consulta } = filtrar(ctx.registros, { ...FILTROS_VAZIOS, q }, ctx.hoje, ctx.indices);
    // Oportunidades: as em andamento primeiro.
    const ordenados = [...achados].sort((a, b) => Number(ehEncerrado(a.reg, ctx.hoje)) - Number(ehEncerrado(b.reg, ctx.hoje)));
    const qn = normalizar(q);
    const municipios = ctx.municipios.filter((m) => normalizar(m.nome).includes(qn)).slice(0, 3);
    const bancas = [...new Set(ctx.registros.map((r) => r.banca))].filter((b) => b && normalizar(b).includes(qn) && qn.length >= 3).slice(0, 2);
    itens = [];
    let html = '';
    if (ordenados.length) {
      html += '<li class="sugestoes__grupo" role="presentation">Oportunidades</li>';
      ordenados.slice(0, 6).forEach(({ reg }) => {
        const href = `#/oportunidade/${encodeURIComponent(reg.id)}`;
        const aberto = estaAberto(reg, ctx.hoje);
        html += `<li class="sugestao" role="option" id="sug-${itens.length}" data-href="${href}" aria-selected="false">
          <span class="sugestao__icone">${icone(reg.tipo === 'concurso_publico' ? 'concurso' : 'seletivo', 'ic--p')}</span>
          <span class="sugestao__texto"><span class="sugestao__titulo">${escapar(tituloCargos(reg, 1))}</span>
          <span class="sugestao__meta">${escapar(nomeCurtoOrgao(reg))}${reg.municipio ? ` · ${escapar(reg.municipio)}` : ''} · ${aberto ? 'inscrições abertas' : escapar(reg.status_rotulo.toLowerCase())}</span></span></li>`;
        itens.push(href);
      });
    }
    if (municipios.length) {
      html += '<li class="sugestoes__grupo" role="presentation">Municípios</li>';
      municipios.forEach((m) => {
        const n = ctx.registros.filter((r) => r.municipio_slug === m.slug).length;
        const href = `#/buscar?mun=${encodeURIComponent(m.slug)}`;
        html += `<li class="sugestao" role="option" id="sug-${itens.length}" data-href="${href}" aria-selected="false"><span class="sugestao__icone">${icone('local', 'ic--p')}</span><span class="sugestao__texto"><span class="sugestao__titulo">${escapar(m.nome)}</span><span class="sugestao__meta">${n ? plural(n, 'oportunidade registrada', 'oportunidades registradas') : 'Nenhuma oportunidade registrada'}</span></span></li>`;
        itens.push(href);
      });
    }
    if (bancas.length) {
      html += '<li class="sugestoes__grupo" role="presentation">Bancas</li>';
      bancas.forEach((b) => {
        const href = `#/buscar?banca=${encodeURIComponent(b)}`;
        html += `<li class="sugestao" role="option" id="sug-${itens.length}" data-href="${href}" aria-selected="false"><span class="sugestao__icone">${icone('orgao', 'ic--p')}</span><span class="sugestao__texto"><span class="sugestao__titulo">${escapar(b)}</span></span></li>`;
        itens.push(href);
      });
    }
    const todos = `#/buscar?q=${encodeURIComponent(q)}`;
    html += `<li class="sugestao sugestao__todas" role="option" id="sug-${itens.length}" data-href="${todos}" aria-selected="false">${achados.length ? `Ver ${plural(achados.length, 'resultado')} para “${escapar(q)}”` : `Nenhum resultado para “${escapar(q)}”. Buscar mesmo assim`}</li>`;
    itens.push(todos);
    lista.innerHTML = html;
    lista.hidden = false;
    campo.setAttribute('aria-expanded', 'true');
    ativo = -1;
    if (consulta.salarioMin) anunciar(`Filtrando remuneração a partir de ${consulta.salarioMin}`);
  }, 110);

  campo.addEventListener('input', atualizar);
  campo.addEventListener('focus', () => { if (campo.value.trim().length >= 2) atualizar(); });
  campo.addEventListener('keydown', (e) => {
    if (lista.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); selecionar(Math.min(itens.length - 1, ativo + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); selecionar(Math.max(0, ativo - 1)); }
    if (e.key === 'Escape') { fechar(); }
    if (e.key === 'Enter' && ativo >= 0) { e.preventDefault(); irPara(itens[ativo]); }
  });
  lista.addEventListener('mousedown', (e) => {
    const li = e.target.closest('.sugestao');
    if (li) { e.preventDefault(); irPara(li.dataset.href); }
  });
  campo.addEventListener('blur', () => setTimeout(fechar, 120));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = campo.value.trim();
    irPara(q ? `#/buscar?q=${encodeURIComponent(q)}` : '#/buscar');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') && !document.activeElement?.isContentEditable) {
      e.preventDefault();
      campo.focus();
    }
    if (e.key === 'Escape') fecharMenu();
  });
}

// --------------------------------------------------------- acoes globais

function atualizarBotoes(id) {
  document.querySelectorAll(`[data-acao="favoritar"][data-id="${CSS.escape(id)}"]`).forEach((b) => {
    b.outerHTML = botaoFavorito(id, b.classList.contains('botao-icone'));
  });
  document.querySelectorAll(`[data-acao="comparar"][data-id="${CSS.escape(id)}"]`).forEach((b) => {
    b.outerHTML = botaoComparar(id, b.classList.contains('botao-icone'));
  });
}

function iniciarAcoes() {
  document.addEventListener('click', (e) => {
    const alvo = e.target.closest('[data-acao]');
    if (!alvo) return;
    const acao = alvo.dataset.acao;
    if (acao === 'favoritar') {
      e.preventDefault();
      const id = alvo.dataset.id;
      const agora = store.alternarFavorito(id, ctx?.hoje);
      atualizarBotoes(id);
      document.querySelector(`[data-acao="favoritar"][data-id="${CSS.escape(id)}"]`)?.focus();
      toast(agora ? 'Adicionado aos favoritos' : 'Removido dos favoritos', agora ? { acao: { href: '#/favoritos', rotulo: 'Ver favoritos' }, icone: 'estrela' } : { icone: 'estrela' });
    } else if (acao === 'comparar') {
      e.preventDefault();
      const id = alvo.dataset.id;
      const estava = store.naComparacao(id);
      if (!store.alternarComparacao(id)) {
        toast(`O comparador aceita até ${LIMITE_COMPARAR} oportunidades. Tire uma para incluir outra.`, { icone: 'info', acao: { href: '#/comparar', rotulo: 'Abrir' } });
        return;
      }
      atualizarBotoes(id);
      document.querySelector(`[data-acao="comparar"][data-id="${CSS.escape(id)}"]`)?.focus();
      const n = store.estado.comparar.length;
      toast(estava ? 'Retirado do comparador' : `No comparador (${n} de ${LIMITE_COMPARAR})`, estava ? { icone: 'comparar' } : { icone: 'comparar', acao: { href: '#/comparar', rotulo: n >= 2 ? 'Comparar agora' : 'Abrir' } });
    } else if (acao === 'tema') {
      definirTema(temaAtual() === 'escuro' ? 'claro' : 'escuro');
      atualizarBotaoTema();
    } else if (acao === 'abrir-menu') {
      abrirMenu();
    } else if (acao === 'fechar-menu') {
      fecharMenu();
    } else if (acao === 'recarregar') {
      location.reload();
    }
  });
  store.assinar(() => { if (ctx) montarNavegacao(); });
}

function atualizarBotaoTema() {
  const b = document.getElementById('botao-tema');
  const escuro = temaAtual() === 'escuro';
  b.innerHTML = icone(escuro ? 'sol' : 'lua');
  b.setAttribute('aria-label', escuro ? 'Usar tema claro' : 'Usar tema escuro');
  b.title = b.getAttribute('aria-label');
  const cor = getComputedStyle(document.documentElement).getPropertyValue('--fundo').trim();
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', cor));
}

// ------------------------------------------------------------- arranque

function registrarServiceWorker() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => { /* sem cache offline */ });
  });
}

async function iniciar() {
  atualizarBotaoTema();
  document.querySelector('.lateral__fechar').innerHTML = icone('fechar');
  document.querySelector('.topo__menu').innerHTML = icone('menu');
  iniciarAcoes();
  iniciarBuscaGlobal();
  registrarServiceWorker();
  const topo = document.getElementById('topo');
  window.addEventListener('scroll', () => topo.classList.toggle('rolado', window.scrollY > 4), { passive: true });

  try {
    ctx = await carregarPrincipal();
  } catch (erro) {
    document.getElementById('conteudo').innerHTML = `<div class="cartao">${aviso('perigo', `<p><strong>Não foi possível carregar os dados.</strong> Verifique sua conexão e tente de novo.</p><p class="discreto">${escapar(erro.message)}</p><p><button class="botao botao--p" type="button" data-acao="recarregar">Tentar de novo</button></p>`)}</div>`;
    return;
  }
  montarNavegacao();
  montarRodape();
  montarFaixaAviso();
  window.addEventListener('hashchange', renderizar);
  await renderizar();
  verificarLembretes(ctx);
}

iniciar();
