# PH Motopeças — produção

- Servidor próprio da PH (Docker Compose na raiz do repositório: `docker-compose.yml`).
- Hoje o servidor ainda faz deploy automático da branch **`main`** (legado), pelo cron
  `ops/server/auto-deploy.sh`. Esta branch (`clientes/ph-motopecas`) é a sucessora: mesma marca,
  mesmo app desktop (mesmo `appId` e feed de atualização), com o núcleo novo (`develop`).

## Migrar o servidor para esta branch (quando aprovado)

Fazer fora do horário da loja (antes das 8h ou depois das 17h): a API fica fora do ar por
1–2 minutos enquanto os containers são recriados. Nada abaixo roda sozinho; cada passo é manual.

O script que roda hoje no servidor é o da `main` e não conhece `DEPLOY_BRANCH`. Por isso a
primeira troca é feita trocando o checkout uma vez; a partir daí o script novo (desta branch)
passa a seguir `DEPLOY_BRANCH`.

1. **Backup na hora** (além dos automáticos de 03h e 15h):
   `PATH=/home/nyc/.local/bin:/usr/local/bin:/usr/bin:/bin ~/backups/backup.sh` e conferir o
   arquivo novo em `~/backups/archives/`.
2. **Anotar o que está no ar**: `cat ~/.ph-ponto-deploy/deployed-commit`.
3. **Cron**: `crontab -e` e trocar a linha do deploy por
   `* * * * * DEPLOY_BRANCH=clientes/ph-motopecas /home/nyc/app/scripts/auto-deploy.sh >> /home/nyc/deploy.log 2>&1`.
   Com o script antigo isso não muda nada (a `main` não mudou, ele não faz deploy).
4. **Trocar o checkout**: `cd ~/app && git fetch origin clientes/ph-motopecas && git reset --hard origin/clientes/ph-motopecas`.
   Os arquivos não versionados `scripts/auto-deploy.sh` e `scripts/startup.sh` não são tocados.
5. **Deploy**: em até 1 minuto o cron roda o script novo, que constrói as imagens, sobe os
   containers (a API aplica a migração `20261106120000_employee_schedules` ao iniciar) e confere a
   saúde da API e o título "PH-Ponto" do painel. Acompanhar com `tail -f ~/deploy.log` até
   "Deploy concluído".
6. **Conferir**: `docker logs ph-ponto-api-1 2>&1 | grep -i migration`; abrir o painel, a tela
   Escalas e Folgas e o Painel Operacional; bater um ponto de teste num app desktop 0.1.12.

### Se algo der errado

- **O build ou a subida falhou** (o log diz "Falha"): os containers antigos continuam rodando
  até o `docker compose up` terminar. Voltar: cron com `DEPLOY_BRANCH=main`,
  `git reset --hard origin/main`, `docker compose build && docker compose up -d`.
- **A migração já foi aplicada**: ela só cria tabelas e valores novos, então o ponto da `main`
  continua funcionando com o banco migrado; voltar como acima. Se alguma escala já tiver sido
  publicada, a tela Auditoria da `main` pode falhar ao listar os registros novos de escala (o resto
  funciona). Só restaurar o backup se houver
  dano nos dados (`~/backups/restore.sh`).

O título do painel continua "PH-Ponto · PH Motopeças", então a verificação de saúde do deploy
continua válida (conferido na imagem web construída desta branch em 09/12/2026).
