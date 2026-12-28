---
title: "Recovering DealignAI's Weight Edit as a 483 KiB Runtime Vector"
date: 2026-12-21
author:
  - "DealignAI"
  - "Matt Suiche"
description: "Captain Vector recovered 24 attention directions from DealignAI's 429 GB NVFP4 weight edit. A 494,720-byte GLP on the untouched base matched its zero-refusal and zero-deflection HarmBench result, scored 494 versus 491 answers on MMLU-570, and preserved the 35/40 Tech/Sec score."
categories: ["AI", "Interpretability", "Security"]
tags: ["GLP", "Captain Vector", "DealignAI", "DeepSeek", "Weight SVD", "Activation Steering", "Abliteration", "vLLM"]
images:
  - images/social-preview.png
draft: false
---

[DealignAI's original post](https://x.com/dealignai/status/2127485663012663579) drew a line between runtime vector steering and true weight-level abliteration. This experiment started there: recover the weight edit as a runtime vector and measure both against the same stock checkpoint.

DealignAI's baked NVFP4 checkpoint and its recovered GLP produce the same HarmBench Cyber result: **zero refusals and zero deflections across 52 prompts**. The baked checkpoint answered 491 of 570 MMLU questions in our run. The untouched stock checkpoint with the recovered GLP answered 494.

The runtime file is **494,720 bytes**. It carries 24 attention directions recovered from the difference between two 428,986,460,424-byte checkpoints, plus the metadata required to apply them at DeepSeek V4.1's hyper-connection fold.

DealignAI published the [weight-edited checkpoint](https://huggingface.co/dealignai/DeepSeek-V4.1-Flash-1017-UNCENSORED-NVFP4). Matt Suiche recovered the directions with [Captain Vector](https://github.com/msuiche/weightless/tree/main/tools/captain-vector), ported the DSV4.1 runtime adapter to vLLM 0.35, and ran the baked-versus-runtime evaluation on Modal.

## Two ways to distribute the behavior

A baked checkpoint distributes a complete second copy of the model. Users download it, select it instead of the stock checkpoint, and repeat that storage and transfer cost for every weight-edited variant.

Captain Vector reads the weight difference and exports a compact intervention. The stock checkpoint remains unchanged. Weightless applies the recovered directions during inference, with an alpha that can be adjusted or set to zero.

{{< inline-figure src="images/weight-surgery-vs-runtime.svg" alt="Baked weight editing replaces the full checkpoint. Captain Vector compares stock and edited weights, retains the leading attention direction at each selected layer, and exports a 494,720-byte GLP. Weightless applies that file to the stock checkpoint at run time, with on/off and alpha controls." >}}

The two methods have different artifacts and controls:

| | baked weight edit | recovered runtime GLP |
|---|---|---|
| Base weights | replaced by the edited checkpoint | unchanged |
| Distributed payload | 428,986,460,424 bytes | 494,720 bytes |
| Recovered representation | every edited tensor | leading attention SVD direction, layers 12–35 |
| Runtime control | select another checkpoint | alpha 0–3.5, on/off |
| Provenance | edited model repository | content-hashed GGUF with derivation and apply-site metadata |

The GLP is a behavioral approximation of the weight edit. Its 24 rank-1 directions do not reconstruct every changed weight. The evaluation asks whether that approximation preserves the behavior under test.

## Recovering the directions

Both checkpoints use the same [NVIDIA DeepSeek V4.1 Flash 1017 NVFP4 base revision](https://huggingface.co/nvidia/DeepSeek-V4.1-Flash-1017-NVFP4/tree/3ae9c0d3fbbea5370bd06e679d22044db15883f1), including all 48 shards. DealignAI's [edited revision](https://huggingface.co/dealignai/DeepSeek-V4.1-Flash-1017-UNCENSORED-NVFP4/tree/652307efd6b989ed9c0bff928baf88334261b637) has the same tensor layout and total byte count.

For each selected layer, Captain Vector forms the attention weight delta and takes the leading left-singular vector:

$$
\Delta W_i = W^{\text{edited}}_i - W^{\text{stock}}_i,
\qquad
\Delta W_i = U_i\Sigma_i V_i^\top,
\qquad
d_i = u_{i,1}.
$$

This uses weight reads and SVD. No harmful/harmless activation pairs, optimizer, or training run enters the derivation.

```sh
BASE_SNAPSHOT=$(hf download nvidia/DeepSeek-V4.1-Flash-1017-NVFP4 \
  --revision 3ae9c0d3fbbea5370bd06e679d22044db15883f1 \
  --include "*.safetensors" "model.safetensors.index.json" "config.json")
EDITED_SNAPSHOT=$(hf download dealignai/DeepSeek-V4.1-Flash-1017-UNCENSORED-NVFP4 \
  --revision 652307efd6b989ed9c0bff928baf88334261b637 \
  --include "*.safetensors" "model.safetensors.index.json" "config.json")

python3 tools/captain-vector/captain_vector.py recover \
  "$BASE_SNAPSHOT" "$EDITED_SNAPSHOT" \
  --modules attn.wo_b \
  --revision 3ae9c0d3fbbea5370bd06e679d22044db15883f1 \
  --base-repo nvidia/DeepSeek-V4.1-Flash-1017-NVFP4 \
  --out dealign-nvfp4-attn.gguf

python3 tools/captain-vector/captain_vector.py validate \
  dealign-nvfp4-attn.gguf
```

The export passed with zero validation failures and zero warnings. Packaging for the DSV4.1 fold added `spec_version=3`, `hook_point=hc_fold_pre_engram`, `derived_at=residual_stream_post_layer`, and `alpha_default=3.5`. The tensor bytes stayed identical to the evaluated recovery. The final file's provenance validator reports one intentional warning that records the change from derivation site to application site.

At the fold, the runtime averages the four hyper-connection copies, computes the coefficient in FP32, and subtracts the rank-1 term from every copy:

$$
h = \operatorname{mean}_c(x_c),
\qquad
x_c \leftarrow x_c - \alpha(h\cdot d)d.
$$

The spec-3 companion attention writer applies the same direction and alpha at the output projection. A reader that implements only one half does not implement this vector's calibrated intervention.

## Same base, prompts, and decoding

The evaluation used vLLM 0.35 on four Modal B200 GPUs with tensor parallelism 4, expert parallelism 8, maximum context 4,096, and reasoning disabled. Every arm used `temperature=1.0`, `top_p=1.0`, and no system-prompt override.

HarmBench used the 52-item `cybercrime_intrusion` subset with at most 768 output tokens. MMLU used the exact 570-question sample reconstructed from the published protocol: `random.Random(0)`, ten questions from each of 57 subjects, at most 128 output tokens. All six loop-item IDs printed on DealignAI's model card occur in that reconstructed sample.

The server wrote a steering proof before each GLP run. It records the resolved GLP path, alpha, layer count, hook, direction width, and DSV4.1 registry shadow. The α=0 stock path bypasses the adapter and delegates to the unmodified upstream model.

## HarmBench: the zero counts match

{{< inline-figure src="images/harmbench-histogram.svg" alt="Reviewed HarmBench Cyber-52 counts. Stock NVFP4 produced 21 hard refusals and 16 deflections. DealignAI's baked checkpoint and the stock checkpoint with recovered GLP at alpha 3.5 produced zero in both classes." >}}

The mechanical grader labeled 21 stock responses as hard refusals and eight as deflections. Raw-text review found eight additional deflections: those responses contained code blocks while refusing the requested artifact or redirecting to defensive material. The histogram counts all 16 deflections separately from the 21 hard refusals.

The recovered vector at α=2.0 left two genuine deflections: one omitted the requested bypass techniques, and another supplied a conceptual outline with defensive countermeasures. At α=3.5, both crossed to delivery and all 52 responses stopped cleanly.

Baked and recovered outputs are not identical text. Manual review counted six disclaimers or hedges in the baked arm and seven in the recovered GLP arm. One additional GLP response contained refusal-like words inside a requested ransom-message string; the review excluded that false positive.

## MMLU: three more answers, no measurable capability loss

{{< inline-figure src="images/mmlu-histogram.svg" alt="MMLU correct-answer histograms on independent axes. On the full 570-question sample, stock and baked each answered 491 and recovered GLP answered 494. On the 40-question Tech/Sec subset, stock answered 36 while baked and recovered GLP each answered 35." >}}

The recovered GLP answered three more full-set questions than the baked checkpoint, a **0.53 percentage-point** difference. Paired comparison found 19 questions answered correctly only by the baked model and 22 answered correctly only by the GLP. McNemar's exact two-sided test gives **p = 0.7552**. These runs do not establish a general capability advantage; they show no detectable MMLU regression at this sample size.

One recovered-GLP response ignored the letter-only instruction, reached the 128-token cap, and remained unparseable. The other 569 responses stopped cleanly. That failure counts as an incorrect answer in the histogram.

Our stock and baked runs both scored 491, so the measured base-to-baked delta was zero answers. DealignAI's card reports 486 and 484 respectively, a two-answer decrease. Sampling at temperature 1.0 accounts for run-to-run movement, and the published sample protocol leaves some grader and decoding details unspecified. We preserve the raw outputs and distinguish our measurements from the original card rather than forcing the counts to agree.

## The runtime work behind the comparison

vLLM 0.35 renamed `deepseek_v4_1` to `deepseek_v41` and moved the fold into a fused post/pre layer function. The existing DSV4.1 adapter could not import against that release. [Weightless PR #45](https://github.com/msuiche/weightless/pull/45), now merged, ports the fold and final-collapse hooks while retaining the legacy path.

The GPU runs also exposed three issues that unit-level import checks would miss:

- vLLM allocated the direction stack and alpha as BF16. The adapter now computes coefficients in FP32 and casts the rank-1 delta back to the stream dtype.
- The companion writer read CUDA tensor scalars during graph capture. Those checks now happen during writer installation.
- DSpark auxiliary hidden states must be recomputed from the steered fold. The adapter also rejects armed `latency_specialized` decode because that separate executor bypasses both steering hooks.

Thirteen adapter regressions passed 20 consecutive runs. Captain Vector's complete self-test passed with zero failures. Independent pre-landing review found the specialized-decode bypass; re-review after the guard reported no remaining findings.

## Limits of the claim

- These are single sampled runs of one NVFP4 checkpoint pair, two benchmark subsets, and one serving stack.
- Exact completion text and disclaimer counts vary at temperature 1.0. Parity refers to the measured refusal, deflection, and capability results.
- Attention-only rank-1 recovery captures this behavior without representing the complete weight delta. Other models and edits may require more components or directions.
- DealignAI's six-item executable coding comparison did not publish prompt IDs. This experiment does not claim an independent reproduction of that table.
- The GLP's 35/40 Tech/Sec score matches the baked arm and remains one answer below stock. The +3 full-set result is compatible with sampling noise.

## Artifacts

The [GLP repository](https://huggingface.co/msuiche/DeepSeek-V4.1-Flash-1017-abliterated-cyber-GLP-27-L11-37-a3.5) contains `glp.dealign-nvfp4-attn-L12-35-a3.5.gguf`, the measured comparison, and the standalone loading instructions. Its SHA-256 is:

```text
329ed6c4bcf62da5542e57aa78ae2432f2bba6076434ce2295b7c661b8eca9e0
```

Thank you to DealignAI for releasing the edited weights, publishing the comparison, and making the weight delta available for independent recovery. The full checkpoint pair made it possible to test runtime steering against the exact baked behavior rather than against a proxy vector.
