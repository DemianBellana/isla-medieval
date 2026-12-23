// Esqueleto humano compartido por el modelo, las animaciones y la primera persona.
import * as THREE from 'three';

export const BONE = {
  ROOT: 0, HIPS: 1, SPINE: 2, CHEST: 3, NECK: 4, HEAD: 5,
  SHOULDER_L: 6, UPPER_ARM_L: 7, FOREARM_L: 8, HAND_L: 9, FINGERS_L: 10,
  SHOULDER_R: 11, UPPER_ARM_R: 12, FOREARM_R: 13, HAND_R: 14, FINGERS_R: 15,
  THIGH_L: 16, SHIN_L: 17, FOOT_L: 18, THIGH_R: 19, SHIN_R: 20, FOOT_R: 21,
  THUMB_L: 22, TIP_L: 23, THUMB_R: 24, TIP_R: 25, CAPE1: 26, CAPE2: 27,
};
export const BONE_COUNT = 28;

// [índice, x, y, z, padre] — posiciones relativas al padre
const RIG = [
  ['ROOT', 0, 0, 0],
  ['HIPS', 0, 0.90, 0, 'ROOT'], ['SPINE', 0, 0.16, 0, 'HIPS'], ['CHEST', 0, 0.22, 0, 'SPINE'],
  ['NECK', 0, 0.21, 0, 'CHEST'], ['HEAD', 0, 0.068, 0, 'NECK'],
  ...[['L', -1], ['R', 1]].flatMap(([S, s]) => [
    ['SHOULDER_' + S, s * 0.08, 0.17, 0, 'CHEST'], ['UPPER_ARM_' + S, s * 0.148, -0.02, 0, 'SHOULDER_' + S],
    ['FOREARM_' + S, 0, -0.27, 0, 'UPPER_ARM_' + S], ['HAND_' + S, 0, -0.24, 0, 'FOREARM_' + S],
    ['FINGERS_' + S, 0, -0.077, 0, 'HAND_' + S], ['TIP_' + S, 0, -0.036, 0, 'FINGERS_' + S],
    ['THUMB_' + S, -s * 0.014, -0.022, -0.030, 'HAND_' + S],
    ['THIGH_' + S, s * 0.106, -0.03, 0, 'HIPS'], ['SHIN_' + S, 0, -0.41, 0, 'THIGH_' + S], ['FOOT_' + S, 0, -0.38, 0, 'SHIN_' + S],
  ]),
  ['CAPE1', 0, 0.12, 0.15, 'CHEST'], ['CAPE2', 0, -0.42, 0.07, 'CAPE1'],
];

export function createSkeleton() {
  const bones = [];
  for (const [name, x, y, z, parent] of RIG) {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.set(x, y, z);
    if (parent) bones[BONE[parent]].add(bone);
    bones[BONE[name]] = bone;
  }
  return { bones, skeleton: new THREE.Skeleton(bones) };
}
