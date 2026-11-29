import * as THREE from 'three';
import { playbackOrder } from '../formats/sheetJson.ts';
import type { SpriteAnimation, SpriteFrame } from '../formats/sprite.ts';
import { detectFps, inPlaceClip, rootTravel } from './clipUtils.ts';

export interface PlaybackState {
  clips: { name: string; duration: number }[];
  clip: number;
  playing: boolean;
  speed: number;
  loop: boolean;
  /** Seconds into the current clip. */
  time: number;
  duration: number;
  /** Sprite players only. */
  frame?: number;
  frameInClip?: number;
  frameCount?: number;
  /** Model clips: detected frame rate. */
  fps?: number;
  /** Model clips: root-motion lock and how far the root travels in this clip (m). */
  inPlace?: boolean;
  rootTravel?: number;
  /**
   * Model clips: previewing a crossfade from `clip` into `to`. `time` and `duration` then
   * cover the whole preview: the from clip once, the fade, then the to clip once.
   */
  transition?: TransitionState;
  unit: 'seconds' | 'frames' | 'degrees';
}

export interface Transition {
  /** Clip index to blend into. */
  to: number;
  /** Crossfade length in seconds. */
  fade: number;
  /** Match the clips' phase (e.g. left foot down in both), for cycles like walk and run. */
  sync: boolean;
}

export interface TransitionState extends Transition {
  /** Preview time where the fade starts / ends. */
  fadeStart: number;
  fadeEnd: number;
}

/**
 * The pose at time t of a transition preview: the from clip plays once (duration d0), then
 * fades into the to clip (d1) over `fade` seconds, then the to clip plays once. Both clips
 * loop while they play. With `sync`, both run at the same phase (fraction of their cycle),
 * and the cycle length eases from d0 to d1 during the fade, as engines do for walk ↔ run.
 */
export function transitionPose(t: number, d0: number, d1: number, fade: number, sync: boolean) {
  const a = d0;
  const b = d0 + fade;
  const total = b + d1;
  t = Math.max(0, Math.min(t, total));
  const weight = fade > 0 ? Math.max(0, Math.min(1, (t - a) / fade)) : t >= a ? 1 : 0;
  const wrap = (x: number, d: number) => (d > 0 ? ((x % d) + d) % d : 0);
  let fromTime: number, toTime: number;
  if (sync && d0 > 0 && d1 > 0) {
    // Phase advances at 1 / (cycle length), with the cycle length eased linearly over the fade.
    const faded = (w: number) => (Math.abs(d1 - d0) < 1e-9 ? (w * fade) / d0 : (fade / (d1 - d0)) * Math.log((d0 + (d1 - d0) * w) / d0));
    const phase = t <= a ? t / d0 : t <= b ? a / d0 + faded(weight) : a / d0 + faded(1) + (t - b) / d1;
    const frac = phase - Math.floor(phase);
    fromTime = frac * d0;
    toTime = frac * d1;
  } else {
    fromTime = wrap(t, d0);
    toTime = t <= a ? 0 : wrap(t - a, d1);
  }
  return { fromTime, toTime, weight, total, fadeStart: a, fadeEnd: b };
}

export interface Playback {
  state(): PlaybackState;
  setClip(i: number): void;
  play(): void;
  pause(): void;
  toggle(): void;
  setSpeed(s: number): void;
  setLoop(l: boolean): void;
  seek(time: number): void;
  step(dir: number): void;
  /** Pause on the first / last frame of the current clip. */
  goToStart(): void;
  goToEnd(): void;
  /** Frame-based players: jump to a position within the current clip. */
  seekFrame?(posInClip: number): void;
  /** Model clips: keep the root on the spot (strip horizontal root motion). */
  setInPlace?(on: boolean): void;
  /** Model clips: preview a crossfade into another clip, or null to stop. */
  setTransition?(t: Transition | null): void;
  update(dt: number): void;
}

/** Nothing to play (still image / static mesh). */
export class NullPlayback implements Playback {
  state(): PlaybackState {
    return { clips: [], clip: -1, playing: false, speed: 1, loop: true, time: 0, duration: 0, unit: 'seconds' };
  }
  setClip() {}
  play() {}
  pause() {}
  toggle() {}
  setSpeed() {}
  setLoop() {}
  seek() {}
  step() {}
  goToStart() {}
  goToEnd() {}
  update() {}
}

/** Skeletal / morph / transform animation through an AnimationMixer. */
export class ClipPlayback implements Playback {
  private root: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private source: THREE.AnimationClip[];
  private clips: THREE.AnimationClip[];
  private fps: number[];
  private travel: number[];
  private inPlace = false;
  private action: THREE.AnimationAction | null = null;
  private clipIndex = -1;
  private playing = false;
  private speed = 1;
  private loop = true;
  private transition: Transition | null = null;
  private toAction: THREE.AnimationAction | null = null;
  /** Transition preview time (the from / to actions are posed from it). */
  private tTime = 0;

  constructor(root: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.root = root;
    this.mixer = new THREE.AnimationMixer(root);
    this.source = clips;
    this.clips = clips;
    this.fps = clips.map(detectFps);
    this.travel = clips.map((c) => rootTravel(root, c));
    if (clips.length) this.setClip(0);
  }

  state(): PlaybackState {
    const clip = this.clips[this.clipIndex];
    const tr = this.transition && this.pose(this.tTime);
    if (this.transition && tr) {
      return {
        ...this.baseState(),
        time: this.tTime,
        duration: tr.total,
        transition: { ...this.transition, fadeStart: tr.fadeStart, fadeEnd: tr.fadeEnd },
      };
    }
    return this.baseState(clip);
  }

  private baseState(clip = this.clips[this.clipIndex]): PlaybackState {
    return {
      clips: this.clips.map((c) => ({ name: c.name || 'clip', duration: c.duration })),
      clip: this.clipIndex,
      playing: this.playing,
      speed: this.speed,
      loop: this.loop,
      time: this.action?.time ?? 0,
      duration: clip?.duration ?? 0,
      fps: this.fps[this.clipIndex],
      inPlace: this.inPlace,
      rootTravel: this.travel[this.clipIndex],
      unit: 'seconds',
    };
  }

  setClip(i: number) {
    if (!this.clips[i]) return;
    this.mixer.stopAllAction();
    this.clipIndex = i;
    this.action = this.mixer.clipAction(this.clips[i]);
    this.toAction = null;
    if (this.transition && this.transition.to !== i && this.clips[this.transition.to]) {
      this.startTransition();
      return;
    }
    this.transition = null;
    this.action.setEffectiveWeight(1);
    this.applyLoop();
    this.action.reset().play();
    this.action.paused = !this.playing;
  }

  setTransition(t: Transition | null) {
    const same = JSON.stringify(t) === JSON.stringify(this.transition);
    if (same) return;
    const keepTime = !!t && !!this.transition && t.to === this.transition.to;
    this.transition = t && t.to !== this.clipIndex && this.clips[t.to] ? { ...t, fade: Math.max(0, t.fade) } : null;
    if (this.clipIndex < 0) return;
    const time = keepTime ? this.tTime : 0;
    this.setClip(this.clipIndex);
    if (this.transition) this.seek(time);
  }

  /** Both actions run, paused: the preview sets their times and weights itself. */
  private startTransition() {
    const from = this.action!;
    const to = (this.toAction = this.mixer.clipAction(this.clips[this.transition!.to]));
    for (const a of [from, to]) {
      a.reset();
      a.setLoop(THREE.LoopRepeat, Infinity);
      a.play();
      a.paused = true;
    }
    this.tTime = 0;
    this.applyPose();
  }

  private pose(t: number) {
    if (!this.transition) return null;
    const d0 = this.clips[this.clipIndex]?.duration ?? 0;
    const d1 = this.clips[this.transition.to]?.duration ?? 0;
    return transitionPose(t, d0, d1, this.transition.fade, this.transition.sync);
  }

  private applyPose() {
    const p = this.pose(this.tTime);
    if (!p || !this.action || !this.toAction) return;
    this.action.time = p.fromTime;
    this.toAction.time = p.toTime;
    this.action.setEffectiveWeight(1 - p.weight);
    this.toAction.setEffectiveWeight(p.weight);
    this.mixer.update(0);
  }

  setInPlace(on: boolean) {
    if (on === this.inPlace) return;
    const time = this.transition ? this.tTime : (this.action?.time ?? 0);
    this.mixer.stopAllAction();
    for (const c of this.clips) this.mixer.uncacheClip(c);
    // Restore the bind pose first so the stripped clip doesn't inherit a travelled position.
    this.root.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && (o as THREE.SkinnedMesh).skeleton.pose());
    this.inPlace = on;
    this.clips = on ? this.source.map((c) => inPlaceClip(this.root, c).clip) : this.source;
    if (this.clipIndex >= 0) {
      this.setClip(this.clipIndex);
      this.seek(time);
    }
  }

  private applyLoop() {
    if (!this.action || this.transition) return;
    this.action.setLoop(this.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    this.action.clampWhenFinished = true;
  }

  play() {
    this.playing = true;
    if (this.transition) {
      const total = this.pose(this.tTime)!.total;
      if (!this.loop && this.tTime >= total - 1e-3) this.tTime = 0;
      return;
    }
    if (this.action) {
      const clip = this.clips[this.clipIndex];
      if (!this.loop && this.action.time >= clip.duration - 1e-3) this.action.reset();
      this.action.paused = false;
      this.action.play();
    }
  }
  pause() {
    this.playing = false;
    if (this.action && !this.transition) this.action.paused = true;
  }
  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }
  setSpeed(s: number) {
    this.speed = s;
    this.mixer.timeScale = s;
  }
  private get duration() {
    return this.transition ? this.pose(0)!.total : (this.clips[this.clipIndex]?.duration ?? 0);
  }
  private get time() {
    return this.transition ? this.tTime : (this.action?.time ?? 0);
  }
  setLoop(l: boolean) {
    this.loop = l;
    this.applyLoop();
  }
  seek(time: number) {
    if (!this.action) return;
    if (this.transition) {
      this.tTime = Math.max(0, Math.min(time, this.duration));
      this.applyPose();
      return;
    }
    this.action.paused = false;
    this.action.time = Math.max(0, Math.min(time, this.clips[this.clipIndex].duration));
    this.action.enabled = true;
    this.mixer.update(0);
    this.action.paused = !this.playing;
  }
  step(dir: number) {
    this.pause();
    const fps = this.fps[this.clipIndex] ?? 30;
    // Snap to the frame grid so repeated steps never drift between frames.
    const last = Math.round(this.duration * fps);
    const frame = Math.max(0, Math.min(last, Math.round(this.time * fps) + dir));
    this.seek(frame / fps);
  }
  goToStart() {
    this.pause();
    this.seek(0);
  }
  goToEnd() {
    this.pause();
    this.seek(this.duration);
  }
  update(dt: number) {
    if (!this.transition) {
      this.mixer.update(dt);
      return;
    }
    if (!this.playing) return;
    const total = this.duration;
    this.tTime += dt * this.speed;
    if (this.tTime >= total) {
      if (this.loop && total > 0) this.tTime %= total;
      else {
        this.tTime = total;
        this.playing = false;
      }
    }
    this.applyPose();
  }
}

/** Frame-by-frame sprite animation with per-frame durations and Aseprite directions. */
export class FramePlayback implements Playback {
  private frames: SpriteFrame[];
  private anims: SpriteAnimation[];
  private animIndex = -1;
  private order: number[] = [];
  private pos = 0;
  private acc = 0;
  private playing = false;
  private speed = 1;
  private loop = true;
  private onFrame: (frame: number) => void;

  constructor(frames: SpriteFrame[], anims: SpriteAnimation[], onFrame: (frame: number) => void) {
    this.frames = frames;
    this.anims = anims;
    this.onFrame = onFrame;
    if (anims.length) this.setClip(0);
    else onFrame(0);
  }

  private orderDuration(order: number[]) {
    return order.reduce((s, f) => s + (this.frames[f]?.duration ?? 100), 0) / 1000;
  }

  state(): PlaybackState {
    const timeMs = this.order.slice(0, this.pos).reduce((s, f) => s + this.frames[f].duration, 0) + this.acc;
    return {
      clips: this.anims.map((a) => ({ name: a.name, duration: this.orderDuration(playbackOrder(a.frames, a.direction)) })),
      clip: this.animIndex,
      playing: this.playing,
      speed: this.speed,
      loop: this.loop,
      time: timeMs / 1000,
      duration: this.orderDuration(this.order),
      frame: this.order[this.pos] ?? 0,
      frameInClip: this.pos,
      frameCount: this.order.length,
      unit: 'frames',
    };
  }

  setClip(i: number) {
    const a = this.anims[i];
    if (!a) return;
    this.animIndex = i;
    this.order = playbackOrder(a.frames, a.direction).filter((f) => f < this.frames.length);
    this.pos = 0;
    this.acc = 0;
    this.emit();
  }
  play() {
    if (!this.loop && this.pos >= this.order.length - 1) this.pos = 0;
    this.playing = true;
  }
  pause() {
    this.playing = false;
  }
  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }
  setSpeed(s: number) {
    this.speed = s;
  }
  setLoop(l: boolean) {
    this.loop = l;
  }
  seek(time: number) {
    let t = time * 1000;
    for (let i = 0; i < this.order.length; i++) {
      const d = this.frames[this.order[i]].duration;
      if (t < d || i === this.order.length - 1) {
        this.pos = i;
        this.acc = Math.min(Math.max(t, 0), d - 1);
        break;
      }
      t -= d;
    }
    this.emit();
  }
  /** Jump straight to a position in the clip. */
  seekFrame(posInClip: number) {
    if (!this.order.length) return;
    this.pos = ((posInClip % this.order.length) + this.order.length) % this.order.length;
    this.acc = 0;
    this.emit();
  }
  step(dir: number) {
    this.pause();
    this.seekFrame(this.pos + dir);
  }
  goToStart() {
    this.pause();
    this.seekFrame(0);
  }
  goToEnd() {
    this.pause();
    this.seekFrame(this.order.length - 1);
  }
  update(dt: number) {
    if (!this.playing || this.order.length < 2) return;
    this.acc += dt * 1000 * this.speed;
    let changed = false;
    for (let guard = 0; guard < 1000; guard++) {
      const d = this.frames[this.order[this.pos]].duration;
      if (this.acc < d) break;
      this.acc -= d;
      if (this.pos + 1 >= this.order.length) {
        if (!this.loop) {
          this.playing = false;
          this.acc = 0;
          break;
        }
        this.pos = 0;
      } else this.pos++;
      changed = true;
    }
    if (changed) this.emit();
  }
  private emit() {
    this.onFrame(this.order[this.pos] ?? 0);
  }
}

/** Turntable for sprite stacks: "time" is the yaw angle in degrees. */
export class SpinPlayback implements Playback {
  private angle = 0;
  private playing = false;
  private speed = 1;
  private onAngle: (radians: number) => void;
  /** Degrees per second at speed 1. */
  private rate = 60;

  constructor(onAngle: (radians: number) => void) {
    this.onAngle = onAngle;
  }
  state(): PlaybackState {
    return {
      clips: [{ name: 'turntable', duration: 360 }],
      clip: 0,
      playing: this.playing,
      speed: this.speed,
      loop: true,
      time: this.angle,
      duration: 360,
      unit: 'degrees',
    };
  }
  setClip() {}
  play() {
    this.playing = true;
  }
  pause() {
    this.playing = false;
  }
  toggle() {
    this.playing = !this.playing;
  }
  setSpeed(s: number) {
    this.speed = s;
  }
  setLoop() {}
  seek(deg: number) {
    this.angle = ((deg % 360) + 360) % 360;
    this.onAngle(THREE.MathUtils.degToRad(this.angle));
  }
  step(dir: number) {
    this.pause();
    // Snap to 22.5° steps (16 directions) — the usual stacked-sprite review angles.
    const stepDeg = 22.5;
    this.seek(Math.round(this.angle / stepDeg) * stepDeg + dir * stepDeg);
  }
  goToStart() {
    this.pause();
    this.seek(0);
  }
  goToEnd() {
    this.goToStart();
  }
  update(dt: number) {
    if (this.playing) this.seek(this.angle + dt * this.rate * this.speed);
  }
}
