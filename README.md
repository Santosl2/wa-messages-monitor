# WA Web Message Monitor

Extensao para navegador focada em monitoramento de mensagens no WhatsApp Web, com captura de eventos no contexto da pagina, persistencia em storage local e visualizacao em painel lateral com lista paginada.

Este projeto foi baseado no repositório:
https://github.com/purpshell/wa-web-translate

## Do que se trata

O projeto injeta scripts no WhatsApp Web para observar o fluxo de mensagens e disponibiliza os dados coletados em uma interface React dentro da extensao.

Principais pontos:
- Injecao de scripts em https://web.whatsapp.com
- Persistencia local usando chrome.storage
- Painel lateral para visualizar historico
- Lista paginada, com detalhes em JSON e botoes de copiar
- Interface moderna para leitura dos dados

## Como funciona

A extensao apenas observa as mensagens recebidas: o WhatsApp sempre recebe os resultados originais, sem alteracao. O trabalho pesado fica fora do caminho da descriptografia, para não travar o navegador.

```mermaid
flowchart TD
    A["decodeDecompressedStanza<br/>guarda a stanza pelo ID"] --> B["decryptEnc<br/>copia os dados para a fila"]
    B --> C["WhatsApp segue com o resultado original"]
    B --> D["Fila pending<br/>processada com o navegador ocioso"]
    D --> E["postMessage para o storage-bridge"]
    E --> F["chrome.storage<br/>gravacao agrupada"]
    F --> G["Painel lateral"]
```

1. **Captura da stanza:** o hook em `WAWap.decodeDecompressedStanza` guarda as stanzas `message` por ID. As tags exibidas no painel vem daqui. O hook precisa ser sincrono, porque o WhatsApp usa o retorno imediatamente.
2. **Captura da mensagem:** o hook em `WAWebMsgProcessingDecryptEnc.decryptEnc` aguarda a descriptografia, coloca uma copia dos bytes e a stanza na fila `pending` e devolve o resultado original.
3. **Processamento:** a fila e esvaziada com um unico `requestIdleCallback`. Nessa etapa o protobuf e decodificado, o nome do contato e buscado e os buffers sao trocados por `"Removed Buffer"`. Se o tempo ocioso acabar, o restante fica para a proxima vez.
4. **Persistencia:** o `storage-bridge` agrupa as mensagens e faz uma gravacao por vez. Isso evita regravar o historico a cada mensagem e impede que gravacoes simultaneas percam dados.

Se a stanza de uma mensagem não for encontrada, a mensagem e registrada com `tags` vazio.

### Limites

| Constante | Arquivo | Valor | Funcao |
|---|---|---|---|
| `MAX_STANZAS` | `src/hooks/incoming-decrypt.ts` | 500 | Stanzas mantidas em memoria |
| `MAX_MESSAGES` | `src/content/storage-bridge.ts` | 500 | Mensagens mantidas no historico |
| `FLUSH_DELAY_MS` | `src/content/storage-bridge.ts` | 500 | Intervalo, em ms, para agrupar gravacoes |

Ao passar de `MAX_STANZAS` ou `MAX_MESSAGES`, os itens mais antigos sao descartados.

### Cuidados ao alterar os hooks

- Não torne `async` o hook de `decodeDecompressedStanza`.
- Não coloque esperas ou processamento pesado no hook de `decryptEnc`: isso atrasa a mensagem no WhatsApp.
- Os modulos usados sao internos do WhatsApp Web e podem mudar entre versoes.

## Tecnologias

- TypeScript
- React
- Vite
- CRXJS (Manifest V3)

## Requisitos

- Node.js 18+
- pnpm (recomendado)
- Google Chrome ou navegador compativel com extensoes Chromium

## Instalacao

1. Clone o repositorio:

   git clone https://github.com/Santosl2/wa-messages-monitor

2. Entre na pasta do projeto:

   cd wa-messages-monitor

3. Instale as dependencias:

   pnpm install

## Rodando em desenvolvimento

1. Suba o modo dev:

   pnpm dev

2. Gere o build da extensao para carregar no navegador:

   pnpm build

## Como instalar a extensao no Chrome

1. Execute o build:

   pnpm build

2. Abra o Chrome em:

   chrome://extensions/

3. Ative o Modo do desenvolvedor.

4. Clique em Carregar sem compactacao.

5. Selecione a pasta dist gerada pelo build.

6. Abra o WhatsApp Web e use o painel lateral da extensao.

## Scripts disponiveis

- pnpm dev: inicia o ambiente de desenvolvimento com Vite
- pnpm build: valida TypeScript e gera a pasta dist
- pnpm preview: faz preview local do build

## Permissoes usadas

- storage: salvar e ler mensagens coletadas
- sidePanel: exibir a interface da extensao no painel lateral
- host permission em https://web.whatsapp.com/* para executar content scripts

## Estrutura resumida

- src/hooks: hooks injetados no contexto do WhatsApp Web
- src/content: ponte entre pagina e storage da extensao
- src/sidepanel: interface React do painel lateral
- manifest.config.ts: configuracao do Manifest V3

## Observacoes

Use este projeto com responsabilidade e respeitando termos de uso da plataforma, privacidade e legislacao aplicavel na sua regiao.

## Licença
MIT License