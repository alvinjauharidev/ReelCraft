export type VocalEnhancerPreset = "studio-clarity" | "podcast-warm" | "crisp-social";

export interface AudioPreviewParams {
  previewMode: "clean" | "original";
  denoiseEnabled: boolean;
  denoiseIntensity: number; // 0..100
  vocalEnhancerEnabled: boolean;
  vocalEnhancerPreset: VocalEnhancerPreset;
  vocalEnhancerIntensity: number; // 0..100 (vocalMixPercent)
}

export class RealtimeAudioPreviewEngine {
  private ctx: AudioContext | null = null;
  private denoisedBuffer: AudioBuffer | null = null;
  private enhancedBuffer: AudioBuffer | null = null;

  private drySource: AudioBufferSourceNode | null = null;
  private wetSource: AudioBufferSourceNode | null = null;

  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;

  private playing = false;
  private loadedKey = "";

  public isReady(): boolean {
    return Boolean(this.ctx && this.denoisedBuffer && this.enhancedBuffer);
  }

  private ensureGraph(): AudioContext {
    if (this.ctx) return this.ctx;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    this.dryGain = ctx.createGain();
    this.wetGain = ctx.createGain();
    this.dryGain.connect(ctx.destination);
    this.wetGain.connect(ctx.destination);

    return ctx;
  }

  public async loadTracks(denoisedUrl: string, enhancedUrl: string): Promise<boolean> {
    const key = `${denoisedUrl}|${enhancedUrl}`;
    if (this.loadedKey === key && this.isReady()) return true;

    try {
      const ctx = this.ensureGraph();
      const [dryResp, wetResp] = await Promise.all([fetch(denoisedUrl), fetch(enhancedUrl)]);
      if (!dryResp.ok || !wetResp.ok) return false;
      const [dryBuf, wetBuf] = await Promise.all([dryResp.arrayBuffer(), wetResp.arrayBuffer()]);
      this.denoisedBuffer = await ctx.decodeAudioData(dryBuf);
      this.enhancedBuffer = await ctx.decodeAudioData(wetBuf);
      this.loadedKey = key;
      return true;
    } catch {
      return false;
    }
  }

  public updateParams(params: AudioPreviewParams): void {
    if (!this.ctx || !this.dryGain || !this.wetGain) return;
    const now = this.ctx.currentTime;

    if (params.previewMode === "original") {
      this.dryGain.gain.setTargetAtTime(0, now, 0.01);
      this.wetGain.gain.setTargetAtTime(0, now, 0.01);
      return;
    }

    const mix = params.vocalEnhancerEnabled
      ? Math.max(0, Math.min(1, params.vocalEnhancerIntensity / 100))
      : 0;
    this.dryGain.gain.setTargetAtTime(1 - mix, now, 0.01);
    this.wetGain.gain.setTargetAtTime(mix, now, 0.01);
  }

  private stopSources(): void {
    try {
      this.drySource?.stop();
    } catch {
      // ignore
    }
    try {
      this.wetSource?.stop();
    } catch {
      // ignore
    }
    this.drySource?.disconnect();
    this.wetSource?.disconnect();
    this.drySource = null;
    this.wetSource = null;
  }

  public playAt(offsetSec: number, playbackRate = 1): void {
    if (!this.isReady() || !this.ctx || !this.denoisedBuffer || !this.enhancedBuffer || !this.dryGain || !this.wetGain) {
      return;
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    this.stopSources();

    const safeOffset = Math.max(0, Math.min(offsetSec, Math.max(0, this.denoisedBuffer.duration - 0.05)));
    const startAt = this.ctx.currentTime + 0.005;

    const drySrc = this.ctx.createBufferSource();
    drySrc.buffer = this.denoisedBuffer;
    drySrc.playbackRate.value = playbackRate;
    drySrc.connect(this.dryGain);

    const wetSrc = this.ctx.createBufferSource();
    wetSrc.buffer = this.enhancedBuffer;
    wetSrc.playbackRate.value = playbackRate;
    wetSrc.connect(this.wetGain);

    // Start both sources at the exact same AudioContext timestamp for sample-locked sync
    drySrc.start(startAt, safeOffset);
    wetSrc.start(startAt, safeOffset);

    this.drySource = drySrc;
    this.wetSource = wetSrc;
    this.playing = true;
  }

  public pause(): void {
    this.stopSources();
    this.playing = false;
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public dispose(): void {
    this.stopSources();
    this.playing = false;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.denoisedBuffer = null;
    this.enhancedBuffer = null;
    this.loadedKey = "";
  }
}
