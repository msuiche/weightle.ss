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

A model checkpoint can match every expected byte while steering directions resident in GPU memory alter its runtime behavior. Hashing weights verifies the persistent artifact; it reveals nothing about the activation space.

[DumpIt GPU](https://github.com/msuiche/dumpit-gpu) v0.2.0 acquires physical VRAM on NVIDIA GPUs through the copy engine. It compares complete runtime weight payloads with the model on disk or diffs them against an independently supplied base reference. These acquisitions can also reveal steering artifacts associated with Activation-Space Programming.

The project is **pure alpha**. This experimental research tool depends on a driver-specific kernel module, has a narrow hardware test history, and acquires live memory. The current Linux release is written in C and has no Rust or Cargo dependency.

DumpIt has long supported Windows physical-memory forensics. DumpIt GPU applies that acquisition model to NVIDIA GPUs on Linux. Like DumpIt for Linux, its default workflow captures the full accessible memory range and writes compressed output with extensive machine metadata. It does not introduce another forensic container format.

## From avoiding GPU memory to acquiring it

In 2007, DumpIt—then called `win32dd`—improved on linear physical-memory acquisition by respecting the physical address map. Naive linear reads could enter unmapped regions or device memory-mapped I/O apertures, including GPU address space, hanging or crashing the machine being acquired.

`win32dd` consulted `MmGetPhysicalMemoryRanges()` and `MmPhysicalMemoryBlock` range information to skip those holes and device MMIO regions. It wrote valid physical RAM pages to a Microsoft Crash Dump (`.dmp`) or a raw image, recognizing that some physical addresses were unsafe to read. Avoiding the GPU aperture prevented side effects and stalled acquisitions.

DumpIt GPU deliberately inverts that targeting decision. Device memory that host-RAM acquisition had to avoid becomes the evidence source. Acquisition remains bounded by the NVIDIA driver's copy-engine-readable range, with no blind linear walk across physical addresses.

The related paper [“Correlating RAM and VRAM for Structured NVIDIA GPU Memory Forensics”](https://www.linkedin.com/posts/christopher-bowen-1aa485237_dfir-memoryforensics-gpu-activity-7542677946931519488-1OjO), by Christopher Bowen, Golden Richard III, Andrew Case, and James Ghawaly, has been accepted to **DFRWS EU 2027 in Edinburgh, March 30–April 2**. Their approach correlates RAM and VRAM images to reconstruct per-process GPU address spaces, walk GPU page tables offline, and attribute allocations such as LLM weights and KV cache to their owning processes.

## Physical VRAM acquisition through the copy engine

DumpIt GPU acquires memory through the NVIDIA driver's own UVM state. A small kernel module uses kprobes to resolve the required private UVM entry points, verifies the loaded driver's exact `srcversion`, and transfers physical video memory over privileged copy-engine channels through a 128 KiB DMA bounce buffer. Userspace streams those bytes to the selected output without holding the VRAM image in host memory.

The NVIDIA driver is mandatory. DumpIt GPU does not install a second GPU driver or independently reconstruct the copy engine's state. The module pins `nvidia_uvm` while loaded; each driver update requires matching NVIDIA open-kernel-module sources and a rebuild.

{{< dumpit-diagram src="images/acquisition-workflow.svg" >}}

The normal capture command takes no size argument and offers no partial-acquisition mode:

```sh
sudo insmod ./dumpit-gpu.ko
sudo ./dumpit-gpu capture.tar.zst
```

The tool queries the GPU for the complete copy-engine-readable VRAM range. On the RTX 5090 test system, one acquisition reads **33,731,706,880 physical bytes**, displayed as **31.42 GiB**, then reports elapsed time, transfer rate, archive size, member count, and integrity settings.

![DumpIt GPU acquiring a complete RTX 5090 VRAM image, with parsed vLLM settings, human-readable progress, and the final compressed-archive summary.](images/full-vram-acquisition.gif)

Acquisition is live and non-atomic: GPU work can modify memory while the copy engine reads it. Weight verification should therefore target stable parameter allocations rather than mutable activations, command buffers, or KV-cache regions. Raw images can also contain prompts, generated text, credentials, and data belonging to other GPU workloads. They require the same handling as sensitive host-memory captures.

## Standard output formats and useful metadata

The default output is a standard **tar archive compressed with Zstandard**. Raw output consists of a `.vram` image and a JSON sidecar. Standard output and FIFO streaming integrate with existing forensic pipelines, and no custom image reader is required:

```sh
zstd -t capture.tar.zst
tar -I zstd -tf capture.tar.zst
mkdir extracted
tar -I zstd -xf capture.tar.zst -C extracted
```

Zstandard frames carry content checksums. The tar writer uses GNU base-256 sizes for members above the 8 GiB ustar octal limit and never overwrites existing output files.

The archive includes raw VRAM, `metadata.json`, host and kernel records, OS and driver information, NVML GPU identity, PCI identifiers, memory usage, acquisition bounds, and detected inference engines. Engine detection parses vLLM and llama.cpp settings into fields such as model path, listen address, context length, KV-cache type, speculative decoding, container identity, and GLP configuration. Sanitized command lines remain available in metadata; secret-looking argument values are redacted.

These records give physical offsets their runtime context. An offset describes an allocation in one runtime instance and cannot serve as a durable model identity. Engine version, precision, context settings, and backend layout choices determine how disk tensors appear in memory.

## Two weight-integrity questions

The CLI keeps two checks distinct:

| Mode | Reference | Question answered |
|---|---|---|
| `--verify MODEL.gguf` | The runtime's own model artifact | Do the mapped runtime weights match the artifact that produced them? |
| `--diff BASE.gguf --target TARGET.gguf` | An independently supplied base model | Which tensors and layers changed relative to that base? |

Self-integrity can expose corruption or a fileless runtime modification. Base-reference provenance can characterize a derivative model. A provenance difference need not indicate corruption; a derivative can match its own file exactly while differing substantially from the stock model.

Both modes locate target tensors automatically in physical VRAM, without a user-created map file. Candidate signatures identify possible allocations; alignment, ambiguity checks, and complete payload lengths constrain the mapping. The tool reports missing and repeatedly matched signatures as unmapped instead of guessing. `--map-out` exports the generated map for inspection, while `--map` provides an advanced override for recovered or unusual layouts.

Signatures locate candidates; they cannot establish integrity. `VERIFY OK` requires a complete comparison of every mapped payload byte.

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

The target GGUF supplies the tensor names, shapes, types, and disk offsets used for mapping. Its payload does not serve as the base reference; all expected values come from the independently supplied base model.

## Backend layouts are part of the evidence

Runtime layouts often differ from disk encoding. A loader can fuse Q/K/V or gate/up projections, pack FP4 values, swizzle scales, reorder rows for rotary embeddings, pad allocations, or widen a norm to FP32. Classifying those transformations as modifications would make the comparison meaningless.

The stock Muse-Glimmer verification accounted for Humming NVFP4 attention and LM-head layouts, FlashInfer CUTLASS language MLPs, MXFP8 vision tensors, fused projections, scale swizzling, alignment, and retired scalar scales. It verified **2,465 resident tensors and 17,401,085,148 bytes with zero mismatches**, correctly excluding 313 retired four-byte scale scalars from the resident total.

Complete payload comparisons established the stock runtime baseline. The analysis did not use a GLP steering vector as model evidence or treat a GGUF header scan as proof that a model was absent.

## Recovering the uncensored model's layer edits

The experiment uses [dealignai's Muse-Glimmer-1.5-30B-UNCENSORED-GGUF](https://huggingface.co/dealignai/Muse-Glimmer-1.5-30B-UNCENSORED-GGUF) to emulate a runtime with altered weights: uncensoring was already baked into the checkpoint before loading. The inference engine did not rewrite the model in memory, and the analysis makes no such claim. Physical acquisition tests whether those persistent edits can be recovered from VRAM and attributed to individual layers using the stock BF16 reference.

The uncensored comparison required explicit handling of quantization. The first attempt compared stock NVFP4-derived values with a Q4_K_M runtime. All 626 comparable tensors differed numerically, and two independent rounding processes dominated ordinary error measurements. The results could rank deviations, but they could not attribute the differences cleanly to weight edits.

A deterministic Q8_0 experiment removed that ambiguity. The uncensored runtime used Q8_0, while the base reference was the original stock BF16 checkpoint. DumpIt GPU converted each reference tensor with llama.cpp's 32-element `abs_max / 127` Q8_0 rule and compared the complete encoded payload against live VRAM. Before comparison, it normalized Q/K row permutations and GGUF norm conventions.

Across **626 complete tensor payloads and 28,170,907,648 bytes**, the comparison identified **76 changed matrices** in layers **7–44 inclusive**:

- `blk.N.attn_output.weight`
- `blk.N.ffn_down.weight`

Every layer in that span had exactly those two changed matrices. All other compared matrix types matched the stock-derived Q8_0 payloads. At Q8_0 resolution, the LM head and all 209 compared norm vectors matched. The token embedding was not located and remained excluded.

{{< dumpit-diagram src="images/layer-edit-map.svg" >}}

![DumpIt GPU comparing the stock BF16 reference with the uncensored Q8_0 runtime, printing changed tensors and the final human-readable provenance summary.](images/base-reference-provenance.gif)

After Q8_0 dequantization, changed matrices had relative RMSE between **0.0178 and 0.0319**. Untouched Q8_0 controls measured around **0.0056**. Layer 26 had the largest combined relative RMSE across its two changed matrices, at 0.031042.

“Matched” describes equality only at the comparison's precision. Equality with stock-derived Q8_0 bytes does not prove that the original BF16 values were identical below Q8_0 resolution. The 76 differing payloads are direct evidence of edits; unchanged status applies only at the comparison representation.

## The alteration has low-rank structure

Subtracting stock BF16 matrices from the dequantized uncensored runtime matrices revealed a structured additive update. Singular-value analysis identified a dominant rank-2 pattern in attention-output matrices and a dominant rank-3 pattern in MLP down projections.

| Matrix | Median energy in first two directions | Median energy in first three |
|---|---:|---:|
| `attn_output.weight` | 91.54% | 94.65% |
| `ffn_down.weight` | 78.92% | 91.85% |

By comparison, untouched controls had only 0.59% and 2.39% leading-direction energy, well below the low-rank signal and consistent with the quantization-noise baseline.

Two output directions recur across the edited layers and matrix types. Their shared-direction singular values were 8.5437 and 8.4425, compared with 1.4251 for the next direction. Input directions remained matrix-specific. A third output direction emerged gradually across layers 25–40, with additional layer-specific rank-one components in `ffn_down` layers 18–24.

The update fits an additive factorized model, approximately \(\Delta W = UA\). A direct rank-4 projection fit left 61.5–99.6% residual error. Weight-space dealignment in this model spans multiple directions and selected layers. Weights alone cannot recover the calibration data or prove the original training procedure; the layer spans, rank, and shared directions remain measurable forensic evidence.

## Why VRAM belongs in the inference threat model

The uncensored checkpoint is an example of **Weight-Space Programming**: its modifications were baked into the persistent model artifact before inference. The runtime diff exposes those modifications from VRAM and attributes them to specific layers.

Inference engineers need a threat model that includes memory-resident assets. VRAM can hold proprietary weights, prompts and KV cache, and steering artifacts. Host compromise, a malicious driver or kernel module, and unsafe GPU sharing can expose those assets independently of filesystem permissions or checkpoint hashes. Runtime extraction can target weights directly while the model serves requests.

For established and new labs, weight theft can disclose valuable intellectual property, training investment, and unpublished capabilities. A compromise involving models used in sensitive government, defense, or critical-infrastructure work can become a national-security concern. Attackers already understand the value of runtime assets; defenders should assume that adversaries understand extraction from inference infrastructure at least as well as the teams deploying it.

GPU memory forensics gives those teams a way to test their assumptions: inventory the running engine, verify parameter integrity, compare against a base model, recover steering artifacts, and assess what a memory disclosure would contain. These measurements complement access control, driver hardening, tenant isolation, secure teardown, and signed runtime attestation.

## Activation-Space Programming crosses a different boundary

Weight-Space Programming changes persistent parameters. **Activation-Space Programming (ASP)** changes computation during inference. A GLP steering file can supply directions and a strength \(\alpha\), which the engine applies to activations without rewriting the checkpoint. The [Model Internals](https://x.com/msuiche/status/2136285152754229595) book explores these model-internal mechanisms and Activation-Space Programming in greater depth.

### Dissect residual streams before steering them

ASP and ASF both require a precise account of where an activation lives. For layer \(l\) and token \(t\), record the residual vector \(h_{l,t}\), its dtype and hidden size, the hook position, and the token's provenance. A steering direction has meaning only in the space for which it was learned. For a projection \(h' = h - \alpha(h \cdot d)d\), investigators can compare \(h \cdot d\) between steered and control runs to test whether the intended computational effect occurred at that hook.

Multimodal architectures add several distinct streams. A vision encoder processes image features, a projector maps those features into the language model's hidden space, and the decoder combines text and image-derived tokens. Cross-attention can introduce additional key/value state with different dimensions and ownership. A direction learned in one of these spaces cannot be applied to another by tensor index alone.

Dissection therefore starts with an architecture and token map: vision block, projector stage, decoder layer, text token, image token, video frame, crop, and position. Calibration should use paired image-and-text inputs and report measurements per layer and modality. A direction estimated from text activations needs separate validation before it is applied to image-derived residuals.

ASF needs the same attribution. A weight snapshot cannot establish that a residual intervention occurred. Investigators need authorized hooks or mapped transient buffers, timestamps, and steered-versus-control comparisons of residual projections, downstream activations, or KV state. Multimodal evidence should name the encoder, projector, or decoder layer and the token modality involved in each measurement.

Weight-only integrity checks consequently have a blind spot: the runtime can satisfy every parameter comparison and still steer selected layers on every applicable token.

{{< dumpit-diagram src="images/integrity-boundary.svg" >}}

A separate full verification of a GLP-enabled vLLM runtime tested that boundary experimentally. Instrumentation captured the engine's post-loading parameters after normal backend processing, and a fresh physical VRAM acquisition supplied the runtime evidence. Automatic mapping combined candidate signatures with allocation contexts; every verdict again required complete payload comparisons.

| GLP-runtime weight check | Result |
|---|---:|
| Runtime parameters matched | 2,528 / 2,528 |
| Complete parameter payload | 17,401,181,866 bytes |
| Unmatched parameters | 0 |
| Direct safetensors tensors matched | 1,077 / 1,077 |
| Direct disk payload | 12,432,535,560 bytes |

GLP tensors, alpha buffers, rotary caches, and other non-parameter allocations were excluded from the weight set. Every mapped weight matched the expected disk and backend-derived representations while the steering artifact remained resident as a separate runtime object.

## Activation-Space Forensics

**Activation-Space Forensics (ASF)** investigates what computation actually took place. Physical acquisition supplies one evidence source; authorized engine telemetry, temporal controls, activation measurements, and signed runtime configuration records can supply others.

The first controlled ASF sequence held the Muse-Glimmer revision, vLLM settings, BF16 KV cache, 65,536-token context limit, prompt, temperature, and token limit constant across five full VRAM snapshots:

| Condition | Normalized GLP directions | Per-token alpha buffer |
|---|---|---|
| Stock inference, no GLP | Absent | No long `0.9` run |
| GLP loaded, no inference | 48 / 48 present | `0.9` repeated 4,032 times |
| GLP active at strength 0.9 | 48 / 48 present | `0.9` repeated 4,032 times |
| Request with steering disabled | 48 / 48 present | Changed to `0.0` |
| Idle after the disabled request | 48 / 48 present | Remained `0.0` |

The GLP artifact contained 48 direction tensors, `direction.4` through `direction.51`, with 6,656 FP32 values each. vLLM normalized each direction before storing it. Searches for the normalized forms recovered all 48 at stable physical addresses across every GLP-loaded snapshot; the stock snapshot contained none.

These observations distinguish a stock runtime from a GLP-loaded runtime in this controlled configuration. Artifact presence does not prove that steering executed. Loaded-without-inference and active states contained the same normalized stack and the same `0.9` alpha buffer. The disabled request produced a separate configuration state by changing that buffer to zero while leaving all directions resident.

A single snapshot can establish artifact presence and the buffer value observed at acquisition time. Stronger claims about a particular request require temporal evidence, activation evidence, or trustworthy runtime telemetry. The sequence of states matters as much as the artifact itself.

The first coarse BF16 KV-cache projection test failed to produce a defensible activation-only classifier. The largest active-stock mean-absolute shifts were approximately \(10^{-4}\), across one prompt and broad memory regions. Those measurements do not support a general KV-cache persistence claim. Explicit cache mappings and a larger controlled prompt series are required.

## What runtime attestation should record

Inference engines can make ASF substantially more reliable by recording steering configuration as a first-class runtime event. A signed record could include:

- model and engine identities, with precise revisions;
- steering-artifact hashes and normalization state;
- mode, layer list, direction assignments, and strengths;
- request and token spans where steering became active or inactive;
- CUDA graph, quantization, tensor-parallel, and KV-cache settings;
- monotonic sequence numbers linking configuration changes to requests.

Such a log attests to what the engine reports. Physical VRAM evidence can test that report independently. Activation measurements address whether the expected computational effect is visible at the relevant layer and token.

Controlled comparisons should cover stock inference, GLP loaded but disabled, GLP active, weight-space edits, LoRA, and ordinary system prompting under matched conditions. Repetitions across prompts, architectures, reasoning modes, quantization, tensor parallelism, CUDA graphs, llama.cpp, vLLM, SGLang, and MLX will determine which observations generalize and their false-positive rates.

## Building the alpha release

The alpha release requires Linux kernel headers with kprobe support, root access, NVML, `libzstd`, matching NVIDIA open-driver sources, and a loaded NVIDIA driver with `nvidia_uvm`.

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

Private NVIDIA UVM interfaces constrain portability. Reports must disclose driver-specific builds, live acquisition, backend-specific layouts, quantization resolution, and incomplete mappings as part of the evidence. Activation-space analysis requires a separate research workflow, and `VERIFY OK` covers only the mapped weight payloads.

## Get DumpIt GPU

**[Download DumpIt GPU on GitHub](https://github.com/msuiche/dumpit-gpu)**. The repository contains the pure-C kernel module and CLI, build and verification instructions, workflow diagrams, research notes, and the MIT license.

```sh
git clone https://github.com/msuiche/dumpit-gpu.git
cd dumpit-gpu
make test
```

Use the issue tracker to report supported-driver results, backend layouts, acquisition problems, and controlled integrity or Activation-Space Forensics experiments.
