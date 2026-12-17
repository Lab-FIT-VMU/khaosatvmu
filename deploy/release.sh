#!/usr/bin/env bash
set -euo pipefail
umask 077

repo=$(git rev-parse --show-toplevel)
cd "$repo"
state=${RELEASE_STATE_DIR:-"$HOME/.local/state/khaosatvmu/releases"}
mkdir -p -- "$state"
state=$(cd "$state" && pwd)
exec 9>"$state/.lock"
flock -n 9 || { echo 'Another release is in progress.' >&2; exit 1; }

apps=(api frontend audit-grade)
workers=(grade-analysis-worker sentiment-worker)
services=("${apps[@]}" "${workers[@]}")
compose=(docker compose --project-directory "$repo" -f "$repo/docker-compose.yml")
if [[ -f docker-compose.override.yml ]]; then
    compose+=(-f "$repo/docker-compose.override.yml")
fi
compose+=(--profile grade-analysis --profile sentiment)

fail() {
    printf '%s\n' "$*" >&2
    exit 1
}

image_ref() {
    local service=$1
    shift
    "$@" config --format json | python3 -c '
import json
import sys

config = json.load(sys.stdin)
service = sys.argv[1]
print(config["services"][service].get("image") or "{}-{}".format(config["name"], service))
' "$service"
}

deploy() (
    local sha=$1 previous dir key service alias container image
    [[ $sha =~ ^[a-f0-9]{40}$ ]] || fail 'Expected a full release commit SHA.'
    [[ -z $(git status --porcelain --untracked-files=no) ]] || fail 'Tracked changes on the VPS must be reconciled before release.'
    previous=$(git rev-parse HEAD)
    git merge-base --is-ancestor "$previous" "$sha" || fail 'Release is older than or diverges from the VPS checkout.'

    dir=$(mktemp -d "$state/$(date -u +%Y%m%dT%H%M%SZ)-${sha:0:12}.XXXXXX")
    key=${dir##*/}
    printf 'Release files: %s\n' "$dir"
    printf '%s\n' "$previous" > "$dir/previous-commit"
    cp -- docker-compose.yml "$dir/previous-compose.yml"
    if [[ -f docker-compose.override.yml ]]; then
        cp -- docker-compose.override.yml "$dir/previous-override.yml"
    fi
    printf 'services:\n' > "$dir/previous-images.yml"
    printf 'services:\n' > "$dir/candidate-images.yml"

    for service in "${services[@]}"; do
        alias=$(image_ref "$service" "${compose[@]}")
        container=$("${compose[@]}" ps --status running -q "$service")
        if [[ -n $container && $container != *$'\n'* ]]; then
            image=$(docker inspect --format '{{.Image}}' "$container")
        else
            image=$(docker image inspect --format '{{.Id}}' "$alias" 2>/dev/null) || image=
        fi
        if [[ -n $image ]]; then
            docker image tag "$image" "khaosatvmu-rollback-$service:$key"
            printf '  %s:\n    image: khaosatvmu-rollback-%s:%s\n' "$service" "$service" "$key" >> "$dir/previous-images.yml"
        elif [[ " ${apps[*]} " == *" $service "* ]]; then
            fail "Previous image unavailable for $service."
        fi
        printf '  %s:\n    image: khaosatvmu-candidate-%s:%s\n' "$service" "$service" "$key" >> "$dir/candidate-images.yml"
    done

    git checkout --detach "$sha"
    local rollout_started=0
    trap '
        rc=$?
        if (( rc != 0 && rollout_started == 0 )); then
            git checkout --detach "$previous" || echo "Could not restore the previous checkout." >&2
        fi
        exit "$rc"
    ' EXIT
    local candidate=("${compose[@]}" -f "$dir/candidate-images.yml")
    if [[ -f deploy/init-runtime-passwords.py ]]; then
        python3 deploy/init-runtime-passwords.py
        printf '  db-migrate:\n    image: khaosatvmu-candidate-api:%s\n' "$key" >> "$dir/candidate-images.yml"
    fi
    "${candidate[@]}" config --quiet
    for service in "${services[@]}"; do
        "${candidate[@]}" build --pull "$service"
    done
    if [[ -f deploy/init-runtime-passwords.py ]]; then
        # The live API already owns its static proxy address during preflight.
        printf 'services:\n  api:\n    networks: !override [default]\n' > "$dir/preflight.yml"
        "${candidate[@]}" -f "$dir/preflight.yml" run --rm --no-deps api --validate-runtime-config
    fi

    "${compose[@]}" exec -T db sh -ec 'exec pg_dump -Fc --exclude-table-data="public.\"SurveyResponseOrigin\"" -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$dir/postgres.dump.partial"
    "${compose[@]}" exec -T db pg_restore --list < "$dir/postgres.dump.partial" > /dev/null
    mv -- "$dir/postgres.dump.partial" "$dir/postgres.dump"

    if [[ -f deploy/init-runtime-passwords.py ]]; then
        "${candidate[@]}" run --rm --no-deps db-migrate
        "${candidate[@]}" run --rm --no-deps db-roles
    fi

    rollout_started=1
    if ! "${candidate[@]}" up -d --no-deps --no-build --wait --wait-timeout 180 "${apps[@]}"; then
        "${candidate[@]}" ps "${apps[@]}"
        fail "Release failed readiness checks. Backup and previous images: $dir"
    fi
    for service in "${services[@]}"; do
        alias=$(image_ref "$service" "${compose[@]}")
        docker image tag "khaosatvmu-candidate-$service:$key" "$alias"
    done
    printf 'Ready: %s\nBackup: %s/postgres.dump\n' "$sha" "$dir"
)

rollback() {
    local dir=$1 service image alias
    [[ -f $dir/previous-compose.yml && -f $dir/previous-images.yml && -f $dir/previous-commit ]] || fail 'Missing release rollback files.'
    [[ -z $(git status --porcelain --untracked-files=no) ]] || fail 'Tracked changes on the VPS must be reconciled before rollback.'
    local sha
    read -r sha < "$dir/previous-commit"
    [[ $sha =~ ^[a-f0-9]{40}$ ]] || fail 'Invalid previous commit SHA.'
    git cat-file -e "$sha^{commit}"
    local previous=(docker compose --project-directory "$repo" -f "$dir/previous-compose.yml")
    if [[ -f $dir/previous-override.yml ]]; then
        previous+=(-f "$dir/previous-override.yml")
    fi
    local saved=("${previous[@]}" --profile grade-analysis --profile sentiment -f "$dir/previous-images.yml")
    # Older Compose files let Docker pick the API address. Reserve nginx's address first.
    "${saved[@]}" up -d --no-deps --no-build frontend
    "${saved[@]}" up -d --no-deps --no-build --wait --wait-timeout 180 "${apps[@]}"
    for service in "${services[@]}"; do
        image=$(image_ref "$service" "${saved[@]}")
        if [[ $image == khaosatvmu-rollback-* ]]; then
            alias=$(image_ref "$service" "${previous[@]}" --profile grade-analysis --profile sentiment)
            docker image tag "$image" "$alias"
        fi
    done
    git checkout --detach "$sha"
    printf 'Previous application images are ready. The current database and volumes were retained.\n'
}

[[ $# -eq 2 ]] || fail 'Usage: bash deploy/release.sh deploy <commit-sha> | rollback-app <release-directory>'
case "$1" in
    deploy) deploy "$2" ;;
    rollback-app) rollback "$2" ;;
    *) fail "Unknown release operation: $1" ;;
esac
