#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
IMAGE_TAG=${IMAGE_TAG:-vgpu-test:s2}
CONTAINER_NAME=${CONTAINER_NAME:-vgpu-thumbs-${$}}
THUMBS_SCRIPT=thumbs
# `--collection registry` renders the previews of the shader registry (apps/docs/public/registry)
# instead of the examples' (apps/docs/public/examples).
COLLECTION=examples
MODE=
FORWARDED_ARGS=()
EXPECT_COLLECTION=

for arg in "$@"; do
  if [ -n "$EXPECT_COLLECTION" ]; then
    COLLECTION=$arg
    EXPECT_COLLECTION=
    continue
  fi
  case "$arg" in
    --collection)
      EXPECT_COLLECTION=1
      ;;
    --collection=*)
      COLLECTION=${arg#--collection=}
      ;;
    --check)
      if [ "$MODE" = update ]; then
        echo "Use either --update or --check" >&2
        exit 1
      fi
      MODE=check
      THUMBS_SCRIPT=thumbs:check
      ;;
    --update)
      if [ "$MODE" = check ]; then
        echo "Use either --update or --check" >&2
        exit 1
      fi
      MODE=update
      ;;
    *)
      FORWARDED_ARGS+=("$arg")
      ;;
  esac
done

if [ -n "$EXPECT_COLLECTION" ]; then
  echo "--collection needs examples or registry" >&2
  exit 1
fi

case "$COLLECTION" in
  examples)
    PUBLIC_SUBDIR=examples
    ;;
  registry)
    PUBLIC_SUBDIR=registry
    # `registry:thumbs` writes by default; `--check` is the only mode flag it takes.
    THUMBS_SCRIPT=registry:thumbs
    if [ "$MODE" = check ]; then
      FORWARDED_ARGS+=(--check)
    fi
    ;;
  *)
    echo "Unknown collection '$COLLECTION': use examples or registry" >&2
    exit 1
    ;;
esac
mkdir -p "$ROOT_DIR/apps/docs/public/$PUBLIC_SUBDIR"

ARGS_QUOTED=""
if [ ${#FORWARDED_ARGS[@]} -gt 0 ]; then
  printf -v ARGS_QUOTED ' %q' "${FORWARDED_ARGS[@]}"
fi

cleanup() {
  docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
}

trap cleanup EXIT INT TERM

cleanup

DOCKER_OUTPUT_ARGS=()
for output_var in VGPU_AA_MODE_OUTPUT_DIR VGPU_BLACK_HOLE_VARIANT_OUTPUT_DIR VGPU_RAYMARCHED_FRACTAL_VARIANT_OUTPUT_DIR VGPU_FFT_OCEAN_VARIANT_OUTPUT_DIR; do
  output_dir=${!output_var:-}
  if [ -n "$output_dir" ]; then
    mkdir -p "$output_dir"
    DOCKER_OUTPUT_ARGS+=(--env "$output_var=$output_dir" -v "$output_dir:$output_dir")
  fi
done

docker build --platform linux/arm64 -t "$IMAGE_TAG" -f "$ROOT_DIR/infra/test-docker/Dockerfile" "$ROOT_DIR"
docker image prune -f --filter "label=vgpu-test=1" >/dev/null

docker run \
  "${DOCKER_OUTPUT_ARGS[@]}" \
  --rm \
  --name "$CONTAINER_NAME" \
  --label vgpu-test=1 \
  -v "$ROOT_DIR/apps/docs/public/$PUBLIC_SUBDIR:/workspace/apps/docs/public/$PUBLIC_SUBDIR" \
  "$IMAGE_TAG" \
  sh -lc "VGPU_DOCKER_TEST=1 pnpm --filter docs ${THUMBS_SCRIPT}${ARGS_QUOTED}"
