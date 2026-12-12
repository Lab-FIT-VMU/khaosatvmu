FROM postgres:15.20-alpine3.24

# The upstream entrypoint uses gosu only to drop privileges to the postgres user.
RUN apk upgrade --no-cache \
    && apk add --no-cache su-exec \
    && grep -Fq 'exec gosu postgres' /usr/local/bin/docker-entrypoint.sh \
    && sed -i 's/exec gosu postgres/exec su-exec postgres/' /usr/local/bin/docker-entrypoint.sh \
    && rm /usr/local/bin/gosu
