# Homologação privada v0.14

Ambiente separado de produção, em /opt/ramuvi-preview, projeto Compose ramuvi-preview, imagens exclusivas por SHA, rede e volumes próprios, portas 3101 (frontend) e 8181 (backend/WebSocket) apenas loopback. Não contém dados ou integrações da produção.

## Implantação

1. Fixar commit da aplicação e construir as duas imagens com Dockerfiles originais, rotuladas com RAMUVI_BUILD_SHA e tags ramuvi-preview-backend/ frontend:<SHA curto>. Transferir por SSH autenticado e verificar revision e usuário não privilegiado.
2. Obter a configuração por git archive do commit de infraestrutura; transferir apenas deploy/preview. Não transferir .env nem credenciais ao Git. Preservar .env existente com modo 600; definir PREVIEW_IMAGE_TAG, APP_FRONTEND_URL e APP_ALLOWED_ORIGIN_PATTERNS para a origem HTTPS exata. PostgreSQL e senhas exclusivos.
3. Validar docker compose config --quiet. Aplicar compose com docker compose up -d --wait. Não usar --remove-orphans ou down -v. Confirmar health e SHA.
4. Instalar nginx-http.conf como vhost exclusivo, validar nginx -t e reload. Emitir certificado com certbot certonly --webroot -w /var/www/letsencrypt -d ramuvi.verit.com.br. Gerar htpasswd exclusivo de homologação (root:www-data, 640), guardar senha fora do Git. Ativar nginx-https.conf somente após certificado, autenticação e cookies seguros. Verificar resposta 401 sem credenciais, HTTPS, login e produção preservada.
5. Registrar SHAs e evidências. Reversão: restaurar apenas arquivos da prévia e imagem anterior; nunca alterar a stack ramuvi nem seus volumes.

Esta publicação é experimental; não equivale a release estável. OIDC, integrações externas e dados reais permanecem desativados. CI integral e homologação visual continuam gates para produção. O acesso requer Basic Auth e conta de professor da prévia.


## H01: transporte anônimo com Basic Auth
O build de frontend **somente da homologação** usa o argumento `--build-arg NEXT_PUBLIC_PREVIEW_BASIC_AUTH=true`. A origem configurada deve ser a mesma da página. Requisições logicamente anônimas a /api/join/, /api/learn/ e /api/projector/ usam /api/preview-anonymous/ com credencial HTTP de mesma origem. O vhost mantém Basic Auth e remove Cookie e Authorization antes do backend, suprime Set-Cookie na resposta, preserva cabeçalhos de tokens explícitos, método, corpo e query. Outros endpoints não têm rota alternativa. O backend continua autoridade de autorização. Não habilitar a flag em produção; não alterar o vhost produtivo. Instalar e validar o novo vhost antes de ativar a flag no build, reverter ambos juntos. Validar em navegador novo com e sem Basic Auth; 404 para código inexistente autenticado, 401 sem Basic Auth, fluxo de sessão com token real de fixture e ausência de cookies na rota anônima. Sem implantação nesta etapa.
