# Configurar modelos

Este guia parte do servidor rodando pelo [README da raiz](../../../README.md#instalar). Mudanças de modelo valem na próxima requisição, sem reiniciar o servidor.

## Usar o provedor Quebra-Galho

O provedor `Quebra-Galho` vem instalado e aponta para `https://api.quebragalho.dev`, com protocolo `openai-completions`. Ele autentica com a chave criada no login pela conta QG; não há campo de chave para digitar.

Abra **Configurações → Conta QG** para entrar, ver saldo (disponível, pago e bônus), uso (janela de até 31 dias, por chave ou por usuário), dados da chave e sair da conta. Sair bloqueia o uso da conta e apaga a chave do cofre do sistema. Se a remoção falhar, o uso continua bloqueado até a saída concluir; uma chave removida do aparelho mas ainda válida no site precisa ser apagada no site.

## Adicionar um provedor de terceiros

Escolha **Adicionar provedor**. O cartão abre em **Provedor de terceiros**: escolha o provedor (a lista mostra ids como `anthropic`, `openai` ou `moonshotai`), informe a chave e salve. O catálogo instalado fornece endpoint, protocolo e lista de modelos.

Sem chave, o provedor tenta a variável de ambiente indicada; uma dica na tela diz qual variável foi detectada. Uma chave salva aparece só como prévia mascarada e nunca pode ser revelada nem copiada: para trocar, use **Substituir chave**; para voltar ao ambiente, use **Limpar chave** e aplique.

## Adicionar uma API de modelo própria

Troque o cartão para **API de modelo própria** para um gateway da empresa, um servidor próprio ou qualquer provedor fora do catálogo. Informe um id de provedor em minúsculas, URL base, protocolo da API (o que o seu gateway fala: OpenAI Chat Completions, OpenAI Responses, Anthropic Messages ou Gemini), credencial e ao menos um modelo.

O id do provedor é permanente: requisições, sessões salvas e referências de credencial usam ele. Para renomear, crie um provedor novo e apague o antigo. Nome de exibição, URL, protocolo, credencial e modelos continuam editáveis.

Em **Modelos**, use **Buscar modelos disponíveis** para perguntar ao endpoint quais modelos ele serve e marcar os que entram na lista. Nem todo endpoint responde nesse formato; quando falhar, adicione os ids à mão que funciona igual.

## Escolher um modelo

Os provedores configurados aparecem no seletor de modelo. Escolher um modelo também define o padrão das próximas sessões. Uma sessão que já enviou uma requisição mantém o modelo registrado no próprio histórico.

Se o padrão salvo nomear um provedor que foi apagado, o compositor mostra **Selecionar modelo** e bloqueia o envio até outro modelo ser escolhido.

## Solução de problemas

- **`MISSING_CREDENTIAL`** — Salve a chave do provedor ou configure a variável de ambiente correspondente.
- **`UNKNOWN_MODEL`** — Selecione um modelo configurado ou adicione o modelo ao provedor próprio.
- **Buscar modelos retorna 401** — Confira a chave. A busca usa o endpoint OpenAI-compatível `GET /models`; para endpoints sem ele, cadastre os modelos à mão.
- **O gateway recusa tudo com chave e URL certos** — O formato da requisição difere do OpenAI. Comece com `compat.supportsDeveloperRole: false` e `compat.maxTokensField: max_tokens` na rota em `$DSH_HOME/profiles/<profile>/cordis.patch.yml` (`~/.qg-code` quando em casa).
- **Só modelos com raciocínio falham** — O prompt do sistema vai como papel `developer`, que o gateway rejeita. Defina `compat.supportsDeveloperRole: false`.
