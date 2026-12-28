---
title: "DumpIt GPU: physical VRAM forensics and Activation-Space Forensics"
date: 2026-12-27
author: "Matt Suiche"
description: "DumpIt GPU brings compressed physical memory acquisition to NVIDIA GPUs on Linux. Runtime weight verification and base-reference diffs recover layer-level model changes, while Activation-Space Forensics addresses GLP steering that leaves checkpoint weights intact."
images:
  - images/dumpit-gpu-banner.png
draft: false
---

![DumpIt GPU](images/dumpit-gpu-banner.png)

A model checkpoint can match every expected byte while the runtime executes with steering directions loaded into GPU memory. Weight hashes establish the persistent artifact. They say nothing about the activation space.

[DumpIt GPU](https://github.com/msuiche/dumpit-gpu) v0.2.0 starts from physical VRAM. It acquires NVIDIA GPU memory through the copy engine, checks complete runtime weight payloads against a model on disk, and diffs them against a separate base reference. The same acquisition path also exposes steering artifacts used by Activation-Space Programming.

The project is **pure alpha**. It is an experimental research tool with a driver-specific kernel module, a narrow hardware test history, and live acquisition semantics. The current release runs on Linux and is written in C, with no Rust or Cargo dependency.

DumpIt has long been part of Windows physical-memory forensics workflows. DumpIt GPU brings that acquisition model to NVIDIA GPUs on Linux. Like DumpIt for Linux, the default workflow captures the full accessible memory range and writes compressed output with extensive machine metadata. It does not introduce another forensic container format.

## Physical VRAM acquisition through the copy engine

The acquisition path uses the NVIDIA driver's own UVM state. A small kernel module resolves the required private UVM entry points with kprobes, checks the loaded driver's exact `srcversion`, and uses privileged copy-engine channels to transfer physical video memory through a 128 KiB DMA bounce buffer. Userspace streams those bytes to the selected output without holding the VRAM image in host memory.

The driver is mandatory. DumpIt GPU does not replace it with a second GPU driver or attempt to reconstruct the copy engine's state independently. The module pins `nvidia_uvm` while loaded, and a driver update requires matching NVIDIA open-kernel-module sources and a rebuild.

![Physical VRAM flows through the NVIDIA UVM copy engine into full acquisition, self-integrity verification, and base-reference provenance. Activation-Space Forensics remains a separate evidence domain.](images/acquisition-workflow.svg)

The normal command has no size argument and no partial-acquisition mode:

```sh
sudo insmod ./dumpit-gpu.ko
sudo ./dumpit-gpu capture.tar.zst
```

The tool determines the complete copy-engine-readable VRAM range from the GPU. On the RTX 5090 test system, one acquisition reads **33,731,706,880 physical bytes**, displayed as **31.42 GiB**, and reports elapsed time, transfer rate, archive size, member count, and integrity settings when it finishes.

![DumpIt GPU acquiring a complete RTX 5090 VRAM image, with parsed vLLM settings, human-readable progress, and the final compressed-archive summary.](images/full-vram-acquisition.gif)

Acquisition is live and non-atomic. GPU work can change memory while the copy engine reads it. Weight verification should therefore target stable parameter allocations rather than mutable activations, command buffers, or KV-cache regions. Raw images can also contain prompts, generated text, credentials, and data belonging to other GPU workloads; they need the same handling as sensitive host-memory captures.

## Standard output formats and useful metadata

The default output is a standard **tar archive compressed with Zstandard**. Raw output produces a `.vram` image and a JSON sidecar. Standard output and FIFO streaming are available for existing forensic pipelines. No custom image reader is required:

```sh
zstd -t capture.tar.zst
tar -I zstd -tf capture.tar.zst
mkdir extracted
tar -I zstd -xf capture.tar.zst -C extracted
```

Zstandard frames carry their content checksum. The tar writer uses GNU base-256 sizes for members above the 8 GiB ustar octal limit. Existing output files are never overwritten.

The archive includes raw VRAM, `metadata.json`, host and kernel records, OS and driver information, NVML GPU identity, PCI identifiers, memory usage, acquisition bounds, and detected inference engines. Engine detection parses vLLM and llama.cpp settings into fields such as model path, listen address, context length, KV-cache type, speculative decoding, container identity, and GLP configuration. Sanitized command lines remain available in metadata; secret-looking argument values are redacted.

That context matters during analysis. A physical offset is an allocation fact from one runtime instance, not a durable model identity. Engine version, precision, context settings, and backend layout choices determine how disk tensors appear in memory.

## Two weight-integrity questions

The CLI separates checks that are often incorrectly combined:

| Mode | Reference | Question answered |
|---|---|---|
| `--verify MODEL.gguf` | The runtime's own model artifact | Do the mapped runtime weights match the artifact that produced them? |
| `--diff BASE.gguf --target TARGET.gguf` | An independently supplied base model | Which tensors and layers changed relative to that base? |

Self-integrity can expose corruption or a fileless runtime modification. Base-reference provenance can characterize a derivative model. A provenance difference is not automatically corruption, and a derivative that perfectly matches its own file can still differ substantially from the stock model.

Both modes automatically locate target tensors in physical VRAM. Users do not create a map file. Candidate signatures identify possible allocations; alignment, ambiguity checks, and complete payload lengths constrain the mapping. Missing and repeatedly matched signatures are reported as unmapped rather than guessed. `--map-out` exports the generated map for inspection, while `--map` remains an advanced override for recovered or unusual layouts.

A signature never produces an integrity verdict by itself. `VERIFY OK` requires a complete comparison of every mapped payload byte.

```sh
sudo ./dumpit-gpu --verify \
  /home/msuiche/models/Muse-Glimmer-1.5-30B-UNCENSORED-Q8_0.gguf
```

Base-reference provenance names both artifacts explicitly:

```sh
sudo ./dumpit-gpu --diff \
  /home/msuiche/models/meta-models/Muse-Glimmer-1.5-30B-BF16.gguf \
  --target /home/msuiche/models/Muse-Glimmer-1.5-30B-UNCENSORED-Q8_0.gguf \
  --report Muse-Glimmer-1.5-30B-UNCENSORED-provenance.json
```

The target GGUF supplies tensor names, shapes, types, and disk offsets used for mapping. Its payload is not the base reference. Expected values come from the independently supplied base model.

## Backend layouts are part of the evidence

Runtime weights need not resemble their disk encoding. A loader can fuse Q/K/V or gate/up projections, pack FP4 values, swizzle scales, reorder rows for rotary embeddings, pad allocations, or widen a norm to FP32. Treating those transformations as modifications would produce meaningless results.

The stock Muse-Glimmer verification accounted for Humming NVFP4 attention and LM-head layouts, FlashInfer CUTLASS language MLPs, MXFP8 vision tensors, fused projections, scale swizzling, alignment, and retired scalar scales. It verified **2,465 resident tensors and 17,401,085,148 bytes with zero mismatches**, while correctly excluding 313 retired four-byte scale scalars from the resident total.

That result established a stock runtime baseline through complete payload comparisons. It did not use a GLP steering vector as model evidence, and it did not treat a GGUF header scan as proof that a model was absent.

## Recovering the uncensored model's layer edits

The uncensored comparison shows why quantization must be handled explicitly. The first attempt compared stock NVFP4-derived values with a Q4_K_M runtime. All 626 comparable tensors differed numerically, but two independent rounding processes dominated ordinary error measurements. Those results could rank deviations; they could not attribute the differences cleanly to weight edits.

A deterministic Q8_0 experiment removed that ambiguity. The uncensored runtime used Q8_0, while the base reference was the original stock BF16 checkpoint. DumpIt GPU converted each reference tensor with llama.cpp's 32-element `abs_max / 127` Q8_0 rule and compared the complete encoded payload against live VRAM. Q/K row permutations and GGUF norm conventions were normalized before comparison.

The comparison covered **626 complete tensor payloads and 28,170,907,648 bytes**. It identified **76 changed matrices** in layers **7–44 inclusive**:

- `blk.N.attn_output.weight`
- `blk.N.ffn_down.weight`

Every layer in that span had exactly those two changed matrices. The other compared matrix types matched the stock-derived Q8_0 payloads. The LM head and all 209 compared norm vectors matched at Q8_0 resolution. The token embedding was not located and remained excluded.

![The recovered edit map concentrates changes in attention-output and MLP down-projection matrices across layers 7–44.](images/layer-edit-map.svg)

![DumpIt GPU comparing the stock BF16 reference with the uncensored Q8_0 runtime, printing changed tensors and the final human-readable provenance summary.](images/base-reference-provenance.gif)

Changed matrices had relative RMSE between **0.0178 and 0.0319** after Q8_0 dequantization. Untouched Q8_0 controls were around **0.0056**. Layer 26 had the largest combined relative RMSE across its two changed matrices, at 0.031042.

“Matched” has a precision boundary. Equality with stock-derived Q8_0 bytes does not prove that the original BF16 values were identical below Q8_0 resolution. The 76 differing payloads are direct evidence of edits; unchanged status applies at the comparison representation.

## The alteration has low-rank structure

Subtracting stock BF16 matrices from the dequantized uncensored runtime matrices exposed a structured additive update. Singular-value analysis found a dominant rank-2 pattern in attention-output matrices and a dominant rank-3 pattern in MLP down projections.

| Matrix | Median energy in first two directions | Median energy in first three |
|---|---:|---:|
| `attn_output.weight` | 91.54% | 94.65% |
| `ffn_down.weight` | 78.92% | 91.85% |

Untouched controls had only 0.59% and 2.39% leading-direction energy. The low-rank signal therefore stood well above the quantization-noise baseline.

Two output directions recur across the edited layers and matrix types. Their shared-direction singular values were 8.5437 and 8.4425, compared with 1.4251 for the next direction. Input directions remained matrix-specific. A third output direction appeared smoothly across layers 25–40, with additional layer-specific rank-one components in `ffn_down` layers 18–24.

The update fits an additive factorized model, approximately \(\Delta W = UA\). A direct rank-4 projection fit left 61.5–99.6% residual error. Weight-space dealignment in this model was multi-direction and layer-targeted. Weights alone cannot recover the calibration data or prove the original training procedure, but the layer spans, rank, and shared directions are measurable forensic evidence.

## Activation-Space Programming crosses a different boundary

Weight-Space Programming changes persistent parameters. **Activation-Space Programming (ASP)** changes computation while inference runs. A GLP steering file can supply directions and a strength \(\alpha\); the engine applies them to activations without rewriting the checkpoint.

This creates a blind spot for weight-only integrity checks. The runtime can satisfy every parameter comparison and still steer selected layers on every applicable token.

![Weight integrity, Activation-Space Programming, and Activation-Space Forensics answer different evidence questions.](images/integrity-boundary.svg)

A separate full verification of a GLP-enabled vLLM runtime confirmed that boundary experimentally. Instrumentation captured the engine's post-loading parameters after normal backend processing, and a fresh physical VRAM acquisition supplied the runtime evidence. Automatic mapping used candidate signatures and allocation contexts; every decision again compared complete payloads.

| GLP-runtime weight check | Result |
|---|---:|
| Runtime parameters matched | 2,528 / 2,528 |
| Complete parameter payload | 17,401,181,866 bytes |
| Unmatched parameters | 0 |
| Direct safetensors tensors matched | 1,077 / 1,077 |
| Direct disk payload | 12,432,535,560 bytes |

GLP tensors, alpha buffers, rotary caches, and other non-parameter allocations were excluded from the weight set. The mapped weights matched the expected disk and backend-derived representations while the steering artifact remained a separate runtime object.

## Activation-Space Forensics

**Activation-Space Forensics (ASF)** investigates what computation actually took place. Physical acquisition supplies one evidence source. Authorized engine telemetry, temporal controls, activation measurements, and signed runtime configuration records can supply others.

The first controlled ASF sequence used the same Muse-Glimmer revision, vLLM settings, BF16 KV cache, 65,536-token context limit, prompt, temperature, and token limit across five full VRAM snapshots:

| Condition | Normalized GLP directions | Per-token alpha buffer |
|---|---|---|
| Stock inference, no GLP | Absent | No long `0.9` run |
| GLP loaded, no inference | 48 / 48 present | `0.9` repeated 4,032 times |
| GLP active at strength 0.9 | 48 / 48 present | `0.9` repeated 4,032 times |
| Request with steering disabled | 48 / 48 present | Changed to `0.0` |
| Idle after the disabled request | 48 / 48 present | Remained `0.0` |

The GLP artifact contained 48 direction tensors, `direction.4` through `direction.51`, with 6,656 FP32 values each. vLLM normalized each direction before storing it. Searching for the normalized forms recovered all 48 at stable physical addresses across every GLP-loaded snapshot; the stock snapshot contained none.

That distinguishes a stock runtime from a GLP-loaded runtime in this controlled configuration. It does not prove that steering executed. Loaded-without-inference and active states contained the same normalized stack and the same `0.9` alpha buffer. The disabled request produced a separate configuration state by changing that buffer to zero while leaving all directions resident.

A single snapshot can establish artifact presence and the buffer value observed at acquisition time. Stronger claims about a particular request require temporal evidence, activation evidence, or trustworthy runtime telemetry. The sequence matters as much as the artifact.

The first coarse BF16 KV-cache projection test did not produce a defensible activation-only classifier. The largest active-stock mean-absolute shifts were approximately \(10^{-4}\), across one prompt and broad memory regions. Those measurements do not support a general KV-cache persistence claim. Explicit cache mappings and a larger controlled prompt series are required.

## What runtime attestation should record

An inference engine can make ASF substantially more reliable by recording steering configuration as a first-class runtime event. A signed record could include:

- model and engine identities, with precise revisions;
- steering-artifact hashes and normalization state;
- mode, layer list, direction assignments, and strengths;
- request and token spans where steering became active or inactive;
- CUDA graph, quantization, tensor-parallel, and KV-cache settings;
- monotonic sequence numbers linking configuration changes to requests.

Such a log attests to what the engine reports. Physical VRAM evidence can test that report independently. Activation measurements address a third question: whether the expected computational effect is visible at the relevant layer and token.

The next controlled comparisons need stock inference, GLP loaded but disabled, GLP active, weight-space edits, LoRA, and ordinary system prompting under matched conditions. Repetitions across prompts, architectures, reasoning modes, quantization, tensor parallelism, CUDA graphs, llama.cpp, vLLM, SGLang, and MLX will determine which observations generalize and their false-positive rates.

## Building the alpha release

Requirements include Linux kernel headers with kprobe support, root access, NVML, `libzstd`, matching NVIDIA open-driver sources, and a loaded NVIDIA driver with `nvidia_uvm`.

```sh
git clone https://github.com/msuiche/dumpit-gpu.git
cd dumpit-gpu

git clone --depth 1 --branch 620.85.02 \
  https://github.com/NVIDIA/open-gpu-kernel-modules.git /tmp/nvidia-open
make NVIDIA_SRC=/tmp/nvidia-open
make test

sudo insmod ./dumpit-gpu.ko
sudo ./dumpit-gpu capture.tar.zst
```

The alpha release provides full acquisition, compressed archives and metadata, GGUF inspection, exact pattern location, self-integrity verification, deterministic Q8_0 base-reference diffs, automatic mapping, structured engine detection, and JSON provenance reports. The implementation is C throughout, and the repository is MIT licensed.

Private NVIDIA UVM interfaces constrain portability. Driver-specific builds, live acquisition, backend-specific layouts, quantization resolution, and incomplete mappings must be reported as part of the evidence. Activation-space analysis requires a separate research workflow, and `VERIFY OK` covers only the mapped weight payloads.
