# syntax=docker/dockerfile:1
FROM maven:3.9.11-eclipse-temurin-21-alpine AS build
WORKDIR /app
COPY pom.xml ./
COPY src ./src
# CI/release-gate already runs Maven verify and Testcontainers before image build.
# BuildKit caches Maven artifacts across version bumps, avoiding go-offline
# downloads of unused site/deploy plugins on every fresh Docker build.
# Maven Central answers shared CI runners with HTTP 429 at times: retry 429/503 with a longer
# back-off instead of failing the image build (resolver defaults: 3 tries, 5 s).
RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp -Dmaven.test.skip=true \
    -Daether.connector.http.retryHandler.count=8 \
    -Daether.connector.http.retryHandler.interval=10000 \
    -Daether.connector.http.retryHandler.intervalMax=60000 \
    -Daether.connector.http.retryHandler.serviceUnavailable=429,503 \
    package

FROM eclipse-temurin:21-jre-alpine AS runtime-base
ARG RAMUVI_BUILD_SHA=unknown
LABEL org.opencontainers.image.revision="${RAMUVI_BUILD_SHA}"
ENV APP_BUILD_SHA=${RAMUVI_BUILD_SHA}
WORKDIR /app
RUN apk upgrade --no-cache && addgroup -S arena && adduser -S arena -G arena
# v0.13.0 (ADR-0081): media volume mount point owned by the runtime user. Docker copies this
# ownership into an empty named volume on first mount, so uploads never need root.
RUN mkdir -p /var/lib/ramuvi/media && chown arena:arena /var/lib/ramuvi/media
ENV APP_MEDIA_ROOT=/var/lib/ramuvi/media
USER arena
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]

# CI uses the exact JAR already produced by the successful Maven verify job.
# This named context is supplied only by the CI Compose override.
FROM runtime-base AS ci-runtime
COPY --from=verified_jar --chown=arena:arena /app.jar /app/app.jar

# Keep the normal source-build path as the default final stage.
FROM runtime-base AS runtime
COPY --from=build --chown=arena:arena /app/target/*.jar /app/app.jar
