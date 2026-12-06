FROM node:22-alpine AS dependencies
WORKDIR /app
COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

FROM node:22-alpine AS build
WORKDIR /app
ARG INTERNAL_API_URL=http://backend:8080
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_ARENA_SELECTOR_MODE
# v0.12.7: the build stage needs the SHA too, to embed the public build identity.
ARG RAMUVI_BUILD_SHA=unknown
ENV RAMUVI_BUILD_SHA=${RAMUVI_BUILD_SHA}
ENV INTERNAL_API_URL=${INTERNAL_API_URL}
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NEXT_PUBLIC_ARENA_SELECTOR_MODE=${NEXT_PUBLIC_ARENA_SELECTOR_MODE}
ARG NEXT_PUBLIC_PREVIEW_BASIC_AUTH
ENV NEXT_PUBLIC_PREVIEW_BASIC_AUTH=${NEXT_PUBLIC_PREVIEW_BASIC_AUTH}
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS production
ARG RAMUVI_BUILD_SHA=unknown
LABEL org.opencontainers.image.revision="${RAMUVI_BUILD_SHA}"
WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
# Standalone executes node directly; npm/npx/yarn are build tools, not runtime dependencies.
# Refresh signed Alpine packages and remove unused global package managers from the final filesystem.
RUN apk upgrade --no-cache \
    && rm -rf /usr/local/lib/node_modules /opt/yarn* \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn /usr/local/bin/yarnpkg \
    && node --version \
    && addgroup -S arena && adduser -S arena -G arena
COPY --from=build --chown=arena:arena /app/.next/standalone ./
COPY --from=build --chown=arena:arena /app/.next/static ./.next/static
# Next standalone does not bundle public/. PWA worker, offline fallback, manifest icons
# must be copied into the production image or /sw.js returns HTTP 404.
COPY --from=build --chown=arena:arena /app/public ./public
USER arena
EXPOSE 3000
CMD ["node", "server.js"]
