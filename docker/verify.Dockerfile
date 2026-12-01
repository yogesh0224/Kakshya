# Local source/frontend gate only. Context must be a git archive of the reviewed commit.
FROM node:20-bookworm@sha256:8f693eaa7e0a8e71560c9a82b55fd54c2ae920a2ba5d2cde28bac7d1c01c9ba5 AS node
FROM python:3.12-bookworm@sha256:5f0cc9bc924d72614831d2b1575de5d7c4114609a0d42ca60dfc2f0abca10dd6 AS verified
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm
RUN ln -s /usr/local/lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
    && ln -s /usr/local/lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
    && node --version && npm --version && python --version
WORKDIR /candidate
COPY package.json package-lock.json ./
# Network is needed for locked dependencies only. No host credentials or DB mounts.
RUN npm ci --no-audit --no-fund
COPY . .
ARG CANDIDATE_SHA
RUN --network=none test -n "$CANDIDATE_SHA" \
    && printf 'Candidate archive: %s\n' "$CANDIDATE_SHA" \
    && python -B -m scripts.docker_source_verify \
    && npm run check \
    && printf 'SOURCE_FRONTEND_PASS (not release approval): %s\n' "$CANDIDATE_SHA"
LABEL org.opencontainers.image.revision=$CANDIDATE_SHA
