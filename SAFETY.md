# Segurança

## Estado experimental

O QG Code é um software experimental em prévia para desenvolvedores. Ele não passou por auditoria de segurança e não deve ser tratado como seguro ou pronto para produção.

O projeto executa comandos e código gerados pelo modelo, carrega plugins de terceiros e acessa rede, processos, credenciais e arquivos. Saída incorreta do modelo, defeitos, má configuração, entrada maliciosa ou plugins não confiáveis podem danificar o computador, modificar ou apagar arquivos, vazar dados ou credenciais, ou causar outros efeitos indesejados.

## Limites do isolamento

Aprovações e controles de permissão reduzem o risco, mas não garantem isolamento nem impedem danos. Nem mesmo restrições aplicadas corretamente protegem recursos que o projeto tem permissão para acessar.

Não use o QG Code como único controle de segurança para cargas de trabalho não confiáveis.

## Uso responsável

- Rode o projeto com os privilégios e o acesso mínimos necessários.
- Prefira uma máquina virtual descartável, um contêiner ou um ambiente dedicado.
- Mantenha cópias de segurança dos arquivos que o projeto pode acessar.
- Não exponha credenciais ou dados sensíveis, a menos que você aceite o risco.
- Revise plugins, configurações e comandos propostos antes de permitir a execução.

## Sem garantia

Use o QG Code por sua conta e risco. O software é fornecido sem garantia sob a licença [MIT](LICENSE). Na máxima extensão permitida pela lei aplicável, os autores e detentores dos direitos não respondem por danos ao computador, perda ou divulgação de dados, perda de arquivos, ou outros prejuízos decorrentes do uso do projeto.
