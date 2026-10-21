# Preservação da personalização nos patches — 1.2.4

## Resultado

Foi identificado um risco no patch 1.2.3: a regra `public\*` do instalador usava `ignoreversion`, permitindo substituir imagens já existentes nessa pasta. O JSON da personalização e os uploads eram preservados, mas um caminho de logo ou fundo poderia continuar igual enquanto o conteúdo da imagem mudava.

O patch **1.2.4** corrige essa regra. Imagens e fontes existentes na instalação não são substituídas. Recursos desses tipos somente são adicionados quando ausentes. O atualizador interno `.phypatch` recebeu a mesma proteção e informa corretamente quantos arquivos foram atualizados ou preservados.

O congelamento da configuração efetiva anterior continua preservando nome, slogan, segmento, rodapé dos comprovantes, logo, fundo, todas as cores, paleta e opções adicionais/legadas. Nenhum nome fornecido pelo usuário foi inserido no código.

## Aplicação em instalação isolada

Foi compilada uma variante de verificação do instalador com **o mesmo payload, regras de arquivos e função `PrepareToInstall`** do patch entregue. Somente os metadados de instalação foram isolados: nome/ID de teste, pasta temporária, execução sem elevação e desinstalador/registro de desinstalação desativados. Isso permite executar o instalador sem registrar uma instalação de teste como se fosse a loja real.

O runtime Electron foi copiado para a instalação isolada. A interface foi executada antes e depois de cada atualização, usando a configuração e os arquivos dessa instalação. Para reproduzir versões antigas, o tema anterior usava valores fictícios distintos dos novos padrões e um getter que ainda não materializava esses padrões no banco.

| Cenário | Configuração e interface | Arquivos de imagem |
| --- | --- | --- |
| Tema completo com imagens existentes em `public` | Idênticos antes/depois, incluindo opções adicionais | SHA-256 idêntico nos quatro arquivos verificados |
| Tema com imagens em `uploads` e slogan vazio | Idênticos antes/depois; slogan continua vazio | SHA-256 idêntico nos quatro arquivos verificados |
| Instalação antiga sem tema salvo | Padrões efetivos antigos preservados depois da atualização | SHA-256 idêntico nos quatro arquivos verificados |
| Configuração salva corrompida | Instalação cancelada | Código anterior mantido, sem iniciar substituição |

As comparações incluíram todo o objeto de configuração, todas as chaves de cores, opções desconhecidas/legadas, título da janela, nome/slogan/segmento exibidos, caminho da logo, carregamento da logo, fundo e variáveis CSS aplicadas. Cada cenário verificou duas imagens em `public` e duas em `uploads`.

Também foi aplicado um pacote `.phypatch` contendo imagens e fonte conflitantes e uma migração que tentava redefinir a configuração. O tema completo e os cinco arquivos existentes permaneceram iguais; o JavaScript foi atualizado e um recurso ausente foi adicionado.

## Validação e entrega

- **108 testes aprovados** na suíte completa.
- **3 cenários completos de atualização executável** comparados antes/depois e um cenário de cancelamento por configuração inválida.
- `dist/Patch_Dani_Cristina_PDV_v1.2.4.exe` compilado com sucesso.
- Evidências: `audit_tmp/patch-personalizacao-evidencias.json`, `audit_tmp/patch-personalizacao-executavel.log`, logs `audit_tmp/patch-personalizacao-installer-*.log` e `audit_tmp/patch-1.2.4-suite-completa.log`.

Use o patch 1.2.4 em lugar do 1.2.3 para incluir esta proteção de arquivos. A instalação real da loja não foi modificada. A correção preserva o estado existente ao atualizar; não recria automaticamente imagens ou configurações já substituídas por atualizações anteriores.
