// Pagina individual de uma oportunidade.

import {
  icone, escapar, seloSituacao, seloUrgencia, seloTipo, aviso, valorOuNao, botaoFavorito, botaoComparar, toast,
  baixarArquivo, linkExterno, vazio, textoPrazo,
} from '../ui.js';
import {
  situacao, estaAberto, diasParaEncerrar, ROTULOS_STATUS, ROTULOS_ESFERA, ROTULOS_REGIME, ROTULOS_FONTE,
  ROTULOS_NIVEL, tituloCargos, classificarLink, urgencia, realcar, radical,
} from '../modelo.js';
import { compatibilidade, fraseCompatibilidade, perfilPreenchido } from '../perfil.js';
import { gerarICS } from '../ics.js';
import { store } from '../sessao.js';
import { carregarExtra, urlBaseSite } from '../dados.js';
import {
  ausente, dataBR, dataExtensa, faixa, diasEntre, dataValida, plural, urlSegura, dominio, normalizar, relativo, NAO_INFORMADO,
} from '../util.js';
import { textoMudanca } from './mudancas.js';

const PRIMARIAS = new Set(['oficial', 'diario_oficial', 'banca']);

function numero(rotulo, nomeIcone, conteudo, sub = '') {
  return `<div class="numero"><dt>${icone(nomeIcone)}${escapar(rotulo)}</dt><dd>${conteudo}${sub ? `<small>${sub}</small>` : ''}</dd></div>`;
}

function linhaTabela(rotulo, valorHtml) {
  return `<tr><th scope="row">${escapar(rotulo)}</th><td>${valorHtml}</td></tr>`;
}

function textoOuLink(v) {
  if (ausente(v)) return `<span class="nao-informado">${NAO_INFORMADO}</span>`;
  const u = urlSegura(v);
  if (u && /^https?:\/\//i.test(String(v).trim())) return linkExterno(u, `${escapar(dominio(u))} ${icone('externo', 'ic--p')}`);
  return escapar(v);
}

function blocoPrazo(reg, hoje) {
  const sit = situacao(reg, hoje);
  const ini = reg.inscricoes?.inicio;
  const fim = reg.inscricoes?.fim;
  if (sit === 'cancelado') return `<div class="prazo">${aviso('perigo', '<p><strong>Concurso cancelado.</strong> Veja a linha do tempo e as fontes.</p>')}</div>`;
  if (sit === 'previsto' || sit === 'autorizado') {
    return `<div class="prazo"><div class="etiqueta">Inscrições</div><p style="margin:6px 0 0"><strong>Sem edital publicado.</strong> ${sit === 'autorizado' ? 'O concurso está autorizado; as datas saem no edital.' : 'O concurso foi anunciado, mas ainda não há autorização formal registrada.'}</p></div>`;
  }
  if (estaAberto(reg, hoje) && dataValida(fim)) {
    const d = diasParaEncerrar(reg, hoje);
    const u = urgencia(reg, hoje);
    const comecou = !dataValida(ini) || diasEntre(ini, hoje) >= 0;
    if (!comecou) {
      const faltam = diasEntre(hoje, ini);
      return `<div class="prazo"><div class="etiqueta">Inscrições</div><div class="prazo__contagem"><b>${faltam}</b><span>${faltam === 1 ? 'dia para abrir' : 'dias para abrir'}</span></div><p class="discreto" style="margin:8px 0 0">De ${escapar(dataBR(ini))} a ${escapar(dataBR(fim))}</p></div>`;
    }
    let pct = 100;
    if (dataValida(ini)) {
      const total = Math.max(1, diasEntre(ini, fim) + 1);
      pct = Math.min(100, Math.max(4, Math.round(((diasEntre(ini, hoje) + 1) / total) * 100)));
    }
    return `<div class="prazo prazo--${u === 'normal' ? 'ok' : u}">
      <div class="etiqueta">Inscrições abertas</div>
      <div class="prazo__contagem"><b>${d === 0 ? 'Hoje' : d}</b><span>${d === 0 ? 'é o último dia' : d === 1 ? 'dia restante' : 'dias restantes'}</span></div>
      <div class="barra-prazo" role="img" aria-label="${pct}% do período de inscrição já passou"><i style="width:${pct}%"></i></div>
      <p class="discreto" style="margin:8px 0 0">${dataValida(ini) ? `De ${escapar(dataBR(ini))} a ` : 'Até '}${escapar(dataExtensa(fim))}</p>
    </div>`;
  }
  if (estaAberto(reg, hoje)) {
    return `<div class="prazo prazo--ok"><div class="etiqueta">Inscrições abertas</div><p style="margin:6px 0 0">Data de encerramento <strong>não informada</strong>. Confira no edital.</p></div>`;
  }
  return `<div class="prazo"><div class="etiqueta">${escapar(ROTULOS_STATUS[sit] || sit)}</div><p style="margin:6px 0 0">${dataValida(fim) ? `Inscrições encerradas em ${escapar(dataBR(fim))}.` : 'Período de inscrição não informado.'}</p></div>`;
}

function botaoLink(url, titulo, sub, primario, nomeIcone = 'externo') {
  const u = urlSegura(url);
  if (!u) return '';
  return `<a class="botao ${primario ? 'botao--oficial' : ''}" href="${escapar(u)}" target="_blank" rel="noopener noreferrer">
    ${icone(nomeIcone)}<span>${escapar(titulo)}<small>${escapar(sub)}</small></span>${icone('externo', 'ic--p')}</a>`;
}

function blocoLinks(reg) {
  const l = reg.links || {};
  const partes = [];
  const tipoEdital = classificarLink(reg, l.edital);
  const editalPrimario = tipoEdital ? PRIMARIAS.has(tipoEdital) : false;
  if (!ausente(l.edital)) {
    partes.push(botaoLink(l.edital, 'Edital', `${dominio(l.edital)}${tipoEdital ? ` · ${ROTULOS_FONTE[tipoEdital].toLowerCase()}` : ''}`, editalPrimario, 'edital'));
  }
  if (!ausente(l.pagina_oficial)) partes.push(botaoLink(l.pagina_oficial, 'Página do órgão', dominio(l.pagina_oficial), !partes.length, 'orgao'));
  if (!ausente(l.banca)) partes.push(botaoLink(l.banca, 'Página da banca', dominio(l.banca), false, 'orgao'));
  const local = reg.inscricoes?.local;
  if (!ausente(local) && urlSegura(local) && /^https?:\/\//i.test(local.trim()) && local !== l.banca && local !== l.edital) {
    partes.push(botaoLink(local, 'Inscrição', dominio(local), false, 'notas'));
  }
  const lista = partes.filter(Boolean);
  let nota = '';
  if (!ausente(l.edital) && tipoEdital && !editalPrimario) {
    nota = aviso('atencao', '<p>O link do edital vem de um portal ou da imprensa, não da fonte oficial. Prefira o documento publicado pelo órgão, diário oficial ou banca.</p>');
  } else if (ausente(l.edital)) {
    nota = `<p class="discreto" style="margin:0">Link do edital ${reg.status === 'previsto' || reg.status === 'autorizado' ? 'ainda não publicado' : 'não informado'}.</p>`;
  }
  return `<div class="cartao"><div class="cartao__titulo"><h2>Links oficiais</h2></div>
    <div class="links-oficiais">${lista.join('') || '<p class="discreto" style="margin:0">Nenhum link confirmado registrado.</p>'}</div>
    ${nota ? `<div class="mt">${nota}</div>` : ''}
    <p class="discreto" style="margin:12px 0 0">Só aparecem links registrados a partir das fontes. Confira o endereço antes de pagar taxas ou informar dados.</p>
  </div>`;
}

function blocoCargos(reg, destaque) {
  const cargos = reg.cargos || [];
  if (!cargos.length) return `<div class="cartao"><div class="cartao__titulo"><h2>Cargos</h2></div><p class="discreto">Cargos não informados.</p></div>`;
  const item = (c, i, aberto) => `<details class="cargo" data-cargo="${i}" ${aberto ? 'open' : ''}>
    <summary>
      <span class="cargo__nome">${realcar(c.nome, destaque, escapar)}</span>
      <span class="cargo__meta">${escapar([c.area_grupo || (!ausente(c.area) ? c.area : null), (c.niveis || []).map((n) => ROTULOS_NIVEL[n]).join(', ') || null].filter(Boolean).join(' · ') || 'Área e escolaridade não informadas')}</span>
      <span class="cargo__lado">${c.vagas_imediatas === null || c.vagas_imediatas === undefined ? '—' : c.vagas_imediatas === 0 ? 'CR' : plural(c.vagas_imediatas, 'vaga')}</span>
    </summary>
    <div class="cargo__corpo"><table class="tabela-dados"><tbody>
      ${linhaTabela('Vagas imediatas', c.vagas_imediatas === null || c.vagas_imediatas === undefined ? `<span class="nao-informado">${NAO_INFORMADO}</span>` : c.vagas_imediatas === 0 ? '0 (somente cadastro de reserva)' : String(c.vagas_imediatas))}
      ${linhaTabela('Cadastro de reserva', c.cadastro_reserva === true ? 'Sim' : c.cadastro_reserva === false ? 'Não' : `<span class="nao-informado">${NAO_INFORMADO}</span>`)}
      ${linhaTabela('Remuneração', valorOuNao(c.remuneracao))}
      ${linhaTabela('Escolaridade', valorOuNao(c.escolaridade))}
      ${linhaTabela('Requisitos', valorOuNao(c.requisitos))}
      ${linhaTabela('Jornada', valorOuNao(c.jornada))}
      ${linhaTabela('Área', valorOuNao(c.area))}
    </tbody></table></div>
  </details>`;
  return `<div class="cartao" id="cargos"><div class="cartao__titulo"><h2>Cargos <span class="discreto">(${cargos.length})</span></h2>
      ${cargos.length > 1 ? '<button type="button" class="botao botao--fantasma botao--p" data-expandir-cargos>Expandir todos</button>' : ''}</div>
    ${cargos.length > 6 ? `<input type="search" class="entrada cargos-busca" placeholder="Filtrar ${cargos.length} cargos" aria-label="Filtrar cargos" data-busca-cargo>` : ''}
    <div data-lista-cargos>${cargos.map((c, i) => item(c, i, cargos.length === 1)).join('')}</div>
    <p class="discreto" data-cargos-vazio hidden>Nenhum cargo corresponde ao filtro.</p>
  </div>`;
}

function blocoFontes(reg) {
  const fontes = [...(reg.fontes || [])].sort((a, b) => (a.precedencia || 9) - (b.precedencia || 9));
  return `<div class="cartao"><div class="cartao__titulo"><h2>Fontes consultadas</h2></div>
    <p class="discreto" style="margin:-6px 0 12px">Ordem de confiança: fonte oficial, diário oficial, banca, portais de concursos e imprensa. Quando divergem, vale a de maior precedência.</p>
    <ul class="fontes">${fontes.map((f) => `<li class="fonte">
      <span class="fonte__nivel fonte__nivel--${f.precedencia || 5}" title="Precedência ${f.precedencia}">${f.precedencia || '?'}</span>
      <div class="fonte__corpo">${linkExterno(f.url, escapar(ausente(f.titulo) ? dominio(f.url) : f.titulo)) || escapar(f.titulo)}
      <div class="fonte__meta">${escapar(ROTULOS_FONTE[f.tipo] || f.tipo)} · ${escapar(dominio(f.url))} · consultada em ${escapar(dataBR(f.consultado_em))}</div></div>
    </li>`).join('') || '<li class="discreto">Nenhuma fonte registrada.</li>'}</ul>
  </div>`;
}

function linhaDoTempo(reg, alteracoes) {
  const eventos = (reg.historico_status || []).map((h) => ({
    data: h.data, titulo: ROTULOS_STATUS[h.status] || h.status, texto: ausente(h.observacao) ? '' : h.observacao, origem: 'Registro', auto: /automaticamente/i.test(h.observacao || ''),
  }));
  for (const a of alteracoes) {
    if (a.tipo !== 'alteracao') continue;
    const relevantes = a.mudancas.filter((m) => m.campo !== 'status');
    if (!relevantes.length) continue;
    eventos.push({ data: a.data, titulo: 'Dados atualizados', html: relevantes.map(textoMudanca).join('<br>'), origem: 'Histórico de versões', auto: false });
  }
  eventos.sort((x, y) => (y.data || '').localeCompare(x.data || ''));
  if (!eventos.length) return '<p class="discreto">Sem eventos registrados.</p>';
  return `<ol class="linha-tempo">${eventos.map((e) => `<li>
    <span class="linha-tempo__ponto ${e.auto ? 'linha-tempo__ponto--auto' : ''}" aria-hidden="true"></span>
    <div class="linha-tempo__data">${escapar(dataBR(e.data))}</div>
    <div class="linha-tempo__titulo">${escapar(e.titulo)}</div>
    ${e.html ? `<p class="linha-tempo__texto">${e.html}</p>` : e.texto ? `<p class="linha-tempo__texto">${escapar(e.texto)}</p>` : ''}
    <div class="linha-tempo__origem">${escapar(e.origem)}${e.auto ? ' · transição automática pelo prazo' : ''}</div>
  </li>`).join('')}</ol>`;
}

function blocoPessoal(reg, hoje) {
  const fav = store.favorito(reg.id);
  return `<div class="cartao" id="pessoal"><div class="cartao__titulo"><h2>Sua anotação</h2></div>
    ${fav ? '' : '<p class="discreto" style="margin:-4px 0 10px">Marcar qualquer opção abaixo adiciona a oportunidade aos favoritos.</p>'}
    <label class="marcador"><input type="checkbox" data-marcar="inscrito" ${fav?.inscrito ? 'checked' : ''}><span>Já fiz minha inscrição</span></label>
    <label class="marcador"><input type="checkbox" data-marcar="prioridade" ${fav?.prioridade ? 'checked' : ''}><span>Prioridade</span></label>
    <label class="campo mt"><span>Notas pessoais</span><textarea class="entrada" data-marcar="notas" rows="3" placeholder="Ex.: separar diploma, pagar boleto até sexta">${escapar(fav?.notas || '')}</textarea></label>
    <p class="discreto" style="margin:8px 0 0">${icone('escudo', 'ic--p')} Fica só neste navegador. Nada é enviado a servidores.</p>
  </div>`;
  // hoje reservado para futuras regras de lembrete
}

export async function renderizar(alvo, ctx, rota) {
  const id = rota.args[0];
  const reg = ctx.porId.get(id);
  const hoje = ctx.hoje;
  if (!reg) {
    alvo.innerHTML = `<div class="cartao">${vazio({ icone: 'busca', titulo: 'Oportunidade não encontrada', texto: 'Ela pode ter sido removida ou renomeada. Use a busca para encontrar pelo órgão ou cargo.', acao: '<a class="botao botao--primario" href="#/buscar">Ir para a busca</a>' })}</div>`;
    return { titulo: 'Não encontrada' };
  }
  const sit = situacao(reg, hoje);
  const seletivo = reg.tipo !== 'concurso_publico';
  const destaque = rota.params.get('q') ? normalizar(rota.params.get('q')).split(' ').filter(Boolean).map(radical) : [];
  const repo = ctx.atualizacao.repositorio || 'https://github.com/MrMarkinBoladao/Concursos-Publicos-ES';
  const rem = reg.remuneracao || {};
  const alertaRem = (reg.alertas || []).some((a) => a.tipo === 'remuneracao_referencia');

  let compat = '';
  if (perfilPreenchido(store.estado.perfil)) {
    const c = compatibilidade(reg, store.estado.perfil);
    const tipo = c.estado === 'compativel' ? 'ok' : c.estado === 'parcial' ? 'info' : 'neutro';
    compat = aviso(tipo, `<p><strong>${escapar(fraseCompatibilidade(c))}</strong>${c.sem_dado.length && c.estado !== 'parcial' ? ` Não foi possível confirmar: ${escapar(c.sem_dado.join(', '))}.` : ''}</p><p class="discreto">Compatibilidade com o que você informou em <a href="#/perfil">Meu perfil</a>. Não é garantia de elegibilidade: leia os requisitos no edital.</p>`, c.estado === 'compativel' ? 'checkCirculo' : 'perfil');
  }

  const alertas = (reg.alertas || []).map((a) => aviso(a.tipo === 'sem_fonte_primaria' || a.tipo === 'remuneracao_referencia' ? 'atencao' : 'neutro', `<p>${escapar(a.texto)}</p>`)).join('');
  const prova = reg.prova || {};
  const eventoProva = (reg.eventos || []).find((e) => e.tipo === 'prova');
  const etapas = (prova.outras_etapas || []).filter((e) => !ausente(e));

  alvo.innerHTML = `
    <nav class="migalhas" aria-label="Você está em"><a href="#/">Painel</a>${icone('direita', 'ic--p')}<a href="#/${seletivo ? 'processos-seletivos' : 'concursos'}">${seletivo ? 'Processos seletivos' : 'Concursos'}</a>${icone('direita', 'ic--p')}<span>${escapar(reg.orgao_sigla && !ausente(reg.orgao_sigla) ? reg.orgao_sigla : reg.orgao)}</span></nav>
    <header class="detalhe-cabeca">
      <div>
        <div class="detalhe-cabeca__selos">${seloSituacao(sit)}${seloUrgencia(reg, hoje)}${seloTipo(reg)}<span class="selo selo--tipo">${escapar(ROTULOS_ESFERA[reg.esfera] || reg.esfera)}</span></div>
        <h1>${escapar(reg.orgao)}${!ausente(reg.orgao_sigla) ? ` <span class="discreto" style="font-size:.7em;font-weight:600">(${escapar(reg.orgao_sigla)})</span>` : ''}</h1>
        <p style="margin:6px 0 0;font-size:16px;color:var(--texto-2)">${escapar(tituloCargos(reg, 3))}</p>
        <div class="detalhe-cabeca__orgao">
          ${reg.municipio ? `<span>${icone('local')}${escapar(reg.municipio)}</span>` : ''}
          <span>${icone('edital')}${escapar(ausente(reg.edital_numero) ? 'Edital não informado' : reg.edital_numero)}</span>
          <span>${icone('orgao')}Banca: ${escapar(ausente(reg.banca) ? 'não informada' : reg.banca)}</span>
          <span title="Data da última consulta às fontes">${icone('checkCirculo')}Verificado em ${escapar(dataBR(reg.ultima_verificacao))}</span>
        </div>
      </div>
      <div class="detalhe-cabeca__acoes">
        ${botaoFavorito(reg.id, false)}
        ${botaoComparar(reg.id, false)}
        <button type="button" class="botao" data-ics>${icone('calendario')}<span>Agenda (.ics)</span></button>
        <button type="button" class="botao botao-icone" data-compartilhar aria-label="Compartilhar" title="Compartilhar">${icone('compartilhar')}</button>
      </div>
    </header>

    <div class="detalhe-layout">
      <div class="detalhe-corpo">
        ${compat}
        ${alertas ? `<div class="empilha">${alertas}</div>` : ''}
        <dl class="numeros">
          ${numero('Vagas imediatas', 'vagas', reg.vagas_imediatas_total === null || reg.vagas_imediatas_total === undefined ? `<span class="nao-informado">${NAO_INFORMADO}</span>` : reg.vagas_imediatas_total.toLocaleString('pt-BR'))}
          ${numero('Cadastro de reserva', 'camadas', reg.cadastro_reserva === true ? 'Sim' : reg.cadastro_reserva === false ? 'Não' : `<span class="nao-informado">${NAO_INFORMADO}</span>`)}
          ${numero('Remuneração', 'salario', escapar(alertaRem ? NAO_INFORMADO : faixa(rem.minima ?? null, rem.maxima ?? null)), alertaRem ? 'valor do edital anterior, veja abaixo' : '')}
          ${numero('Escolaridade', 'escolaridade', (reg.niveis || []).length ? escapar(reg.niveis.map((n) => ROTULOS_NIVEL[n]).join(', ')) : `<span class="nao-informado">${NAO_INFORMADO}</span>`)}
          ${numero('Jornada', 'relogio', valorOuNao(reg.jornada))}
          ${numero('Regime', 'escudo', !reg.regime || reg.regime === 'nao_informado' ? `<span class="nao-informado">${NAO_INFORMADO}</span>` : escapar(ROTULOS_REGIME[reg.regime]))}
          ${numero('Validade', 'calendario', valorOuNao(reg.validade))}
          ${numero('Taxa de inscrição', 'salario', valorOuNao(reg.inscricoes?.taxa))}
        </dl>
        ${!ausente(rem.descricao) ? `<div class="cartao"><div class="cartao__titulo"><h2>Remuneração</h2></div><p style="margin:0">${escapar(rem.descricao)}</p>${(reg.beneficios || []).length ? `<h3 class="mt">Benefícios</h3><ul class="lista-simples">${reg.beneficios.map((b) => `<li>${escapar(b)}</li>`).join('')}</ul>` : ''}</div>` : ''}

        <div class="cartao"><div class="cartao__titulo"><h2>Inscrições</h2></div>
          <table class="tabela-dados"><tbody>
            ${linhaTabela('Início', dataValida(reg.inscricoes?.inicio) ? `${escapar(dataExtensa(reg.inscricoes.inicio))} <span class="discreto">(${escapar(relativo(reg.inscricoes.inicio, hoje))})</span>` : `<span class="nao-informado">${NAO_INFORMADO}</span>`)}
            ${linhaTabela('Fim', dataValida(reg.inscricoes?.fim) ? `${escapar(dataExtensa(reg.inscricoes.fim))} <span class="discreto">(${escapar(relativo(reg.inscricoes.fim, hoje))})</span>${estaAberto(reg, hoje) ? ` · <strong>${escapar(textoPrazo(reg, hoje))}</strong>` : ''}` : `<span class="nao-informado">${NAO_INFORMADO}</span>`)}
            ${linhaTabela('Horário e observações', valorOuNao(reg.inscricoes?.observacao))}
            ${linhaTabela('Taxa', valorOuNao(reg.inscricoes?.taxa))}
            ${linhaTabela('Isenção', valorOuNao(reg.inscricoes?.isencao))}
            ${linhaTabela('Onde se inscrever', textoOuLink(reg.inscricoes?.local))}
          </tbody></table>
        </div>

        <div class="cartao"><div class="cartao__titulo"><h2>Provas e etapas</h2></div>
          <table class="tabela-dados"><tbody>
            ${linhaTabela('Prova objetiva', dataValida(prova.objetiva) ? `${escapar(dataExtensa(prova.objetiva))} <span class="discreto">(${escapar(relativo(prova.objetiva, hoje))})</span>${eventoProva && !eventoProva.confirmada ? '<br><span class="selo selo--alerta selo--sem-ponto">Data prevista ou não confirmada em fonte oficial</span>' : ''}` : `<span class="nao-informado">${NAO_INFORMADO}</span>`)}
            ${linhaTabela('Outras etapas', etapas.length ? `<ul class="lista-simples">${etapas.map((e) => `<li>${escapar(e)}</li>`).join('')}</ul>` : `<span class="nao-informado">${NAO_INFORMADO}</span>`)}
            ${linhaTabela('Observações', valorOuNao(prova.observacao))}
          </tbody></table>
        </div>

        ${blocoCargos(reg, destaque)}

        ${!ausente(reg.observacoes) ? `<div class="cartao"><div class="cartao__titulo"><h2>Observações da curadoria</h2></div><p style="margin:0">${escapar(reg.observacoes)}</p></div>` : ''}

        <div class="cartao"><div class="cartao__titulo"><h2>Linha do tempo</h2></div><div id="linha-tempo">${linhaDoTempo(reg, [])}</div></div>

        ${blocoFontes(reg)}
      </div>

      <aside class="detalhe-lado" aria-label="Resumo e links">
        ${blocoPrazo(reg, hoje)}
        ${blocoLinks(reg)}
        ${blocoPessoal(reg, hoje)}
        <div class="cartao">
          <table class="tabela-dados"><tbody>
            ${linhaTabela('Publicação do edital', escapar(dataBR(reg.publicacao)))}
            ${linhaTabela('Última verificação', escapar(dataBR(reg.ultima_verificacao)))}
            ${linhaTabela('Última alteração', escapar(dataBR(reg.ultima_atualizacao)))}
          </tbody></table>
          <p class="discreto" style="margin:10px 0 0">A data de verificação é a da última consulta às fontes deste registro, não a da atualização do site.</p>
          <p style="margin:10px 0 0"><a href="${escapar(`${repo}/blob/main/${reg.arquivo}`)}" target="_blank" rel="noopener noreferrer">${icone('github', 'ic--p')} Ver registro no GitHub</a></p>
        </div>
        ${aviso('neutro', '<p><strong>Confirme no edital.</strong> Informações reunidas de fontes públicas; datas, vagas e requisitos valem como estão no edital e nos canais oficiais.</p>', 'info')}
      </aside>
    </div>`;

  // Alteracoes do historico do git (arquivo separado, carregado depois).
  carregarExtra('alteracoes.json').then((alt) => {
    const minhas = alt.itens.filter((i) => i.id === reg.id);
    const el = alvo.querySelector('#linha-tempo');
    if (el && minhas.length) el.innerHTML = linhaDoTempo(reg, minhas);
  }).catch(() => { /* linha do tempo fica so com historico_status */ });

  // Cargos: filtro e expandir
  const busca = alvo.querySelector('[data-busca-cargo]');
  busca?.addEventListener('input', () => {
    const termo = normalizar(busca.value);
    let visiveis = 0;
    alvo.querySelectorAll('[data-lista-cargos] .cargo').forEach((el) => {
      const ok = !termo || normalizar(el.textContent).includes(termo);
      el.hidden = !ok;
      if (ok) visiveis += 1;
    });
    alvo.querySelector('[data-cargos-vazio]').hidden = visiveis > 0;
  });
  if (destaque.length) {
    alvo.querySelectorAll('[data-lista-cargos] .cargo').forEach((el) => { if (el.querySelector('mark')) { el.open = true; el.classList.add('cargo--casou'); } });
  }

  const aoClicar = async (e) => {
    const t = e.target;
    if (t.closest('[data-expandir-cargos]')) {
      const b = t.closest('[data-expandir-cargos]');
      const abrir = b.textContent.includes('Expandir');
      alvo.querySelectorAll('[data-lista-cargos] .cargo').forEach((d) => { d.open = abrir; });
      b.textContent = abrir ? 'Recolher todos' : 'Expandir todos';
    } else if (t.closest('[data-ics]')) {
      const eventos = (reg.eventos || []).map((ev) => ({ ...ev, reg }));
      if (!eventos.length) { toast('Esta oportunidade ainda não tem datas para a agenda.', { icone: 'info' }); return; }
      baixarArquivo(`${reg.id}.ics`, gerarICS(eventos, { urlBase: urlBaseSite(), nome: `${tituloCargos(reg, 1)} - ${reg.orgao}` }), 'text/calendar;charset=utf-8');
      toast(`${plural(eventos.length, 'data exportada', 'datas exportadas')} para a agenda`, { icone: 'calendario' });
    } else if (t.closest('[data-compartilhar]')) {
      const url = `${urlBaseSite()}#/oportunidade/${encodeURIComponent(reg.id)}`;
      const titulo = `${tituloCargos(reg, 1)} · ${reg.orgao}`;
      if (navigator.share) {
        try { await navigator.share({ title: titulo, url }); } catch { /* cancelado */ }
      } else {
        try { await navigator.clipboard.writeText(url); toast('Link copiado', { icone: 'link' }); } catch { toast('Não foi possível copiar o link', { icone: 'alerta' }); }
      }
    }
  };
  alvo.addEventListener('click', aoClicar);

  // Anotacoes pessoais (salvas a cada mudanca).
  const pessoal = alvo.querySelector('#pessoal');
  pessoal.addEventListener('change', (e) => {
    const campo = e.target.dataset.marcar;
    if (!campo) return;
    const era = store.ehFavorito(reg.id);
    store.marcar(reg.id, campo, campo === 'notas' ? e.target.value : e.target.checked, hoje);
    if (!era) {
      alvo.querySelectorAll(`[data-acao="favoritar"][data-id="${CSS.escape(reg.id)}"]`).forEach((b) => { b.outerHTML = botaoFavorito(reg.id, b.classList.contains('botao-icone')); });
      toast('Adicionado aos favoritos', { icone: 'estrela' });
    } else if (campo === 'notas') {
      toast('Nota salva', { icone: 'notas' });
    }
  });

  return { titulo: `${tituloCargos(reg, 1)} · ${reg.orgao_sigla && !ausente(reg.orgao_sigla) ? reg.orgao_sigla : reg.orgao}`, limpar: () => alvo.removeEventListener('click', aoClicar) };
}
