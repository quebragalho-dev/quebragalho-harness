# Usar a Web UI

Este guia começa com o servidor rodando pelo [README da raiz](../../../README.md#instalar); o comando imprime o endereço. O espaço de trabalho padrão é a sua pasta de usuário: nada é criado, escrito ou apagado nela, só o registro fica guardado na pasta do QG Code (`~/.qg-code`).

## Entrar com a conta do Quebra-Galho

Abra **Configurações → Conta QG** e escolha entrar. O app mostra um código: confirme no site do Quebra-Galho e a chave fica guardada no cofre do sistema (Keychain no macOS, Gerenciador de Credenciais no Windows, Secret Service no Linux). O cliente nunca recebe a chave em texto.

## Escolher o espaço de trabalho

O app começa na sua pasta de usuário. Para trabalhar num projeto, clique em **Escolher espaço de trabalho** e selecione a pasta do projeto.

Se nenhuma pasta estiver selecionada, o compositor de sessão fica indisponível até você escolher uma.

## Rodar uma tarefa

Inicie uma sessão e envie:

> Resuma este repositório e identifique seus principais pacotes.

O agente pode ler e editar arquivos do espaço, rodar comandos, delegar trabalho e manter um plano. A Web UI pede confirmação antes das operações que exigem aprovação pela política de permissão ativa.

## Continuar

- [Configurar modelos](./providers.md)
- [Criar um plugin](../develop/basic/index.md)
- [Usar outros modos de CLI](../../../apps/cli/README.md)
