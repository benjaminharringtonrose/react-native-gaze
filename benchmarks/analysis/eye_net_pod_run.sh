#!/bin/sh
# On a RunPod pod: retrain the fine-tuned eye networks into one weights folder,
# 7 at a time on each GPU (a pod with several GPUs splits the networks
# between them; the results are the same as on one). Expects /root/ft/ft_bundle.tar (made on the Mac, see
# the add-recording skill) and the gaze-eyetrackingdata volume at /workspace
# (eyetrackingdata's packed images in /workspace/gc/packed).
#
#   sh eye_net_pod_run.sh ft-v3     # logs: /root/ft/logs, weights: /workspace/ft-v3
#   QUICK=1 sh eye_net_pod_run.sh ft-v9  # only the 9 networks shipping needs
#   PAR=14 sh eye_net_pod_run.sh ft-v4   # more at once on a bigger GPU (H100)
#   FT_ARGS="--session-weight 1" sh eye_net_pod_run.sh ft-v7   # extra eye_net_finetune.py options
#   NETS="none lying" sh eye_net_pod_run.sh ft-test   # just these networks
#   GPUS=2 sh eye_net_pod_run.sh ft-v10  # use 2 GPUs (default: all the pod has)
#
# Networks: none (all sessions), one per posture group held out (8; the export
# fits the shipped weights on their outputs), and one per pair of groups (28;
# only for eye_net_finetune_eval.py's crossfit score). QUICK=1 skips the pairs:
# enough to ship, not to judge a network against the last one.
#
# The 64 x 64 crops and the eyetrackingdata sample are made once into
# /root/cache (the pod's own disk) before the networks start.
set -e
FT=${1:?weights folder, e.g. ft-v3}
cd /root/ft
[ -d benchmarks ] || tar xf ft_bundle.tar 2>/dev/null
ln -sfn /workspace/gc/packed benchmarks/data/eye-net/packed
mkdir -p "/workspace/$FT" logs
ln -sfn "/workspace/$FT" "benchmarks/data/eye-net/$FT"
cd benchmarks/analysis
export EYE_NET_CACHE=/root/cache
t0=$(date +%s)
python eye_net_finetune.py --prepare > /root/ft/logs/prepare.log 2>&1
echo "prepared in $(( $(date +%s) - t0 ))s" >> /root/ft/logs/done
G=$(python -c "import eye_net_finetune as F; print(' '.join(F.GROUPS))" 2>/dev/null)
# How many sessions this round trains on, for the model's name (model-ship.sh).
python -c "import json, eye_net_finetune as F; print(json.dumps({'sessions': len(F.sessions())}))" \
  > "/workspace/$FT/info.json"
NG=${GPUS:-$(nvidia-smi -L 2>/dev/null | grep -c '^GPU' || true)}
[ "${NG:-0}" -ge 1 ] || NG=1
LIST=/root/ft/logs/networks.txt
{
  if [ -n "${NETS:-}" ]; then
    for n in $NETS; do echo "$n"; done
  else
    echo none
    for a in $G; do echo "$a"; done
    if [ "${QUICK:-0}" != 1 ]; then
      set -- $G
      while [ $# -gt 1 ]; do a=$1; shift; for b in "$@"; do
        echo "$(printf '%s\n%s\n' "$a" "$b" | sort | tr '\n' + | sed 's/+$//')"; done; done
    fi
  fi
} > "$LIST"
echo "$(wc -l < "$LIST") networks on $NG GPU(s), ${PAR:-7} at a time on each" >> /root/ft/logs/done
# Networks dealt out in turn (none to GPU 0, chest to GPU 1, ...), one queue
# per GPU, each pinned to its GPU.
g=0
while [ "$g" -lt "$NG" ]; do
  awk -v n="$NG" -v g="$g" '(NR - 1) % n == g' "$LIST" |
    CUDA_VISIBLE_DEVICES=$g FT=$FT FT_ARGS="${FT_ARGS:-}" xargs -P "${PAR:-7}" -I{} sh -c '
      [ -f ../data/eye-net/$FT/{}.pt ] && exit 0
      EYE_NET_FT=$FT python eye_net_finetune.py --hold "$(echo {} | tr + ,)" $FT_ARGS > /root/ft/logs/{}.log 2>&1 \
        && echo {} >> /root/ft/logs/done || echo {} >> /root/ft/logs/failed' &
  g=$((g + 1))
done
wait
echo "ALL DONE in $(( $(date +%s) - t0 ))s" >> /root/ft/logs/done
