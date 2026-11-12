# Caddy with the two modules the platform needs:
#   cloudflare  wildcard certificates over DNS-01 (production)
#   sablier     wake sleeping apps on their first request (phase 6)
FROM caddy:2.11.7-builder AS builder
RUN xcaddy build \
    --with github.com/caddy-dns/cloudflare \
    --with github.com/sablierapp/sablier-caddy-plugin@v1.0.2

FROM caddy:2.11.7
COPY --from=builder /usr/bin/caddy /usr/bin/caddy
# The bmslab.co.za website. Built from the repo root: deploy/images/caddy/Dockerfile.
COPY apps/site /srv/site
