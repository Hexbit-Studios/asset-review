import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ClipPlayback, transitionPose } from '../src/viewer/playback.ts';

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe('transition preview', () => {
  it('plays the from clip, fades, then plays the to clip', () => {
    // walk 1 s, run 0.6 s, 0.25 s fade
    const at = (t: number) => transitionPose(t, 1, 0.6, 0.25, false);
    expect(at(0)).toMatchObject({ total: 1.85, fadeStart: 1, fadeEnd: 1.25, weight: 0 });
    close(at(0.5).fromTime, 0.5);
    // Mid-fade: the from clip keeps looping, the to clip starts at 0.
    const mid = at(1.125);
    close(mid.weight, 0.5);
    close(mid.fromTime, 0.125);
    close(mid.toTime, 0.125);
    const after = at(1.5);
    expect(after.weight).toBe(1);
    close(after.toTime, 0.5);
    // Clamped to the preview.
    expect(at(99).weight).toBe(1);
    expect(at(-1).weight).toBe(0);
  });

  it('keeps both clips at the same phase when synced', () => {
    const at = (t: number) => transitionPose(t, 1, 0.5, 0.5, true);
    for (const t of [0.3, 1.1, 1.3, 1.49, 1.7]) {
      const p = at(t);
      close(p.fromTime / 1, p.toTime / 0.5);
    }
    // The phase rate eases from 1/1 to 1/0.5 during the fade: half way through the fade the
    // phase has advanced by ∫ ds / (1 - s) over [0, 0.25] = ln(1 / 0.75).
    close(at(1.25).fromTime, Math.log(1 / 0.75));
    // After the fade, the to clip runs at its own speed.
    const end = at(1.5).toTime;
    close(at(1.6).toTime, (end + 0.1) % 0.5);
  });

  it('a zero-length fade cuts straight to the other clip', () => {
    expect(transitionPose(0.999, 1, 1, 0, false).weight).toBe(0);
    expect(transitionPose(1, 1, 1, 0, false).weight).toBe(1);
  });

  it('drives the mixer: weights and times follow the preview', () => {
    const obj = new THREE.Object3D();
    obj.name = 'thing';
    const track = (v0: number, v1: number) => new THREE.NumberKeyframeTrack('thing.position[x]', [0, 1], [v0, v1]);
    const walk = new THREE.AnimationClip('walk', 1, [track(0, 1)]);
    const run = new THREE.AnimationClip('run', 1, [track(10, 11)]);
    const pb = new ClipPlayback(obj, [walk, run]);
    pb.setTransition({ to: 1, fade: 0.5, sync: false });
    const st = pb.state();
    expect(st.duration).toBe(2.5);
    expect(st.transition).toMatchObject({ to: 1, fadeStart: 1, fadeEnd: 1.5 });
    pb.seek(0.5);
    close(obj.position.x, 0.5);
    // Half way through the fade: walk at 0.25 (x 0.25), run at 0.25 (x 10.25), 50/50.
    pb.seek(1.25);
    close(obj.position.x, 5.25);
    pb.seek(1.75);
    close(obj.position.x, 10.75);
    // Playing advances the preview and loops it.
    pb.seek(2.4);
    pb.play();
    pb.update(0.2);
    close(pb.state().time, 0.1);
    // Stopping the preview goes back to the single clip.
    pb.setTransition(null);
    expect(pb.state().transition).toBeUndefined();
    expect(pb.state().duration).toBe(1);
    // Choosing the target as the from clip ends the preview too.
    pb.setTransition({ to: 1, fade: 0.5, sync: false });
    pb.setClip(1);
    expect(pb.state().transition).toBeUndefined();
  });
});
