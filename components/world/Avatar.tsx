'use client';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Billboard, Text, useGLTF } from '@react-three/drei';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { HAIRS, OUTFITS, parseLook, skinColor, type AvatarCode, type Look } from '../../lib/characters';
import { isAct, type Act } from '../../lib/transport';
import { FONT } from './fonts';
import { BAR, DECK_Y, GRIP_X, ScooterModel } from './Scooter';

// Personagens: corpos riggeados da Quaternius (CC0) + 9 clipes da Universal Animation Library.
// A roupa é desenhada em shader sobre o corpo (regiões definidas na T-pose do bind) e uma segunda
// "casca" inflada ao longo da normal dá volume a jaqueta, capuz, gorro, calça larga e sapatos.

const URL = { m: 'models/avatar-m.glb', f: 'models/avatar-f.glb', anims: 'models/anims.glb' };
export function preloadAvatars() { Object.values(URL).forEach((u) => useGLTF.preload(u)); }

// velocidades nominais dos clipes (m/s), medidas na versão com root motion do pack
const CLIP_SPEED = { walk: 0.97, jog: 5.36, sprint: 8.25 };

// Ações que travam a animação (Act, em lib/transport: vêm da rede, então outro valor é ignorado).
// No clipe sentado o quadril fica ~0,3 m atrás da origem: o modelo anda isso para a frente,
// e quem chama põe a origem no centro do assento, a SIT_DROP abaixo da altura dele.
const SIT_FWD = 0.3;
export const SIT_DROP = 0.45;
// No patinete o corpo sobe para a prancha; IK leva as mãos às manoplas e os pés para cima da
// prancha (um à frente do outro). Nas curvas, tudo inclina para dentro: o ângulo sai da velocidade
// de giro do próprio avatar, então vale igual para remotos.
const MAX_LEAN = 0.32;
const RIDE_FEET: [string, number, number][] = [['l', 0.05, 0.1], ['r', -0.05, -0.2]]; // lado, x, z (tornozelo)
const ANKLE = 0.075; // tornozelo acima da sola

// IK analítica de dois ossos (ombro-cotovelo-mão, quadril-joelho-tornozelo), no plano em que o
// membro já dobra na animação. Roda depois do mixer, então não acumula entre quadros.
const ik = {
  A: new THREE.Vector3(), B: new THREE.Vector3(), C: new THREE.Vector3(), T: new THREE.Vector3(),
  ab: new THREE.Vector3(), ac: new THREE.Vector3(), at: new THREE.Vector3(), ba: new THREE.Vector3(), bc: new THREE.Vector3(),
  ax0: new THREE.Vector3(), ax1: new THREE.Vector3(), qa: new THREE.Quaternion(), qb: new THREE.Quaternion(),
  r: new THREE.Quaternion(), r2: new THREE.Quaternion(), keep: new THREE.Quaternion(), pw: new THREE.Quaternion(),
};
const angle = (u: THREE.Vector3, v: THREE.Vector3) => u.angleTo(v);
function twoBoneIK(a: THREE.Object3D, b: THREE.Object3D, c: THREE.Object3D, target: THREE.Vector3, hint: THREE.Vector3) {
  const { A, B, C, T, ab, ac, at, ba, bc, ax0, ax1, qa, qb, r, r2, keep, pw } = ik;
  a.getWorldPosition(A); b.getWorldPosition(B); c.getWorldPosition(C); T.copy(target);
  c.getWorldQuaternion(keep);
  const lab = B.distanceTo(A), lcb = C.distanceTo(B);
  const lat = THREE.MathUtils.clamp(T.distanceTo(A), 0.01, lab + lcb - 0.001);
  ab.subVectors(B, A); ac.subVectors(C, A); at.subVectors(T, A); ba.subVectors(A, B); bc.subVectors(C, B);
  const ac_ab0 = angle(ac, ab), ba_bc0 = angle(ba, bc), ac_at0 = angle(ac, at);
  const clamp1 = (v: number) => THREE.MathUtils.clamp(v, -1, 1);
  const ac_ab1 = Math.acos(clamp1((lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat)));
  const ba_bc1 = Math.acos(clamp1((lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb)));
  ax0.crossVectors(ac, ab); if (ax0.lengthSq() < 1e-8) ax0.crossVectors(ac, hint);
  ax0.normalize();
  ax1.crossVectors(ac, at); if (ax1.lengthSq() < 1e-8) ax1.copy(ax0);
  ax1.normalize();
  a.getWorldQuaternion(qa); b.getWorldQuaternion(qb);
  const inA = qa.clone().invert(), inB = qb.clone().invert();
  r.setFromAxisAngle(ax0.clone().applyQuaternion(inA), ac_ab1 - ac_ab0);
  r2.setFromAxisAngle(ax1.clone().applyQuaternion(inA), ac_at0);
  a.quaternion.multiply(r.multiply(r2));
  b.quaternion.multiply(r.setFromAxisAngle(ax0.clone().applyQuaternion(inB), ba_bc1 - ba_bc0));
  a.updateMatrixWorld(true);
  // mão/pé mantém a orientação que tinha no mundo
  c.parent!.getWorldQuaternion(pw);
  c.quaternion.copy(pw.invert().multiply(keep));
  c.updateMatrixWorld(true);
}

type Props = { char: AvatarCode; nick?: string; bubble?: string | null; talking?: boolean; isMe?: boolean; act?: Act | null };

// ---------------------------------------------------------------------------------------------
// Roupa por arquétipo
// ---------------------------------------------------------------------------------------------
// Cortes: sleeve 0 = regata, 1 = cotovelo, 2 = punho. pantsLow 0 = tornozelo, 1 = joelho.
type Outfit = {
  shirt: string; pants: string; shoe: string; glove?: string;
  sleeve: number; collar: number; pantsLow: number; shoeTop: number;
  jacket?: { color: string; sleeve: number; hem: number; open: boolean; thick: number; quilt?: boolean };
  head?: { kind: 'hood' | 'beanie'; color: string };
  baggy?: number; sideStripe?: boolean; chromeArm?: boolean; robot?: boolean; hair?: string;
};

function outfitFor(l: Look): Outfit {
  const a = OUTFITS[l.color], b = OUTFITS[(l.color + 3) % 6];
  switch (l.arch) {
    case 'founder':
      return { shirt: '#e6ebf2', pants: '#2c3340', shoe: '#f1f1ef', sleeve: 2, collar: 0, pantsLow: 0, shoeTop: 0.11,
        jacket: { color: a, sleeve: -1, hem: 0.4, open: true, thick: 0.035, quilt: true }, hair: '#3a2618' };
    case 'indie':
      return { shirt: '#1c1f26', pants: '#232b3b', shoe: '#23262d', sleeve: 1, collar: 0, pantsLow: 0, shoeTop: 0.11, sideStripe: false,
        jacket: { color: a, sleeve: 2, hem: 0.8, open: false, thick: 0.024 }, hair: '#17130f' };
    case 'hacker':
      return { shirt: '#0f0e14', pants: '#121218', shoe: '#0b0b0f', glove: '#0d0d11', sleeve: 2, collar: 0.02, pantsLow: 0, shoeTop: 0.2,
        jacket: { color: '#17151f', sleeve: 2, hem: 1, open: false, thick: 0.032 }, head: { kind: 'hood', color: '#17151f' },
        baggy: 0.012, sideStripe: true, hair: '#0e0c0b' };
    case 'designer':
      return { shirt: '#121216', pants: '#1d1d24', shoe: '#ece4d6', sleeve: 1, collar: 0, pantsLow: 0, shoeTop: 0.11,
        jacket: { color: a, sleeve: 2, hem: 1, open: true, thick: 0.032 }, head: { kind: 'beanie', color: b },
        baggy: 0.02, hair: b };
    case 'ciborgue':
      return { shirt: '#2a2e36', pants: '#3a3f2e', shoe: '#121317', sleeve: 2, collar: 0.01, pantsLow: 0, shoeTop: 0.26,
        jacket: { color: '#262a33', sleeve: 2, hem: 0.9, open: true, thick: 0.028 }, sideStripe: true, chromeArm: true, hair: '#d9dde3' };
    case 'robo':
      return { shirt: '#000', pants: '#000', shoe: '#1a1d24', sleeve: -1, collar: -1, pantsLow: 9, shoeTop: 0.11, robot: true };
    case 'alien':
      return { shirt: a, pants: '#252832', shoe: '#f1f1ef', sleeve: 1, collar: 0, pantsLow: 0, shoeTop: 0.11, sideStripe: true };
  }
}

// ---------------------------------------------------------------------------------------------
// Shader da roupa (um programa só para todos; parâmetros por uniform)
// ---------------------------------------------------------------------------------------------
const GARMENT_GLSL = /* glsl */ `
uniform vec4 uBoneA;   // x ombro (|x|), y cotovelo, z punho, w axila (y)
uniform vec4 uBoneB;   // x tornozelo (y), y joelho, z cintura, w pescoço
uniform vec4 uCut;     // x manga camisa (|x|), y manga jaqueta, z barra calça (y), w topo sapato
uniform vec4 uCut2;    // x barra jaqueta (y), y gola (y), z luva, w jaqueta aberta
uniform vec4 uShell;   // espessura: x jaqueta, y calça, z sapato, w cabeça
uniform vec4 uHead;    // x tipo (1 capuz, 2 gorro), y topo da cabeça, z frente do rosto (z), w centro da cabeça (z)
uniform vec4 uFlags;   // x robô, y braço cromado, z faixa lateral, w puffer
uniform vec3 uShirt; uniform vec3 uPants; uniform vec3 uShoe; uniform vec3 uJacket; uniform vec3 uHeadwear;
uniform vec3 uGlove; uniform vec3 uAccent; uniform vec3 uSkinTint; uniform mat4 uDequant; uniform float uSkinLum;
uniform vec4 uArm;     // eixo do braço no bind: xy = (y, z) do ombro, zw = (y, z) do punho
uniform vec4 uLeg;     // eixo da perna no bind: xy = (|x|, z) do quadril, zw = (|x|, z) do tornozelo
uniform float uSlim;   // 0..1: quanto tirar do físico de super-herói do corpo base

struct Garment { float arm; float shirt; float pants; float shoes; float glove; float jacket; float head; float chrome; float torso; };

Garment garment(vec3 p) {
  Garment g;
  float ax = abs(p.x);
  g.arm = smoothstep(uBoneA.x - 0.02, uBoneA.x + 0.02, ax) * step(uBoneA.w, p.y);
  g.torso = 1.0 - g.arm;
  float hand = g.arm * step(uBoneA.z, ax);
  float vdip = 0.06 * smoothstep(0.0, 0.08, p.z) * (1.0 - smoothstep(0.02, 0.09, ax));
  float shirtT = g.torso * step(uBoneB.z - 0.04, p.y) * (1.0 - step(uCut2.y - vdip, p.y));
  float shirtA = g.arm * (1.0 - step(uCut.x, ax));
  g.shirt = max(shirtT, shirtA);
  g.pants = g.torso * (1.0 - step(uBoneB.z, p.y)) * step(uCut.z, p.y) * step(uCut.w, p.y);
  g.shoes = g.torso * (1.0 - step(uCut.w, p.y));
  g.glove = hand * uCut2.z;
  float jT = g.torso * step(uCut2.x, p.y) * (1.0 - step(uCut2.y + 0.012, p.y));
  float jA = g.arm * (1.0 - step(uCut.y, ax));
  g.jacket = max(jT, jA) * step(0.001, uShell.x);
  float hy = p.y - uBoneB.w;
  float face = uHead.z - 0.075 + 0.07 * smoothstep(uHead.y - 0.2, uHead.y - 0.08, p.y);
  float hood = step(1.0, uHead.x) * (1.0 - step(1.5, uHead.x)) * step(0.0, hy) * step(p.z, face);
  float beanie = step(1.5, uHead.x) * step(uHead.y - 0.1 - 0.035 * step(p.z, uHead.w), p.y);
  g.head = max(hood, beanie);
  g.chrome = uFlags.y * g.arm * step(p.x, 0.0) + uFlags.x;
  return g;
}

vec3 garmentColor(Garment g, vec3 base, vec3 p, bool shell) {
  vec3 c = base;
  if (shell) {
    c = g.head > 0.5 ? uHeadwear : g.jacket > 0.5 ? uJacket : g.pants > 0.5 ? uPants : uShoe;
    if (g.jacket > 0.5 && g.head < 0.5) {
      // punhos e barra em ribana, e costuras de puffer
      float rib = max(1.0 - smoothstep(0.0, 0.045, p.y - uCut2.x), g.arm * smoothstep(uCut.y - 0.05, uCut.y, abs(p.x)));
      c *= 1.0 - rib * 0.22;
      if (uFlags.w > 0.5) c *= 0.72 + 0.28 * smoothstep(0.0, 0.35, abs(sin(p.y * 55.0)));
    }
    return c;
  }
  c = mix(c, uShirt, g.shirt);
  c = mix(c, uPants, g.pants);
  c = mix(c, uShoe, g.shoes);
  c = mix(c, uGlove, g.glove);
  return c;
}

vec3 garmentGlow(Garment g, vec3 p, vec3 n, bool shell) {
  vec3 e = vec3(0.0);
  float ax = abs(p.x);
  e += uAccent * g.shoes * (1.0 - step(0.018, p.y)) * 1.4;                                    // sola neon
  e += uAccent * g.pants * uFlags.z * smoothstep(0.975, 0.995, abs(n.x)) * step(0.0, n.x * p.x) * 1.1; // faixa lateral externa
  if (shell && g.jacket > 0.5 && g.head < 0.5) {
    e += uAccent * g.arm * (1.0 - smoothstep(0.0, 0.01, abs(ax - uCut.y + 0.03))) * 1.4;   // punho
    e += uAccent * g.torso * (1.0 - smoothstep(0.0, 0.008, abs(p.y - uCut2.x - 0.02))) * 1.2; // barra
  }
  if (uFlags.x > 0.5) {  // robô: juntas e linhas de painel brilhando
    float bands = 0.0;
    bands += 1.0 - smoothstep(0.0, 0.008, abs(p.y - uBoneB.y));
    bands += 1.0 - smoothstep(0.0, 0.008, abs(p.y - uBoneB.z));
    bands += 1.0 - smoothstep(0.0, 0.006, abs(p.y - uBoneB.w));
    bands += g.arm * (1.0 - smoothstep(0.0, 0.008, abs(ax - uBoneA.y)));
    bands += g.torso * (1.0 - smoothstep(0.0, 0.004, abs(ax - 0.06))) * step(uBoneB.z, p.y) * step(p.y, uBoneB.w - 0.05);
    e += uAccent * min(bands, 1.0) * 2.2;
  } else if (g.chrome > 0.5) {
    e += uAccent * (1.0 - smoothstep(0.0, 0.004, abs(fract(ax * 7.0) - 0.5) - 0.47)) * 0.7 * step(abs(n.x), 0.5);
  }
  return e;
}
`;

type Uniforms = Record<string, THREE.IUniform>;

function patch(mat: THREE.MeshStandardMaterial, u: Uniforms, shell: boolean) {
  mat.customProgramCacheKey = () => (shell ? 'avatar-shell' : 'avatar-body');
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${GARMENT_GLSL}\nvarying vec3 vBind; varying vec3 vBindN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        // posição do bind em metros (o GLB vem quantizado; uDequant desfaz a quantização)
        vBind = (uDequant * vec4(position, 1.0)).xyz;
        vBindN = normalize(mat3(uDequant) * normal);
        {
          // Corpo base menos "super-herói": braços e coxas puxados para o eixo do osso, peito e
          // costas menos estufados. Vale para corpo e roupa (a roupa infla depois, por cima).
          vec3 b = vBind, d = vec3(0.0);
          float ax = abs(b.x);
          float arm = smoothstep(uBoneA.x - 0.07, uBoneA.x + 0.03, ax) * smoothstep(uBoneA.w - 0.02, uBoneA.w + 0.04, b.y)
                    * (1.0 - smoothstep(uBoneA.z - 0.05, uBoneA.z + 0.01, ax));
          float ta = clamp((ax - uBoneA.x) / max(uBoneA.z - uBoneA.x, 0.01), 0.0, 1.0);
          d.yz += (mix(uArm.xy, uArm.zw, ta) - b.yz) * arm * mix(0.27, 0.12, ta);
          float chest = (1.0 - arm) * smoothstep(uBoneB.z + 0.05, uBoneB.z + 0.2, b.y) * (1.0 - smoothstep(uBoneB.w - 0.06, uBoneB.w, b.y))
                      * (1.0 - smoothstep(uBoneA.x - 0.12, uBoneA.x - 0.02, ax));
          d.z += (uArm.y - b.z) * chest * 0.17;
          float tl = clamp((b.y - uBoneB.x) / max(uBoneB.z - uBoneB.x, 0.01), 0.0, 1.0);
          float leg = (1.0 - arm) * smoothstep(uBoneB.x + 0.08, uBoneB.y, b.y) * (1.0 - smoothstep(uBoneB.z - 0.12, uBoneB.z, b.y));
          vec2 la = mix(uLeg.zw, uLeg.xy, tl); la.x *= sign(b.x);
          d.xz += (la - b.xz) * leg * 0.1;
          transformed += d * uSlim / length(uDequant[0].xyz);
        }
        ${shell ? `{
          Garment g = garment(vBind);
          float t = max(max(g.jacket * uShell.x, g.head * uShell.w), max(g.pants * uShell.y, g.shoes * uShell.z));
          transformed += normal * (t / length(uDequant[0].xyz));
        }` : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${GARMENT_GLSL}\nvarying vec3 vBind; varying vec3 vBindN;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        Garment G = garment(vBind);
        ${shell ? `
          float keep = max(max(G.jacket * step(0.001, uShell.x), G.head * step(0.001, uShell.w)),
                           max(G.pants * step(0.001, uShell.y), G.shoes * step(0.001, uShell.z)));
          if (keep < 0.5) discard;
          if (uCut2.w > 0.5 && G.jacket > 0.5 && G.torso > 0.5 && G.head < 0.5 && abs(vBind.x) < 0.075 && vBind.z > 0.0) discard;
        ` : ''}
        float cloth = ${shell ? '1.0' : 'max(max(G.shirt, G.pants), max(G.shoes, G.glove))'};
        vec3 skinC = uSkinLum > 0.5 ? uSkinTint * (0.35 + 1.6 * dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))) : diffuseColor.rgb * uSkinTint;
        diffuseColor.rgb = garmentColor(G, skinC, vBind, ${shell});
        ${shell ? 'if (!gl_FrontFacing) diffuseColor.rgb *= 0.25;' : ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        float chromeM = G.chrome * (1.0 - cloth);
        roughnessFactor = mix(roughnessFactor, mix(0.82, 0.5, G.shoes), cloth);
        roughnessFactor = mix(roughnessFactor, 0.22, chromeM);
        metalnessFactor = mix(metalnessFactor, 0.95, chromeM);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, max(cloth * 0.85, chromeM * 0.7)));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += garmentGlow(G, vBind, vBindN, ${shell});`);
  };
}

// ---------------------------------------------------------------------------------------------
// Montagem do personagem
// ---------------------------------------------------------------------------------------------
type Landmarks = { dequant: THREE.Matrix4; boneA: THREE.Vector4; boneB: THREE.Vector4; arm: THREE.Vector4; leg: THREE.Vector4; headTop: number; faceZ: number; headZ: number; eye: THREE.Vector3; eyeSpan: number };

function landmarks(model: THREE.Object3D): Landmarks {
  model.updateMatrixWorld(true);
  const w = (n: string) => model.getObjectByName(n)!.getWorldPosition(new THREE.Vector3());
  const body = model.getObjectByName('Body') as THREE.SkinnedMesh;
  const eyes = model.getObjectByName('Eyes') as THREE.SkinnedMesh;
  body.geometry.computeBoundingBox(); eyes.geometry.computeBoundingBox();
  const bb = body.geometry.boundingBox!.clone().applyMatrix4(dequant(body));
  const eb = eyes.geometry.boundingBox!.clone().applyMatrix4(dequant(eyes));
  const sh = w('upperarm_l'), el = w('lowerarm_l'), wr = w('hand_l'), knee = w('calf_l'), ank = w('foot_l'), pel = w('pelvis'), neck = w('neck_01');
  const eye = eb.getCenter(new THREE.Vector3());
  return {
    dequant: dequant(body),
    boneA: new THREE.Vector4(Math.abs(sh.x) + 0.02, Math.abs(el.x), Math.abs(wr.x) - 0.015, sh.y - 0.16),
    boneB: new THREE.Vector4(ank.y, knee.y, pel.y + 0.06, neck.y + 0.05),
    arm: new THREE.Vector4(sh.y, sh.z, wr.y, wr.z),
    leg: new THREE.Vector4(Math.abs(w('thigh_l').x), w('thigh_l').z, Math.abs(ank.x), ank.z),
    headTop: bb.max.y, faceZ: eb.max.z, headZ: w('Head').z, eye, eyeSpan: eb.max.x - eb.min.x,
  };
}

// Em repouso (modelo na origem), osso × inversa do bind × bindMatrix leva a posição do atributo,
// que vem quantizada no GLB, ao espaço do modelo em metros
function dequant(m: THREE.SkinnedMesh) {
  const b = m.skeleton.bones[0];
  return new THREE.Matrix4().multiplyMatrices(b.matrixWorld, m.skeleton.boneInverses[0]).multiply(m.bindMatrix);
}

const hex = (c: string) => new THREE.Color(c);
const SKIN_REF = new THREE.Color('#e9b99c');

function uniformsFor(l: Look, o: Outfit, lm: Landmarks): Uniforms {
  const { boneA: A, boneB: B } = lm;
  const sleeveX = (s: number) => (s < 0 ? 0 : s <= 1 ? THREE.MathUtils.lerp(A.x + 0.03, A.y, s) : THREE.MathUtils.lerp(A.y, A.z + 0.01, s - 1));
  const tint = o.robot || l.arch === 'alien' ? hex(skinColor(l)) : hex(skinColor(l)).multiply(new THREE.Color(1 / SKIN_REF.r, 1 / SKIN_REF.g, 1 / SKIN_REF.b));
  const j = o.jacket;
  return {
    uDequant: { value: lm.dequant }, uBoneA: { value: A }, uBoneB: { value: B }, uArm: { value: lm.arm }, uLeg: { value: lm.leg },
    uSlim: { value: o.robot ? 0.6 : 1 },
    uCut: { value: new THREE.Vector4(sleeveX(o.sleeve), j ? sleeveX(j.sleeve) : 0, o.pantsLow > 5 ? 99 : THREE.MathUtils.lerp(B.x + 0.02, B.y, o.pantsLow), o.shoeTop) },
    uCut2: { value: new THREE.Vector4(j ? B.z - 0.02 - 0.07 * j.hem : 0, o.collar < 0 ? -1 : B.w - 0.02 + o.collar, o.glove ? 1 : 0, j?.open ? 1 : 0) },
    uShell: { value: new THREE.Vector4(j?.thick ?? 0, o.baggy ?? 0, o.robot ? 0 : 0.012, o.head ? (o.head.kind === 'hood' ? 0.05 : 0.03) : 0) },
    uHead: { value: new THREE.Vector4(o.head ? (o.head.kind === 'hood' ? 1 : 2) : 0, lm.headTop, lm.faceZ, lm.headZ) },
    uFlags: { value: new THREE.Vector4(o.robot ? 1 : 0, o.chromeArm ? 1 : 0, o.sideStripe ? 1 : 0, j?.quilt ? 1 : 0) },
    uShirt: { value: hex(o.shirt) }, uPants: { value: hex(o.pants) }, uShoe: { value: hex(o.shoe) },
    uJacket: { value: hex(j?.color ?? '#000') }, uHeadwear: { value: hex(o.head?.color ?? '#000') },
    uGlove: { value: hex(o.glove ?? '#000') }, uAccent: { value: hex(OUTFITS[l.color]) }, uSkinTint: { value: tint },
    uSkinLum: { value: l.arch === 'alien' ? 1 : 0 },
  };
}

type Kit = { body: THREE.Material; shell: THREE.Material; hair: THREE.Material; eyes: THREE.Material };
const kitCache = new Map<string, Kit>();

function materialsFor(l: Look, o: Outfit, lm: Landmarks, src: { body: THREE.MeshStandardMaterial; hair: THREE.MeshStandardMaterial; eyes: THREE.MeshStandardMaterial }): Kit {
  const key = `${l.arch}.${l.skin}.${l.color}.${l.body}`;
  let k = kitCache.get(key);
  if (k) return k;
  const u = uniformsFor(l, o, lm);
  const body = src.body.clone(); patch(body, u, false);
  const shell = src.body.clone(); shell.side = THREE.DoubleSide; shell.normalMap = null; patch(shell, u, true);
  if (o.robot) { body.map = null; body.color.set('#ffffff'); }
  const hair = src.hair.clone();
  hair.color.copy(hex(o.hair ?? '#2a1d16')).multiplyScalar(2.2);
  if (l.arch === 'designer') { hair.emissive = hex(o.hair!); hair.emissiveIntensity = 0.25; }
  const eyes = src.eyes.clone();
  if (l.arch === 'alien' || l.arch === 'robo') {
    eyes.map = null; eyes.color.set('#050608'); eyes.roughness = 0.05; eyes.metalness = 0.4;
    eyes.emissive = hex(OUTFITS[l.color]); eyes.emissiveIntensity = l.arch === 'robo' ? 2.5 : 0.35;
  }
  k = { body, shell, hair, eyes };
  kitCache.set(key, k);
  return k;
}

// materiais simples dos acessórios
const accMat = new Map<string, THREE.Material>();
function glow(c: string) {
  let m = accMat.get('g' + c);
  if (!m) { m = new THREE.MeshBasicMaterial({ color: c, toneMapped: false }); accMat.set('g' + c, m); }
  return m;
}
function solid(c: string, rough = 0.4, metal = 0.6) {
  const k = `s${c}${rough}${metal}`;
  let m = accMat.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal }); accMat.set(k, m); }
  return m;
}
const visorGlass = new THREE.MeshStandardMaterial({ color: '#05060a', roughness: 0.05, metalness: 0.9, transparent: true, opacity: 0.88 });

// Acessórios montados na pose de bind (espaço do modelo) e depois presos ao osso com attach()
function accessories(l: Look, model: THREE.Object3D, lm: Landmarks) {
  const accent = OUTFITS[l.color];
  const head = model.getObjectByName('Head')!;
  const spine = model.getObjectByName('spine_03')!;
  const e = lm.eye, R = 0.115;
  const add = (bone: THREE.Object3D, m: THREE.Object3D) => { model.add(m); m.updateMatrixWorld(true); bone.attach(m); };
  const band = (h: number, arc: number, mat: THREE.Material, dz = 0, dy = 0, r = R) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 32, 1, true, -arc / 2, arc), mat);
    m.position.set(0, e.y + dy, lm.headZ + dz); return m;
  };
  switch (l.arch) {
    case 'hacker': {
      add(head, band(0.045, Math.PI * 0.95, visorGlass, 0.012, 0.003, R + 0.006));
      add(head, band(0.006, Math.PI * 0.9, glow(accent), 0.012, -0.02, R + 0.008));
      break;
    }
    case 'robo': {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.01, 0.16, 8), solid('#9aa3b2'));
      ant.position.set(0.07, lm.headTop + 0.06, lm.headZ - 0.02); add(head, ant);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 10), glow(accent));
      tip.position.set(0.07, lm.headTop + 0.15, lm.headZ - 0.02); add(head, tip);
      break;
    }
    case 'designer': {
      for (const s of [-1, 1]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0035, 8, 24), glow(accent));
        ring.position.set(s * lm.eyeSpan * 0.27, e.y, lm.faceZ + 0.018); add(head, ring);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.004, 0.004), glow(accent));
      bridge.position.set(0, e.y + 0.005, lm.faceZ + 0.02); add(head, bridge);
      break;
    }
    case 'ciborgue': {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 8, 24), glow(accent));
      ring.position.set(-lm.eyeSpan * 0.27, e.y, lm.faceZ + 0.012); add(head, ring);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.07, 0.05), solid('#c3cbd6', 0.2, 0.95));
      plate.position.set(-0.118, e.y - 0.01, lm.headZ); add(head, plate);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.05, 0.006), glow(accent));
      led.position.set(-0.125, e.y - 0.01, lm.headZ + 0.012); add(head, led);
      break;
    }
    case 'alien': {
      for (const s of [-1, 1]) {
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.01, 0.2, 8), solid(skinColor(l), 0.5, 0.1));
        stalk.position.set(s * 0.06, lm.headTop + 0.07, lm.headZ - 0.01); stalk.rotation.z = -s * 0.35; add(head, stalk);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), glow(accent));
        tip.position.set(s * 0.095, lm.headTop + 0.165, lm.headZ - 0.01); add(head, tip);
      }
      break;
    }
    case 'indie': {
      // mochila com fita neon
      const sp = spine.getWorldPosition(new THREE.Vector3());
      const bag = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.13), solid('#22252c', 0.8, 0.1));
      bag.position.set(0, sp.y - 0.08, sp.z - 0.19); add(spine, bag);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, 0.005), glow(accent));
      strip.position.set(0, sp.y + 0.02, sp.z - 0.258); add(spine, strip);
      break;
    }
    case 'founder': {
      const pod = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 8), glow('#ffffff'));
      pod.position.set(0.118, e.y - 0.035, lm.headZ + 0.005); add(head, pod);
      break;
    }
  }
}

function buildCharacter(l: Look, src: THREE.Object3D) {
  const o = outfitFor(l);
  const model = cloneSkinned(src);
  const lm = landmarks(model);
  const body = model.getObjectByName('Body') as THREE.SkinnedMesh;
  const eyes = model.getObjectByName('Eyes') as THREE.SkinnedMesh;
  const hairSrc = (model.getObjectByName('Hair_SimpleParted') as THREE.SkinnedMesh).material as THREE.MeshStandardMaterial;
  const mats = materialsFor(l, o, lm, { body: body.material as THREE.MeshStandardMaterial, hair: hairSrc, eyes: eyes.material as THREE.MeshStandardMaterial });
  body.material = mats.body;
  eyes.material = mats.eyes;

  const hair = HAIRS[l.hair];
  const hidden = o.head?.kind === 'hood' || l.arch === 'robo' || l.arch === 'alien';
  model.traverse((obj) => {
    const m = obj as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    if (m.name.startsWith('Hair_')) {
      m.material = mats.hair;
      m.visible = !hidden && (m.name === hair.mesh || (m.name === 'Hair_Beard' && !!hair.beard && l.arch !== 'robo'));
    }
    if (m.name === 'Brows') { m.material = mats.hair; m.visible = l.arch !== 'robo' && l.arch !== 'alien'; }
  });

  // casca da roupa: mesma geometria e esqueleto do corpo
  const shell = new THREE.SkinnedMesh(body.geometry, mats.shell);
  shell.name = 'Shell';
  body.parent!.add(shell);
  shell.bind(body.skeleton, body.bindMatrix);

  accessories(l, model, lm);
  model.traverse((obj) => { obj.frustumCulled = false; });
  return model;
}

// Clipes por corpo: a translação do quadril é escalada para a altura de cada corpo
const clipCache = new WeakMap<THREE.Object3D, Map<string, THREE.AnimationClip>>();
function clipsFor(src: THREE.Object3D, animScene: THREE.Object3D, clips: THREE.AnimationClip[]) {
  let c = clipCache.get(src);
  if (c) return c;
  const pb = src.getObjectByName('pelvis')!.position.length(), pa = animScene.getObjectByName('pelvis')!.position.length();
  const k = pb / pa;
  c = new Map();
  for (const clip of clips) {
    const cl = clip.clone();
    for (const t of cl.tracks) if (t.name.startsWith('pelvis.position')) for (let i = 0; i < t.values.length; i++) t.values[i] *= k;
    c.set(cl.name, cl);
  }
  clipCache.set(src, c);
  return c;
}

// ---------------------------------------------------------------------------------------------
export default function Avatar({ char, nick, bubble, talking, isMe, act }: Props) {
  const look = useMemo(() => parseLook(char), [char]);
  const accent = OUTFITS[look.color];
  const m = useGLTF(URL.m), f = useGLTF(URL.f), anims = useGLTF(URL.anims);
  const src = look.body ? f.scene : m.scene;
  const model = useMemo(() => buildCharacter(look, src), [look, src]);

  const mixer = useMemo(() => new THREE.AnimationMixer(model), [model]);
  const actions = useMemo(() => {
    const clips = clipsFor(src, anims.scene, anims.animations);
    const a: Record<string, THREE.AnimationAction> = {};
    for (const [name, clip] of clips) a[name] = mixer.clipAction(clip);
    return a;
  }, [mixer, src, anims]);
  useEffect(() => () => { mixer.stopAllAction(); mixer.uncacheRoot(model); }, [mixer, model]);

  const root = useRef<THREE.Group>(null!);
  const talkRef = useRef(false); talkRef.current = !!talking;
  const actRef = useRef<Act | null>(null); actRef.current = isAct(act) ? act : null;
  const st = useRef({ speed: 0, last: new THREE.Vector3(), init: false, cur: '' as string, yaw: 0 });
  const speedRef = useRef(0);
  const lean = useRef<THREE.Group>(null!);
  const quat = useMemo(() => new THREE.Quaternion(), []), eul = useMemo(() => new THREE.Euler(), []);
  const tmp = useMemo(() => new THREE.Vector3(), []);

  // O clipe segue a velocidade real do avatar no mundo: vale para local, remoto e preview
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), s = st.current;
    root.current.getWorldPosition(tmp);
    if (!s.init) { s.last.copy(tmp); s.init = true; }
    const dist = Math.hypot(tmp.x - s.last.x, tmp.z - s.last.z);
    s.last.copy(tmp);
    const v = dt > 0 ? Math.min(dist / dt, 24) : 0;
    s.speed += (v - s.speed) * Math.min(1, dt * 10);
    const sp = s.speed;
    const ac = actRef.current;
    speedRef.current = sp;
    const next = ac === 'sit' ? (talkRef.current ? 'sittalk' : 'sit') : ac === 'dance' ? 'dance' : ac === 'ride' ? 'ride'
      : sp < 0.35 ? (talkRef.current ? 'talk' : 'idle') : sp < 2.6 ? 'walk' : sp < 8 ? 'jog' : 'sprint';
    const k = Math.min(1, dt * 8);
    model.position.z += ((ac === 'sit' ? SIT_FWD : 0) - model.position.z) * k;
    model.position.y += ((ac === 'ride' ? DECK_Y : 0) - model.position.y) * k;
    // inclinação nas curvas: giro (rad/s) × velocidade, para dentro da curva
    root.current.getWorldQuaternion(quat);
    const yaw = eul.setFromQuaternion(quat, 'YXZ').y;
    const turn = dt > 0 ? Math.atan2(Math.sin(yaw - s.yaw), Math.cos(yaw - s.yaw)) / dt : 0;
    s.yaw = yaw;
    const roll = ac === 'ride' ? THREE.MathUtils.clamp(-turn * sp * 0.05, -MAX_LEAN, MAX_LEAN) : 0;
    lean.current.rotation.z += (roll - lean.current.rotation.z) * Math.min(1, dt * 6);
    if (next !== s.cur) {
      const to = actions[next], from = actions[s.cur];
      to.reset().setEffectiveWeight(1).fadeIn(0.22).play();
      if (from) from.fadeOut(0.22);
      s.cur = next;
    }
    const a = actions[s.cur];
    if (s.cur === 'walk' || s.cur === 'jog' || s.cur === 'sprint') {
      a.timeScale = THREE.MathUtils.clamp(sp / CLIP_SPEED[s.cur], 0.6, 1.7);
    } else a.timeScale = 1;
    mixer.update(dt);
    if (ac === 'ride') rideIK();
  });

  // mãos nas manoplas e pés na prancha (alvos no referencial do grupo que inclina)
  const bones = useMemo(() => {
    const g = (n: string) => model.getObjectByName(n)!;
    return ['l', 'r'].map((sd) => ({
      arm: [g('upperarm_' + sd), g('lowerarm_' + sd), g('hand_' + sd)],
      leg: [g('thigh_' + sd), g('calf_' + sd), g('foot_' + sd)],
    }));
  }, [model]);
  const tgt = useMemo(() => new THREE.Vector3(), []), hint = useMemo(() => new THREE.Vector3(), []);
  function rideIK() {
    const L = lean.current;
    L.updateWorldMatrix(true, true);
    bones.forEach((b, i) => {
      const sx = i === 0 ? 1 : -1;
      // cotovelo para fora e para trás; joelho para a frente
      L.localToWorld(tgt.set(sx * GRIP_X, BAR.y, BAR.z));
      hint.set(sx, -0.3, -1).transformDirection(L.matrixWorld);
      twoBoneIK(b.arm[0], b.arm[1], b.arm[2], tgt, hint);
      const [, fx, fz] = RIDE_FEET[i];
      L.localToWorld(tgt.set(fx, DECK_Y + ANKLE, fz));
      hint.set(0, 0, 1).transformDirection(L.matrixWorld);
      twoBoneIK(b.leg[0], b.leg[1], b.leg[2], tgt, hint);
    });
  }

  const top = (look.arch === 'alien' ? 2.25 : 2.08) - (act === 'sit' ? 0.4 : 0) + (act === 'ride' ? DECK_Y : 0);
  return (
    <group ref={root}>
      <mesh geometry={SHADOW} material={shadowMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[0.5, 0.58, 40]} />
        <meshBasicMaterial color={isMe ? '#3DF58A' : accent} toneMapped={false} transparent opacity={talking ? 1 : isMe ? 0.7 : 0.4} />
      </mesh>
      <group ref={lean}>
        <primitive object={model} />
        {act === 'ride' && <ScooterModel speed={speedRef} />}
      </group>
      {nick !== undefined && (
        <Billboard position={[0, top, 0]}>
          <Text font={FONT} fontSize={0.24} color="#ffffff" outlineWidth={0.025} outlineColor="#000" anchorY="bottom">
            {(talking ? '• ' : '') + nick}
          </Text>
          <mesh position={[0, -0.05, 0]}><planeGeometry args={[0.4, 0.03]} /><meshBasicMaterial color={accent} toneMapped={false} /></mesh>
          {bubble && <Bubble text={bubble} />}
        </Billboard>
      )}
    </group>
  );
}

const SHADOW = new THREE.CircleGeometry(0.45, 28);
const shadowMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.4, depthWrite: false });

function Bubble({ text }: { text: string }) {
  const lines = Math.ceil(text.length / 30);
  const w = Math.min(4.6, 0.5 + text.length * 0.135), h = lines * 0.34 + 0.27;
  return (
    <group position={[0, 0.62 + h / 2 - 0.25, 0]}>
      <mesh position={[0, 0, -0.01]}><planeGeometry args={[w, h]} /><meshBasicMaterial color="#F4F1EA" /></mesh>
      <mesh position={[0, -h / 2 - 0.07, -0.01]} rotation={[0, 0, Math.PI / 4]}><planeGeometry args={[0.18, 0.18]} /><meshBasicMaterial color="#F4F1EA" /></mesh>
      <Text font={FONT} fontSize={0.23} color="#0F1411" maxWidth={4.2} textAlign="center" anchorY="middle">{text}</Text>
    </group>
  );
}
