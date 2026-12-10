/**
 * 효과음: 음원 파일 없이 Web Audio로 직접 합성한다 (용량 0, 라이선스 걱정 없음).
 *
 *  - 나무 '톡': 아주 짧은 잡음(충격)을 공명 필터 몇 개에 통과시키면 나무토막 소리가 난다.
 *  - 금속 '딸깍': 정수배가 아닌 사인파 몇 개를 빠르게 감쇠시키면 금속성 울림이 된다.
 *  - 마찰음: 반복 재생하는 잡음을 대역 필터로 거르고, 끄는 속도에 따라 볼륨을 올린다.
 *
 * iOS 주의: 사용자의 첫 터치 안에서 AudioContext를 resume 해야 소리가 난다 (unlock).
 * 무음 스위치가 켜져 있어도 들리도록 audioSession을 'playback'으로 둔다 (지원 기기만).
 */

interface Nodes {
  ctx: AudioContext;
  master: GainNode;
  noise: AudioBuffer;
}

export class Sfx {
  private n?: Nodes;
  private slide?: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode };
  muted = localStorage.getItem('gulsoe.muted') === '1';

  unlock(): void {
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession) nav.audioSession.type = 'playback';
    } catch {
      /* 지원 안 함 */
    }
    if (!this.n) {
      const AC =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.ratio.value = 4;
      comp.connect(ctx.destination);
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.9;
      master.connect(comp);
      const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.n = { ctx, master, noise };
    }
    if (this.n.ctx.state !== 'running') void this.n.ctx.resume();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    localStorage.setItem('gulsoe.muted', m ? '1' : '0');
    if (this.n) this.n.master.gain.setTargetAtTime(m ? 0 : 0.9, this.n.ctx.currentTime, 0.02);
  }

  /** 소리를 낼 수 있는 상태면 노드 묶음, 아니면 null */
  private live(): Nodes | null {
    return this.n && this.n.ctx.state === 'running' ? this.n : null;
  }

  /** 짧은 잡음 충격 → 공명 필터들 */
  private impact(freqs: number[], q: number, vol: number, decay: number): void {
    const a = this.live();
    if (!a) return;
    const t = a.ctx.currentTime;
    const src = a.ctx.createBufferSource();
    src.buffer = a.noise;
    const burst = a.ctx.createGain();
    burst.gain.setValueAtTime(0, t);
    burst.gain.linearRampToValueAtTime(1, t + 0.0015);
    burst.gain.exponentialRampToValueAtTime(0.001, t + 0.012);
    src.connect(burst);
    for (const f of freqs) {
      const bp = a.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f * (0.95 + Math.random() * 0.1);
      bp.Q.value = q;
      const g = a.ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      burst.connect(bp).connect(g).connect(a.master);
    }
    src.start(t, Math.random() * 0.5, decay + 0.05);
  }

  /** 나무끼리 부딪힘 (막혔을 때) */
  knock(intensity = 1): void {
    const v = Math.min(1, 0.35 + intensity * 0.65);
    this.impact([520, 1250, 2400], 9, 2.4 * v, 0.16);
  }

  /** 칸에 딱 맞춰졌을 때 */
  tick(): void {
    this.impact([1700, 3300], 12, 0.9, 0.06);
  }

  /** 숨은 금속 핀이 떨어짐: 맑은 울림 + 작은 되튐 */
  clink(): void {
    const a = this.live();
    if (!a) return;
    const ring = (delay: number, vol: number) => {
      const t = a.ctx.currentTime + delay;
      const lp = a.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 5200; // 상자 안이라 살짝 먹먹하게
      lp.connect(a.master);
      for (const [f, d] of [
        [1980, 0.42],
        [3170, 0.3],
        [4730, 0.18],
        [6100, 0.1],
      ]) {
        const o = a.ctx.createOscillator();
        o.frequency.value = f * (0.99 + Math.random() * 0.02);
        const g = a.ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(vol * 0.22, t + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g).connect(lp);
        o.start(t);
        o.stop(t + d + 0.05);
      }
    };
    ring(0, 1);
    ring(0.075, 0.45);
    ring(0.12, 0.2);
    this.impact([700, 1500], 7, 1.0, 0.08);
  }

  /** 조각이 빠져나감 */
  whoosh(): void {
    const a = this.live();
    if (!a) return;
    const t = a.ctx.currentTime;
    const src = a.ctx.createBufferSource();
    src.buffer = a.noise;
    const bp = a.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(380, t);
    bp.frequency.exponentialRampToValueAtTime(1800, t + 0.32);
    const g = a.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    src.connect(bp).connect(g).connect(a.master);
    src.start(t, Math.random() * 0.4, 0.45);
  }

  /** 풀었을 때 */
  chime(): void {
    const a = this.live();
    if (!a) return;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      const t = a.ctx.currentTime + i * 0.085;
      for (const [type, mul, vol] of [
        ['triangle', 1, 0.16],
        ['sine', 2, 0.06],
      ] as const) {
        const o = a.ctx.createOscillator();
        o.type = type;
        o.frequency.value = f * mul;
        const g = a.ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(vol, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
        o.connect(g).connect(a.master);
        o.start(t);
        o.stop(t + 1.5);
      }
    });
  }

  /** 끄는 동안 마찰음 */
  slideStart(): void {
    const a = this.live();
    if (!a || this.slide) return;
    const src = a.ctx.createBufferSource();
    src.buffer = a.noise;
    src.loop = true;
    const filter = a.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.8;
    const gain = a.ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(a.master);
    src.start();
    this.slide = { src, gain, filter };
  }

  /** speed: 셀/초 */
  slideSpeed(speed: number): void {
    if (!this.slide || !this.n) return;
    const s = Math.min(1, Math.abs(speed) / 14);
    const t = this.n.ctx.currentTime;
    this.slide.gain.gain.setTargetAtTime(s * 0.16, t, 0.03);
    this.slide.filter.frequency.setTargetAtTime(600 + s * 900, t, 0.05);
  }

  slideStop(): void {
    if (!this.slide || !this.n) return;
    const { src, gain } = this.slide;
    const t = this.n.ctx.currentTime;
    gain.gain.setTargetAtTime(0, t, 0.03);
    src.stop(t + 0.2);
    this.slide = undefined;
  }

  /** Android 등에서만 동작 (iOS Safari는 진동 API 미지원) */
  buzz(ms = 8): void {
    if (!this.muted && 'vibrate' in navigator) navigator.vibrate(ms);
  }
}
