// Painel inicial: indicadores calculados na hora a partir dos dados, prazos,
// novidades, provas, previstos e ultimas alteracoes.

import {
  icone, escapar, cartaoOportunidade, linhaData, aviso, vazio,
} from '../ui.js';
import {
  indicadores, estaAberto, diasParaEncerrar, ehRecente, dataNovidade, temProvaFutura, ordenar, JANELA_ENCERRANDO,
} from '../modelo.js';
import { compatibilidade, perfilPreenchido } from '../perfil.js';
import { store } from '../sessao.js';
import { carregarExtra } from '../dados.js';
import { dataBR, dataHoraBR, plural } from '../util.js';
import { itemAlteracao } from './mudancas.js';

function indicador({ href, rotulo, valor, nota, nomeIcone, tom = '' }) {
  return `<a class="indicador ${tom ? `indicador--${tom}` : ''}" href="${href}">
    <span class="indicador__topo"><span class="indicador__rotulo">${escapar(rotulo)}</span><span class="indicador__icone">${icone(nomeIcone)}</span></span>
    <span class="indicador__valor">${Number(valor).toLocaleString('pt-BR')}</span>
    <span class="indicador__nota">${escapar(nota)}</span>
  </a>`;
}

function secao({ id, titulo, nomeIcone, mais, sub, corpo }) {
  return `<section class="secao" aria-labelledby="${id}">
    <div class="secao__topo"><h2 id="${id}">${icone(nomeIcone)}${escapar(titulo)}</h2>${mais ? `<a class="mais" href="${mais.href}">${escapar(mais.rotulo)}${icone('direita', 'ic--p')}</a>` : ''}</div>
    ${sub ? `<p class="secao__sub">${sub}</p>` : ''}
    ${corpo}
  </section>`;
}

const porItem = (regs) => regs.map((reg) => ({ reg, pontos: 0, cargos: [] }));

export async function renderizar(alvo, ctx) {
  const hoje = ctx.hoje;
  const regs = ctx.registros;
  const k = indicadores(regs, hoje);
  const a = ctx.atualizacao;

  const abertos = ordenar(porItem(regs.filter((r) => estaAberto(r, hoje))), 'prazo', hoje).map((x) => x.reg);
  const concursosAbertos = abertos.filter((r) => r.tipo === 'concurso_publico');
  const seletivosAbertos = abertos.filter((r) => r.tipo !== 'concurso_publico');
  const encerrando = abertos.filter((r) => {
    const d = diasParaEncerrar(r, hoje);
    return d !== null && d >= 0 && d <= JANELA_ENCERRANDO;
  });
  const novidades = ordenar(porItem(regs.filter((r) => ehRecente(r, hoje))), 'recentes', hoje).map((x) => x.reg);
  const provas = ordenar(porItem(regs.filter((r) => temProvaFutura(r, hoje))), 'prova', hoje).map((x) => x.reg);
  const previstos = ordenar(porItem(regs.filter((r) => r.status === 'previsto' || r.status === 'autorizado')), 'atualizacao', hoje).map((x) => x.reg);

  const favoritos = Object.keys(store.estado.favoritos).map((id) => ctx.porId.get(id)).filter(Boolean);
  const prazosFavoritos = favoritos.flatMap((r) => (r.eventos || []).filter((e) => e.data >= hoje).map((e) => ({ e, r })))
    .sort((x, y) => x.e.data.localeCompare(y.e.data)).slice(0, 4);

  const perfil = store.estado.perfil;
  let paraVoce = [];
  if (perfilPreenchido(perfil)) {
    paraVoce = abertos.filter((r) => compatibilidade(r, perfil).estado === 'compativel').slice(0, 3);
  }

  const totalAbertas = k.concursos_abertos + k.seletivos_abertos;
  alvo.innerHTML = `
    <section class="boas-vindas" aria-labelledby="titulo-painel">
      <h1 id="titulo-painel">Concursos e seleções públicas no Espírito Santo</h1>
      <p>${totalAbertas ? `${plural(totalAbertas, 'oportunidade está', 'oportunidades estão')} com inscrições abertas hoje` : 'Nenhuma inscrição aberta hoje'}, entre ${plural(k.total_registros, 'registro monitorado', 'registros monitorados')}. Cada informação traz a fonte e a data da última conferência.</p>
      <div class="boas-vindas__meta">
        <span>${icone('atualizado')}Coleta automática de ${escapar(dataBR(a.ultima_coleta))}</span>
        <span>${icone('checkCirculo')}Fontes conferidas até ${escapar(dataBR(a.verificacao_mais_recente))}</span>
        <span>${icone('radar')}${plural(a.catalogo?.total || 0, 'fonte catalogada', 'fontes catalogadas')}</span>
      </div>
    </section>

    <section aria-label="Indicadores">
      <div class="indicadores">
        ${indicador({ href: '#/concursos?escopo=abertas', rotulo: 'Concursos abertos', valor: k.concursos_abertos, nota: 'inscrições em andamento', nomeIcone: 'concurso', tom: 'ok' })}
        ${indicador({ href: '#/processos-seletivos?escopo=abertas', rotulo: 'Processos seletivos abertos', valor: k.seletivos_abertos, nota: 'contratação temporária', nomeIcone: 'seletivo', tom: 'rosa' })}
        ${indicador({ href: '#/buscar?escopo=encerrando&ord=prazo', rotulo: 'Encerram em 7 dias', valor: k.encerrando_7_dias, nota: 'inscrições terminando', nomeIcone: 'relogio', tom: 'alerta' })}
        ${indicador({ href: '#/novidades', rotulo: 'Editais recentes', valor: k.editais_recentes, nota: 'publicados nos últimos 30 dias', nomeIcone: 'novidade' })}
        ${indicador({ href: '#/previstos?situacao=autorizado', rotulo: 'Concursos autorizados', valor: k.autorizados, nota: 'aguardando edital', nomeIcone: 'escudo', tom: 'roxo' })}
        ${indicador({ href: '#/previstos?situacao=previsto', rotulo: 'Concursos previstos', valor: k.previstos, nota: 'anunciados, sem autorização', nomeIcone: 'previsto', tom: 'rosa' })}
        ${indicador({ href: '#/buscar?escopo=abertas&ord=vagas', rotulo: 'Vagas imediatas', valor: k.vagas_imediatas_abertas, nota: 'nas inscrições abertas', nomeIcone: 'vagas', tom: 'ok' })}
        ${indicador({ href: '#/buscar?escopo=provas&ord=prova', rotulo: 'Próximas provas', valor: k.proximas_provas, nota: 'com data divulgada', nomeIcone: 'prova' })}
      </div>
    </section>

    ${prazosFavoritos.length ? secao({
    id: 's-meus', titulo: 'Seus próximos prazos', nomeIcone: 'estrela', mais: { href: '#/favoritos', rotulo: 'Favoritos' },
    corpo: `<div class="cartao cartao--sem-padding"><div class="linhas">${prazosFavoritos.map(({ e, r }) => linhaData(r, ctx, e.data, `${e.titulo}${e.confirmada ? '' : ' (não confirmada)'}`, e.tipo === 'inscricao_fim' ? 'alerta' : '')).join('')}</div></div>`,
  }) : ''}

    ${paraVoce.length ? secao({
    id: 's-voce', titulo: 'Compatíveis com seu perfil', nomeIcone: 'perfil', mais: { href: '#/perfil', rotulo: 'Ajustar perfil' },
    sub: 'Com base no que você informou em “Meu perfil”. Não substitui a leitura dos requisitos do edital.',
    corpo: `<div class="grade-cartoes">${paraVoce.map((r) => cartaoOportunidade(r, ctx)).join('')}</div>`,
  }) : ''}

    ${secao({
    id: 's-concursos', titulo: 'Concursos com inscrições abertas', nomeIcone: 'concurso',
    mais: { href: '#/concursos?escopo=abertas', rotulo: `Ver ${concursosAbertos.length > 6 ? 'todos' : 'lista'}` },
    corpo: concursosAbertos.length
      ? `<div class="grade-cartoes">${concursosAbertos.slice(0, 6).map((r) => cartaoOportunidade(r, ctx)).join('')}</div>`
      : `<div class="cartao">${vazio({ icone: 'concurso', titulo: 'Nenhum concurso com inscrições abertas hoje', texto: 'Veja os concursos autorizados e previstos, que podem publicar edital em breve.', acao: '<a class="botao" href="#/previstos">Ver previstos e autorizados</a>' })}</div>`,
  })}

    ${encerrando.length ? secao({
    id: 's-encerrando', titulo: 'Encerrando em breve', nomeIcone: 'relogio', mais: { href: '#/buscar?escopo=encerrando&ord=prazo', rotulo: 'Ver todos' },
    sub: `Inscrições que terminam nos próximos ${JANELA_ENCERRANDO} dias.`,
    corpo: `<div class="cartao cartao--sem-padding"><div class="linhas">${encerrando.map((r) => {
      const d = diasParaEncerrar(r, hoje);
      return linhaData(r, ctx, r.inscricoes.fim, 'Fim das inscrições', d <= 3 ? 'critico' : 'alerta');
    }).join('')}</div></div>`,
  }) : ''}

    ${secao({
    id: 's-seletivos', titulo: 'Processos seletivos com inscrições abertas', nomeIcone: 'seletivo',
    mais: { href: '#/processos-seletivos?escopo=abertas', rotulo: 'Ver todos' },
    sub: 'Seleções simplificadas para contratação temporária ou designação, separadas dos concursos.',
    corpo: seletivosAbertos.length
      ? `<div class="grade-cartoes">${seletivosAbertos.slice(0, 6).map((r) => cartaoOportunidade(r, ctx)).join('')}</div>`
      : `<div class="cartao">${vazio({ icone: 'seletivo', titulo: 'Nenhum processo seletivo aberto hoje' })}</div>`,
  })}

    <div class="grade-2">
      ${secao({
    id: 's-novidades', titulo: 'Novidades', nomeIcone: 'novidade', mais: { href: '#/novidades', rotulo: 'Ver todas' },
    corpo: novidades.length
      ? `<div class="cartao cartao--sem-padding"><div class="linhas">${novidades.slice(0, 6).map((r) => linhaData(r, ctx, dataNovidade(r), r.publicacao ? 'Edital publicado' : 'Entrou no painel')).join('')}</div></div>`
      : `<div class="cartao">${vazio({ icone: 'novidade', titulo: 'Nenhum edital nos últimos 30 dias' })}</div>`,
  })}
      ${secao({
    id: 's-provas', titulo: 'Próximas provas', nomeIcone: 'prova', mais: { href: '#/calendario?vista=lista', rotulo: 'Calendário' },
    corpo: provas.length
      ? `<div class="cartao cartao--sem-padding"><div class="linhas">${provas.slice(0, 6).map((r) => {
        const ev = (r.eventos || []).find((e) => e.tipo === 'prova');
        return linhaData(r, ctx, r.prova.objetiva, ev && !ev.confirmada ? 'Prova (data não confirmada)' : 'Prova objetiva');
      }).join('')}</div></div>`
      : `<div class="cartao">${vazio({ icone: 'prova', titulo: 'Nenhuma prova com data divulgada' })}</div>`,
  })}
    </div>

    ${secao({
    id: 's-previstos', titulo: 'Concursos previstos e autorizados', nomeIcone: 'previsto', mais: { href: '#/previstos', rotulo: 'Ver todos' },
    sub: '<b>Autorizado</b>: o órgão já tem autorização formal e o edital ainda não saiu. <b>Previsto</b>: anunciado ou em estudo, sem autorização publicada.',
    corpo: previstos.length
      ? `<div class="grade-cartoes">${previstos.slice(0, 6).map((r) => cartaoOportunidade(r, ctx)).join('')}</div>`
      : `<div class="cartao">${vazio({ icone: 'previsto', titulo: 'Nenhum concurso previsto registrado' })}</div>`,
  })}

    ${secao({
    id: 's-alteracoes', titulo: 'Últimas atualizações', nomeIcone: 'atualizado', mais: { href: '#/alteracoes', rotulo: 'Ver histórico' },
    sub: 'Mudanças de prazo, situação, vagas e remuneração registradas no repositório.',
    corpo: '<div class="cartao" id="ultimas-alteracoes"><div class="esqueleto" style="height:120px"></div></div>',
  })}

    <div class="mt-g">${aviso('neutro', `<p>Este painel reúne informações de fontes públicas e é atualizado automaticamente todos os dias. <strong>Confirme sempre no edital e nos canais oficiais</strong> antes de se inscrever. Dados gerados em ${escapar(dataHoraBR(a.gerado_em))}.</p>`, 'info')}</div>
  `;

  carregarExtra('alteracoes.json').then((alt) => {
    const el = alvo.querySelector('#ultimas-alteracoes');
    if (!el) return;
    const itens = alt.itens.filter((i) => i.tipo === 'alteracao').slice(0, 8);
    el.innerHTML = itens.length
      ? `<ul class="fontes">${itens.map((i) => itemAlteracao(i, ctx)).join('')}</ul>`
      : vazio({ icone: 'atualizado', titulo: 'Nenhuma alteração registrada recentemente' });
  }).catch(() => {
    const el = alvo.querySelector('#ultimas-alteracoes');
    if (el) el.innerHTML = aviso('atencao', '<p>Não foi possível carregar o histórico de alterações agora.</p>');
  });

  return { titulo: 'Painel' };
}
