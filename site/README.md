# Código do portal web

Site estático, sem etapa de build e sem dependências: HTML, um CSS e módulos
JavaScript nativos (ES modules). O GitHub Pages serve o resultado de
`ferramentas/gerar_site.py`, que copia esta pasta para `_site/` e grava ao lado os
dados derivados em `_site/dados/`.

Este arquivo, `testes/` e `package.json` (se houver) **não** são publicados.

## Rodar localmente

```bash
python3 ferramentas/gerar_site.py          # monta _site/
python3 -m http.server -d _site 8000       # abre em http://localhost:8000/
```

Abrir `index.html` direto pelo sistema de arquivos não funciona: o navegador
bloqueia `fetch` e módulos fora de um servidor.

## Por que sem framework

O portal é uma lista grande com busca e filtros, tudo no navegador. Com ~100
oportunidades e ~600 cargos, JavaScript puro faz isso em poucos milissegundos, e
evitar um framework mantém o site leve no celular, sem `npm install` no workflow
e sem dependência que envelheça. Nenhuma biblioteca externa é carregada e o site
não chama API de terceiros.

## Organização

```text
site/
├── index.html              # casca: cabeçalho, navegação, busca global, CSP
├── sw.js                   # cache para abrir sem rede (rede primeiro)
├── manifest.webmanifest    # instalar como app no celular
├── assets/
│   ├── css/app.css         # identidade visual, temas claro/escuro, responsivo
│   ├── icone.svg
│   └── js/
│       ├── app.js          # rotas (#/...), navegação, ações globais
│       ├── dados.js        # carrega _site/dados/*.json (caminhos relativos)
│       ├── modelo.js       # busca, filtros, ordenação, prazos, indicadores
│       ├── perfil.js       # compatibilidade com "Meu perfil"
│       ├── store.js        # área pessoal no localStorage (exporta/importa)
│       ├── ics.js          # exportação de calendário .ics
│       ├── lembretes.js    # lembretes locais do navegador
│       ├── ui.js, util.js, icones.js, sessao.js
│       └── telas/          # uma tela por arquivo; cada uma exporta renderizar()
└── testes/                 # node --test "site/testes/*.test.mjs"
```

## Regras que os testes travam

- **Caminhos relativos** (`./`), nunca absolutos: o site vive em
  `/<repositório>/` no Pages.
- **Nada de dados no código.** Indicadores, contagens e situações são calculados
  a partir dos JSON. `modelo.indicadores()` e o `resumo.json` do gerador usam a
  mesma regra, e um teste compara os dois.
- **Nunca inventar.** Campo ausente aparece como "Não informado"; link só quando
  existe na fonte; achado da coleta sem conferência aparece separado e rotulado.
- **CSP restrita.** Sem scripts inline além dos dois do `index.html` (o gerador
  calcula os hashes) e sem `onclick=` no HTML gerado.
- O `index.html` recebe na montagem a versão (`?v=` em CSS e módulos) para o
  navegador não usar arquivo velho depois de uma publicação.

## Testes

```bash
node --test "site/testes/*.test.mjs"   # busca, filtros, ordenação, prazos, perfil, .ics, área pessoal
python3 ferramentas/testes_site.py     # gerador, integridade dos JSON e site montado
python3 ferramentas/testes.py          # suíte completa do repositório (inclui a anterior)
```
