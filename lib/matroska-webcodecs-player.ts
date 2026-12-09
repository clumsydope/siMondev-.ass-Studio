import {
  AudioBufferSink,
  BlobSource,
  EncodedPacketSink,
  Input,
  MATROSKA,
  type InputAudioTrack,
  type InputVideoTrack,
} from 'mediabunny';

export interface MatroskaPlayerCallbacks {
  onTime: (timeSeconds: number) => void;
  onMetadata: (metadata: {
    durationSeconds: number;
    width: number;
    height: number;
    codec: string;
    audioAvailable: boolean;
  }) => void;
  onWaveformPeaks?: (peaks: number[]) => void;
  onAudioError: (error: Error) => void;
  onError: (error: Error) => void;
  onEnded: () => void;
}

export class MatroskaWebCodecsPlayer {
  private readonly context: CanvasRenderingContext2D;
  private readonly packets: EncodedPacketSink;
  private readonly audioSink: AudioBufferSink | null;
  private readonly durationSeconds: number;
  private readonly width: number;
  private readonly height: number;
  private readonly waveformPeaks = new Array<number>(520).fill(0);
  private readonly audioSources = new Set<AudioBufferSourceNode>();
  private decoder: VideoDecoder | null = null;
  private frames: VideoFrame[] = [];
  private generation = 0;
  private animationFrame = 0;
  private playing = false;
  private seeking = false;
  private playRequestedDuringSeek = false;
  private closed = false;
  private currentTimeSeconds = 0;
  private anchorMediaTime = 0;
  private anchorPerformanceTime = 0;
  private playbackRate = 1;
  private audioContext: AudioContext | null = null;
  private audioClockActive = false;
  private audioAnchorContextTime = 0;
  private audioGeneration = 0;
  private pendingSeek: {
    target: number;
    resolve: () => void;
    reject: (error: Error) => void;
  } | null = null;

  private constructor(
    private readonly input: Input,
    track: InputVideoTrack,
    private readonly decoderConfig: VideoDecoderConfig,
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: MatroskaPlayerCallbacks,
    audioSink: AudioBufferSink | null,
    audioAvailable: boolean,
    durationSeconds: number,
    width: number,
    height: number
  ) {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('The browser could not create the video canvas context.');
    this.context = context;
    this.packets = new EncodedPacketSink(track);
    this.audioSink = audioSink;
    this.durationSeconds = durationSeconds;
    this.width = width;
    this.height = height;
    canvas.width = width;
    canvas.height = height;
    callbacks.onMetadata({
      durationSeconds,
      width,
      height,
      codec: decoderConfig.codec,
      audioAvailable,
    });
  }

  public static async open(
    file: File,
    canvas: HTMLCanvasElement,
    callbacks: MatroskaPlayerCallbacks
  ): Promise<MatroskaWebCodecsPlayer> {
    if (typeof VideoDecoder === 'undefined' || typeof EncodedVideoChunk === 'undefined') {
      throw new Error('This browser does not expose the WebCodecs VideoDecoder API.');
    }

    const input = new Input({ formats: [MATROSKA], source: new BlobSource(file) });
    try {
      if (!(await input.canRead())) {
        throw new Error('Mediabunny could not identify this file as Matroska.');
      }

      const track = await input.getPrimaryVideoTrack();
      if (!track) throw new Error('The selected Matroska file has no video track.');

      const audioTrack: InputAudioTrack | null = await input.getPrimaryAudioTrack();
      let audioAvailable = false;
      let audioSink: AudioBufferSink | null = null;
      let audioSetupError: Error | null = null;
      if (audioTrack) {
        try {
          audioAvailable = await audioTrack.canDecode();
          if (audioAvailable) audioSink = new AudioBufferSink(audioTrack);
        } catch (error) {
          audioSetupError =
            error instanceof Error ? error : new Error('Could not initialize audio decoding.');
          audioAvailable = false;
          audioSink = null;
        }
      }

      const config = await track.getDecoderConfig();
      if (!config) throw new Error('Mediabunny could not create a WebCodecs decoder configuration.');
      const support = await VideoDecoder.isConfigSupported(config);
      if (!support.supported) {
        throw new Error(
          `WebCodecs cannot decode ${config.codec} in this browser. Switch to FFmpeg playback or transcode the media.`
        );
      }

      const metadataDuration = await input.getDurationFromMetadata([track]);
      const durationSeconds =
        metadataDuration && metadataDuration > 0
          ? metadataDuration
          : await track.computeDuration();
      if (!(durationSeconds > 0)) {
        throw new Error('Mediabunny could not determine the video duration.');
      }

      const width = await track.getDisplayWidth();
      const height = await track.getDisplayHeight();
      if (!(width > 0) || !(height > 0)) {
        throw new Error('Mediabunny could not determine the video dimensions.');
      }

      const player = new MatroskaWebCodecsPlayer(
        input,
        track,
        support.config ?? config,
        canvas,
        callbacks,
        audioSink,
        audioAvailable,
        durationSeconds,
        width,
        height
      );
      if (audioSetupError) callbacks.onAudioError(audioSetupError);
      return player;
    } catch (error) {
      input.dispose();
      throw error;
    }
  }

  public get currentTime(): number {
    if (!this.playing) return this.currentTimeSeconds;
    if (this.audioContext && this.audioSink && this.audioClockActive) {
      return Math.max(
        0,
        Math.min(
          this.durationSeconds,
          (this.audioContext.currentTime - this.audioAnchorContextTime) * this.playbackRate
        )
      );
    }
    return Math.max(
      0,
      Math.min(
        this.durationSeconds,
        this.anchorMediaTime +
          ((performance.now() - this.anchorPerformanceTime) / 1000) * this.playbackRate
      )
    );
  }

  public get isPlaying(): boolean {
    return this.playing;
  }

  public async seek(timeSeconds: number): Promise<void> {
    if (this.closed) return;
    const resumeAfterSeek = this.playing;
    this.pause();
    this.pendingSeek?.reject(new DOMException('Seek superseded by a newer request.', 'AbortError'));
    this.pendingSeek = null;
    const target = Math.max(0, Math.min(this.durationSeconds, timeSeconds));
    this.currentTimeSeconds = target;
    this.callbacks.onTime(target);
    this.releaseFrames();
    if (this.decoder && this.decoder.state !== 'closed') this.decoder.close();
    this.decoder = null;
    const generation = ++this.generation;
    this.seeking = true;
    try {
      const keyPacket = await this.packets.getKeyPacket(target);
      if (this.closed || generation !== this.generation) return;
      if (!keyPacket) throw new Error('No keyframe was found before the requested timestamp.');

      let resolveSeek: (() => void) | undefined;
      let rejectSeek: ((error: Error) => void) | undefined;
      const frameReady = new Promise<void>((resolve, reject) => {
        resolveSeek = resolve;
        rejectSeek = reject;
      });
      this.pendingSeek = {
        target,
        resolve: () => resolveSeek?.(),
        reject: (error) => rejectSeek?.(error),
      };

      const decoder = new VideoDecoder({
        output: (frame) => this.handleFrame(frame, generation),
        error: (error) => this.handleDecoderError(error, generation),
      });
      decoder.configure(this.decoderConfig);
      this.decoder = decoder;
      void this.pumpPackets(keyPacket, generation);
      await frameReady;
    } catch (error) {
      if (this.generation !== generation) return;
      this.playRequestedDuringSeek = false;
      throw error;
    } finally {
      if (generation === this.generation) this.seeking = false;
    }
    if (this.generation !== generation) return;
    const shouldResume = resumeAfterSeek || this.playRequestedDuringSeek;
    this.playRequestedDuringSeek = false;
    if (shouldResume && !this.closed) await this.play();
  }

  public async play(): Promise<void> {
    if (this.closed || this.playing) return;
    if (this.seeking) {
      this.playRequestedDuringSeek = true;
      return;
    }
    if (this.currentTimeSeconds >= this.durationSeconds) {
      await this.seek(0);
      return this.play();
    }

    let audioReady = false;
    if (this.audioSink && typeof AudioContext !== 'undefined') {
      try {
        this.audioContext ??= new AudioContext();
        await this.audioContext.resume();
        audioReady = this.audioContext.state === 'running';
        if (!audioReady) {
          this.callbacks.onAudioError(new Error('Web Audio did not enter the running state.'));
        }
      } catch (error) {
        this.callbacks.onAudioError(
          error instanceof Error ? error : new Error('Could not start Web Audio output.')
        );
      }
    } else if (this.audioSink) {
      this.callbacks.onAudioError(new Error('Web Audio is unavailable; video will play without sound.'));
    }

    this.playing = true;
    this.audioClockActive = audioReady;
    this.anchorMediaTime = this.currentTimeSeconds;
    this.anchorPerformanceTime = performance.now();
    if (this.audioContext && this.audioSink && this.audioClockActive) {
      this.audioAnchorContextTime =
        this.audioContext.currentTime + 0.04 - this.currentTimeSeconds / this.playbackRate;
      void this.pumpAudio(this.currentTimeSeconds, ++this.audioGeneration);
    }
    this.renderLoop();
  }

  public pause(): void {
    this.playRequestedDuringSeek = false;
    if (!this.playing) return;
    this.currentTimeSeconds = this.currentTime;
    this.playing = false;
    this.audioClockActive = false;
    this.stopAudioSources();
    cancelAnimationFrame(this.animationFrame);
    this.callbacks.onTime(this.currentTimeSeconds);
  }

  public setPlaybackRate(rate: number): void {
    const nextRate = Math.max(0.25, Math.min(4, rate));
    if (this.playbackRate === nextRate) return;
    const time = this.currentTime;
    this.currentTimeSeconds = time;
    this.playbackRate = nextRate;
    if (!this.playing) return;

    this.anchorMediaTime = time;
    this.anchorPerformanceTime = performance.now();
    this.stopAudioSources();
    if (this.audioContext && this.audioSink && this.audioClockActive) {
      this.audioAnchorContextTime =
        this.audioContext.currentTime + 0.04 - time / this.playbackRate;
      void this.pumpAudio(time, ++this.audioGeneration);
    }
  }

  public close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.playing) {
      this.currentTimeSeconds = this.currentTime;
      this.playing = false;
      this.audioClockActive = false;
      this.playRequestedDuringSeek = false;
      this.stopAudioSources();
      cancelAnimationFrame(this.animationFrame);
    }
    this.generation++;
    this.pendingSeek?.reject(new Error('Video playback was closed.'));
    this.pendingSeek = null;
    if (this.decoder && this.decoder.state !== 'closed') this.decoder.close();
    this.decoder = null;
    this.releaseFrames();
    this.input.dispose();
    if (this.audioContext && this.audioContext.state !== 'closed') {
      void this.audioContext.close();
    }
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private async pumpAudio(startTime: number, generation: number): Promise<void> {
    if (!this.audioSink || !this.audioContext || !this.audioClockActive) return;
    try {
      for await (const wrapped of this.audioSink.buffers(startTime)) {
        if (this.closed || !this.playing || generation !== this.audioGeneration) return;
        this.updateWaveform(wrapped.buffer, wrapped.timestamp, wrapped.duration);
        const source = this.audioContext.createBufferSource();
        source.buffer = wrapped.buffer;
        source.playbackRate.value = this.playbackRate;
        source.connect(this.audioContext.destination);
        const now = this.audioContext.currentTime;
        let when = this.audioAnchorContextTime + wrapped.timestamp / this.playbackRate;
        let offset = 0;
        if (when < now) {
          offset = (now - when) * this.playbackRate;
          when = now;
        }
        if (offset >= wrapped.duration) continue;
        this.audioSources.add(source);
        source.onended = () => this.audioSources.delete(source);
        source.start(when, offset);
      }
    } catch (error) {
      if (this.closed || generation !== this.audioGeneration) return;
      this.callbacks.onAudioError(
        error instanceof Error ? error : new Error('WebCodecs audio decoding failed.')
      );
    }
  }

  private stopAudioSources(): void {
    this.audioGeneration++;
    for (const source of this.audioSources) {
      try {
        source.stop();
      } catch (error) {
        this.callbacks.onAudioError(
          error instanceof Error ? error : new Error('Could not stop Web Audio playback.')
        );
      }
    }
    this.audioSources.clear();
  }

  private updateWaveform(buffer: AudioBuffer, timestamp: number, duration: number): void {
    const firstBucket = Math.max(
      0,
      Math.min(this.waveformPeaks.length - 1, Math.floor((timestamp / this.durationSeconds) * this.waveformPeaks.length))
    );
    const lastBucket = Math.max(
      firstBucket,
      Math.min(
        this.waveformPeaks.length - 1,
        Math.floor(((timestamp + duration) / this.durationSeconds) * this.waveformPeaks.length)
      )
    );
    let peak = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const samples = buffer.getChannelData(channel);
      for (let index = 0; index < samples.length; index++) {
        peak = Math.max(peak, Math.abs(samples[index]));
      }
    }
    for (let bucket = firstBucket; bucket <= lastBucket; bucket++) {
      this.waveformPeaks[bucket] = Math.max(this.waveformPeaks[bucket], Number(peak.toFixed(3)));
    }
    this.callbacks.onWaveformPeaks?.([...this.waveformPeaks]);
  }

  private async pumpPackets(
    startPacket: Awaited<ReturnType<EncodedPacketSink['getKeyPacket']>>,
    generation: number
  ): Promise<void> {
    if (!startPacket) return;
    try {
      for await (const packet of this.packets.packets(startPacket)) {
        if (this.closed || generation !== this.generation) return;
        const decoder = this.decoder;
        if (!decoder) return;
        while (
          !this.closed &&
          generation === this.generation &&
          (decoder.decodeQueueSize >= 10 || this.frames.length >= 20)
        ) {
          await new Promise((resolve) => setTimeout(resolve, 8));
        }
        if (this.closed || generation !== this.generation) return;
        decoder.decode(packet.toEncodedVideoChunk());
      }
      if (!this.closed && generation === this.generation) {
        await this.decoder?.flush();
        if (generation === this.generation && this.pendingSeek) {
          this.drawFrameForTime(this.pendingSeek.target);
          this.pendingSeek.resolve();
          this.pendingSeek = null;
        }
      }
    } catch (error) {
      if (this.closed || generation !== this.generation) return;
      const normalized = error instanceof Error ? error : new Error(String(error));
      this.pendingSeek?.reject(normalized);
      this.callbacks.onError(normalized);
    }
  }

  private handleFrame(frame: VideoFrame, generation: number): void {
    if (this.closed || generation !== this.generation) {
      frame.close();
      return;
    }
    this.frames.push(frame);
    if (this.frames.length > 24) this.frames.shift()?.close();
    const pendingSeek = this.pendingSeek;
    const target = pendingSeek?.target;
    if (pendingSeek && target !== undefined) {
      this.drawFrameForTime(target);
      if (frame.timestamp / 1_000_000 >= target) {
        pendingSeek.resolve();
        if (this.pendingSeek === pendingSeek) this.pendingSeek = null;
      }
    } else if (!this.playing) {
      this.drawFrameForTime(this.currentTimeSeconds);
    }
  }

  private handleDecoderError(error: DOMException, generation: number): void {
    if (this.closed || generation !== this.generation) return;
    const normalized = new Error(`WebCodecs video decode failed: ${error.message}`);
    this.pendingSeek?.reject(normalized);
    this.pendingSeek = null;
    this.callbacks.onError(normalized);
  }

  private renderLoop = (): void => {
    if (!this.playing || this.closed) return;
    const time = this.currentTime;
    this.currentTimeSeconds = time;
    this.drawFrameForTime(time);
    this.callbacks.onTime(time);
    if (time >= this.durationSeconds) {
      this.playing = false;
      this.stopAudioSources();
      this.callbacks.onEnded();
      return;
    }
    this.animationFrame = requestAnimationFrame(this.renderLoop);
  };

  private drawFrameForTime(timeSeconds: number): void {
    const targetUs = timeSeconds * 1_000_000;
    let selectedIndex = -1;
    for (let index = 0; index < this.frames.length; index++) {
      if (this.frames[index].timestamp <= targetUs) selectedIndex = index;
      else break;
    }
    if (selectedIndex < 0 && this.pendingSeek) selectedIndex = 0;
    if (selectedIndex < 0) return;
    const selected = this.frames[selectedIndex];
    this.context.drawImage(selected, 0, 0, this.width, this.height);
    for (let index = 0; index <= selectedIndex; index++) this.frames[index].close();
    this.frames.splice(0, selectedIndex + 1);
  }

  private releaseFrames(): void {
    for (const frame of this.frames) frame.close();
    this.frames = [];
  }
}
