# Keep the supported Alpine branch and reviewed image digest explicit. Dependabot
# checks /parser weekly; a base refresh must pass the test target and image scan.
FROM python:3.15-alpine3.24@sha256:0f9552bb28711333da16915ec146f5e6bb44a7fdac9ced15dc17c2e0206346dd AS dependencies

LABEL org.opencontainers.image.authors="Neil Mitchell"

# Apply Alpine security updates and keep the reviewed util-linux UUID fix as a minimum.
# Both test and runtime targets must exercise the same vendor security fix.
RUN apk upgrade --no-cache && apk add --no-cache "libuuid>=2.42.3-r1"

WORKDIR /app

COPY parser/requirements.lock .
RUN pip install --no-cache-dir --require-hashes -r requirements.lock

RUN addgroup -g 10001 appuser && adduser -D -u 10001 -G appuser appuser
COPY --chown=appuser:appuser parser/ .

ENV PORT=8000
EXPOSE 8000

FROM dependencies AS test
# Exercise the same musl/native wheels as production without shipping test tools.
RUN pip install --no-cache-dir --require-hashes -r requirements-dev.lock
USER appuser
CMD ["python", "-m", "pytest", "tests/", "-q"]

FROM dependencies AS runtime
# Install tooling carries a separate vendored dependency tree and is not needed
# by the service. The default/final target contains runtime dependencies only.
RUN python -m pip uninstall -y pip setuptools wheel
USER appuser
CMD ["python", "main.py"]
