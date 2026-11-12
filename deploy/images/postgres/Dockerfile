# Postgres with the two backup tools, so backing up needs nothing pulled from Docker Hub:
#   wal-g   sends every change to the database off the server as it happens, plus a nightly full copy
#   rclone  copies the stored files (Garage) off the server every night
# postgres:17 is Debian 13, so the WAL-G build for the newest Ubuntu fits its C library.
FROM postgres:17
ADD --checksum=sha256:444ce216230c254edef803e098a59a1746806da3e0d55671d7b0f0082db14ef4 \
  https://github.com/wal-g/wal-g/releases/download/v3.0.9/wal-g-pg-24.04-amd64.tar.gz /tmp/wal-g.tar.gz
ADD --checksum=sha256:9db7ee9b725bce7cdd195b9183449a4c6fb93cad3e6578e70b87c0bc7f6062e9 \
  https://github.com/rclone/rclone/releases/download/v1.76.0/rclone-v1.76.0-linux-amd64.deb /tmp/rclone.deb
# The postgres image has no CA certificates, and both tools reach the off-site bucket over HTTPS.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && tar -xzf /tmp/wal-g.tar.gz -C /tmp \
  && install -m 755 /tmp/wal-g-pg-24.04-amd64 /usr/local/bin/wal-g \
  && dpkg -i /tmp/rclone.deb \
  && rm -rf /tmp/*
COPY bms-backup.sh /usr/local/bin/bms-backup
