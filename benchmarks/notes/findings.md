# Findings: what helped the gaze model, and what didn't

One person, one iPhone 17, sessions recorded with the example app's Collect
screen, each scored with a model fitted without it. The goal is the error a
new user gets with nothing set up; the eye network's per-retrain results are
in `recording-plan.md`.

## What the error is made of

- **Up–down is the bigger axis.** Vertical error is larger than horizontal,
  and the lower half of the screen is worse than the upper half.
- **Most of it is a shift per session** (`offset_anatomy.py`): the estimate
  is off by a roughly constant amount for a whole session, a different amount
  each time. Nothing the tracker measures (head pose, distance, eye spacing,
  lids, brightness) predicts that shift. The eye images can: networks trained
  on more sessions and postures shrink it, which is why the eye network is
  fine-tuned on the recordings.
- **Motion isn't the cause** (`motion_error.py`). Moving sessions are worse,
  but a fast 100 ms chunk is no worse than a slow chunk of the same target:
  it isn't blur, lag or noise in the moment, so a faster shutter or 60 fps
  would not fix it. Moving sessions are worse because their pose differs
  from what the model saw.
- **The geometry is not the limit** (`eye_model.py`). A physical eye model
  (an eyeball turning about a centre, the iris on its surface, a kappa angle)
  does no better than a fitted linear model on the same inputs. The limit is
  how well the eye is measured.

## Inputs

- The ARKit eye inputs do not repeat the iris; removing any of them hurts.
- `browInnerUp` helps (the brows move with the upper lids, which shift the
  iris reading); it is the 17th input.
- Fitting to screen error instead of angle error changes nothing.
- Weighting the two eyes by how well each is measured: no gain over a plain
  average (their errors are largely independent).
- Dropping blinks: real blinks are under 1% of the data, and ARKit's blink
  reading also rises with low lids, so a threshold throws away real data.
- Eyelid correction: MediaPipe's iris points are always a near-perfect
  circle, so no rebuilt centre differs; blocked by what the inputs can see.
- Re-centring each eye crop on the iris before the network (ft-v9): no gain.

## The eye network

- Fine-tuning on the recorded sessions (`eye_net_finetune.py`), with a batch
  of eyetrackingdata in every step so the shared layers keep what they learned
  from many people, beats the eyetrackingdata network alone.
- Score it held out by posture group, with the ridge weights fitted on
  outputs from networks that never saw those sessions ("crossfit"); fitting on
  outputs a network trained on makes the model trust it too much.
- More recordings keep helping (`eye_net_learning_curve.py`): one more
  posture group cut the network's pitch error by 10%, and a network that has
  seen a posture does far better on it.
- The Core ML model carries its own weights (`rngaze.model`), its output
  kind (`rngaze.output = head_angles_deg`) and its name (`rngaze.version`),
  so the tracker never pairs a network with the wrong weights.

## On the phone

- Offline scores miss what matters in use: three changes that scored better
  offline felt worse on the phone (a fixation filter that jumped, and two
  others). The feel test (`example/src/FeelTest.tsx`) scores what the user
  sees: error, jitter, jumps, time to settle, reach and a 1–5 rating.
- Smoothing the head pose separately felt worse; the One Euro filter on the
  point stays.
