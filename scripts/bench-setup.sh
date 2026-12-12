#!/bin/sh
# Creates (or updates) the two Python environments for benchmarks/analysis
# from benchmarks/pyproject.toml's dependency groups. Needs uv.
#   yarn bench:setup
set -eu
cd "$(dirname "$0")/.."
command -v uv >/dev/null || { echo "bench:setup needs uv: https://docs.astral.sh/uv/" >&2; exit 1; }
for pair in ".venv detect" ".venv-torch torch"; do
  set -- $pair
  env="benchmarks/data/$1"
  [ -x "$env/bin/python" ] || uv venv --python 3.12 "$env"
  uv pip install --python "$env/bin/python" --project benchmarks --group "$2"
  echo "$env: ready ($2)"
done
