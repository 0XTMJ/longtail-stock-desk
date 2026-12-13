#!/usr/bin/env bash
# Deploy this repo's stack to a server over SSH (no GitHub access needed on the server).
#   scripts/deploy.sh init-env        create the server .env once (random POSTGRES_PASSWORD, never printed)
#   scripts/deploy.sh set-env KEY     set KEY in the server .env from a hidden local prompt
#   scripts/deploy.sh [deploy]        rsync the working tree and (re)build + start the stack
#   scripts/deploy.sh status|logs     docker compose ps / recent collector logs
#   scripts/deploy.sh psql            interactive psql on the server
# SERVER=user@host goes in a git-ignored .deploy.env next to this repo's root.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .deploy.env ] && . ./.deploy.env
: "${SERVER:?set SERVER=user@host in .deploy.env}"
APP="longtail-stock-desk"
APP_DIR="/opt/$APP"
DC="sudo -n docker compose -p $APP"
# Fail instead of hanging when the connection drops (no reply for 2 min).
SSH_OPTS="-o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=30 -o ServerAliveCountMax=4"
run() { ssh $SSH_OPTS "$SERVER" "$@"; }
case "${1:-deploy}" in
  init-env)
    run "sudo -n mkdir -p $APP_DIR/src && sudo -n chown -R \$(id -u):\$(id -g) $APP_DIR && cd $APP_DIR/src && \
         if [ -f .env ]; then echo '.env already exists'; else umask 077; \
         printf 'POSTGRES_PASSWORD=%s\n' \$(openssl rand -hex 24) > .env && echo 'created .env'; fi"
    ;;
  set-env)
    key="${2:?usage: set-env KEY}"; read -rsp "$key: " val; echo
    printf '%s' "$val" | run "cd $APP_DIR/src && umask 077 && touch .env && v=\$(cat) && { grep -v '^$key=' .env || true; } > .env.tmp && printf '%s=%s\n' '$key' \"\$v\" >> .env.tmp && mv .env.tmp .env && echo 'set $key'"
    ;;
  deploy)
    run "sudo -n mkdir -p $APP_DIR/src && sudo -n chown -R \$(id -u):\$(id -g) $APP_DIR"
    rsync -az -e "ssh $SSH_OPTS" --delete --exclude .env --exclude '.env*.local' --exclude .env.tmp --exclude .deploy.env --exclude docker-compose.override.yml --exclude .venv --exclude .git \
          --exclude __pycache__ --exclude node_modules --exclude .next ./ "$SERVER:$APP_DIR/src/"
    run "cd $APP_DIR/src && test -f .env || { echo 'missing server .env: run scripts/deploy.sh init-env'; exit 1; }; \
         $DC up -d --build --remove-orphans && $DC ps"
    ;;
  status) run "cd $APP_DIR/src && $DC ps" ;;
  logs)   run "cd $APP_DIR/src && $DC logs --tail=${2:-100} collector" ;;
  psql)   ssh -t "$SERVER" "cd $APP_DIR/src && $DC exec postgres psql -U desk desk" ;;
  *) echo "unknown command $1"; exit 2 ;;
esac
