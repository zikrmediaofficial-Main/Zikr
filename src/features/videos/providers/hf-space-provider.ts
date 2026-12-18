import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import type { VideoGenerationInput, VideoGenerationResult, VideoProvider, VideoProviderName, HuggingFaceVideoVariant } from "./types";
import { aiVisualPolicyPromptLine } from "./ai-visual-policy";
import { freeGpuBudgetConfig, reserveFreeGpuSeconds } from "./free-gpu-budget";

const execFileAsync = promisify(execFile);

type HuggingFaceVariant = HuggingFaceVideoVariant;

const DEFAULT_SPACES: Record<HuggingFaceVariant, string> = {
  wan2_2_fast: "zerogpu-aoti/wan2-2-fp8da-aoti-faster",
  wan2_2_fast_extended: "r3gm/wan2-2-fp8da-aoti-preview2",
  ltx_fast: "Lightricks/ltx-video-distilled",
};

const PYTHON_TIMEOUT_MS =
  Math.max(120_000, Number(process.env.HF_VIDEO_PROVIDER_TIMEOUT_MS ?? 900_000) || 900_000);

// Hugging Face ZeroGPU quota errors apply to the authenticated account, not a
// single Space. Once observed, stop trying every HF provider for the rest of
// this worker process and let the deterministic FFmpeg renderer continue.
let freeZeroGpuQuotaExhausted = false;

function configuredSpace(variant: HuggingFaceVariant) {
  const value = variant === "ltx_fast" ? process.env.HF_LTX_FAST_SPACE : process.env.HF_WAN_SPACE;
  return value?.trim() || DEFAULT_SPACES[variant];
}

function configuredEnabled(variant: HuggingFaceVariant) {
  return (
    (variant === "ltx_fast"
      ? process.env.HF_LTX_FAST_VIDEO_ENABLED
      : process.env.HF_WAN_VIDEO_ENABLED)?.toLowerCase() === "true"
  );
}

function configuredPython() {
  return process.env.HF_VIDEO_PYTHON?.trim() || process.env.ARABIC_TTS_PYTHON?.trim() || "python3";
}

function styleAsset(style: VideoGenerationInput["style"]) {
  const normalized =
    style === "dawn" || style === "night" || style === "gold" || style === "emerald" || style === "paper" || style === "rose" ? style : "calm";
  return path.join(process.cwd(), "public", "video", "templates", normalized + ".svg");
}

async function makeWanConditioningImage(tempDir: string, style?: VideoGenerationInput["style"]) {
  const output = path.join(tempDir, "wan-conditioning.png");
  await execFileAsync(
    "rsvg-convert",
    ["-w", "832", "-h", "480", styleAsset(style), "-o", output],
    { timeout: 30_000, maxBuffer: 2 * 1024 * 1024 },
  );
  return output;
}

async function writePromptFile(tempDir: string, input: VideoGenerationInput) {
  const kidsBrief = input.audience === "kids"
    ? [
        "Audience: children and families.",
        "Visual style: polished, warm, playful 2D storybook animation, clear silhouettes, friendly colors, readable composition.",
        "Show safe everyday environments and helpful behavior; no frightening scenes, injuries, weapons, dangerous imitation, or unsafe stunts.",
        "Do not depict prophets or sacred figures; do not add religious text, subtitles, lettering, logos, or recognizable copyrighted characters to the image.",
        input.seriesTitle ? "Series: " + input.seriesTitle + "." : "",
        Number.isInteger(input.episodeNumber) ? "Episode: " + input.episodeNumber + "." : "",
        input.learningObjective ? "Learning objective: " + input.learningObjective + "." : "",
      ]
    : [];
  const prompt = [
    input.audience === "kids"
      ? "Create a polished, child-safe animated story scene for the ZIKR family learning platform."
      : "Create a premium cinematic Arabic Islamic short video for the ZIKR platform.",
    ...kidsBrief,
    // Never pass the Arabic source text or title to the video model: text-to-video
    // models paint it as garbled, mangled lettering across the background.
    // The real text is added later by the renderer as subtitles.
    "Scene: an abstract, calm, respectful background with soft light, slow gentle motion, natural or architectural textures, no people.",
    "Absolutely no text, letters, writing, calligraphy, Arabic script, numbers, logos or watermarks anywhere in the frame.",
    aiVisualPolicyPromptLine(),
  ]
    .filter(Boolean)
    .join("\n");
  const promptPath = path.join(tempDir, "prompt.txt");
  await writeFile(promptPath, prompt, "utf8");
  return promptPath;
}

export class HuggingFaceSpaceVideoProvider implements VideoProvider {
  readonly name: VideoProviderName;
  private readonly variant: HuggingFaceVariant;
  private readonly customSpace?: string;
  private readonly explicitlyEnabled: boolean;

  constructor(
    variant: HuggingFaceVariant,
    options?: { name?: VideoProviderName; space?: string; enabled?: boolean },
  ) {
    this.variant = variant;
    // The built-in LTX provider is gone; the ltx_fast variant survives only for an operator's
    // own custom Space, which always supplies its own name.
    this.name = options?.name ?? "hf_wan";
    this.customSpace = options?.space;
    this.explicitlyEnabled = options?.enabled ?? false;
  }

  async isAvailable() {
    if (freeZeroGpuQuotaExhausted) return false;
    if (this.customSpace ? !this.explicitlyEnabled : !configuredEnabled(this.variant)) return false;
    try {
      await execFileAsync(
        configuredPython(),
        ["-c", "import gradio_client; print('gradio_client:ok')"],
        { timeout: 20_000, maxBuffer: 512_000 },
      );
      return true;
    } catch {
      return false;
    }
  }

  async generate(input: VideoGenerationInput): Promise<VideoGenerationResult> {
    if (!(await this.isAvailable())) {
      return {
        ok: false,
        provider: this.name,
        error: this.name + " is disabled or gradio_client is unavailable.",
      };
    }

    // Reserve the day's free GPU before the call, not after it. A refusal here is a budget
    // statement the panel can show - "daily free GPU budget spent, resets at X" - rather than a
    // provider failure the operator reads as "try again". Custom Spaces run on the operator's own
    // account, so their quota is theirs and is not counted against this one.
    if (!this.customSpace) {
      const budgetConfig = freeGpuBudgetConfig();
      const reservation = await reserveFreeGpuSeconds(budgetConfig.secondsPerCall, budgetConfig);
      if (!reservation.allowed) {
        console.warn("[hf-video] " + this.name + " refused before the call: " + reservation.message);
        return { ok: false, provider: this.name, error: reservation.message };
      }
    }

    const tempDir = await mkdtemp(path.join(tmpdir(), "zikr-" + this.name + "-"));
    const outputPath = path.join(tempDir, input.requestId + ".mp4");
    const promptPath = await writePromptFile(tempDir, input);
    let conditioningImage: string | null = null;

    try {
      if (this.variant !== "ltx_fast") {
        conditioningImage = await makeWanConditioningImage(tempDir, input.style);
      }

      const space = this.customSpace || configuredSpace(this.variant);
      const defaultSpace = DEFAULT_SPACES[this.variant];
      const publicSpace = Boolean(this.customSpace) || space !== defaultSpace;
      const args = [
        "scripts/jobs/hf-space-video.py",
        "--provider",
        this.variant,
        "--space",
        space,
        "--prompt-file",
        promptPath,
        "--output",
        outputPath,
        "--duration",
        String(Math.min(8, Math.max(2, Math.round(input.durationSeconds ?? 6)))),
        "--seed",
        String(Math.abs(hashCode(input.requestId))),
      ];

      if (conditioningImage) args.push("--image", conditioningImage);

      const childEnv: NodeJS.ProcessEnv = { ...process.env };
      if (publicSpace) {
        // Only the two built-in Spaces may receive the server HF token.
        // Admin-configured or environment-overridden public Spaces are untrusted.
        args.push("--public-space");
        childEnv.HF_TOKEN = "";
        delete childEnv.HF_TOKEN_PATH;
        delete childEnv.HUGGING_FACE_HUB_TOKEN;
        delete childEnv.HUGGINGFACE_HUB_TOKEN;
        childEnv.HF_HOME = path.join(tempDir, "hf-home");
        childEnv.HF_HUB_DISABLE_IMPLICIT_TOKEN = "1";
      }

      const { stdout, stderr } = await execFileAsync(configuredPython(), args, {
        timeout: PYTHON_TIMEOUT_MS,
        maxBuffer: 4 * 1024 * 1024,
        env: childEnv,
      });

      if (stdout.trim()) console.log("[" + this.name + "] " + stdout.trim());
      if (stderr.trim()) console.warn("[" + this.name + "] " + stderr.trim());

      return {
        ok: true,
        provider: this.name,
        localPath: outputPath,
        durationSeconds: input.durationSeconds,
        audioPresent: false,
      };
    } catch (error) {
      const message = (error instanceof Error ? error.message : String(error)).slice(0, 2000);
      // Both wordings are the same condition: "You have exceeded your ZeroGPU
      // quota (...)" for the seconds-based check and "You have exceeded your
      // ZeroGPU runs limit" for the count-based one. Missing the second meant
      // every later request in the process paid two dead Space calls before
      // falling through to the renderer.
      if (/free ZeroGPU quota|ZeroGPU quota.*exceeded|exceeded.*ZeroGPU quota|ZeroGPU runs limit/i.test(message)) {
        freeZeroGpuQuotaExhausted = true;
        console.warn("[hf-video] Free ZeroGPU quota exhausted; skipping remaining Hugging Face providers for this worker process.");
      }
      return {
        ok: false,
        provider: this.name,
        error: message,
      };
    } finally {
      await rm(promptPath, { force: true }).catch(() => undefined);
      if (conditioningImage) await rm(conditioningImage, { force: true }).catch(() => undefined);
    }
  }
}

function hashCode(value: string) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(index);
    hash |= 0;
  }
  return hash;
}
