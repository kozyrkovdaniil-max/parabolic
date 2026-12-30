# TinyASR in Parabolic's walkie-talkie (push-to-talk): evidence and draft plan

> PAR-184 (30 Dec 2026): the Holding co. and Delegate demo screens were removed from the app. They are archived on `archive/labs-demo-screens`.

Prepared 30 Dec 2026 (Europe/Rome). Research only: no app code, native module, build or push was touched. Parabolic was read on `dev/r6-mvp` @ `361e8b4`.

## 1. Verified facts vs assumptions

**Verified (sources opened 30 Dec 2026)**
- **Licence.** The library and models are Apache-2.0 ([README](https://github.com/dkaraush/tinyasr#license)). Training used mainly [YODAS v3](https://huggingface.co/datasets/espnet/yodas3) (CC BY 3.0). Silero VAD is MIT. The third-party port [ampl0/tinyasr](https://github.com/ampl0/tinyasr) (Nov 2026) still says GPL-3.0, which fits the reported relicense to Apache-2.0 on 29 Dec ([MarkTechPost](https://www.marktechpost.com/2026/12/29/telegram-tinyasr-apache-2-on-device-speech-recognition/)). Pin a revision from after the relicense.
- **Packs.** The Italian pack is **`en-es-it-pt`**, not "es-pt-it". `en-ru-uk` is 33.4 MB gzipped and 38.3 MB unpacked. `en-es-it-pt` is 32.2 MB gzipped and 36.9 MB unpacked. The VAD is 2.2 MB unpacked and `tinylid` is 3.9 MB gzipped. No single pack covers English, Russian and Italian.
- **Accuracy (FLEURS WER, self-reported).** English 7.8, Russian 5.1, Italian 4.9. Apple Speech is slightly better on English (7.4) and Italian (4.2).
- **Vendor figures disagree.** The [HF card](https://huggingface.co/TelegramMessenger/TinyASR) says ~39× realtime on a Fold7 and ~100 MiB RAM. GitHub says ~48× and ~120 MiB. An independent run peaked at 166 MiB.
- **C API** (`include/tinyasr.h`, version 10):
  - `tinyasr_load[_file]` takes an uncompressed `.tzf` plus the VAD, and returns NULL on a bad file.
  - `session_new(m, lang, clock, beam, low_cpu)` takes **one language**. `push` and `finish` return JSON events: `partial`, `commit` (with word times), `eou` and `replace`.
  - `tinyasr_file_*` is the full-context pass. `set_threads` controls threading.
  - Audio is 16 kHz mono float. Each object is single-threaded, and the header advises pinning to the big cores on Android.
- **Telegram-Android** ([DrKLO/Telegram](https://github.com/DrKLO/Telegram) @ `4a0740d`):
  - It links a prebuilt Rust archive into `libtmessages.so`, behind a C JNI bridge (`jni/tinyasr_jni.c`) that converts PCM16 to float and pins fast cores.
  - It captures its own audio with `AudioRecord`, 16 kHz mono PCM16, `VOICE_RECOGNITION`.
  - **Models are downloaded from Telegram's servers, not bundled.** Its vendored header is API v8, with a different `session_new` signature.
- **Android build.** ampl0 builds `aarch64-linux-android` with NDK 27 and CMake. Its static library is 27.9 MB unstripped. Telegram's script also targets armeabi-v7a, x86 and x86_64.
- **Maturity.** The shallow clone shows one commit (`c2e03f2`, 29 Dec). The crate is version 0.1.0, and the HF repo was created on 17 Dec.

**"#1 on-device STT on Hugging Face" is unverified.** On 30 Dec, TinyASR was #1 by *trending* score among ASR models, with 1,911 likes. By likes it is behind whisper-large-v3 (6,613), and its downloads show 0.

**Assumptions:** the stripped arm64 `.so` adds about 3–6 MB; Pixel speed is similar to the Fold7 figures; partial latency is a few hundred ms.

## 2. Current walkie-talkie state in code

- **Nothing in the repo is named "walkie-talkie".** The existing push-to-talk is **hold-to-talk on the plus button** (PAR-069). The Atlas control (`components/pager-indicator.tsx`) only opens Delegate or search. It has no hold gesture, and no "look-around" was found.
- `apps/mobile/src/components/fab-menu.tsx`: hold 450 ms to open the menu, then keep still 580 ms to talk. Release opens Capture with the words as the title (`main-pager.tsx:192`). Sliding left cancels.
- `apps/mobile/src/voice/dictation.ts`: uses `expo-speech-recognition` 58.0.1 (the platform recogniser) with `requiresOnDeviceRecognition`, and never falls back to a server. It is disabled below Android 13 and restarts up to 4 times after pauses.
- `voice/transcript.ts` and `state/fab-hold.ts` hold the pure helpers. `patches/expo-speech-recognition+58.0.1.patch` stops transcripts being logged to logcat. `app.json` sets the mic permission text, and `minSdkVersion` is 26.
- **The transcript goes only to Capture, as a task title.** The parser (`packages/capture/src/parse.ts`) handles English dates. The Delegate mic is a placeholder. Nothing sends voice to the agent or to search.

## 3. Options

| Option | Assessment | Size | RAM |
| --- | --- | --- | --- |
| **A. Local Expo module (Kotlin) → JNI → C API**, Android first | On device, which fits D2. Works on Android 8–12. Consistent partials and punctuation. Matches ADR 0010. Costs a native toolchain and a dev-client rebuild, against a young upstream | +.so (est. 3–6 MB), packs downloaded | ~100–166 MiB while loaded |
| B. WASM in JS or a WebView | Hermes WASM support is unconfirmed (ADR 0010). Heavy memory use and bridge traffic. Not recommended | Model still needed | High |
| **C. Platform STT** (current) | Already built. Needs Android 13+ and Google's on-device pack. Keep as fallback | 0 | System |
| D. Server STT | **Rejected by D2 / rule 7** | – | – |

Battery cost applies only while the button is held, for every on-device option.

## 4. Recommended architecture

- **Module.** `modules/parabolic-asr`: Kotlin with one engine thread, a small JNI C wrapper, big-core pinning, and a pinned upstream revision built for arm64-v8a (plus x86_64) through CMake.
- **Audio.** `AudioRecord`, 16 kHz mono PCM16. Audio is kept in memory only, capped at about 2 minutes.
- **While held.** Partials stream to the existing "heard" text and voice meter.
- **On release.** `session_finish` produces the final text. If that is not the full-context pass, re-run the buffer through `tinyasr_file_*` (beam 4); the spike should check which it is. Then `dictatedTitle` sends the text to Capture.
- **End of turn.** Release ends the turn, so `eou` is only useful later, for hands-free stop.
- **Language.** One language per session, chosen in a setting and defaulting to the phone locale. Daniel needs `en-ru-uk` and `en-es-it-pt`. `tinylid` is out of the MVP.
- **Delivery.** Download on demand over HTTPS with a pinned SHA-256, into app files excluded from backup. Unload the pack when idle, and allow deleting packs. Don't bundle: two packs are about 65 MB.
- **Fallback order.** TinyASR if its pack is present, else platform STT, else "unavailable". Never a server.

## 5. MVP scope

- **In:** Android. The current plus-button gestures. Live partials, with the final text going to Capture. Pack download, delete and language choice. Fallback to platform STT. No audio kept and no transcripts logged.
- **Out:** iOS, tinylid, agent voice commands, the Delegate mic, voice search, hands-free stop, moving the trigger to Atlas, and Russian or Italian Capture parsing.

## 6. Phases (about 6–9 engineer-days)

| Phase | Work | Acceptance targets (proposed) | Days |
| --- | --- | --- | --- |
| 0 Spike, off the Mac | arm64 build, minimal JNI app, WAV tests | Reproducible build. `.so` size recorded. EN, RU and IT phrases readable | 1–2 |
| 1 Module | Audio, events, dev-client build | Runs on the Pixel. p50 partial latency ≤ 500 ms | 2–3 |
| 2 Wiring | Engine choice, Settings, download, fallback | PAR-069 gestures unchanged. Works with no pack | 2 |
| 3 Measure | Pixel timings, RAM, a 10-phrase set per language | Cold load ≤ 1.5 s. Peak RAM ≤ 200 MB. Release-to-final ≤ 700 ms. WER no worse than platform STT. APK delta recorded. Nothing in logcat | 1–2 |

Proposed owner: ARCHON for engineering, with VECTOR confirming scope. Proposed plan review by Daniel: 2 Jan 2027.

## 7. Risks

1. Native build complexity (Rust Android targets, NDK/CMake in an Expo module, dev-client rebuild). The Mac has about 13 GB free, so build on the VPS or EAS.
2. Upstream churn: the project is weeks old, the API went from v8 to v10, and the licence changed recently.
3. Pixel speed and memory are unmeasured, and the published figures conflict.
4. Also: pack size on mobile data; attribution (Apache NOTICE, YODAS CC BY 3.0, Silero MIT); and making sure the new module never logs speech.

## 8. Questions for Daniel

1. Is "walkie-talkie" the plus-button hold-to-talk, or a new hold on the Atlas control?
2. Should the transcript go only to Capture, or also to agent commands or search?
3. English, Russian and Italian (two packs, ~66 MB), or one pack first?
4. Download on demand (recommended) or bundled? Wi-Fi only?
5. Keep platform STT as the fallback?
6. Is a dev-client rebuild OK now, and where should native builds run?
7. Should non-English transcripts be parsed? Capture is English-only today.
