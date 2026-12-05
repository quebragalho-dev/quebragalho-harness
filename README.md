# QG Code

O QG Code é o agente de código do Quebra-Galho: roda na sua máquina, lê e edita arquivos do seu projeto, executa comandos, delega tarefas e mantém um plano. Ele usa a sua conta do Quebra-Galho como provedor de modelo.

## Instalar

Pré-requisitos: `Node.js` (versão 24.22 ou 26.13 em diante) e `pnpm`.

### Usar direto do `npm`

```sh
npx @deepseek-ai/dsh web
```

O comando sobe a interface Web em `http://127.0.0.1:3080` e abre no navegador. Passe `--no-open` para subir o servidor sem abrir o navegador. O guia de [primeiro uso](docs/user/guide/index.md) continua daqui.

### <a id="run-from-source"></a>Rodar do código-fonte

```sh
git clone https://github.com/quebragalho-dev/quebragalho-harness.git
cd quebragalho-harness
pnpm install
pnpm run build
pnpm dsh web
```

O `build` prepara os artefatos do repositório; `pnpm dsh web` usa esses artefatos sem reconstruir.

## Primeiro uso

Abra a interface Web e entre com a sua conta do Quebra-Galho pelo login por código (o navegador mostra um código, você confirma no site e a chave fica guardada no cofre do sistema). O app começa na sua pasta de usuário; para trabalhar num projeto, troque a pasta. Depois mande a primeira tarefa. Passo a passo em [Usar a Web UI](docs/user/guide/index.md).

## Provedor QG

O provedor `Quebra-Galho` fala com `https://api.quebragalho.dev` e autentica com a chave criada no login. Em **Configurações → Conta QG** você vê saldo, uso e dados da chave, e sai da conta. Detalhes em [Configurar modelos](docs/user/guide/providers.md).

## Privacidade

O QG Code não registra telemetria nem envia seus dados a terceiros. A chave da conta fica só no cofre do sistema operacional (Keychain no macOS, Gerenciador de Credenciais no Windows, Secret Service no Linux) e o feedback que você escreve fica salvo apenas na sessão.

## Atualizações

As atualizações saem pelos GitHub Releases do repositório `quebragalho-dev/quebragalho-harness`.

## Suporte

Relate problemas e sugestões nas [discussões do GitHub](https://github.com/quebragalho-dev/quebragalho-harness/discussions).

## O que mudou em relação ao original

A lista das diferenças para o projeto de origem está em [QG-CHANGES.md](QG-CHANGES.md).

## Créditos

O QG Code é um fork do [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), licenciado sob [MIT](LICENSE). As licenças de dependências de terceiros estão em [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
