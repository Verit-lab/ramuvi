# Homologação privada v0.14

Ambiente separado de produção, em /opt/ramuvi-preview, projeto Compose ramuvi-preview, imagens exclusivas por SHA, rede e volumes próprios, portas 3101 (frontend) e 8181 (backend/WebSocket) apenas loopback. Não contém dados ou integrações da produção.

## Implantação

1. Fixar commit da aplicação e construir as duas imagens com Dockerfiles originais, rotuladas com RAMUVI_BUILD_SHA e tags ramuvi-preview-backend/ frontend:<SHA curto>. Transferir por SSH autenticado e verificar revision e usuário não privilegiado.
2. Obter a configuração por git archive do commit de infraestrutura; transferir apenas deploy/preview. Não transferir .env nem credenciais ao Git. Preservar .env existente com modo 600; definir PREVIEW_IMAGE_TAG, APP_FRONTEND_URL e APP_ALLOWED_ORIGIN_PATTERNS para a origem HTTPS exata. PostgreSQL e senhas exclusivos.
3. Validar docker compose config --quiet. Aplicar compose com docker compose up -d --wait. Não usar --remove-orphans ou down -v. Confirmar health e SHA.
4. Instalar nginx-http.conf como vhost exclusivo, validar nginx -t e reload. Emitir certificado com certbot certonly --webroot -w /var/www/letsencrypt -d ramuvi.verit.com.br. Gerar htpasswd exclusivo de homologação (root:www-data, 640), guardar senha fora do Git. Ativar nginx-https.conf somente após certificado, autenticação e cookies seguros. Verificar resposta 401 sem credenciais, HTTPS, login e produção preservada.
5. Registrar SHAs e evidências. Reversão: restaurar apenas arquivos da prévia e imagem anterior; nunca alterar a stack ramuvi nem seus volumes.

Esta publicação é experimental; não equivale a release estável. OIDC, integrações externas e dados reais permanecem desativados. CI integral e homologação visual continuam gates para produção. O acesso requer Basic Auth e conta de professor da prévia.
