FROM alpine:3.22
RUN apk add --no-cache pgbouncer && adduser -D -H -u 10001 pgbouncer
COPY entrypoint.sh /entrypoint.sh
USER 10001
ENTRYPOINT ["/entrypoint.sh"]
