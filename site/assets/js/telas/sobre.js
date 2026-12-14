// "Sobre o monitoramento": como os dados sao coletados e conferidos, a ordem
// de confianca das fontes, privacidade e limites do painel.

import { icone, escapar, cabecalhoPagina, aviso, linkExterno } from '../ui.js';
import { dataBR, plural } from '../util.js';

function passo(n, titulo, corpo) {
  return `<li class="fonte"><span class="fonte__nivel fonte__nivel--1" aria-hidden="true">${n}</span><div class="fonte__corpo"><b>${escapar(titulo)}</b><div class="discreto" style="font-size:14px;margin-top:2px">${corpo}</div></div></li>`;
}

export async function renderizar(alvo, ctx) {
  const at = ctx.atualizacao;
  const repo = at.repositorio;
  const totalFontes = at.catalogo?.total || 0;

  alvo.innerHTML = `${cabecalhoPagina({
    titulo: 'Sobre o monitoramento',
    descricao: 'Como este painel acompanha concursos e processos seletivos do Espírito Santo, e o que ele não faz.',
  })}
  <div class="detalhe-layout">
    <div>
      <section class="secao">
        <div class="secao__topo"><h2>${icone('radar')}Como funciona</h2></div>
        <ol class="fontes">
          ${passo(1, 'Coleta automática todos os dias', `Um robô lê ${plural((at.fontes_coleta || []).length, 'fonte', 'fontes')} (portal Seleção ES, diários oficiais do Estado e dos municípios e um portal de concursos) toda manhã. O que ele encontra vira um <a href="#/descobertas">achado</a>, nunca um registro conferido.`)}
          ${passo(2, 'Conferência no edital', `Cada oportunidade do painel foi lida no edital ou na página oficial e preenchida campo a campo. O catálogo tem ${plural(totalFontes, 'fonte')} para essa conferência. O que a fonte não diz aparece como “Não informado”.`)}
          ${passo(3, 'Atualização de prazos', 'Quando uma data de inscrição passa, a situação muda sozinha (aberta, encerrada) e a mudança fica registrada no histórico, com a observação de que foi automática.')}
          ${passo(4, 'Publicação', 'Depois de cada coleta, o site é montado de novo a partir dos arquivos do repositório e publicado. Ele não lê o README nem consulta nada de fora no seu navegador.')}
        </ol>
      </section>

      <section class="secao mt-g">
        <div class="secao__topo"><h2>${icone('camadas')}Em quem confiar primeiro</h2></div>
        <p>Quando as fontes discordam, vale a primeira desta lista. Cada oportunidade mostra as fontes usadas e um aviso quando só há portal ou imprensa.</p>
        <ol class="fontes">
          <li class="fonte"><span class="fonte__nivel fonte__nivel--1">1</span><div class="fonte__corpo"><b>Página oficial do órgão</b><div class="discreto">Prefeitura, câmara, secretaria, autarquia.</div></div></li>
          <li class="fonte"><span class="fonte__nivel fonte__nivel--2">2</span><div class="fonte__corpo"><b>Diário oficial</b><div class="discreto">Do Estado (DIO-ES) ou dos municípios.</div></div></li>
          <li class="fonte"><span class="fonte__nivel fonte__nivel--3">3</span><div class="fonte__corpo"><b>Banca organizadora</b><div class="discreto">Página do certame na banca.</div></div></li>
          <li class="fonte"><span class="fonte__nivel">4</span><div class="fonte__corpo"><b>Portais de concursos</b><div class="discreto">Bons para descobrir; não substituem o edital.</div></div></li>
          <li class="fonte"><span class="fonte__nivel">5</span><div class="fonte__corpo"><b>Imprensa</b><div class="discreto">Útil para concursos previstos e autorizados.</div></div></li>
        </ol>
      </section>

      <section class="secao mt-g">
        <div class="secao__topo"><h2>${icone('info')}O que cada situação quer dizer</h2></div>
        <table class="tabela-dados">
          <tr><th>Previsto</th><td>Anunciado, em lei orçamentária ou por autoridade, sem autorização formal.</td></tr>
          <tr><th>Autorizado</th><td>Autorizado formalmente, ou com comissão formada ou banca contratada.</td></tr>
          <tr><th>Edital publicado</th><td>Edital saiu, inscrições ainda não começaram.</td></tr>
          <tr><th>Inscrições abertas</th><td>Período de inscrição em curso.</td></tr>
          <tr><th>Inscrições encerradas</th><td>Prazo terminou; o certame segue.</td></tr>
          <tr><th>Prova realizada</th><td>Prova objetiva aplicada, outras etapas pendentes.</td></tr>
          <tr><th>Homologado</th><td>Resultado final publicado.</td></tr>
          <tr><th>Cancelado</th><td>Cancelado, suspenso ou anulado.</td></tr>
        </table>
      </section>

      <section class="secao mt-g">
        <div class="secao__topo"><h2>${icone('escudo')}Privacidade</h2></div>
        <p>O painel não tem cadastro, login nem servidor próprio. Favoritos, notas, buscas salvas e o seu perfil ficam guardados <b>só neste navegador</b> e nunca são enviados a ninguém. Você pode exportar, importar ou apagar tudo em <a href="#/favoritos">Favoritos</a>.</p>
        <p>Os lembretes de prazo usam as notificações do próprio navegador e só funcionam com o painel aberto ou instalado. Para não perder um prazo, exporte o evento para a sua agenda (.ics) a partir da oportunidade ou do <a href="#/calendario">calendário</a>.</p>
      </section>

      <section class="secao mt-g">
        <div class="secao__topo"><h2>${icone('sino')}Alertas por e-mail</h2></div>
        <p>O repositório continua mandando o resumo diário por e-mail quando há novidade (oportunidade nova, mudança de prazo, vagas, banca ou situação) e abrindo uma issue quando a coleta acha algo ainda não conferido. As credenciais desse envio ficam nos segredos do GitHub, fora do site e do código.</p>
      </section>
    </div>

    <aside>
      ${aviso('atencao', '<p><b>Este painel não é oficial.</b> Ele organiza informações públicas para facilitar a busca. Antes de se inscrever, confira tudo no edital e no site do órgão ou da banca. Prazos podem ser retificados a qualquer momento.</p>')}
      <div class="cartao mt">
        <h3 style="margin-top:0">Números de hoje</h3>
        <table class="tabela-dados">
          <tr><th>Oportunidades conferidas</th><td>${ctx.registros.length}</td></tr>
          <tr><th>Última coleta</th><td>${escapar(dataBR(at.ultima_coleta))}</td></tr>
          <tr><th>Conferência mais recente</th><td>${escapar(dataBR(at.verificacao_mais_recente))}</td></tr>
          <tr><th>Municípios monitorados</th><td>${at.cobertura_municipios?.total ?? 78}</td></tr>
        </table>
        <p class="mt"><a href="#/monitoramento">${icone('radar', 'ic--p')} Ver fontes e estado da coleta</a></p>
      </div>
      <div class="cartao mt">
        <h3 style="margin-top:0">Achou um erro?</h3>
        <p>Os dados ficam em arquivos abertos no repositório. Dá para ver o registro de cada oportunidade, o histórico de mudanças e sugerir correções por lá.</p>
        <p>${linkExterno(repo, `${icone('github', 'ic--p')}Repositório no GitHub`, 'botao botao--p')}</p>
      </div>
    </aside>
  </div>`;

  return { titulo: 'Sobre o monitoramento' };
}
