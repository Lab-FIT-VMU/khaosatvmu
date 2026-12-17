#!/bin/sh
set -eu
days=${SURVEY_ORIGIN_RETENTION_DAYS:-90}
case "$days" in ''|*[!0-9]*) exit 1;; esac
[ "$days" -ge 1 ] && [ "$days" -le 3650 ] || exit 1
dir=/var/lib/survey-log
mkdir -p "$dir"
chmod 700 "$dir"
chown nginx:nginx "$dir"
# Each worker opens the file for the current date. Old days have no active writer.
(
    while :; do
        find "$dir" -type f -name 'submissions-????-??-??.jsonl' -mtime "+$((days - 1))" -delete
        sleep 3600
    done
) &
