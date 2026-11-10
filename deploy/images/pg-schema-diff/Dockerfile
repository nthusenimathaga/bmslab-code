# pg-schema-diff publishes no binaries, so it is built here from a pinned version.
#   linux (default)   copied into the platform image
#   GOOS=darwin       the binary the gates use on a Mac (scripts/install-tools.sh)
FROM golang:1.25-alpine AS build
ARG VERSION=v1.0.9
ARG GOOS=linux
ARG GOARCH=amd64
ENV CGO_ENABLED=0
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    GOOS=$GOOS GOARCH=$GOARCH go install github.com/stripe/pg-schema-diff/cmd/pg-schema-diff@$VERSION \
    && mkdir /out && find /go/bin -type f -name pg-schema-diff -exec cp {} /out/ \;

FROM scratch
COPY --from=build /out/pg-schema-diff /pg-schema-diff
