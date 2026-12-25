# Static serving container for coOCR/HTR (Podman or Docker)
# Serves docs/ on unprivileged port 8080 without bundling dev dependencies or tests.
FROM docker.io/nginxinc/nginx-unprivileged:1.27-alpine

USER root
RUN rm -rf /usr/share/nginx/html/*
COPY docs/index.html docs/about.html docs/help.html docs/manifest.json docs/sw.js docs/favicon.svg /usr/share/nginx/html/
COPY docs/css /usr/share/nginx/html/css
COPY docs/config/instance.json /usr/share/nginx/html/config/
COPY docs/js /usr/share/nginx/html/js
COPY docs/i18n /usr/share/nginx/html/i18n
COPY docs/assets/logo.png docs/assets/logo-icon.png /usr/share/nginx/html/assets/
COPY docs/vendor /usr/share/nginx/html/vendor
COPY docs/samples/index.json /usr/share/nginx/html/samples/
COPY docs/samples/example/ledger.png docs/samples/example/ledger.xml /usr/share/nginx/html/samples/example/
RUN chown -R 101:101 /usr/share/nginx/html
USER 101

EXPOSE 8080
