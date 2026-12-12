#!/bin/sh
# Ships the fine-tuned eye network to the app, after a retrain:
#   1. eye_net_export.py fits the iris model's weights for the network and
#      writes them to <ft>/net_model.json;
#   2. eye_net_convert.py converts <ft>/none.pt to Core ML with those weights
#      in its metadata (and checks Core ML against PyTorch);
#   3. coremlcompiler compiles it into ios/models/eye_gaze.mlmodelc.
# The model carries its name (rngaze.version: the round ft-vN, when it was
# shipped, how many sessions it was trained on, a fingerprint of none.pt);
# the app shows it and writes it into every recording. Shipping refuses a
# network whose round it can't name.
# The networks come from benchmarks/data/eye-net/ft, or $EYE_NET_FT:
#   yarn model:ship                  # ft
#   EYE_NET_FT=ft-v7 yarn model:ship
set -eu
cd "$(dirname "$0")/.."
PY="$PWD/benchmarks/data/.venv-torch/bin/python"
[ -x "$PY" ] || { echo "No Python environment: run yarn bench:setup" >&2; exit 1; }
FT="${EYE_NET_FT:-ft}"
NET="benchmarks/data/eye-net/$FT/none.pt"
[ -f "$NET" ] || { echo "No network at $NET" >&2; exit 1; }
# The round's name: the folder itself (ft-vN), or for ft/ the ft-vN it is a
# copy of.
NAME=""
case "$FT" in
  ft-v*) NAME="$FT" ;;
  *) for d in benchmarks/data/eye-net/ft-v*/; do
       if cmp -s "$NET" "${d}none.pt"; then NAME="$(basename "$d")"; fi
     done ;;
esac
[ -n "$NAME" ] || { echo "Can't tell which round $NET is (no ft-vN has the same none.pt): ship with EYE_NET_FT=ft-vN" >&2; exit 1; }
INFO="benchmarks/data/eye-net/$NAME/info.json"
RNGAZE_VERSION="$("$PY" -I -c '
import hashlib, json, sys, datetime, pathlib
name, net, info = sys.argv[1:]
v = {"name": name,
     "shipped": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
     "net": hashlib.sha256(pathlib.Path(net).read_bytes()).hexdigest()[:12]}
p = pathlib.Path(info)
if p.exists():
    v["sessions"] = int(json.loads(p.read_text())["sessions"])
print(json.dumps(v, separators=(",", ":")))' "$NAME" "$NET" "$INFO")"
export RNGAZE_VERSION
echo "== shipping $NAME: $RNGAZE_VERSION"
[ -f "$INFO" ] || echo "   (no $INFO: the session count is left out)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "== 1/3 fitting the iris model's weights for $FT"
(cd benchmarks/analysis && EYE_NET_FT="$FT" "$PY" eye_net_export.py)
echo "== 2/3 converting $NET"
(cd benchmarks/analysis && EYE_NET_FT="$FT" "$PY" eye_net_convert.py \
  "../../$NET" "$TMP/eye_gaze.mlpackage") 2>&1 | grep -v "^Converting\|Running MIL\|it/s\|has not been tested\|FutureWarning\|warnings.warn"
echo "== 3/3 compiling into ios/models"
mkdir "$TMP/out"
xcrun coremlcompiler compile "$TMP/eye_gaze.mlpackage" "$TMP/out" >/dev/null
rm -rf ios/models/eye_gaze.mlmodelc
mv "$TMP/out/eye_gaze.mlmodelc" ios/models/
echo "Shipped $NAME to ios/models/eye_gaze.mlmodelc. Build the app to try it."
