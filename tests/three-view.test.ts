import { describe, expect, it, vi } from 'vitest';
import { Group, Vector3 } from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ringFallback } from '../src/ring-fallback';
import { loadRingModel, ringCamera, ringLifts } from '../src/three-view';
import { ringFloating } from '../src/mission-model';

describe('3D ring card', () => {
  it('stacks released rings by the same rule as the 2D bench', () => {
    // Two rings with different tops float (the bench's success case for rounds 1–2).
    expect(ringFloating('N', 'S')).toBe(true);
    const floating = ringLifts(['N', 'S'], true), touching = ringLifts(['N', 'N'], true);
    expect(floating[1]).toBeGreaterThan(touching[1]);
    // Before release every ring waits at its test slot, so the heights do not reveal the answer.
    expect(ringLifts(['N', 'N'], false)).toEqual(ringLifts(['N', 'S'], false));
  });
});

describe('ring preview recovery and framing', () => {
  it('retries a failed read, shares an in-flight one and clones the cached model', async () => {
    const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync')
      .mockRejectedValueOnce(new Error('interrupted'))
      .mockResolvedValue({ scene: new Group() } as GLTF);
    try {
      await expect(loadRingModel('ring-stand')).rejects.toThrow('interrupted');
      const [a, b] = await Promise.all([loadRingModel('ring-stand'), loadRingModel('ring-stand')]);
      expect(a).not.toBe(b);
      expect(await loadRingModel('ring-stand')).not.toBe(a);
      expect(load).toHaveBeenCalledTimes(2);
    } finally { load.mockRestore(); }
  });

  it('shows the two current faces for each ring without WebGL or the model files', () => {
    const markup = ringFallback([{top:'N'}, {top:'S'}]);
    expect(markup.match(/(윗면|아랫면) [NS]/g)).toEqual(['윗면 N', '아랫면 S', '윗면 S', '아랫면 N']);
    expect(markup.match(/data-pole="[NS]"/g)).toEqual(['data-pole="N"', 'data-pole="S"', 'data-pole="S"', 'data-pole="N"']);
  });

  // Inner stage measurements at 1280x800 and 1024x768, plus a narrow window.
  it.each([[892,446],[857,428],[318,410]])('fits the post, rings and both labels inside %i x %i', (w,h) => {
    for (let loose=0;loose<=3;loose++) {
      const { camera } = ringCamera(loose, w/h);
      const check = (x:number,y:number,z:number) => {
        const p = new Vector3(x,y,z).project(camera);
        expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(.98);
        expect(Math.abs(p.z)).toBeLessThan(1);
      };
      for(const sign of [-1,1]){
        check(.005*sign,.12,.005*sign);
        for (const z of [-.032,.032]) check(.032*sign,0,z);
        for(let i=0;i<=loose;i++){
          const x=.063*i;
          for (const y of [-0.005, i === 0 ? 0.078 : 0.015]) {
            check(x+sign*.032,y,0);
            for(const z of [-.019,.019])check(x+sign*.019,Math.max(0,y),z);
          }
        }
      }
    }
  });
});
