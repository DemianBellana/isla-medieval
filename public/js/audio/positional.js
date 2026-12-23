// 3D positional audio layer backed by Web Audio API PannerNode + Three.js camera listener.

export function syncAudioListener(ctx, camera, listenerPosOut) {
  if (!ctx || !camera) return;
  try {
    const now = ctx.currentTime;
    const pos = camera.position;
    if (listenerPosOut) {
      listenerPosOut.x = pos.x;
      listenerPosOut.y = pos.y;
      listenerPosOut.z = pos.z;
    }
    const L = ctx.listener;
    if (!L) return;
    const m = camera.matrixWorld?.elements;
    const fx = m ? -m[8] : 0, fy = m ? -m[9] : 0, fz = m ? -m[10] : -1;
    const ux = m ? m[4] : 0, uy = m ? m[5] : 1, uz = m ? m[6] : 0;
    if (L.positionX) {
      L.positionX.setTargetAtTime(pos.x, now, 0.02);
      L.positionY.setTargetAtTime(pos.y, now, 0.02);
      L.positionZ.setTargetAtTime(pos.z, now, 0.02);
      L.forwardX.setTargetAtTime(fx, now, 0.02);
      L.forwardY.setTargetAtTime(fy, now, 0.02);
      L.forwardZ.setTargetAtTime(fz, now, 0.02);
      L.upX.setTargetAtTime(ux, now, 0.02);
      L.upY.setTargetAtTime(uy, now, 0.02);
      L.upZ.setTargetAtTime(uz, now, 0.02);
    } else if (L.setPosition) {
      L.setPosition(pos.x, pos.y, pos.z);
      L.setOrientation(fx, fy, fz, ux, uy, uz);
    }
  } catch {}
}

export function createSpatialPanner(ctx, destination, pos, { refDistance = 3.2, maxDistance = 42, rolloff = 1.25 } = {}) {
  if (!ctx || !pos) return { input: destination, panner: null };
  try {
    const p = ctx.createPanner();
    p.panningModel = 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = refDistance;
    p.maxDistance = maxDistance;
    p.rolloffFactor = rolloff;
    const now = ctx.currentTime;
    if (p.positionX) {
      p.positionX.setValueAtTime(pos.x ?? 0, now);
      p.positionY.setValueAtTime(pos.y ?? 0, now);
      p.positionZ.setValueAtTime(pos.z ?? 0, now);
    } else if (p.setPosition) {
      p.setPosition(pos.x ?? 0, pos.y ?? 0, pos.z ?? 0);
    }
    p.connect(destination);
    return { input: p, panner: p };
  } catch {
    return { input: destination, panner: null };
  }
}
