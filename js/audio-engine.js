(function () {
  'use strict';

  const { PALETTES, getPalette } = window.SoundConfig;

  let sharedAudioCtx = null;

  function getAudioContext() {
    if (!sharedAudioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) sharedAudioCtx = new Ctx();
    }
    if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  }

  function pickSupportedMime() {
    if (typeof MediaRecorder === 'undefined') return '';
    const candidates = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus',
      'audio/ogg'
    ];
    for (const mime of candidates) {
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    }
    return '';
  }

  // ===== Subtle Tactile UI Sound Effects =====
  const SfxEngine = {
    enabled: true,

    playCrank() {
      if (!this.enabled) return;
      const ctx = getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      for (let i = 0; i < 4; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520 + i * 70, now + i * 0.11);
        osc.frequency.exponentialRampToValueAtTime(190, now + i * 0.11 + 0.055);
        gain.gain.setValueAtTime(0.08, now + i * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.06);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.11);
        osc.stop(now + i * 0.11 + 0.065);
      }
    },

    playPop() {
      if (!this.enabled) return;
      const ctx = getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(860, now + 0.08);
      osc.frequency.exponentialRampToValueAtTime(480, now + 0.18);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.23);
    },

    playStamp() {
      if (!this.enabled) return;
      const ctx = getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      // Soft thud + crisp sparkle
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.12);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);

      const chime = ctx.createOscillator();
      const cg = ctx.createGain();
      chime.type = 'triangle';
      chime.frequency.setValueAtTime(784, now + 0.04);
      chime.frequency.setValueAtTime(1046.5, now + 0.12);
      cg.gain.setValueAtTime(0.05, now + 0.04);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      chime.connect(cg);
      cg.connect(ctx.destination);
      chime.start(now + 0.04);
      chime.stop(now + 0.34);
    }
  };

  // ===== Live Audio Recorder (3–5s) =====
  class AudioRecorder {
    constructor() {
      this.mediaRecorder = null;
      this.stream = null;
      this.analyser = null;
      this.sourceNode = null;
      this.chunks = [];
      this.startTime = 0;
      this.isRecording = false;
      this.rafId = null;
      this.autoTimer = null;
    }

    async start({ durationSec = 5, onTick, onWaveform, onComplete, onError }) {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('当前浏览器不支持麦克风录音，请使用 HTTPS 或尝试导入音频文件');
        }
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: true
          }
        });

        const ctx = getAudioContext();
        this.sourceNode = ctx.createMediaStreamSource(this.stream);
        this.analyser = ctx.createAnalyser();
        this.analyser.fftSize = 256;
        this.sourceNode.connect(this.analyser);

        const mimeType = pickSupportedMime();
        this.chunks = [];
        this.mediaRecorder = mimeType
          ? new MediaRecorder(this.stream, { mimeType })
          : new MediaRecorder(this.stream);

        this.mediaRecorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) this.chunks.push(e.data);
        };

        this.mediaRecorder.onstop = () => {
          const elapsed = Math.max(0.4, (performance.now() - this.startTime) / 1000);
          const finalType = this.mediaRecorder.mimeType || mimeType || 'audio/webm';
          const blob = new Blob(this.chunks, { type: finalType });
          this.cleanup();
          if (onComplete) onComplete({ blob, duration: Math.min(elapsed, durationSec + 0.2), mimeType: finalType });
        };

        this.isRecording = true;
        this.startTime = performance.now();
        this.mediaRecorder.start(100);

        const freqData = new Uint8Array(this.analyser.frequencyBinCount);
        const loop = () => {
          if (!this.isRecording) return;
          const elapsed = (performance.now() - this.startTime) / 1000;
          if (this.analyser && onWaveform) {
            this.analyser.getByteTimeDomainData(freqData);
            onWaveform(freqData);
          }
          if (onTick) onTick(Math.min(elapsed, durationSec), durationSec);
          if (elapsed >= durationSec) {
            this.stop();
            return;
          }
          this.rafId = requestAnimationFrame(loop);
        };
        this.rafId = requestAnimationFrame(loop);
        this.autoTimer = setTimeout(() => this.stop(), durationSec * 1000 + 80);
      } catch (err) {
        this.cleanup();
        if (onError) onError(err);
      }
    }

    stop() {
      if (!this.isRecording) return;
      this.isRecording = false;
      if (this.rafId) cancelAnimationFrame(this.rafId);
      if (this.autoTimer) clearTimeout(this.autoTimer);
      try {
        if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
          this.mediaRecorder.stop();
        }
      } catch (_) {
        this.cleanup();
      }
    }

    cleanup() {
      this.isRecording = false;
      if (this.rafId) cancelAnimationFrame(this.rafId);
      if (this.autoTimer) clearTimeout(this.autoTimer);
      this.rafId = null;
      this.autoTimer = null;
      if (this.stream) {
        this.stream.getTracks().forEach((t) => t.stop());
        this.stream = null;
      }
      if (this.sourceNode) {
        try { this.sourceNode.disconnect(); } catch (_) {}
        this.sourceNode = null;
      }
      this.analyser = null;
    }
  }

  // ===== Audio Waveform & Acoustic Mood Analyzer =====
  const AudioAnalyzer = {
    async analyze(blob, bars = 40) {
      const fallback = {
        waveform: this.fallbackWaveform(bars),
        duration: 4.0,
        rms: 0.28,
        brightness: 0.45,
        moodLabel: '柔和城市 · 燕麦薄雾',
        paletteId: 'oat-mist'
      };

      try {
        const arrayBuf = await blob.arrayBuffer();
        const ctx = getAudioContext();
        if (!ctx) return fallback;
        const audioBuf = await ctx.decodeAudioData(arrayBuf.slice(0));
        const channel = audioBuf.getChannelData(0);
        const total = channel.length;
        const duration = Math.max(0.5, audioBuf.duration);

        // Downsampled RMS peaks
        const blockSize = Math.max(1, Math.floor(total / bars));
        const rawPeaks = [];
        let maxPeak = 0.001;
        let sumSq = 0;
        let zcrCount = 0;

        for (let i = 0; i < bars; i++) {
          const start = i * blockSize;
          const end = Math.min(total, start + blockSize);
          let peak = 0;
          let localSq = 0;
          for (let j = start; j < end; j++) {
            const v = Math.abs(channel[j]);
            if (v > peak) peak = v;
            localSq += channel[j] * channel[j];
            if (j > 0 && ((channel[j] >= 0 && channel[j - 1] < 0) || (channel[j] < 0 && channel[j - 1] >= 0))) {
              zcrCount++;
            }
          }
          sumSq += localSq;
          const rmsBlock = Math.sqrt(localSq / Math.max(1, end - start));
          const mixed = peak * 0.45 + rmsBlock * 0.55;
          rawPeaks.push(mixed);
          if (mixed > maxPeak) maxPeak = mixed;
        }

        const waveform = rawPeaks.map((v) => {
          const norm = Math.pow(v / maxPeak, 0.72);
          return Math.round(Math.max(0.12, Math.min(1, norm)) * 100) / 100;
        });

        const rms = Math.sqrt(sumSq / Math.max(1, total));
        const zcrRate = (zcrCount / Math.max(1, duration)) / (audioBuf.sampleRate * 0.5);
        const brightness = Math.max(0, Math.min(1, zcrRate * 3.8));

        const mood = this.deriveMood(rms, brightness);
        return {
          waveform,
          duration: Math.round(duration * 10) / 10,
          rms: Math.round(rms * 100) / 100,
          brightness: Math.round(brightness * 100) / 100,
          moodLabel: mood.label,
          paletteId: mood.paletteId
        };
      } catch (_) {
        return fallback;
      }
    },

    deriveMood(rms, brightness) {
      if (brightness > 0.62 && rms > 0.14) {
        return { label: '清脆明亮 · 琥珀午后', paletteId: 'honey-amber' };
      }
      if (brightness > 0.55 && rms <= 0.14) {
        return { label: '细碎微光 · 青灰细雨', paletteId: 'rainy-slate' };
      }
      if (brightness < 0.24 && rms > 0.16) {
        return { label: '低沉共鸣 · 靛青夜色', paletteId: 'indigo-night' };
      }
      if (brightness < 0.26 && rms <= 0.16) {
        return { label: '慵懒暖调 · 陶土暖阳', paletteId: 'terracotta' };
      }
      if (rms > 0.2) {
        return { label: '生机律动 · 苔原微风', paletteId: 'moss-sage' };
      }
      if (brightness > 0.38) {
        return { label: '暮色柔光 · 暮色梅子', paletteId: 'plum-dusk' };
      }
      return { label: '安静绵长 · 燕麦薄雾', paletteId: 'oat-mist' };
    },

    fallbackWaveform(bars) {
      const out = [];
      for (let i = 0; i < bars; i++) {
        const t = i / bars;
        const v = 0.28 + 0.55 * Math.sin(t * Math.PI) * (0.55 + 0.45 * Math.sin(i * 1.4));
        out.push(Math.round(Math.max(0.14, Math.min(0.98, v)) * 100) / 100);
      }
      return out;
    }
  };

  // ===== WAV Encoder for Offline Synthesized Demo Sounds =====
  function audioBufferToWavBlob(buffer) {
    const numChannels = buffer.numberOfChannels;
    const sampleRate = buffer.sampleRate;
    const numFrames = buffer.length;
    const bytesPerSample = 2;
    const blockAlign = numChannels * bytesPerSample;
    const dataSize = numFrames * blockAlign;
    const arrayBuffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(arrayBuffer);

    const writeStr = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);

    const ch0 = buffer.getChannelData(0);
    let offset = 44;
    for (let i = 0; i < numFrames; i++) {
      const sample = Math.max(-1, Math.min(1, ch0[i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
    return new Blob([arrayBuffer], { type: 'audio/wav' });
  }

  function createNoiseBuffer(ctx, duration) {
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.08 * white) / 1.08;
      data[i] = white * 0.45 + last * 1.4;
    }
    return buf;
  }

  // Synthesize charming real WAV ambient clips so the app is playable immediately
  async function synthesizeDemoBlob(key, duration = 4.2) {
    const sampleRate = 22050;
    const length = Math.floor(sampleRate * duration);
    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OfflineCtx) {
      return null;
    }
    const ctx = new OfflineCtx(1, length, sampleRate);
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, 0);
    master.gain.linearRampToValueAtTime(0.85, 0.25);
    master.gain.setValueAtTime(0.85, duration - 0.35);
    master.gain.linearRampToValueAtTime(0.001, duration);
    master.connect(ctx.destination);

    if (key === 'rain') {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, duration);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, 0);
      bp.Q.setValueAtTime(0.7, 0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.35, 0);
      src.connect(bp); bp.connect(g); g.connect(master);
      src.start(0);
      // Soft raindrops
      for (let t = 0.2; t < duration - 0.2; t += 0.16 + Math.random() * 0.28) {
        const drop = ctx.createOscillator();
        const dg = ctx.createGain();
        drop.type = 'sine';
        const f = 1100 + Math.random() * 1400;
        drop.frequency.setValueAtTime(f, t);
        drop.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.045);
        dg.gain.setValueAtTime(0.06 + Math.random() * 0.05, t);
        dg.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
        drop.connect(dg); dg.connect(master);
        drop.start(t); drop.stop(t + 0.06);
      }
    } else if (key === 'coffee') {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, duration);
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(2600, 0);
      hp.frequency.linearRampToValueAtTime(1500, duration * 0.7);
      hp.Q.setValueAtTime(1.1, 0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.04, 0);
      g.gain.linearRampToValueAtTime(0.34, 0.7);
      g.gain.linearRampToValueAtTime(0.18, duration * 0.8);
      g.gain.linearRampToValueAtTime(0.04, duration);
      src.connect(hp); hp.connect(g); g.connect(master);
      src.start(0);
      // Ceramic cup clink
      [1.2, 2.75].forEach((t, idx) => {
        const o = ctx.createOscillator();
        const og = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(idx === 0 ? 1880 : 2120, t);
        og.gain.setValueAtTime(0.12, t);
        og.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
        o.connect(og); og.connect(master);
        o.start(t); o.stop(t + 0.36);
      });
    } else if (key === 'subway') {
      // Low tunnel rumble
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, duration);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(190, 0);
      lp.frequency.linearRampToValueAtTime(320, 1.8);
      lp.frequency.linearRampToValueAtTime(140, duration);
      const rg = ctx.createGain();
      rg.gain.setValueAtTime(0.55, 0);
      rg.gain.linearRampToValueAtTime(0.7, 1.6);
      rg.gain.linearRampToValueAtTime(0.18, duration);
      src.connect(lp); lp.connect(rg); rg.connect(master);
      src.start(0);
      // Classic gentle station chime
      const notes = [587.33, 783.99, 987.77];
      notes.forEach((freq, i) => {
        const o = ctx.createOscillator();
        const og = ctx.createGain();
        o.type = 'triangle';
        const st = 0.65 + i * 0.34;
        o.frequency.setValueAtTime(freq, st);
        og.gain.setValueAtTime(0.16, st);
        og.gain.exponentialRampToValueAtTime(0.001, st + 0.85);
        o.connect(og); og.connect(master);
        o.start(st); o.stop(st + 0.9);
      });
    } else if (key === 'cat') {
      // Warm rhythmic purring
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const amp = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(26, 0);
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.65, 0);
      lfoGain.gain.setValueAtTime(0.22, 0);
      amp.gain.setValueAtTime(0.28, 0);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(185, 0);
      lfo.connect(lfoGain);
      lfoGain.connect(amp.gain);
      osc.connect(lp);
      lp.connect(amp);
      amp.connect(master);
      osc.start(0); lfo.start(0);
      // Soft meow chirp near end
      const m = ctx.createOscillator();
      const mg = ctx.createGain();
      m.type = 'triangle';
      m.frequency.setValueAtTime(520, 2.3);
      m.frequency.exponentialRampToValueAtTime(760, 2.52);
      m.frequency.exponentialRampToValueAtTime(480, 2.85);
      mg.gain.setValueAtTime(0.001, 2.3);
      mg.gain.linearRampToValueAtTime(0.08, 2.42);
      mg.gain.exponentialRampToValueAtTime(0.001, 2.9);
      m.connect(mg); mg.connect(master);
      m.start(2.3); m.stop(2.92);
    } else if (key === 'wind') {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, duration);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(1.4, 0);
      bp.frequency.setValueAtTime(340, 0);
      bp.frequency.linearRampToValueAtTime(780, duration * 0.45);
      bp.frequency.linearRampToValueAtTime(420, duration * 0.8);
      bp.frequency.linearRampToValueAtTime(620, duration);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18, 0);
      g.gain.linearRampToValueAtTime(0.46, duration * 0.42);
      g.gain.linearRampToValueAtTime(0.16, duration * 0.72);
      g.gain.linearRampToValueAtTime(0.32, duration * 0.9);
      src.connect(bp); bp.connect(g); g.connect(master);
      src.start(0);
    } else {
      // Bakery wind chime
      const chord = [1046.5, 1318.5, 1567.98, 2093.0];
      const times = [0.25, 0.7, 1.15, 1.9, 2.45];
      times.forEach((t, i) => {
        const f = chord[i % chord.length];
        const o = ctx.createOscillator();
        const o2 = ctx.createOscillator();
        const og = ctx.createGain();
        o.type = 'sine';
        o2.type = 'sine';
        o.frequency.setValueAtTime(f, t);
        o2.frequency.setValueAtTime(f * 2.01, t);
        og.gain.setValueAtTime(0.15, t);
        og.gain.exponentialRampToValueAtTime(0.0008, t + 1.35);
        o.connect(og); o2.connect(og); og.connect(master);
        o.start(t); o2.start(t);
        o.stop(t + 1.4); o2.stop(t + 1.4);
      });
    }

    const rendered = await ctx.startRendering();
    return audioBufferToWavBlob(rendered);
  }

  // ===== Single Active Audio Player =====
  const AudioPlayer = {
    audio: new Audio(),
    activeId: null,
    objectUrl: null,
    listeners: new Set(),

    onChange(fn) {
      this.listeners.add(fn);
      return () => this.listeners.delete(fn);
    },

    emit() {
      const state = {
        id: this.activeId,
        playing: !this.audio.paused && !!this.activeId,
        currentTime: this.audio.currentTime || 0,
        duration: this.audio.duration || 0
      };
      this.listeners.forEach((fn) => fn(state));
    },

    playSpecimen(id, blob) {
      if (!blob) return;
      if (this.activeId === id && !this.audio.paused) {
        this.pause();
        return;
      }
      if (this.activeId === id && this.audio.paused && this.objectUrl) {
        this.audio.play().catch(() => {});
        this.emit();
        return;
      }
      this.stop();
      this.activeId = id;
      this.objectUrl = URL.createObjectURL(blob);
      this.audio.src = this.objectUrl;
      this.audio.currentTime = 0;
      this.audio.play().catch(() => {});
      this.emit();
    },

    seek(ratio) {
      if (this.audio.duration && Number.isFinite(this.audio.duration)) {
        this.audio.currentTime = Math.max(0, Math.min(1, ratio)) * this.audio.duration;
        this.emit();
      }
    },

    pause() {
      this.audio.pause();
      this.emit();
    },

    stop() {
      this.audio.pause();
      this.audio.currentTime = 0;
      if (this.objectUrl) {
        URL.revokeObjectURL(this.objectUrl);
        this.objectUrl = null;
      }
      this.activeId = null;
      this.emit();
    }
  };

  AudioPlayer.audio.addEventListener('timeupdate', () => AudioPlayer.emit());
  AudioPlayer.audio.addEventListener('play', () => AudioPlayer.emit());
  AudioPlayer.audio.addEventListener('pause', () => AudioPlayer.emit());
  AudioPlayer.audio.addEventListener('ended', () => {
    AudioPlayer.activeId = null;
    AudioPlayer.emit();
  });

  window.SoundAudio = {
    SfxEngine,
    AudioRecorder,
    AudioAnalyzer,
    AudioPlayer,
    synthesizeDemoBlob,
    PALETTES,
    getPalette
  };
})();
