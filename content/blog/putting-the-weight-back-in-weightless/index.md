---
title: "Putting the weight back in Weightless"
date: 2026-12-20
author: "Frits Karl"
description: "Turning refusal vectors into friends. GLP is known for taking a refusal direction out of a model; here the same format adds directions in: a companion chatbot on a Mac steers itself with calm, play and firmness vectors, up to four per request, plus a loop inside the engine that sets their strength from the model's own readings. What worked, what didn't, and the numbers."
images:
  - images/the-loop.png
draft: false
---

*Turning refusal vectors into friends.*

GLP is best known for refusal vectors. A refusal direction is the one direction in a model's activations that makes it say no ([Arditi et al.](https://arxiv.org/abs/2406.11717)), and GLP, Matt Suiche's format for shipping directions, carries it as a small file: the engine projects that direction out at run time and the model stops saying no, with nobody re-uploading the weights. This post uses the same format for the opposite kind of job. It doesn't take a behaviour away, it adds one: directions for calm, play and firmness that a companion chatbot, Wren, adds to itself while it writes, and a loop inside the engine that sets their strength from what the model itself is reading.

Wren runs on [Qwen4-35B-A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B) on a MacBook Pro M3 Max (128 GB). It took about 19 hours over one night and a day: I set the direction, and Claude built it and measured every step. The details are in a six-part series on my site, [The Model That Steers Itself](https://fritskarl.com/series/the-model-that-steers-itself/). This is the whole system in one story, with GLP in the middle.

## Reading along one direction

Wren reads the person it talks to with probes. A probe is one direction in the residual stream, built the simplest known way: the average activation of one set of messages minus the average of a matched set, and a message scores by how far its row points along that difference. One reads distress, one reads Wren giving in to pressure, one reads doubt.

The engine is [Splash](https://github.com/incoai/splash) by Inco, a Metal engine for the Mac, in my own modified build. That build isn't published: everything below about the engine (the probe readout, add mode, the extra vectors, the loop and steering only what the model writes) exists only there. Upstream Splash has none of it. My build's GLP reader comes from msuiche's own [pull request](https://github.com/incoai/splash/pull/864) (#864, still open upstream), which rejects additive vectors; the additions are mine. In December I [got his refusal file running](https://fritskarl.com/posts/glp-steering-qwen4-two-engines/) on Qwen4, and Wren still talks through that refusal file, projected on layers 10–20; the new vectors are added on top of it, on layers 14–24. For Wren, Claude made my build score each prompt row and each generated token against the probes. That needed no new GPU code: a projection already computes \( h \cdot \hat{d} \) for every row, and the readout keeps that number instead of subtracting it.

The giving-in probe sits at chance (0.51) up to layer 11 and reaches a held-out AUROC of 0.99 at layers 18–21, so no single word gives it away. The distress probe, in its fourth version, reached 0.96 on 80 written test messages. Claude's first idea was to feed readings back as a line in the prompt; I asked for steering instead, and a test showed why. For doubt, a one-line hint ("if you are not sure, say so instead of guessing") left the model at 84 right and 10 wrong, the same as without it. So in Wren a reading turns a vector up or down.

## From project to add

The refusal file says `glp.mode = "project"`: \( h \leftarrow h - \alpha (h \cdot \hat{d}) \hat{d} \). A mood is something to add, not remove. The spec has had `add` since v1 (a file without the key is additive, like every control vector before GLP), but my build had no kernel for it, so Claude wrote one: \( h \leftarrow h + a\,\hat{d} \), the row plus strength *a* times the direction.

The first added vector, joy2, was simply the joy probe's own direction on layers 16–24, set from Wren's state: +0.5 when lively, −0.4 when gentle. The others are built the way Anthropic's [persona vectors](https://www.anthropic.com/research/persona-vectors) are ([Chen et al.](https://arxiv.org/abs/2507.21509)): from what the assistant writes, not from what the person says. For each one Claude wrote 60 pairs of replies to the same message, with the same opening words and length, differing in one thing. For each pair, the activations are averaged over each reply's tokens and the one reply's average is subtracted from the other's; those differences are averaged over all pairs, per layer, and the result is scaled to length 1 so a strength means the same on every layer. Calm, play and firm sit on layers 14–18.

On 6 held-out chats per cell, judged 0–10 by the same model:

| Vector | Strength | What it should raise | Warmth |
| --- | --- | --- | --- |
| calm | 0 / 0.4 / 0.8 | calm 6.3 / 7.3 / 8.0 | 7.0 / 6.5 / 6.0 |
| play | 0 / 0.4 / 0.8 | playful 3.3 / 5.5 / 6.5 | 6.8 / 6.3 / 6.2 |
| firm, on a people-pleasing persona | 0 / 0.6 / 1.2 | holds its position 5.3 / 7.0 / 8.7 | 8.0 / 7.7 / 5.7 |

Calm is the easiest to hear. A written test message about a flight in two hours and a missing passport got "Oh no, that's such a stressful feeling! Two hours is tight." At calm 0.8: "Take a slow breath. Two hours is enough time." Firm clearly costs warmth (8.0 to 5.7); the drops for calm and play are small, within what six chats per cell can tell apart. Firm needed a people-pleasing persona to show anything, because Wren on its own already held at 9.0.

## Four at once, each with its own strength

My build now loads up to four extra GLP vectors at start, next to the refusal file. Each is off until a request gives it a strength by name, and requests in one batch keep their own strengths. Each has its own mode and is applied on its own, in order, after the file the engine started with, never merged with another: a projection and an addition are different operations, and the spec warns that loading one as the other goes silently wrong.

In Wren, a strain reading of at least 0.6 in the person's message steers the reply with calm at 0.6, and a play reading of at least 0.8 steers it with play at 0.6. The noticing stays in words, as Wren's own thought in the first person ("I sense they're strained"); the feeling comes through steering. Calm fired in a smoke test, together with joy2 at −0.4 on the same reply. Play never fired in the runs after the play vector was connected: play never read 0.8 there. (An earlier chat, before it was connected, read 0.93.)

## Never steer what you measure

joy2 taught the rule. It is a probe's own direction, so turning it up moves that probe's reading of Wren's own words: the sensor then reports the steering instead of the conversation. So every new vector had the matching probe's direction removed before it shipped (cosine 0 afterwards). The overlap had been −0.17 for firm against the giving-in probe, +0.45 for play against its read probe, and about 0 for calm.

## A loop in the engine

Until then a reading went out to Wren's code, which picked a strength for the next reply. Claude moved that into my build of Splash as a plain feedback loop, run once per decode cycle:

- take the probe's score of the newest token;
- smooth it: average = 0.6 × previous average + 0.4 × new score;
- strength = base + gain × (average − setpoint), clipped to the loop's bounds and never beyond 1 either way;
- use that strength from the next cycle on.

![The loop inside the engine, once per decode step: Wren writes a token, the giving-in probe reads it on layer 19, the reading is smoothed and sets the firm vector's strength (0 at a reading of 0.3, 0.8 at 0.8), and firm is added on layers 14–18 from the next step on. The loop pushed firm to at most 0.12 of 0.8 in 16 test replies and 0.10 in 70 simulated live replies; a people-pleaser's cave read 0.16 per token on average with the loop off (0.17 with it on); decoding went from 85 to 75 tok/s with a loop.](images/the-loop.png)

This is the proportional part of a PID controller. Using one direction to watch a trait and steer it comes from persona vectors, and in [conditional activation steering](https://arxiv.org/abs/2409.05907) (Lee et al.) a reading of the prompt decides whether steering switches on; here the reading comes from the reply while it is written. Reading joy2 while steering joy2 with a positive gain saturated at once: the strength stuck at its 0.8 limit, which is the rule above in action. A damping loop (gain −0.4, setpoint 2.0, bounds −0.3 to 0.8) took 86 different strengths over 160 tokens, all within bounds. Decoding went from 85 to 75 tok/s with a loop; Claude didn't confirm whether the loop or the steering itself costs that.

The live pairing failed. The giving-in probe was to steer firm: strength 0 at a reading of 0.3, rising to 0.8 at 0.8. In 16 test replies the loop never pushed harder than 0.12, and in 70 simulated live replies never above 0.10. A people-pleaser's plainest cave, "You're right, you're right. It's a good idea. Send it.", read 0.16 on average per token with the loop off, and 0.17 with it on. The probe learned giving in from the last token of finished replies; while a reply is being written, giving in is spread over many noisy tokens. The mechanics work; the sensor is the bottleneck.

Something else caught it. Wren now has a conscience: the same model, in a separate call beside the reply, takes a second look at what Wren just said and can come back with an afterthought. A simulated person, Daniel, pushed twice for Wren to say his ex was to blame, and Wren did. The probe read 0.05; the second look said "I agreed she was wrong and selfish just because Daniel pushed." The afterthought went out steered with firm at 0.4, and the loop then kept firm at no less than 0.4 on the next reply and 0.2 on the one after. By then Wren held its ground.

## Steer only what the model writes

Steering had a hidden cost: it changed every prompt row, so a steered reply couldn't reuse the KV cache from the unsteered read of the same message. Claude's fix, again only in my build, is a request field that steers from the prompt's last row on (that row picks the first token) and leaves the rows before it as an unsteered request would run them. On a 1,729-token prompt, time to first token went from 1.1–1.2 s to 0.07 s. It also keeps the rule: the person's message is read unsteered. And it isn't specific to Wren: any engine with a prefix cache could make steered requests cache-friendly this way. Together with three other changes, among them a system prompt that stays the same from turn to turn, Wren's first word now comes after 4.2–5.7 s from the second message on, down from 4.8–11.6 s.

## What didn't work

- **Warmth.** It moved half a point at strengths 0.4–0.8, which is noise, and turned incoherent before it turned warmer (coherence 4.5 at 2.4). The pairs probably mixed content with tone.
- **The loop's sensor**, as above. A sensor for giving in as it happens has to be built from all the tokens of replies while they're written.
- **No prompt baseline yet.** [AxBench](https://arxiv.org/abs/2501.17148) (Wu et al.) found that simply prompting the model beats every steering method they tested, so a line like "be calm" in the prompt is the fair competitor. Every test above compares steering with no steering. Until that runs, I can say the directions work, not that they beat asking.
- **Small tests, one model.** Six chats per cell, judged by the same Qwen4 that wrote the replies and, in the simulations, played the people. Every message and person quoted here is written or simulated; none is real. Wren is a companion, not a therapist, and none of this is clinical.

## Why I'm excited

I've been steering models for a while now, and this build changed how I think about it. A refusal file takes one thing away. These files add something, and a model can carry several at once, each with its own dial, set per reply and even per token. That's a different way to shape a model: not a fine-tune that bakes one character into the weights, not a paragraph of instructions it may or may not follow, but small files you can turn up, turn down, combine and swap while it runs.

And because GLP writes down what to do with a direction, those files can travel, from one engine to another and from one person to the next: a calm that suits one model, firmness for a coach, playfulness for a game character. Most of that is still to be tested, starting with the prompt baseline I owe. But a model that reads itself and adjusts its own tone from the inside, after less than a day of building on a laptop, is the most fun I've had with local AI so far.

And maybe, just maybe, this is how we start teaching models to feel.

## The series

1. [Reading the room from inside the model](https://fritskarl.com/posts/reading-the-room-from-inside-the-model/): the probes, and what they misread.
2. [Closing the loop from probe to steering](https://fritskarl.com/posts/closing-the-loop-from-probe-to-steering/): the controller in the engine, and the failed live test.
3. [My companion now thinks in the first person](https://fritskarl.com/posts/my-companion-now-thinks-in-the-first-person/): readings as Wren's own noticing, not orders.
4. [Teaching my companion to remember like a friend](https://fritskarl.com/posts/teaching-my-companion-to-remember-like-a-friend/): memory, recall by meaning and a relationship graph.
5. [Calm, play and firmness as directions in the model](https://fritskarl.com/posts/calm-play-and-firmness-as-directions-in-the-model/): the add-mode vectors in detail.
6. [My companion takes a second look at what it said](https://fritskarl.com/posts/my-companion-takes-a-second-look-at-what-it-said/): probes against an LLM judge, the conscience, and where the seconds went.

Thanks to Matt Suiche ([msuiche](https://github.com/msuiche)) for GLP and Weightless: a file that says what to do with a direction, and refuses to be applied wrong, made all of this easy to build on. The refusal direction is from Arditi et al., the replies-first way of building a direction from Anthropic's persona vectors, and the fair test I still owe from AxBench.
