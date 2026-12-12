#!/usr/bin/env bash
set -euo pipefail

script=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/release.sh
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export RELEASE_STATE_DIR="$tmp/releases" CALLS="$tmp/calls"
mkdir "$tmp/bin" "$tmp/repo"

cat > "$tmp/bin/docker" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >> "$CALLS"
case " $* " in
    *' config --format json '*)
        printf '{"name":"test","services":{'
        separator=
        for service in api frontend audit-grade grade-analysis-worker sentiment-worker; do
            printf '%s"%s":{' "$separator" "$service"
            if [[ $* == *previous-images.yml* ]]; then
                for arg in "$@"; do
                    if [[ $arg == *previous-images.yml ]]; then
                        key=$(basename "$(dirname "$arg")")
                        printf '"image":"khaosatvmu-rollback-%s:%s"' "$service" "$key"
                    fi
                done
            fi
            printf '}'
            separator=,
        done
        printf '}}\n'
        ;;
    *' ps --status running -q '*) echo "running-${!#}" ;;
    *' inspect --format '*) echo "sha256:${!#}" ;;
    *' pg_dump '*)
        [[ ${FAIL_DUMP:-0} == 0 ]] || exit 3
        printf 'dump\n'
        ;;
    *' pg_restore --list '*) test "$(cat)" = dump ;;
    *' up -d '*)
        [[ $* == *' --no-deps '* ]]
        if [[ $* == *' --wait '* ]]; then
            [[ $* == *' api frontend audit-grade' ]]
            [[ ${FAIL_UP:-0} == 0 ]] || exit 4
        else
            [[ $* == *'previous-images.yml up -d --no-deps --no-build frontend' ]]
        fi
        ;;
esac
MOCK
chmod +x "$tmp/bin/docker"
export PATH="$tmp/bin:$PATH"

cd "$tmp/repo"
git init -q
git config user.name Test
git config user.email test@example.invalid
printf 'services: {}\n' > docker-compose.yml
git add docker-compose.yml
git commit -qm previous
previous=$(git rev-parse HEAD)
printf '# release\n' >> docker-compose.yml
git commit -qam candidate
sha=$(git rev-parse HEAD)
git checkout -q --detach "$previous"

if FAIL_DUMP=1 bash "$script" deploy "$sha" >/dev/null; then
    echo 'A failed backup passed the release gate' >&2
    exit 1
fi
if grep -q ' up -d ' "$CALLS"; then
    echo 'Application switched before the backup was successful' >&2
    exit 1
fi
test "$(git rev-parse HEAD)" = "$previous"

: > "$CALLS"
if FAIL_UP=1 bash "$script" deploy "$sha" >/dev/null 2>&1; then
    echo 'A failed readiness check passed the release gate' >&2
    exit 1
fi
if grep -q '^image tag khaosatvmu-candidate-' "$CALLS"; then
    echo 'Candidate tags were published after a failed readiness check' >&2
    exit 1
fi
git checkout -q --detach "$previous"

: > "$CALLS"
output=$(bash "$script" deploy "$sha")
dir=$(sed -n 's/^Release files: //p' <<< "$output")
test "$(git rev-parse HEAD)" = "$sha"
test "$(cat "$dir/postgres.dump")" = dump
for service in api frontend audit-grade grade-analysis-worker sentiment-worker; do
    grep -q " build --pull $service\$" "$CALLS"
done
grep -q '^image tag khaosatvmu-candidate-sentiment-worker:' "$CALLS"

: > "$CALLS"
bash "$script" rollback-app "$dir"
test "$(git rev-parse HEAD)" = "$previous"
grep -q 'previous-images.yml up -d --no-deps --no-build frontend$' "$CALLS"
grep -q 'previous-images.yml up -d --no-deps --no-build --wait' "$CALLS"
grep -q '^image tag khaosatvmu-rollback-grade-analysis-worker:' "$CALLS"
echo 'Release, backup gate, readiness gate and app rollback verified.'
