# QG-CHANGES.md

Diferenças do QG Code em relação ao projeto de origem, o [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). Cada seção descreve o comportamento atual e onde ver no app.

## Identidade

O produto se chama QG Code. A casa do usuário é `~/.qg-code` (anulável por `$DSH_HOME`), o esquema de link do Desktop é `qg-code://` e o identificador do app é `dev.quebragalho.code`. Os lançadores empacotados apontam para o QG Code.

## Sem telemetria

Os perfis não montam telemetria nem inventário de pacotes: o app não registra eventos de uso, o feedback fica salvo só na sessão e não há opção de enviar o registro da sessão. Nada é enviado à DeepSeek.

## Conta e login

O login usa o device flow do Quebra-Galho: o app mostra um código, o usuário confirma no site e a chave (`qg-sk-…`) fica guardada só no processo Host, no cofre do sistema (Keychain no macOS, Gerenciador de Credenciais no Windows, Secret Service no Linux). No Linux sem Secret Service, vale o arquivo local com permissão `0600`; cofre bloqueado, negado ou sem resposta falha fechado. A migração do arquivo em claro grava no cofre, relê e só então remove. Ver em **Configurações → Conta QG**.

## Provedor QG

O provedor `Quebra-Galho` aponta para `https://api.quebragalho.dev` com protocolo `openai-completions` e autentica só com a chave do login, sem fallback para variáveis de ambiente. Em **Configurações → Conta QG** dá para ver saldo (disponível, pago, bônus), uso (janela de até 31 dias, por chave ou por usuário), dados da chave e sair da conta.

Provedor e conta vivem só no Desktop: a composição monta `llm-qg` com os providers DeepSeek desligados apenas no perfil `desktop`, e o Host da Web e da CLI não expõe `qgAccount`. CLI, Web e SDK mantêm os providers do upstream.

## Proteção de arquivos sensíveis

Ler continua livre. Gravar em caminhos sensíveis pede aprovação: arquivos de configuração do git, do shell e dos gerenciadores de pacotes, hooks, skills, extensões, `cordis.yml`, `.mcp.json` e pastas pessoais como `~/.qg-code`, `~/.ssh`, `~/.aws`, `~/.gnupg` e `~/.config` (no Windows vale pelas ferramentas de arquivo; no Linux o bwrap remonta como somente leitura os caminhos existentes que cruzam as áreas graváveis e cria um diretório vazio para os hooks padrão do Git quando necessário). Dentro de `.git` ficam protegidos só `hooks`, `config` e `config.worktree` (também em worktrees vinculados, resolvendo `gitdir` e `commondir`); `refs`, objetos, índice, logs e worktrees ficam graváveis, para o git funcionar no sandbox. Remover a raiz, a pasta pessoal ou o espaço de trabalho pede confirmação em todos os modos.

## Sessão presa à janela e listener único

O processo principal gera uma prova HMAC por janela e geração e a injeta só nas requisições da janela principal; o Host exige cookie e prova, descarta cabeçalhos forjados e compara em tempo constante. Um único listener de cabeçalhos atende app e WebSocket, porque o Electron guarda só o último por sessão.

## Prévia HTML isolada

A prévia HTML do chat é servida por Blob URL num iframe sandbox de origem opaca, com CSP própria sem rede, formulários, frames ou base, e remove metas de CSP e de refresh antes de qualquer script. A prévia interativa fica desligada no Desktop. `unsafe-eval` continua na CSP do app enquanto o loader do Cordis usa `new Function` (ver Lacunas).

## Espaço de trabalho padrão

O espaço de trabalho padrão é a pasta do usuário, sem criar pasta nova: nada é criado, escrito ou apagado nela, e o título exibido é o nome da pasta (configuração `defaultWorkspaceLocation: home`). O modo `documents` continua disponível como opção explícita e cria `Documents/default-workspace`.

## Desktop e marca QG

A busca web da DeepSeek (`web-search-deepseek` e `web-deepseek-api`) é desligada no Desktop; o modelo fica com `web_fetch` sem `web_search`. A marca QG aparece só no Desktop, via sobreposição de locale aplicada nos oito idiomas (a Web e a CLI mantêm os textos do upstream); um teste percorre as strings resolvidas do Desktop e falha se aparecer DeepSeek ou DSH fora das chaves de comando. O Sobre mostra só nome e versão, e a Ajuda ganha "QG Code no GitHub". O rodapé da barra lateral mostra a Conta QG (entrar, saldo em reais, sair), com o aviso de atualização pronta acima. A janela de boas-vindas usa fundo escuro, mascote QG e a ação principal em destaque, sem textos da DeepSeek. A janela principal e o tema visual são próprios. A entrada de gerenciar o comando de terminal sai do menu.

## Atualizações

Release builds verificam os GitHub Releases de `quebragalho-dev/quebragalho-harness` ao abrir e a cada 30 minutos (intervalo configurável por variável de ambiente, com backoff e sem identificador de aparelho). O app ignora rascunhos, versões que não são mais novas, prereleases fora do canal e releases sem artefato para o SO e a arquitetura. No Windows e no Linux, o instalador só roda com manifesto `<alvo>-signature.json` Ed25519 válido (versão, alvo, nome, tamanho e SHA-256 conferidos, inclusive do cache e depois da preparação do reinício); o alvo `linux-x64` usa o arquivo `qg-code-<versão>-linux-x86_64.AppImage`, e o macOS segue na cadeia da Apple. Baixar e reiniciar continuam como ações separadas do usuário; sair do app nunca instala atualização.

## CI e release

A CI de push e PR roda em `ubuntu-latest`, sem segredos: typecheck, lint, testes em oito shards, doc-sync e build. O `desktop-release.yml` é o único publicador de release, só manual: gera macOS arm64 assinado e notarizado, Windows x64 sem Authenticode e AppImage x64 para Linux, com manifestos Ed25519. O job macOS usa Xcode 26.6. Mac Intel fica fora da versão 0.2.3-alpha.3 porque a conversão LibreOffice do smoke excedeu o tempo nos runners Intel; o suporte será investigado para uma versão futura e o empacotamento local x64 continua disponível. Checkouts usam o commit resolvido no primeiro job, cada segredo entra só no passo que o usa, e todas as actions ficam fixadas por SHA. Seguem manuais e sem segredos os previews, o `expected-filenames` e o `docs-pages` (agora em `ubuntu-latest`). Foram removidos os workflows que dependiam de runners ou serviços do upstream: `ci-master`, `ci-windows`, `ci-python`, `e2e`, `pi-ai-provider-e2e`, `build-preview-cloudflare`, `build-exe-for-python-sdk`, `build-exe-for-ssh-helper`, `node-addon-system`, `sandbox`, `desktop-publish`, `desktop-rollout`, `release`, `release-vendor`, `release-publish`, `release-vendor-publish`, `issue-lifecycle`, `issue-policy`, `stale-pull-requests`, `pr-check-after-approve`, `pr-check-on-base-branch`, `pr-check-on-head-branch`, `weighted-approval`, `weighted-approval-machine`, `weighted-approval-review-event`, `cua-helper-package-macos` e `cua-helper-package-windows`.

## Documentação em português

README, guias de uso, avisos e este QG-CHANGES estão em PT-BR canônico, sem pares em inglês ou chinês. A documentação interna do motor segue em inglês.

## O que não mudou

`LICENSE` (MIT) e `THIRD_PARTY_NOTICES.md` continuam iguais aos do projeto de origem.

## Lacunas conhecidas

- Apagar um espaço de trabalho não apaga suas sessões: o registro mantém diretório e logs.
- Arquivar uma sessão só a tira da lista; não há exclusão permanente do registro.
- O intervalo de verificação de atualização só existe como variável de ambiente; sair do app nunca instala uma atualização baixada.
- Na v1 não há como instalar o comando de terminal pela interface.
- Imagens remotas passam só pela leitura validada via área de transferência, com limites de tamanho e prazo.
- `unsafe-eval` segue na CSP do app por causa do loader do Cordis.
- O instalador do Windows não tem assinatura Authenticode.
- O Desktop não tem busca na web (só `web_fetch`).
- Em repositórios com submódulos, `.git/modules/*/config` e `.git/modules/*/hooks` não são protegidos.
- No Linux, o bubblewrap não impede subprocessos de criar nomes protegidos ainda ausentes em áreas graváveis, exceto o diretório de hooks padrão do Git. O Host avisa quais nomes ficaram sem proteção contra criação, incluindo `config.worktree` ausente (o Git pode lê-lo se `extensions.worktreeConfig` estiver ativo). `include` e `includeIf` no config protegido não estendem a proteção a arquivos incluídos que sejam graváveis. Falta mediação pelo sistema de arquivos para recusar a criação por nome sem alterar o checkout nem bloquear outras escritas no mesmo diretório.
