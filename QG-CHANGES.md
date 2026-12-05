# QG-CHANGES.md

Diferenças do QG Code em relação ao projeto de origem, o [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). Cada seção descreve o comportamento atual e onde ver no app. O motivo do fork em PT-BR canônico (sem pares em inglês ou chinês) vale para todos os arquivos de vitrine listados no plano da Fase 5.

## Identidade

O produto se chama QG Code. A casa do usuário é `~/.qg-code` (anulável por `$DSH_HOME`), o esquema de link do Desktop é `qg-code://` e o identificador do app é `dev.quebragalho.code`.

## Sem telemetria

Os perfis não montam telemetria nem inventário de pacotes: o app não registra eventos de uso, o feedback fica salvo só na sessão e não há opção de enviar o registro da sessão. Nada é enviado à DeepSeek.

## Conta e login

O login usa o device flow do Quebra-Galho: o app mostra um código, o usuário confirma no site e a chave (`qg-sk-…`) fica guardada só no processo Host, no cofre do sistema (Keychain no macOS, Gerenciador de Credenciais no Windows, Secret Service no Linux). No Linux sem Secret Service, vale o arquivo local com permissão `0600`; cofre bloqueado, negado ou sem resposta falha fechado. A migração do arquivo em claro grava no cofre, relê e só então remove. Ver em **Configurações → Conta QG**, na janela principal do Desktop.

## Provedor QG

O provedor `Quebra-Galho` aponta para `https://api.quebragalho.dev` com protocolo `openai-completions` e autentica com a chave do login. Em **Configurações → Conta QG** dá para ver saldo (disponível, pago, bônus), uso (janela de até 31 dias, por chave ou por usuário), dados da chave e sair da conta.

## Espaço de trabalho padrão

O espaço de trabalho padrão é a pasta do usuário, sem criar pasta nova: nada é criado, escrito ou apagado nela, e o título exibido é o nome da pasta (configuração `defaultWorkspaceLocation: home`). O modo `documents` continua disponível como opção explícita e cria `Documents/default-workspace`.

## Tema visual

A interface usa o tema visual próprio do QG Code, com janela principal e ajustes próprios.

## Atualizações

As atualizações saem pelos GitHub Releases do repositório `quebragalho-dev/quebragalho-harness`, e não pelos canais do projeto de origem.

## O que não mudou

`LICENSE` (MIT) e `THIRD_PARTY_NOTICES.md` continuam iguais aos do projeto de origem. A documentação interna do motor (arquitetura, subsistemas, guias de contribuidor em `docs/`, READMEs de pacote e notas de agente) segue em inglês como está.
