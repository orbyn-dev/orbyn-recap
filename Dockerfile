# syntax=docker/dockerfile:1

# Build the site.
FROM node:24-bookworm-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# Build the server. Dependencies compile first so source edits reuse that layer.
FROM rust:1-bookworm AS server
RUN apt-get update \
    && apt-get install -y --no-install-recommends cmake \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /server
COPY server/Cargo.toml server/Cargo.lock ./
RUN mkdir src \
    && touch src/lib.rs \
    && echo 'fn main() {}' > src/main.rs \
    && cargo build --release --locked \
    && rm -rf src
COPY server/src ./src
RUN touch src/lib.rs src/main.rs && cargo build --release --locked

# Run as a non-root user. ca-certificates lets the server verify api.github.com.
FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --no-create-home --shell /usr/sbin/nologin orbyn
COPY --from=server /server/target/release/orbyn-recap-server /usr/local/bin/orbyn-recap-server
COPY --from=web /web/dist /srv/site
ENV STATIC_DIR=/srv/site BIND_ALL=1 PORT=8787
USER 10001
EXPOSE 8787
CMD ["orbyn-recap-server"]
