import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { selectCategory, selectedCards, prepareExperience } from '../ra/scene.mjs';
import { initializeExperience } from '../ra/runtime.mjs';
import { createAudioController } from '../ra/audio.mjs';

const root = new URL('../', import.meta.url);
const read = (path) => JSON.parse(fs.readFileSync(new URL(path, root), 'utf8'));
const config = read('ra/categorias.json');
const reference = read('ra/escena-original.json');
const category = config.categories.granja;
const cards = selectedCards(category);
const tracking = cards.map((card) => read(card.trackingFile));
const expected = ['conejo', 'gallo', 'pato', 'cerdo', 'oveja'];
function prepare() { return prepareExperience(category, reference, tracking); }

function legacy() {
  let scene, targets;
  const XR8 = { XrController: { configure: (value) => { targets = value.imageTargetData; } } };
  const ecs = { registerComponent() {}, application: { init(value) { scene = value; } } };
  vm.runInNewContext(fs.readFileSync(new URL('bundle.js', root), 'utf8'), { window: { XR8, ecs }, XR8, console }, { timeout: 1000 });
  return JSON.parse(JSON.stringify({ scene, targets }));
}

test('scene snapshot equals the protected legacy scene; four provisional groups retain all real associations', () => {
  const old = legacy();
  assert.deepEqual(reference, old.scene);
  assert.equal(config.groupingProvisional, true);
  assert.equal(Object.keys(config.categories).length, 4);
  const all = Object.values(config.categories).flatMap((group) => {
    assert.equal(group.cards.length, 15);
    return group.cards;
  });
  assert.equal(new Set(all.map((card) => card.target)).size, 60);
  for (const card of all) {
    assert.equal(reference.objects[card.entities.target].imageTarget.name, card.target);
    assert.equal(reference.objects[card.entities.model].gltfModel.src.asset, card.model);
    assert.equal(reference.objects[card.entities.audio].audio.src.asset, card.audio);
    const metadata = read(card.trackingFile);
    assert.equal(metadata.name, card.target);
    for (const resource of [card.model, card.audio, card.trackingFile, metadata.imagePath]) {
      assert(fs.statSync(fileURLToPath(new URL(resource, root))).isFile(), resource);
    }
    assert.equal(card.originalRegistrationCount, old.targets.filter((target) => target.name === card.target).length);
  }
  assert.equal(all.find((card) => card.target === 'color').originalRegistrationCount, 2);
  assert.equal(all.find((card) => card.target === 'caballo').originalRegistrationCount, 0);
  assert.equal(all.find((card) => card.target === 'conejo').model, 'assets/cuy.glb');
  assert.equal(all.find((card) => card.target === 'perdon').model, 'assets/hasta_luego.glb');
  assert.equal(config.issues.length, 4);
});

test('unknown, absent, empty, repeated and prototype-like parameters cannot select an enabled category', () => {
  for (const search of ['', '?categoria=', '?categoria=otro', '?categoria=Granja', '?categoria=__proto__', '?categoria=granja&categoria=granja']) {
    assert.equal(selectCategory(config, search).state, 'invalid', search);
  }
  for (const name of ['cocina', 'colores', 'familia']) {
    assert.equal(selectCategory(config, `?categoria=${name}`).state, 'pending');
    assert.deepEqual(config.categories[name].enabledTargets, []);
  }
  assert.equal(selectCategory(config, '?categoria=granja').state, 'enabled');
});

test('only five targets, five models, original camera and two lights enter the runtime scene', () => {
  const original = JSON.stringify(reference);
  const result = prepare();
  const objects = Object.values(result.scene.objects);
  assert.deepEqual(result.imageTargetData.map((target) => target.name), expected);
  assert.deepEqual(cards.map((card) => card.target), expected);
  assert.equal(objects.length, 13);
  assert.equal(objects.filter((object) => object.gltfModel).length, 5);
  assert.equal(objects.filter((object) => object.imageTarget).length, 5);
  assert.equal(objects.filter((object) => object.camera).length, 1);
  assert.equal(objects.filter((object) => object.light).length, 2);
  assert.equal(objects.filter((object) => object.audio).length, 0);
  for (const object of objects) {
    const source = reference.objects[object.id];
    if (object.gltfModel || object.camera || object.light) assert.deepEqual(object, source);
    if (object.parentId) assert(result.scene.objects[object.parentId] || result.scene.spaces[object.parentId]);
    if (object.imageTarget) {
      assert(expected.includes(object.imageTarget.name));
      for (const key of ['position', 'rotation', 'scale']) assert.deepEqual(object[key], source[key]);
      assert.equal(object.hidden, false);
    }
  }
  assert.equal(JSON.stringify(reference), original);
  assert.notEqual(result.imageTargetData[0], tracking[0]);
});

test('duplicates, missing tracking and mismatched models or audio are rejected before initialization', () => {
  const duplicate = structuredClone(category);
  duplicate.enabledTargets.push('conejo');
  assert.throws(() => selectedCards(duplicate), /duplicados/);
  assert.throws(() => prepareExperience(category, reference, tracking.slice(1)), /Cantidad/);
  assert.throws(() => prepareExperience(category, reference, [...tracking.slice(0, 4), tracking[0]]), /únicos/);
  for (const key of ['model', 'audio']) {
    const broken = structuredClone(category);
    broken.cards.find((card) => card.target === 'conejo')[key] = 'assets/wrong.file';
    assert.throws(() => prepareExperience(broken, reference, tracking), /incorrecto/);
  }
});

test('five targets reach configure before ECS initialization and its simulated XR run', async () => {
  const calls = [];
  let registered;
  const result = prepare();
  const xr = {
    addCameraPipelineModule(pipeline) { calls.push('pipeline'); assert.equal(pipeline.name, 'test'); },
    XrController: { configure(value) { registered = value.imageTargetData; calls.push('configure'); } },
    run() { assert.equal(registered.length, 5); calls.push('run'); },
  };
  const ecs = { application: { async init(scene) {
    assert.equal(Object.values(scene.objects).filter((object) => object.gltfModel).length, 5);
    assert.equal(registered.length, 5);
    calls.push('init'); xr.run();
  } } };
  await initializeExperience(result, { xr, ecs }, { name: 'test' });
  assert.deepEqual(calls, ['pipeline', 'configure', 'init', 'run']);
  assert.deepEqual(registered.map((target) => target.name), expected);
});

class Button {
  disabled = true;
  listeners = new Map();
  setAttribute() {}
  addEventListener(name, callback) { this.listeners.set(name, callback); }
  removeEventListener(name) { this.listeners.delete(name); }
  click() { return this.listeners.get('click')(); }
}
class Audio {
  paused = true;
  src = '';
  plays = [];
  play() { this.paused = false; this.plays.push(this.src); return Promise.resolve(); }
  pause() { this.paused = true; }
  removeAttribute(name) { if (name === 'src') this.src = ''; }
  load() {}
}

test('one audio element honors opt-in, readiness, all five routes, target loss and mute', async () => {
  const audio = new Audio(), button = new Button(), errors = [];
  const controller = createAudioController(cards, 'https://example.test/kusi/', { button, audio, onError: (error) => errors.push(error) });
  controller.found('conejo'); await button.click();
  assert.equal(audio.plays.length, 0);
  controller.setReady(true);
  await button.click();
  assert.equal(audio.src, 'https://example.test/kusi/assets/1Mira_es_un_conejo.m4a');
  controller.lost('conejo'); assert(audio.paused); assert.equal(audio.src, '');
  for (const card of cards) {
    controller.found(card.target);
    assert.equal(audio.src, new URL(card.audio, 'https://example.test/kusi/').href);
    controller.lost(card.target); assert(audio.paused);
  }
  controller.found('oso'); assert.equal(audio.src, '');
  controller.found('gallo'); await button.click(); assert(audio.paused); assert.equal(audio.src, '');
  assert.equal(button.textContent, 'Activar audio');
  assert.equal(audio.loop, false); assert.equal(audio.preload, 'none');
  controller.dispose(); assert.equal(button.listeners.size, 0);
  assert.deepEqual(errors, []);
});

test('unlocking uses the same element and a superseded unlock cannot stop a newly detected card', async () => {
  const audio = new Audio(), button = new Button();
  const controller = createAudioController(cards, 'https://example.test/', { button, audio, onError() {} });
  controller.setReady(true);
  const unlocking = button.click();
  controller.found('pato');
  await unlocking;
  assert.equal(audio.src, 'https://example.test/assets/1Mira_es_un_pato.m4a');
  assert.equal(audio.muted, false); assert.equal(audio.paused, false);
  assert.equal(audio.plays.length, 2);
});
