// Gera os GLBs otimizados de public/models a partir dos packs CC0 da Quaternius.
//
//   node scripts/build-assets.mjs <pasta-dos-downloads>
//
// A pasta precisa ter os zips extraídos (versões [Standard], gratuitas, em quaternius.itch.io):
//   ubc/   Universal Base Characters   https://quaternius.itch.io/universal-base-characters
//   ual/   Universal Animation Library https://quaternius.itch.io/universal-animation-library
//   city/  Downtown City MegaKit       https://quaternius.itch.io/downtown-city-megakit
//   furn/  Furniture Kit (Kenney)      https://kenney.nl/assets/furniture-kit
// Todos CC0 1.0 (domínio público). Créditos em public/models/CREDITS.md.

import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, resample, textureCompress, meshopt, mergeDocuments, unpartition, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const SRC = process.argv[2];
if (!SRC) { console.error('uso: node scripts/build-assets.mjs <pasta-dos-downloads>'); process.exit(1); }
const OUT = path.resolve('public/models');
fs.mkdirSync(OUT, { recursive: true });

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

const UBC = path.join(SRC, 'ubc/Universal Base Characters[Standard]');
const BODY_DIR = path.join(UBC, 'Base Characters/Godot - UE');
const HAIR_DIR = path.join(UBC, 'Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)');
const UAL = path.join(SRC, 'ual/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb');
const KIT = path.join(SRC, 'city/Exports/glTF (Godot)');

// O pack exporta duas texturas com nome trocado; copia para o nome que o glTF espera.
for (const [want, have] of [['T_Eye_Normal_png.png', 'T_Eye_Normal.png'], ['T_Hair_1_Normal_png.png', 'T_Hair_1_Normal.png']]) {
  const w = path.join(BODY_DIR, want);
  if (!fs.existsSync(w)) fs.copyFileSync(path.join(BODY_DIR, have), w);
}

const compress = (size) => textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 86 });

async function finish(doc, file, texSize) {
  await doc.transform(unpartition(), dedup(), prune({ keepAttributes: false }), compress(texSize), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(path.join(OUT, file), doc);
  console.log(`${file}: ${(fs.statSync(path.join(OUT, file)).size / 1024).toFixed(0)} KB`);
}

// ---------------------------------------------------------------------------
// Personagens: corpo + cabelos/barba, todos presos ao mesmo esqueleto
// ---------------------------------------------------------------------------
const HAIRS = ['Hair_SimpleParted', 'Hair_Buzzed', 'Hair_Long', 'Hair_Buns', 'Hair_BuzzedFemale', 'Hair_Beard'];

async function buildBody(name, out, lightTex) {
  const doc = await io.read(path.join(BODY_DIR, `${name}.gltf`));
  const root = doc.getRoot();
  const skin = root.listSkins()[0];
  const byName = new Map(skin.listJoints().map((j) => [j.getName(), j]));
  const scene = root.listScenes()[0];

  for (const h of HAIRS) {
    const src = await io.read(path.join(HAIR_DIR, `${h}.gltf`));
    const before = new Set(root.listNodes());
    mergeDocuments(doc, src);
    const added = root.listNodes().filter((n) => !before.has(n));
    // o nó com malha vira filho da cena do corpo, ligado às juntas do corpo (mesma ordem/nomes)
    for (const n of added) {
      const mesh = n.getMesh(), hs = n.getSkin();
      if (!mesh || !hs) continue;
      const joints = hs.listJoints();
      for (const j of joints) {
        const target = byName.get(j.getName());
        if (!target) throw new Error(`junta ${j.getName()} ausente em ${name}`);
        hs.swap(j, target);
      }
      hs.setSkeleton(byName.get('root') ?? null);
      mesh.setName(h);
      n.setName(h);
      scene.addChild(n);
    }
    // descarta o armature e a cena que vieram junto
    for (const s of root.listScenes()) if (s !== scene) s.dispose();
    for (const n of added) if (!n.getMesh()) n.dispose();
  }

  // pele clara como base (os tons mais escuros são tingidos em runtime)
  const body = root.listMeshes().find((m) => m.listPrimitives()[0].getMaterial()?.getName().startsWith('MI_Superhero'));
  body.setName('Body');
  const bodyMat = body.listPrimitives()[0].getMaterial();
  bodyMat.getBaseColorTexture().setImage(fs.readFileSync(path.join(UBC, 'Base Characters/Textures', lightTex))).setMimeType('image/png').setURI(lightTex);
  for (const m of root.listMeshes()) {
    const mat = m.listPrimitives()[0].getMaterial()?.getName();
    if (mat === 'MI_Eyes') m.setName('Eyes');
    else if (m !== body && !HAIRS.includes(m.getName())) m.setName('Brows');
  }
  for (const n of root.listNodes()) if (n.getMesh()) n.setName(n.getMesh().getName());
  await finish(doc, out, 1024);
}

await buildBody('Superhero_Male_FullBody', 'avatar-m.glb', 'T_Superhero_Male_Ligh.png');
await buildBody('Superhero_Female_FullBody', 'avatar-f.glb', 'T_Superhero_Female_Light_BaseColor.png');

// ---------------------------------------------------------------------------
// Animações: só os clipes usados, sem malha. A translação fica só no quadril, para que
// as proporções de cada corpo não sejam sobrescritas pelas do manequim.
// ---------------------------------------------------------------------------
const CLIPS = {
  Idle_Loop: 'idle', Idle_Talking_Loop: 'talk', Walk_Loop: 'walk', Jog_Fwd_Loop: 'jog', Sprint_Loop: 'sprint',
  Dance_Loop: 'dance', Sitting_Idle_Loop: 'sit', Sitting_Talking_Loop: 'sittalk', Jump_Loop: 'fall', Interact: 'interact',
  Driving_Loop: 'ride',
};
// Patinete: braços e tronco do clipe de dirigir (mãos no guidão); quadril e pernas parados na
// primeira pose do idle, em pé sobre a prancha
const LOWER = /^(pelvis|thigh|calf|foot|ball)/;
function standingLegs(doc, ride, idle) {
  const pose = new Map(idle.listChannels().map((c) => [c.getTargetNode()?.getName() + '.' + c.getTargetPath(), c.getSampler()]));
  for (const c of ride.listChannels()) {
    const key = c.getTargetNode()?.getName() + '.' + c.getTargetPath();
    if (!LOWER.test(key) || !pose.has(key)) continue;
    const src = pose.get(key).getOutput(), n = src.getElementSize();
    const one = doc.createAccessor().setType(src.getType()).setArray(src.getArray().slice(0, n));
    const t = doc.createAccessor().setType('SCALAR').setArray(new Float32Array([0]));
    c.getSampler().setInput(t).setOutput(one).setInterpolation('STEP');
  }
}
{
  const doc = await io.read(UAL);
  const root = doc.getRoot();
  const byName = (n) => root.listAnimations().find((a) => a.getName() === n);
  standingLegs(doc, byName('Driving_Loop'), byName('Idle_Loop'));
  for (const a of root.listAnimations()) {
    if (!(a.getName() in CLIPS)) { a.dispose(); continue; }
    a.setName(CLIPS[a.getName()]);
    for (const c of a.listChannels()) {
      const p = c.getTargetPath(), n = c.getTargetNode()?.getName();
      if (p === 'scale' || (p === 'translation' && n !== 'pelvis')) { c.getSampler().dispose(); c.dispose(); }
    }
  }
  for (const n of root.listNodes()) { n.setMesh(null); n.setSkin(null); }
  for (const m of root.listMeshes()) m.dispose();
  await doc.transform(resample({ tolerance: 0.0005 }));
  await finish(doc, 'anims.glb', 256);
}

// ---------------------------------------------------------------------------
// Kit da cidade: peças modulares num só GLB, cada uma um nó na raiz com o nome do arquivo
// ---------------------------------------------------------------------------
const PIECES = [
  // fachada de tijolo
  'Brick_Plain_3', 'Brick_Window_Square_Single', 'Brick_Window_Trim', 'Brick_Inset_Window', 'Brick_RedWhite_DoubleWindow',
  'Brick_BottomTrim', 'Brick_TopTrim', 'Brick_CornerColumn_Bottom', 'Brick_CornerColumn_Center', 'Brick_CornerColumn_Top',
  'Brick_Ornament_Horizontal', 'Cornice_Brick_Center', 'Cornice_Trim_Center',
  // fachada metálica/moderna
  'Metal_FullWindow', 'Metal_Window_Half', 'Metal_Plain_3', 'Metal_Column_Bottom', 'Metal_Column_Center', 'Metal_Column_Top',
  'Cornice_Metal_Center',
  // fachada com moldura clara
  'Trim_Window', 'Trim_Plain_3', 'Trim_Column_Bottom', 'Trim_Column_Center', 'Trim_Column_Top',
  // térreo
  'Trim_FirstFloor_Window_001', 'Trim_FirstFloor_Wall', 'DoorFrame_Trim', 'Metal_FirstFloor_Window', 'Metal_FirstFloor_Wall',
  'DoorFrame_Metal_Single', 'Door_2',
  // rua
  'Sidewalk_Straight_3m', 'Sidewalk_Corner_Round_3m', 'Sidewalk_Planter', 'Prop_ACUnit', 'Prop_Bollard', 'Prop_ManholeCover',
  'Prop_Drain', 'Prop_Planter_Single', 'Street_Asphalt_6x6',
  // interiores e entradas
  'Floor_4x4', 'Metal_FirstFloor_Wall_1', 'Trim_FirstFloor_Window_Columns', 'Decal_Crosswalk', 'Decal_BrokenLine_Straight',
];
{
  // cada peça vira um nó vazio com o nome dela, com as malhas como filhos
  const doc = new Document();
  const root = doc.getRoot();
  const scene = doc.createScene('Kit');
  doc.createBuffer();
  for (const p of PIECES) {
    const src = await io.read(path.join(KIT, `${p}.gltf`));
    const before = new Set(root.listScenes());
    mergeDocuments(doc, src);
    const wrap = doc.createNode(p);
    scene.addChild(wrap);
    for (const s of root.listScenes()) {
      if (before.has(s) || s === scene) continue;
      for (const c of s.listChildren()) wrap.addChild(c);
      s.dispose();
    }
  }
  // O vidro fica: o runtime usa interior falso nos prédios comuns e vidro nos que têm interior.
  // Máscaras de desgaste e UVs extras saem.
  for (const m of root.listMeshes()) {
    for (const prim of m.listPrimitives()) {
      for (const s of ['COLOR_0', 'COLOR_1', 'TEXCOORD_1', 'TEXCOORD_2']) prim.setAttribute(s, null);
    }
  }
  // Interior iluminado nas janelas (emissivo); a variação por janela é feita em runtime
  const lit = doc.createTexture('T_lit_interior_1').setImage(fs.readFileSync(path.join(KIT, 'T_lit_interior_1.png'))).setMimeType('image/png');
  for (const mat of root.listMaterials()) {
    if (mat.getName() === 'MI_FakeInterior') mat.setEmissiveTexture(lit).setEmissiveFactor([1, 1, 1]).setBaseColorTexture(lit);
  }
  await doc.transform(weld());
  await finish(doc, 'city-kit.glb', 1024);
}

// ---------------------------------------------------------------------------
// Mobília dos interiores (Kenney Furniture Kit): cada peça vira um nó com o nome dela,
// em escala real (o kit vem em ~1:2), com a origem no centro da base.
// Material "unlit" vira PBR com uma paleta mais sóbria.
// ---------------------------------------------------------------------------
const FURN = [
  'desk', 'deskCorner', 'chairDesk', 'chair', 'chairCushion', 'chairModernCushion', 'chairModernFrameCushion', 'chairRounded',
  'computerScreen', 'computerKeyboard', 'computerMouse', 'laptop',
  'kitchenBar', 'kitchenBarEnd', 'kitchenCabinet', 'kitchenCabinetUpper', 'kitchenCabinetUpperDouble', 'kitchenCoffeeMachine',
  'kitchenFridge', 'kitchenFridgeLarge', 'kitchenSink', 'kitchenMicrowave', 'kitchenBlender', 'toaster', 'stoolBar', 'stoolBarSquare',
  'loungeSofa', 'loungeSofaLong', 'loungeSofaCorner', 'loungeSofaOttoman', 'loungeChair', 'loungeChairRelax', 'loungeDesignSofa', 'loungeDesignChair',
  'tableCoffee', 'tableCoffeeGlass', 'tableCoffeeSquare', 'table', 'tableRound', 'tableCross', 'tableGlass', 'sideTable',
  'bookcaseOpen', 'bookcaseOpenLow', 'bookcaseClosedWide', 'books', 'pottedPlant', 'plantSmall1', 'plantSmall2', 'plantSmall3',
  'lampRoundFloor', 'lampSquareFloor', 'lampRoundTable', 'lampSquareTable', 'rugRectangle', 'rugRound', 'rugRounded', 'rugSquare', 'rugDoormat',
  'televisionModern', 'speaker', 'speakerSmall', 'radio', 'trashcan', 'bedBunk', 'bedSingle', 'pillow', 'pillowBlue', 'coatRackStanding',
  'cardboardBoxClosed', 'cardboardBoxOpen', 'benchCushion', 'benchCushionLow', 'washer', 'ceilingFan',
];
const FURN_SCALE = 2.05;
// [cor, metalness, roughness]
const PALETTE = {
  wood: ['#a9774f', 0, 0.62], woodDark: ['#5a3a27', 0, 0.55], fur: ['#7a5a3e', 0, 0.9], _defaultMat: ['#d9d4cc', 0, 0.6],
  metal: ['#b4bac2', 0.7, 0.3], metalLight: ['#e8eaec', 0.4, 0.35], metalMedium: ['#454b55', 0.6, 0.38], metalDark: ['#1f232a', 0.5, 0.4],
  carpet: ['#3b4656', 0, 0.95], carpetDarker: ['#272e38', 0, 0.95], carpetBlue: ['#2f6d71', 0, 0.9], carpetWhite: ['#e9e3d8', 0, 0.9],
  plant: ['#3f8f4f', 0, 0.75], lamp: ['#ffe3b0', 0, 0.5], glass: ['#bcd9e2', 0.2, 0.05],
};
const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const hexLin = (h) => [1, 3, 5].map((i) => srgbToLinear(parseInt(h.slice(i, i + 2), 16) / 255));
{
  const FDIR = path.join(SRC, 'furn/Models/GLTF format');
  const doc = new Document();
  const root = doc.getRoot();
  const scene = doc.createScene('Furniture');
  doc.createBuffer();
  for (const p of FURN) {
    const src = await io.read(path.join(FDIR, `${p}.glb`));
    const before = new Set(root.listScenes());
    mergeDocuments(doc, src);
    const inner = doc.createNode(`${p}_inner`);
    for (const s of root.listScenes()) {
      if (before.has(s) || s === scene) continue;
      for (const c of s.listChildren()) inner.addChild(c);
      s.dispose();
    }
    const b = getBounds(inner);
    inner.setTranslation([-(b.min[0] + b.max[0]) / 2 * FURN_SCALE, -b.min[1] * FURN_SCALE, -(b.min[2] + b.max[2]) / 2 * FURN_SCALE]).setScale([FURN_SCALE, FURN_SCALE, FURN_SCALE]);
    const wrap = doc.createNode(p).addChild(inner);
    scene.addChild(wrap);
  }
  for (const mat of root.listMaterials()) {
    mat.setExtension('KHR_materials_unlit', null);
    const pal = PALETTE[mat.getName()];
    if (!pal) continue;
    const [r, g, b] = hexLin(pal[0]);
    mat.setBaseColorFactor([r, g, b, mat.getName() === 'glass' ? 0.35 : 1]).setMetallicFactor(pal[1]).setRoughnessFactor(pal[2]);
    if (mat.getName() === 'glass') mat.setAlphaMode('BLEND');
    if (mat.getName() === 'lamp') mat.setEmissiveFactor(hexLin('#ffd49a'));
  }
  await doc.transform(weld());
  await finish(doc, 'furniture.glb', 256);
}

fs.writeFileSync(path.join(OUT, 'CREDITS.md'), `# Modelos 3D

Os modelos desta pasta são de **Quaternius** (https://quaternius.com) e **Kenney** (https://kenney.nl), licença **CC0 1.0** (domínio público).
Foram otimizados (texturas WebP 1024, malhas com meshopt) por \`scripts/build-assets.mjs\`.

- avatar-m.glb, avatar-f.glb: Universal Base Characters [Standard] + cabelos do mesmo pack
- anims.glb: Universal Animation Library [Standard] (subconjunto de clipes)
- city-kit.glb: Downtown City MegaKit [Standard] (subconjunto de peças)
- furniture.glb: Kenney Furniture Kit 2.0 (subconjunto, recolorido)
`);
