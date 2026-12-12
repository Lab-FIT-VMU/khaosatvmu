FROM dpage/pgadmin4:9.20

USER root
RUN apk upgrade --no-cache \
    && /usr/local/bin/python3.15 -m pip uninstall -y pip \
    && rm -rf /usr/local/lib/python3.15/ensurepip
USER 5050
