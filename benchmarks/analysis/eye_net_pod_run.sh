#!/bin/sh
# On a RunPod pod: retrain every fine-tuned eye network into one weights folder,
# 7 at a time on one GPU. Expects /root/ft/ft_bundle.tar (made on the Mac, see
# the add-recording skill) and the gaze-eyetrackingdata volume at /workspace
# (eyetrackingdata's packed images in /workspace/gc/packed).
#
#   sh eye_net_pod_run.sh ft-v3     # logs: /root/ft/logs, weights: /workspace/ft-v3
#   PAR=14 sh eye_net_pod_run.sh ft-v4   # more at once on a bigger GPU (H100)
set -e
FT=${1:?weights folder, e.g. ft-v3}
cd /root/ft
[ -d benchmarks ] || tar xf ft_bundle.tar 2>/dev/null
ln -sfn /workspace/gc/packed benchmarks/data/eye-net/packed
mkdir -p "/workspace/$FT" logs
ln -sfn "/workspace/$FT" "benchmarks/data/eye-net/$FT"
cd benchmarks/analysis
# The posture groups, as eye_net_finetune.py GROUPS lists them.
G=$(python -c "import eye_net_finetune as F; print(' '.join(F.GROUPS))" 2>/dev/null)
{
  echo none
  for a in $G; do echo "$a"; done
  set -- $G
  while [ $# -gt 1 ]; do a=$1; shift; for b in "$@"; do
    echo "$(printf '%s\n%s\n' "$a" "$b" | sort | tr '\n' + | sed 's/+$//')"; done; done
} | FT=$FT xargs -P "${PAR:-7}" -I{} sh -c '
  [ -f ../data/eye-net/$FT/{}.pt ] && exit 0
  EYE_NET_FT=$FT python eye_net_finetune.py --hold "$(echo {} | tr + ,)" > /root/ft/logs/{}.log 2>&1 \
    && echo {} >> /root/ft/logs/done || echo {} >> /root/ft/logs/failed'
echo ALL DONE >> /root/ft/logs/done
