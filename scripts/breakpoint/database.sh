#!/usr/bin/env bash
set -euo pipefail

mode=${1:?Usage: database.sh start|stop STATE_DIR [NETWORK_REPO]}
state_dir=${2:?Supply an audit state directory}
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
case "$mode" in
  stop)
    test -f "$state_dir/database.json"
    docker container rm -f "$(jq -r .restContainer "$state_dir/database.json")" "$(jq -r .dbContainer "$state_dir/database.json")"
    docker network rm "$(jq -r .network "$state_dir/database.json")"
    exit
    ;;
  start) ;;
  *) exit 2 ;;
esac
network_repo="$(realpath "${3:?Supply the Crashout Netwørk checkout}")"
test -d "$network_repo/supabase/migrations"
mkdir -p "$state_dir"
test ! -e "$state_dir/database.json"
umask 077
network="folded-breakpoint-$(openssl rand -hex 4)"
db="${network}-db"
rest="${network}-rest"
jwt_secret="$(openssl rand -hex 32)"
finished=false
cleanup() {
  if [[ "$finished" == false ]]; then
    docker container rm -f "$rest" "$db" >/dev/null 2>&1 || true
    docker network rm "$network" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT
docker network create --label folded.breakpoint=true "$network" >/dev/null
docker run --detach --rm --network "$network" --name "$db" --label folded.breakpoint=true \
  -e POSTGRES_HOST_AUTH_METHOD=trust postgres:15-alpine >/dev/null
for attempt in $(seq 1 60); do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  sleep 0.5
done
psql=(docker exec -i "$db" psql -Xq -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1)
{
  "${psql[@]}" < "$script_dir/local-db.sql" || exit 1
  for file in "$network_repo"/supabase/migrations/*.sql; do
    printf '%s\n' "$(basename "$file")"
    "${psql[@]}" < "$file" || exit 1
  done
} > "$state_dir/migrations.log" 2>&1 || {
  tail -35 "$state_dir/migrations.log" >&2
  exit 1
}
docker run --detach --rm --network "$network" --name "$rest" --label folded.breakpoint=true \
  --publish 127.0.0.1::3000 --env "PGRST_DB_URI=postgres://authenticator@$db/postgres" \
  --env "PGRST_JWT_SECRET=$jwt_secret" --env PGRST_DB_ANON_ROLE=anon --env PGRST_DB_POOL=32 \
  --env PGRST_LOG_LEVEL=warn public.ecr.aws/supabase/postgrest:v16.5 >/dev/null
rest_address="$(docker port "$rest" 3000/tcp)"
rest_url="http://$rest_address"
for attempt in $(seq 1 30); do
  if curl -fsS "$rest_url/" -o /dev/null; then break; fi
  sleep 0.5
done
curl -fsS "$rest_url/" -o /dev/null
jq -n --arg db "$db" --arg rest "$rest" --arg network "$network" --arg url "$rest_url" --arg jwt "$jwt_secret" \
  '{dbContainer:$db,restContainer:$rest,network:$network,restUrl:$url,jwtSecret:$jwt}' > "$state_dir/database.json"
finished=true
printf 'Initialized isolated PostgreSQL and PostgREST at %s (%s migrations).\n' "$rest_url" "$(find "$network_repo/supabase/migrations" -name '*.sql' | wc -l)"
