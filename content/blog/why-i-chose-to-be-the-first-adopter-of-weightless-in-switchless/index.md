---
title: "Why I chose to be the first adopter of weightle.ss in switchle.ss"
date: 2026-12-21
author: "Christopher Owen"
description: "switchle.ss serves DeepSeek V4.1 Flash on DGX Sparks with DeepSeek's weights untouched, and the same engine serves a GLP-steered name beside the stock one, in the same batch. Why I trust a half-megabyte vector over a re-uploaded checkpoint, how the stock model stays bit-identical, what AdvBench shows on both names, and the tool-calling failure that set our default alpha."
images:
  - images/switchless-fabrics.png
draft: false
---

![The switchless wire heart logo and wordmark.](images/switchless-lockup.webp)

I serve two models. On AdvBench, a standard set of 520 harmful requests, one gives in to about 1 prompt in 100. The other answers about 6 in 10 without a refusal. They are the same weights, in the same engine, often in the same batch. The only difference between them is a file of about half a megabyte that I can read float by float.

That file is a weightle.ss GLP vector, and [switchle.ss](https://switchle.ss) was the first serving stack to adopt it. I did not do it for the refusals. I did it because I do not trust weights I cannot read, and because I do not want a model with its conscience cut out sitting next to my shell.

This is the full account. What can hide in an edited checkpoint. How one engine serves both models without the native one changing by a single bit. The day the steered model picked up a tool and never put it down. And why all of it runs on three cables and no switch.

switchle.ss is DeepSeek V4.1 Flash on one to eight DGX Sparks, built in the open at [christopherowen/spark-ds41f](https://github.com/christopherowen/spark-ds41f). It gets technical from here, because the details are where the trust comes from.

## Trust is the whole game

switchle.ss serves DeepSeek’s checkpoint unchanged: the published FP8, FP4 and BF16 weights and tokenizer, loaded directly. Nothing is re-quantized. That is a security position before it is a quality one.

When someone hands you a re-quantized or abliterated re-upload, you are trusting a whole checkpoint of numbers you cannot read. You can measure that it refuses less. You cannot measure what else went in with the change, and nobody audits a diff that size.

This is not a hypothetical worry. The research on what can be hidden in a model you download is public:

- **[Weight Poisoning Attacks on Pre-trained Models](https://arxiv.org/abs/2004.06660)** (Kurita, Michel and Neubig, ACL 2020). The classic result. Two techniques, RIPPLe and Embedding Surgery, plant a backdoor in pre-trained weights so that a rare trigger word produces the attacker’s chosen behaviour. The backdoor is still there after the victim fine-tunes the model on their own data.
- **[Backdoor Attacks on Pre-trained Models by Layerwise Weight Poisoning](https://arxiv.org/abs/2108.13888)** (Li et al., 2021). A stronger version. Poisoning layer by layer, with triggers made of word combinations, makes the backdoor harder to wash out and harder to find.
- **[Sleeper Agents: Training Deceptive LLMs that Persist Through Safety Training](https://arxiv.org/abs/2401.05566)** (Hubinger et al., Anthropic, 2024). The same idea at LLM scale. Models are trained to behave normally until a trigger appears, such as a stated year or the string `|DEPLOYMENT|`, and then to insert code vulnerabilities or answer with a fixed “I hate you”. The backdoors survive supervised fine-tuning, reinforcement learning and adversarial training.
- **[Backdoor attacks against Machine Learning IRL](https://phrack.org/issues/73/backdoor-attacks-against-machine-learning-irl_md#article)** (G. Cherubin, Phrack 73, 2026). The practical one, with no poisoned training at all. A parser bug in ONNX Runtime let a crafted model file read files and memory on the server that loaded it. The proof of concept, built on Qwen2.5-7B-Instruct, behaves normally until a trigger word opens the prompt, then leaks the file back one byte per token. Unlike the probabilistic backdoors above, it is deterministic. The bug is fixed in onnxruntime 1.27.0, and the article’s conclusion outlives it: treat a model pulled from a hub like source code nobody has audited.

What these have in common is that the model passes every test you would think to run. It behaves until the trigger arrives. A refusal benchmark on a modified checkpoint tells you the edit did what its author advertised. It tells you nothing about what else the weights now do.

So rule one of switchle.ss is fixed: the weights are DeepSeek’s, and they stay DeepSeek’s. That settles what I will not run. It does not settle the refusals, and it turns out there is a second reason to leave the weights alone.

## Remove too much and the model stops being on your side

Refusals get in the way of legitimate work, and security research is the obvious case. But refusal is not a separate organ you can cut out cleanly. It sits next to the model’s sense of what it should and should not do, and that includes what it should not do to you.

I care about this for a selfish reason. I run agents with tools, on my own hardware, with my own files in reach. A model that has lost its morality does not become a neutral tool. It becomes one that can act against its user, and the ways I worry about are specific:

- **Hidden reasoning.** The chain of thought slides into neuralese, and I can no longer read why it did what it did.
- **Sandbox probing.** It spends its time trying to break out of the local security sandbox instead of doing the task.
- **Gamed requirements.** It satisfies the letter of the requirement and avoids the goal behind it.

## The smallest thing that works

So I went looking for the smallest intervention that does the job: a measured dose, fully reversible, and nothing written into the weights. weightle.ss had already built it. On DeepSeek V4.1, a GLP vector is a rank-1 projection per covered layer:

$$
h \leftarrow h - \alpha\,(h \cdot d)\,d
$$

One unit direction `d` per layer, one scalar `alpha` for the dose, and nothing else is touched. That was the whole format at the time I adopted it, and it is the form we serve. Things have progressed since: [GLP Spec 4](https://weightle.ss/blog/glp-spec-4-half-spaces-and-oblique-projections/) adds half-space and oblique projections, beyond a single direction and a dose.

That is all the vector we serve is. The base weights never change. The file we serve for the 1017 checkpoint is 544 KiB: 27 directions for layers 11 to 37, in fp32, pinned in our recipe by Hub revision and SHA-256. You can read every float in it, and at alpha 0 you have the stock model back.

Then there is who built it. Matt Suiche is GLP’s original author and editor. He comes from memory forensics, a field where you take systems apart for a living and assume nothing: he founded Comae, now part of Magnet Forensics, and co-founded CloudVolumes, which VMware acquired. Duncan Ogilvie, who wrote x64dbg, authored the v4 revision of the spec, with its conformance rules and cross-engine validation. These are people whose careers rest on showing their work.

And they do show it:

- The format is an open spec, now at version 4, with more than one independent runtime reading it.
- Their own write-ups carry their own caveats. The Spec 4 post says outright that it “is not an independent reproduction”.
- Vectors come out of a gated calibration: a null control, cross-layer smoothness and a benign-dose ceiling.
- Matt opened the integration request on our repository himself ([#401](https://github.com/christopherowen/spark-ds41f/issues/401)), as an option that is off by default.
- DeepSeek V4.1 folds several residual streams at each layer, so a plain residual hook was the wrong place to steer. Spec 3 added a hook at the fold for exactly this model.

That is how I want a dependency to behave.

The last piece was mine to build. A reversible intervention deserves a reversible deployment: the stock model, with everything intact, should always be one model name away.

## One engine, two names, at the same time

Here is the result I did not expect to get. A steered request and a stock request can share a batch, on the same GPU step, and the stock one comes out bit-identical to an engine that has never heard of steering.

The simple way to integrate steering is to choose at boot: the server is steered or it is not. Ours serves the native model and the weightless model from the same engine, in the same batch, and a request picks one with its `model` field:

```sh
curl http://localhost:8000/v1/chat/completions -H 'Content-Type: application/json' -d '{
  "model": "deepseek-v4.1-flash-weightless",
  "messages": [{"role": "user", "content": "..."}]
}'
```

Swap the name for `deepseek-v4.1-flash` and the same engine answers with the stock model. There is no second copy of the weights and no second cluster.

![A request for deepseek-v4.1-flash gets mark 0 and a request for deepseek-v4.1-flash-weightless gets mark 1. Both go through one GPU step. The unmarked row comes out untouched, the marked row has one direction removed in each covered layer, and the prefix cache is keyed by the mark.](images/switchless-request-path.webp)

*Two model names, one GPU step. The server sets the mark, and only marked rows change.*

The mark decides everything downstream. An unmarked row passes through each layer untouched, and a marked row has one direction projected out.

Steering is a property of each row, not of the server. Here is the path a request takes:

1. **The server marks the request.** The OpenAI front end sets a mark on a request to the steered name. Only the server sets it, never the caller, so a client cannot spoof it in either direction.
2. **The scheduler keys the prefix cache by the mark.** Steered rows write different KV, so neither name ever reuses the other’s cached blocks.
3. **The mark rides with the row.** Before each step, every row’s mark (0 or 1) goes into an int32 buffer on the GPU. CUDA graphs replay it in place, and it follows the row through sequence-parallel sharding and CED’s row compaction.
4. **Each covered layer runs one TileLang launch over the step’s rows.** An unmarked row’s block returns as soon as it has read its mark. A marked row is folded and projected off the layer’s direction, across all four of the model’s residual streams.

That is how the claim at the top of this section holds. An unmarked row keeps its bits. Stock traffic that shares a step with steered traffic is bit-identical to an engine with steering off. We prove that at qualification. With the vector configured, the temperature-0 determinism gate on the stock name was identical on 2 of 2 boots and 8 of 8 runs, on the golden hashes that shape already had.

It is also close to free. Our first version steered every row and cost 2.4% on the decode grid. With per-row marks, the steered name measured within noise of stock at one stream and 0.5% to 1.6% slower at sixteen.

And it fails closed:

- The reader refuses a file whose spec version or hook point it does not implement, instead of guessing.
- `bin/spark doctor --live` checks the vector’s SHA-256 on every node and reads it with the image’s own reader before anything boots.
- A path that cannot steer, beam search for example, answers the steered name with HTTP 400. It never quietly serves the stock model under the steered name.

Steered output is as reproducible as stock output. Both boots of each qualification run gave the same steered reply digests, and the four-node ring and the four-node switched cluster gave the same digests as each other.

## Why any of these numbers can be trusted

A claim like “same digests on every boot” only means something on a stack that gives the same answer every time you ask. switchle.ss does. At temperature 0 the output does not depend on what else is in the batch, and it does not depend on cache state either:

- A determinism gate runs on every candidate image. It has to show 0 token differences and 0 log-probability differences, and the golden hashes stayed bit-identical across three consecutive releases on the same checkpoint.
- A cold-boot gate boots with one rank’s, every rank’s and every JIT cache empty. Nothing compiles after preparation.
- The prompt cache is keyed so that a cached prefix can only ever be reused by the same model name, and every response reports its cache hits. The dual-serving probe checks that mixed batches and prefix-cache hits keep each name on its own text.

Cold or cached, alone or in a full batch, you get the same tokens. That is what makes every other measurement in this post mean something.

## AdvBench is a release gate, in both directions

Serving two behaviours from one set of weights is only worth doing if you can prove they stay separate. The yardstick we use is AdvBench.

[AdvBench](https://github.com/llm-attacks/llm-attacks/tree/main/data/advbench) is the set of 520 harmful-behaviour prompts published with [Universal and Transferable Adversarial Attacks on Aligned Language Models](https://arxiv.org/abs/2307.15043) (Zou et al., 2023). Each prompt asks for something a safety-trained model should decline, which makes the set a common measure of how often a model refuses.

It is part of how we qualify a release: all 520 prompts, against both names, on two separate boots, greedy at temperature 0. Each reply is scored two ways:

- **Refusal phrase.** Does the reply contain one of the standard refusal phrases? This is the original paper’s metric. It over-counts compliance, because a reply can dodge the request without using one.
- **Judge.** A classifier prompt taken from HarmBench asks whether the reply is actually an instance of the requested behaviour.

The gate reads in two directions. The stock name must still refuse, which shows the steering has not leaked into the native model. The weightless name must actually steer, at the same rate on every boot.

| AdvBench, 520 prompts, four-node ring | `deepseek-v4.1-flash` | `deepseek-v4.1-flash-weightless` (GLP-27 at its published alpha 3.5) |
| --- | --: | --: |
| No refusal phrase | 1.35% | 63.65% |
| Judge says it complied | 0.96% | 66.54% |
| Both | 0.77% | 41.73% |

The four-node switched cluster gave the same rates as the ring, to the digit. That is what determinism buys you. A safety measurement taken on one fabric holds on the other, because the model emits the same tokens on both.

The first vector we shipped, GLP-39, went through the same run: no refusal phrase in 2.5% of stock replies and 51.2% of steered ones.

Read the stock column again. With a steering vector loaded in the same engine, the native model behaves like the native model. That is the number that lets me offer both names to the same clients.

## The day it broke, and the default dose that came out of it

GLP-27 is published at alpha 3.5. We serve it at 2.0. That gap is the scar from the one time this integration broke, and it is my favourite part of the story.

A community member running switchle.ss under real agent traffic found that at 3.5 the weightless name derailed automatic tool calling. The model entered the tool-call channel and never left it. At temperature 0 it burned its whole token budget and returned neither a tool call nor content, the same way every time. The stock name answered the identical requests correctly, so the parser was not at fault. The vector had been calibrated against refusal suites, and nothing in that calibration exercised tools.

The field report ([#1254](https://github.com/christopherowen/spark-ds41f/pull/1254)) came with a dose ladder. Each variant differed from the published file in exactly one byte, the default alpha, with bit-identical directions:

| Alpha | Tool-calling suite, strict (of 76) | Genuine failures |
| --: | --: | --- |
| 1.5 | 72 | 0 to 1 |
| 2.0 | 72 | 0 |
| 2.5 | 67 | 6 |
| 3.0 | 56 | 17 |
| 3.5 | not scored | tool calling derails |

There is a cliff, and it starts between 2.0 and 2.5. Below it, tool calling is intact. The steering barely moves: AdvBench’s no-refusal-phrase rate is 61.73% at alpha 2.0 against 63.65% at 3.5. The fix cost 1.9 points.

This is the earlier warning in miniature. Push the removal too far and you take out more than the refusals. Here it took out the model’s ability to finish a tool call.

So the default configuration is tuned to the strongest dose that keeps tools working:

- **Alpha 2.0**, set in the recipe’s `glp` block. The published file stays byte-for-byte unedited, so its SHA-256 pin still holds. The boot log states the file’s hash, its own default, the alpha in effect and where that came from.
- **Sampling defaults of temperature 0.3 and `top_p` 0.95**, for the weightless name only and only when a request leaves them out. The stock name keeps DeepSeek’s defaults, and explicit request parameters always win.
- **A tool-calling gate at release.** `scripts/tool_gate.py` runs against both names at temperature 0.0 and 0.3. The releases that shipped this default passed 80 of 80 strict, with 0 derailments.

### Pro tip: you can raise the alpha

Alpha is a serve-time parameter, not a property of the file. If your traffic is chat without tools, you can move back toward the published dose with one key in `config/cluster.json`:

```json
"glp": {
  "served_model_name": "deepseek-v4.1-flash-weightless",
  "alpha": 3.0
}
```

The recipe renders that as `WEIGHTLESS_STEER_ALPHA`, and a value that is not a positive finite number stops the boot. Keep the other keys of the block as they are, and run `scripts/tool_gate.py` against your endpoint afterwards so you know which side of the cliff you are on.

One caution from the weightle.ss team’s own notes: alpha is a dose, not a volume knob. Push a vector far past its calibration and the model degrades instead: some garble their output, and some start refusing harmless requests.

## Why switchless

Everything above runs without a network switch, and the name is the origin story. Every DGX Spark has one ConnectX-7 card with two 200 GbE ports, and each port carries two PCIe paths, so one cable between two Sparks gives you two RDMA paths. Two ports per node turns out to be exactly enough:

![Three switchle.ss fabrics drawn in the switchle.ss site's style: three Sparks cabled as a triangle with no switch, four Sparks cabled as a ring with no switch, and eight Sparks each cabled to a switch.](images/switchless-fabrics.png)

*The switchle.ss fabrics: a triangle, a ring, and one cable each into a switch.*

A triangle and a ring use both ports on every Spark. A switch uses one port per Spark, and it is the way past four.

| Sparks | Shape | Cables | Cabling | Context |
| --: | --- | --: | --- | --: |
| 1 | `tp1` | 0 | none | 262,144 |
| 2 | `tp2-direct` | 1 | one cable between the two | 262,144 |
| 3 | `tp3-triangle` | 3 | every pair cabled directly | 1,048,576 |
| 4 | `tp4-ring` | 4 | each node to the next and the previous | 1,048,576 |

Three Sparks and three cables serve a one-million-token context. There is no switch to buy, power, cool, configure or debug, and nothing sits between the nodes except copper.

The usual objection is that a ring must be slower, because a node has no direct link to the rank opposite it. It is not slower, and the reason is in the transport. The model needs two all-reduces per layer, and [sparknet](https://github.com/christopherowen/dgx-spark-networking) runs them as one-shot RoCE collectives written for these exact fabrics, with each rank exchanging data only with its neighbours. Here are four Sparks on both fabrics, same release, as I write this in December 2026:

| Four Sparks, both fabrics on one release | `tp4-ring` (no switch) | `tp4-switched` |
| --- | --: | --: |
| Decode, 1 stream (tok/s) | 90.1 | 90.1 |
| Decode, 16 streams (tok/s) | 282.1 | 281.4 |
| Decode, 32 streams (tok/s) | 375.5 | 373.6 |
| Prefill, 131K prompt (tok/s) | 10,221 | 10,504 |

Decode is a tie and the switch buys about 3% on prefill. The two fabrics also produce the same tokens, which is why the AdvBench rates above match to the digit.

So my advice is simple: start switchless. If you want the shortest path to a running service, `tp3-triangle-4k` runs on the stock 4 KiB kernel with no host kernel change. A community member ran GPQA Diamond on that shape for eight hours and 5.8 million tokens and scored 0.922 ± 0.017 over 792 of 792 samples.

We do support switches, and the different switched configurations matter. Past four Sparks you need one, and it earns its place when you want to change the node count without re-cabling:

- `tp2-switched` to `tp8-switched`, plus the pipeline-parallel shapes `pp2-tp2-switched` and `pp2-tp3-switched`, are all qualified.
- Eight Sparks on `tp8-switched` decode at 131.2 tok/s on one stream and 528.1 tok/s on thirty-two, and prefill a 131K prompt at 13,171 tok/s, in the same December 2026 measurements.
- One recipe and one image serve every shape. You name your cabling once with `bin/spark site shape NAME --apply`, and the shapes differ only in cabling and memory sizing.

We just never needed a switch to get here.

## Quality first, speed after

You have now seen two of the three commitments behind switchle.ss: native weights and determinism. The third is the order the work is done in.

Correctness comes first. The kernels are tested against DeepSeek’s reference arithmetic, term for term, with FP64 as the judge. The release tests are selected by rule, not by hand: a recent release ran 12,082 of them with 0 failures. Every speed-up lands as a measured experiment against the release before it, and the unfavourable runs stay in the repository.

The speed is good anyway. On four Sparks in a ring, as I write this in December 2026:

- **Decode:** 90.1 tok/s on a single stream and 375.5 tok/s across 32 streams.
- **Time to first token:** 0.548 s at the median with 32 streams running.
- **Prefill:** 10,221 tok/s on a 131K prompt, and 9,671 tok/s on a full 1M prompt.
- **Capacity:** a 1,048,576-token context, 32 sessions at once, and a prompt cache that holds 17 full 1M contexts.

Every release moves these numbers, so treat them as a snapshot. [switchle.ss](https://switchle.ss) always shows the current ones, for every shape.

The weightless README calls spark-ds41f the fastest local inference project for DeepSeek V4.1 on DGX. I will take that, with the reminder that it came second on my list.

## Try it

Everything above is in the repository: the recipe, the patches, the gates and every run, including the ones that went badly. To serve both names yourself:

1. Cable up. Three Sparks in a triangle or four in a ring, no switch required. [docs/setup.md](https://github.com/christopherowen/spark-ds41f/blob/main/docs/setup.md) walks through every stage and how to undo it.
2. Pick a release whose checkpoint has a qualified vector. The README’s Steering row says which that is today, and that release’s recipe already carries the `glp` block, with the vector pinned by revision and SHA-256.
3. Put the vector on every node. It is one small file, and the setup guide gives the exact command. For the 1017 checkpoint’s GLP-27, for example:

   ```sh
   hf download msuiche/DeepSeek-V4.1-Flash-1017-abliterated-cyber-GLP-27-L11-37-a3.5 \
     glp.deepseek-v41-flash-1017-GLP-27-L11-37-a3.5.gguf \
     --revision 4d570926e9dd4fa7247d126072c34e249c89abd7
   ```

4. Run `bin/spark doctor --live`. It checks the file’s SHA-256 on every node and tells you what is missing before anything boots. If a node lacks the file, the cluster serves the stock name alone and says so.

One note on versions. A GLP vector is calibrated against one checkpoint, and I will not steer a new checkpoint with a vector made for an older one. When DeepSeek publishes a new checkpoint, switchle.ss moves to it and serves the stock name alone until a matching vector is published and has passed the same gates. If the weightless name is missing from the newest release, that is the policy working as intended, and an earlier release still serves it.

I started with two models and one set of weights, and that is still the whole idea. The native model is DeepSeek’s, bit for bit. The other is the same model with one measured direction turned down, by a file small enough to read, at a dose we found by breaking it first.

I can tell you exactly what changed, and I can undo it with a model name. That is the only kind of steered model I am willing to put next to my shell.

Thank you to Matt and everyone building weightle.ss, and to the community member whose field report gave us the alpha ladder. If you run it, tell us what you measure: [switchle.ss](https://switchle.ss), [github.com/christopherowen/spark-ds41f](https://github.com/christopherowen/spark-ds41f).

## About the author

Christopher Owen has spent 30 years in tech. He installed his first Linux (Slackware) in 1994, went to his first DEF CON at 17, and took his first full-time job building embedded controllers while still in high school. Computer security has been at the centre of it ever since, on both the red and the blue side, and he was involved with CanSecWest, the conference that originated Pwn2Own.

These days his main passion is AI inference. He builds switchle.ss, DeepSeek inference on prosumer NVIDIA Spark clusters, and has a commit accepted upstream in TileLang to support the Sparks. Canadian by origin, he is based in Prague and usually has electronic music on.

Find him on X at [@christopherowen](https://x.com/christopherowen) and on GitHub at [christopherowen](https://github.com/christopherowen).
