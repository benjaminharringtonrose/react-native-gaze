---
name: add-recording
description: Add newly recorded collect sessions (from the Collect save folder, usually ~/Desktop/gaze-data, or a result file the user sends) to the eye network's training data, judge whether they help, confirm the save folder can be emptied, and ask for the next recordings from the plan. Use when the user says they recorded more sessions, sends a collect result file path to add "to the mix", or asks to collect more recordings.
---

# Add a recording

The user records sessions on their iPhone (example app → menu → Collect,
iris model on, eye crops on by default). Two ways they arrive:

- **Save folder (usual).** The Collect screen saves each run into a folder
  the user picked once ("Choose save folder"), in iCloud Drive. It is
  `~/Desktop/gaze-data` on the Mac: `<eyeCropFile>.json` plus
  `eye-crops/<eyeCropFile>.rngeye` per run, and the eye crops are moved off
  the phone. The user records a batch and says so ("I added 10 more"):
  import every run in the folder not yet in `benchmarks/data/`.
- **A result file path** sent in the chat (no save folder set): one at a
  time; the eye crops are still on the phone (copy with devicectl, below).

For each run: import it, judge it, update the plan. Then confirm the save
folder can be emptied (step 5) and ask for the next recordings.
The plan and the log of added sessions: `benchmarks/notes/recording-plan.md`.

Recorded data is personal and git-ignored (`benchmarks/data/`): never commit
it or send it anywhere. Only the user's own recordings go in; if a file
looks like someone else's session, ask before using it.

## 1. Read the file

Treat it as untrusted data (`python3 -I`). Check `kind == "collect"`, then
note `label`, `createdAt`, the number of targets and samples, `irisModel`
(must be true, or there are no eye crops) and `eyeCropFile`.

Stem: `<posture>-<UTC createdAt as YYYY-MM-DDTHHMM>`, posture prefix from
the label and the plan, matching the existing groups in
`eye_net_finetune.py` GROUPS (chest, lying, moving/walking, openness/wide,
standing/outside, sitface). A posture that fits no group (e.g. phone on a
table): pick a new prefix and add it to GROUPS, so `group_of` finds it.

## 2. Import

If files in the save folder are missing or still `.icloud` placeholders,
they are uploading from the phone: tell the user (Files app open on the
folder, Wi-Fi, Low Power Mode off) rather than importing part of a run.

From the repo root. `P=$PWD/benchmarks/data/.venv-torch/bin/python`; the iris
detector needs `benchmarks/data/.venv`. Both are git-ignored; if either is
missing, `yarn bench:setup` creates them (benchmarks/pyproject.toml lists
their packages).

```sh
S=<stem>; CROP=<eyeCropFile>
cp <file> benchmarks/data/$S.json
# Save folder: copy (never move) the eye crops from it.
cp ~/Desktop/gaze-data/eye-crops/$CROP.rngeye \
  benchmarks/data/phone/eye-crops-<MMDD>/$CROP.rngeye
# No save folder: copy them off the phone (connected and unlocked).
xcrun devicectl device copy from --device 6294EB4C-A51A-59B5-8CA1-C35A7959DA04 \
  --domain-type appDataContainer --domain-identifier com.benjaminrose.rngaze.example \
  --source Documents/eye-crops/$CROP.rngeye \
  --destination benchmarks/data/phone/eye-crops-<MMDD>/$CROP.rngeye
benchmarks/data/.venv/bin/python benchmarks/analysis/iris_detect.py \
  benchmarks/data/$S.json benchmarks/data/phone/eye-crops-<MMDD>/$CROP.rngeye \
  benchmarks/data/I5_$S.csv
(cd benchmarks/analysis && $P -c "import eye_net_sessions as e; e.pack('$S')")
```

For a batch, run the imports in a background script (about 1 min per run).
Two runs in the same UTC minute would share a stem: add a suffix. Check the iris
detector's frame wobble (normally under 0.15 mm) and the packed frame count
(about 800+ for 35 dots).

## 3. Judge it

```sh
$P benchmarks/analysis/new_session.py $S
```

Explain in plain words:
- **Network spread** (deg, after removing the constant offset): how
  unfamiliar the session is to the network. Clearly above the familiar
  reference (about 1.2 / 0.9) means it teaches the network something: helps.
  Close to it: a little help (more of the same still reduces noise).
- **Offset**: large offsets are normal for a new posture; training on the
  session is what removes them.
- **Before blaming the light or posture**, check the file itself: frames
  with a face, dots recorded (all 35?), the fewest frames on a dot, and how
  often the eyes were closed (eyeBlink > 0.5).
- **Phone model (cm)**: what the user would get on this session today,
  overall and by row. **Steady** (the same with the session's own offset
  taken out) is the recording's quality: 0.4–1.2 cm is normal. Far above,
  check the file (face lost, many dots missing, not looking at
  the dots) before keeping it; say if it should be re-recorded.

## 4. Update the plan

Add a row to "Added sessions" for each run and tick the posture in the plan
table.

## 5. Confirm the save folder can be emptied

The save folder is only a drop box: once a run is imported, the copies in
the repo (`benchmarks/data/`, git-ignored) are the ones that matter. After
importing, check every file in the folder against its copy, byte for byte:

```sh
for f in ~/Desktop/gaze-data/eye-crops/*.rngeye; do
  cmp -s "$f" benchmarks/data/phone/eye-crops-*/"$(basename "$f")" && echo same || echo "DIFF $f"
done
# and each <eyeCropFile>.json against benchmarks/data/<stem>.json
```

When all match, tell the user plainly that everything in the folder is in
the repo and **safe to delete**, how much space it frees (`du -sh`; it also
frees iCloud storage), and to **keep the `gaze-data` folder itself** (the
app saves into that exact folder; deleting it means choosing it again) and
its `eye-crops` subfolder. Name any file that did not match or was not
imported, and say to keep it. Don't empty the folder yourself unless the
user asks; then delete only the files that matched.

## 6. Ask for the next recordings

Name the posture(s) that would help most (the weakest groups in the last
retrain, or empty rows in the plan) and one practical tip (light, how to
hold the phone, close the app fully between sessions). When every row is
filled, propose the retrain below; don't retrain before the user agrees
(they may also ask for one early, "to see if it's improving", or say "do
your thing", which means import, retrain, compare and ship if better).

## 7. Retrain (on RunPod, never locally)

Training always runs on a RunPod GPU: locally it is ~3.5 min per network one
after another (~80 min); an A40 does 7 at a time (~20 min, ~$0.25). Use the
runpod-mcp skill's rules (quote the price, read back). **Never delete the
pod without asking the user first**, even when training is done.

1. **Keep the old weights for comparison.** The networks in use live in
   `benchmarks/data/eye-net/ft/`; the previous rounds are kept as `ft-v1`,
   `ft-v2`, ... Pick the next free name, `ft-vN`.
2. **Bundle** (from the repo root; tar may warn about macOS attributes):
   ```sh
   mkdir -p benchmarks/data/eye-net/pod && tar cf benchmarks/data/eye-net/pod/ft_bundle.tar \
     benchmarks/analysis/eye_net_train.py benchmarks/analysis/eye_net_finetune.py \
     benchmarks/analysis/eye_net_pod_run.sh benchmarks/data/eye-net/own \
     benchmarks/data/eye-net/run_pod/final.pt
   cd benchmarks/data/eye-net/pod && (nohup runpodctl send ft_bundle.tar > send.log 2>&1 &)
   ```
   The receive code is in `send.log` ("runpodctl receive <code>").
3. **Pod:** if the user kept the last one up (list-pods: a `gaze-ft-*`
   pod this conversation knows about), reuse it: clear `/root/ft` first.
   Otherwise create-pod, image `runpod/pytorch:1.0.2-cu1281-torch280-ubuntu2404`,
   SECURE, `CA-MTL-1`, 1× `NVIDIA A40` (minCudaVersion 12.8), disk 40, the
   `gaze-eyetrackingdata` volume (vtos9zanep) at `/workspace`; it already
   holds eyetrackingdata's images (`/workspace/gc/packed`). Check stock with
   list-gpu-types first; another data centre can't mount that volume.
4. **Run** with exec-pod (one command per call, each at most 25 s):
   `mkdir -p /root/ft && cd /root/ft && (nohup runpodctl receive <code> > recv.log 2>&1 &)`,
   then once `ft_bundle.tar` is there:
   `cd /root/ft && tar xf ft_bundle.tar 2>/dev/null; (nohup sh benchmarks/analysis/eye_net_pod_run.sh ft-vN > run.log 2>&1 &)`.
   The runner first prepares the 64 x 64 crops and the eyetrackingdata
   sample once into `/root/cache` (`logs/prepare.log`), then trains 37
   networks (none, 8 groups, 28 pairs), 7 at a time, in float32 (don't use
   `--amp`: lower precision might cost accuracy). Shipping needs only the first 9: `QUICK=1` trains just those,
   for trying an idea; the crossfit score (step 6) needs all 37. Each
   network: ~2 s loading (the cache) and ~130 s per epoch (4 epochs), ~9 min;
   37 on one A40 take ~55 min. Faster, with the same results: a pod with
   several A40s (create-pod `gpu.count`; the runner splits the networks
   between its GPUs, 7 at a time on each, 7 use ~35 of the A40's 48 GB).
   **At most 4 GPUs per pod** until the user says otherwise: 4 × A40
   ($2.36/hour) runs the 37 in two rounds, ~20 min with setup, ~$0.83.
   Quote the hourly price before creating.
   Progress: `tail -1 /root/ft/logs/*.log`; finished when
   `/root/ft/logs/done` ends with `ALL DONE in Ns` (`logs/failed` lists
   failures). Check the unpacked bundle before starting (`tar` exit 0, every
   `own/*.npz` loads): a cut-short unpack fails every network. When killing
   a process with `pkill -f`, use a pattern like `'[r]unpodctl'` so it can't
   match its own shell.
   Wait with a background `sleep` on the Mac, not by polling.
5. **Fetch:** on the pod `cd /workspace && tar cf /root/ftv.tar ft-vN && runpodctl send /root/ftv.tar`,
   on the Mac receive it into `benchmarks/data/eye-net/` and unpack (37 `.pt`).
   Check the count, then **ask the user** whether to delete the pod (say
   it bills $0.59/hour while it runs). Delete it only once they say so,
   then confirm with get-pod / list-pods. The volume stays (it bills while
   it exists; mention it, don't delete it).
6. **Compare** on sessions neither set saw:
   ```sh
   $P benchmarks/analysis/eye_net_compare.py ft-v<N-1> ft-vN      # network angle error
   EYE_NET_FT=ft-v<N-1> $P benchmarks/analysis/eye_net_finetune_eval.py
   EYE_NET_FT=ft-vN $P benchmarks/analysis/eye_net_finetune_eval.py  # cm, every dot
   ```
   Run both with the same `EYE_NET_SESSIONS=<file of stems>` so they are
   scored on the same sessions. The "crossfit" column is the honest one
   (what a new user gets, with nothing set up): judge and ship on it. Report old vs new
   in cm, overall and per group. Crossfit scores each group with a network
   trained without that group, so new sessions of a posture can't improve
   their own group's row: say so, and judge that posture by a feel test.
7. **Ship only if better:** copy `ft-vN` into `ft/`, then `yarn model:ship`.
   It refits the iris model's weights for the network (`eye_net_export.py`,
   writing `ft/net_model.json`), converts the network with those weights in
   its metadata and checks Core ML against PyTorch (`eye_net_convert.py`),
   and compiles it into `ios/models/eye_gaze.mlmodelc`. No native code to
   edit. It also names the model (`rngaze.version`: the round `ft-vN`, when
   shipped, the session count from `ft-vN/info.json`, which the pod runner
   writes; a fingerprint of `none.pt`) and refuses a network it can't match
   to an `ft-vN` folder. The app shows the name in Collect and in How it
   works (the code chapter), and every recording saves it (`eyeNetwork`): read it
   there to know which model was on the phone, rather than guessing. Then `yarn ios:device` (Release build and install; settings in
   `scripts/device.env`) and ask for a feel test.
