import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import http from 'node:http';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { selectCategory, selectedCards, prepareExperience } from '../ra/scene.mjs';
import { initializeExperience } from '../ra/runtime.mjs';
import { createAudioController } from '../ra/audio.mjs';

const root = new URL('../', import.meta.url);
const read = (path) => JSON.parse(fs.readFileSync(new URL(path, root), 'utf8'));
const config = read('ra/categorias.json');
const reference = read('ra/escena-original.json');
const inventory = read('docs/inventario-20-cartas.json');
const category = config.categories.granja;
const cards = selectedCards(category);
const tracking = cards.map((card) => read(card.trackingFile));
const expected = ['conejo', 'gallo', 'pato', 'cerdo', 'oveja'];
const approved = {
  granja: [['Conejo', 'conejo'], ['Gallo', 'gallo'], ['Pato', 'pato'], ['Cerdo', 'cerdo'], ['Oveja', 'oveja']],
  cocina: [['Pan', 'pan'], ['Huevo', 'huevo'], ['Leche', 'leche'], ['Cuchara', 'cuchara'], ['Plato', 'plato']],
  colores: [['Rojo', 'rojo'], ['Azul', 'azul'], ['Amarillo', 'amarrilo'], ['Verde', 'verde'], ['Arcoíris', 'arcoiris']],
  familia: [['Papá', 'papá'], ['Mamá', 'mamá'], ['Hijo', 'hijo'], ['Hija', 'hija'], ['Familia', 'familia']],
};
function prepare() { return prepareExperience(category, reference, tracking); }

test('approved catalog contains exactly the 20 selected cards and preserves their real associations', () => {
  assert.equal(config.groupingProvisional, false);
  assert.equal(config.selectionApproved, true);
  assert.deepEqual(Object.keys(config.categories), Object.keys(approved));
  const all = Object.entries(config.categories).flatMap(([key, group]) => {
    assert.deepEqual(group.cards.map((card) => [card.label, card.target]), approved[key]);
    assert.equal(group.cards.length, 5);
    assert.equal(group.implemented, true);
    assert.deepEqual(group.enabledTargets, group.cards.map((card) => card.target));
    return group.cards;
  });
  assert.equal(all.length, 20);
  assert.equal(new Set(all.map((card) => card.target)).size, 20);
  for (const card of all) {
    assert.equal(reference.objects[card.entities.target].imageTarget.name, card.target);
    assert.equal(reference.objects[card.entities.model].gltfModel.src.asset, card.model);
    assert.equal(reference.objects[card.entities.audio].audio.src.asset, card.audio);
    const metadata = read(card.trackingFile);
    assert.equal(metadata.name, card.target);
    for (const resource of [card.model, card.audio, card.trackingFile, metadata.imagePath,
      ...Object.values(metadata.resources).map((resource) => path.posix.join(path.posix.dirname(card.trackingFile), resource))]) {
      assert(fs.statSync(fileURLToPath(new URL(resource, root))).isFile(), resource);
    }
    const original = inventory.cards.find((entry) => entry.target === card.target);
    for (const [component, id] of Object.entries(card.entities)) assert.deepEqual(reference.objects[id], original.sceneEntities[component]);
    assert.equal(card.originalRegistrationCount, 1);
  }
  assert.equal(all.find((card) => card.target === 'conejo').model, 'assets/cuy.glb');
  assert.equal(all.find((card) => card.target === 'amarrilo').model, 'assets/color_amarillo.glb');
  assert.equal(all.find((card) => card.target === 'papá').model, 'assets/Pap.glb');
  assert.equal(all.find((card) => card.target === 'mamá').model, 'assets/Mam.glb');
});

test('selected scene preserves its verified original 63 entities and complete internal references without loading legacy', () => {
  // This digest was measured before E.2 from the scene already verified against the original bundle.
  assert.equal(createHash('sha256').update(JSON.stringify(reference)).digest('hex'), '64c579ac7e2a9a5da6d875d8d1dd94ef7d3178b0750fa2c6f5190bf6be72f52f');
  assert.equal(Object.keys(reference.objects).length, 63);
  assert.deepEqual(reference.spaces, inventory.scene.spaces);
  assert.equal(reference.entrySpaceId, inventory.scene.entrySpaceId);
  for (const [id, object] of Object.entries(reference.objects)) {
    assert.equal(id, object.id);
    assert(reference.objects[object.parentId] || reference.spaces[object.parentId], object.parentId);
  }
  function check(value) {
    if (typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value)) {
      assert(reference.objects[value] || reference.spaces[value], value);
    }
    if (value && typeof value === 'object') Object.values(value).forEach(check);
  }
  check(reference);
  const objects = Object.values(reference.objects);
  for (const component of ['imageTarget', 'gltfModel', 'audio']) assert.equal(objects.filter((o) => o[component]).length, 20);
  assert.equal(objects.filter((o) => o.camera).length, 1);
  assert.equal(objects.filter((o) => o.light).length, 2);
});

test('unknown, absent, empty, repeated and prototype-like parameters cannot select an enabled category', () => {
  for (const search of ['', '?categoria=', '?categoria=otro', '?categoria=Granja', '?categoria=__proto__', '?categoria=granja&categoria=granja']) {
    assert.equal(selectCategory(config, search).state, 'invalid', search);
  }
  for (const name of Object.keys(approved)) {
    assert.equal(selectCategory(config, `?categoria=${name}`).state, 'enabled');
    assert.equal(selectedCards(config.categories[name]).length, 5);
  }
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

test('all four landing links open their category, viewer returns to categories, and runtimes remain intact', () => {
  const html = fs.readFileSync(new URL('index.html', root), 'utf8');
  const links = [...html.matchAll(/<a class="world-item" href="\.\/ra\.html\?categoria=([a-z]+)"/g)].map((match) => match[1]);
  assert.deepEqual(links.sort(), Object.keys(approved).sort());
  assert(!/world-status|Abrir RA · 5 cartas disponibles/.test(html));
  assert(!/aria-describedby="(?:colores|cocina|granja|familia)-status"/.test(html));
  assert(!/categoryModal|world-pending|RA en preparación/.test(html));
  assert.match(html, /id="downloadModal"/);
  for (const part of [1, 2]) assert(html.includes(`./landing/manuales/manual_parte${part}.jpeg`));
  assert.match(fs.readFileSync(new URL('ra.html', root), 'utf8'), /href="\.\/index\.html#categorias"/);
  for (const name of ['bundle.js', 'realidad-aumentada.html']) assert(!fs.existsSync(new URL(name, root)));
  assert.equal(inventory.runtimeResources.length, 52);
  for (const resource of inventory.runtimeResources) {
    const bytes = fs.readFileSync(new URL(resource.path, root));
    assert.equal(bytes.length, resource.bytes, resource.path);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), resource.sha256, resource.path);
  }
});

test('portable dependency inventory matches the selected resources and has no backup dependency', () => {
  assert.equal(inventory.cards.length, 20);
  assert.equal(inventory.historicalArchive.retiredCards, 40);
  assert.equal(inventory.historicalArchive.retiredCardResources, 280);
  assert.equal(inventory.historicalArchive.activeDependency, false);
  assert.equal(inventory.retiredResources.length, 292);
  assert.equal(inventory.retiredResources.filter((resource) => resource.phase === 'E').length, 10);
  assert.equal(inventory.retiredResources.filter((resource) => resource.phase === 'E.2').length, 282);
  const all = Object.values(config.categories).flatMap((group) => group.cards);
  for (const card of inventory.cards) {
    const actual = all.find((entry) => entry.target === card.target);
    for (const key of ['label', 'model', 'audio', 'trackingFile', 'entities']) assert.deepEqual(actual[key], card[key]);
    for (const resource of card.resources) {
      assert.equal(fs.statSync(new URL(resource.path, root)).size, resource.bytes);
      assert.match(resource.sha256, /^[0-9a-f]{64}$/);
      assert(!path.isAbsolute(resource.path));
    }
    for (const [key, entity] of Object.entries(card.sceneEntities)) assert.deepEqual(entity, reference.objects[card.entities[key]]);
    const fd = fs.openSync(new URL(card.model, root), 'r');
    try {
      const header = Buffer.alloc(20);
      fs.readSync(fd, header, 0, header.length, 0);
      assert.equal(header.toString('ascii', 0, 4), 'glTF');
      assert.equal(header.readUInt32LE(4), 2);
      assert.equal(header.readUInt32LE(16), 0x4e4f534a);
      const chunk = Buffer.alloc(header.readUInt32LE(12));
      fs.readSync(fd, chunk, 0, chunk.length, 20);
      const gltf = JSON.parse(chunk.toString('utf8'));
      for (const entry of [...(gltf.buffers || []), ...(gltf.images || [])]) assert(!entry.uri || entry.uri.startsWith('data:'));
    } finally { fs.closeSync(fd); }
  }
  for (const resource of inventory.retiredResources) assert(!fs.existsSync(new URL(resource.path, root)));
  const assetFiles = fs.readdirSync(new URL('assets/', root));
  assert.equal(assetFiles.length, 40);
  assert.equal(assetFiles.filter((file) => file.endsWith('.glb')).length, 20);
  assert.equal(assetFiles.filter((file) => /\.(m4a|ogg)$/.test(file)).length, 20);
  const targetFiles = fs.readdirSync(new URL('image-targets/', root));
  assert.equal(targetFiles.length, 100);
  assert.equal(targetFiles.filter((file) => file.endsWith('.json')).length, 20);
  assert.equal(targetFiles.filter((file) => file.endsWith('.png')).length, 80);
  // Check every executable/configuration surface, without requiring the external backup to be mounted.
  for (const file of ['index.html', 'ra.html', 'landing/landing.js', 'landing/landing.css',
    ...fs.readdirSync(new URL('ra/', root)).map((name) => `ra/${name}`)]) {
    const content = fs.readFileSync(new URL(file, root), 'utf8');
    assert(!/Kusi-respaldos|file:\/\/|(?:^|[\s"'=])[A-Z]:[\\/]/im.test(content), file);
    for (const resource of inventory.retiredResources) assert(!content.includes(resource.path), `${file}: ${resource.path}`);
  }
});

async function simulateApp(search, { initializationError } = {}) {
  const calls = { fetches: [], runtimes: 0, audios: 0, configurations: [], scenes: [], pipelines: [] };
  const elements = Object.fromEntries(['status', 'category-title', 'instructions', 'sound', 'audio-status'].map((id) => [id, new Button()]));
  const audio = new Audio();
  const events = new Map();
  const xr = {
    addCameraPipelineModule(pipeline) { calls.pipelines.push(pipeline); },
    XrController: { configure(value) { calls.configurations.push(value); } },
  };
  const ecs = { application: { async init(scene) {
    calls.scenes.push(scene);
    if (initializationError) throw initializationError;
  } } };
  // Execute the real app body with module imports supplied as test doubles. Production fetch is unchanged.
  const source = fs.readFileSync(new URL('ra/app.mjs', root), 'utf8')
    .replace(/^import .* from .*;\r?\n/gm, '')
    .replaceAll('import.meta.url', JSON.stringify(new URL('ra/app.mjs', root).href))
    .replace('void start().catch(fail);', 'globalThis.completion = start().catch(fail);');
  const context = vm.createContext({
    URL, URLSearchParams, structuredClone, console: { info() {}, warn() {}, error() {} },
    location: { search }, document: { getElementById: (id) => elements[id] },
    window: { addEventListener: (event, callback) => events.set(event, callback) },
    selectCategory, selectedCards, prepareExperience, initializeExperience,
    createAudioController(selected, base, options) { calls.audios++; return createAudioController(selected, base, { ...options, audio }); },
    async loadRuntimes() { calls.runtimes++; return { xr, ecs }; },
    async fetch(url) {
      const relative = path.relative(fileURLToPath(root), fileURLToPath(url)).replaceAll('\\', '/');
      calls.fetches.push(relative);
      return { ok: true, json: async () => read(relative) };
    },
  });
  vm.runInContext(source, context, { timeout: 1000 });
  await context.completion;
  return { calls, elements, audio, events };
}

test('real app logic initializes no runtime, scene, audio or camera for invalid categories (simulated)', async () => {
  for (const search of ['', '?categoria=', '?categoria=Granja', '?categoria=desconocida',
    '?categoria=__proto__', '?categoria=granja&categoria=granja']) {
    const { calls, elements } = await simulateApp(search);
    assert.deepEqual(calls.fetches, ['ra/categorias.json'], search);
    assert.equal(calls.runtimes, 0, search);
    assert.equal(calls.audios, 0, search);
    assert.equal(calls.scenes.length, 0, search);
    assert.equal(calls.configurations.length, 0, search);
    assert.equal(elements.sound.hidden, true, search);
    assert.match(elements.status.textContent, /válida/, search);
  }
});

test('each category initializes only its five targets/models and routes all five audios (simulated)', async () => {
  for (const [name, group] of Object.entries(config.categories)) {
    const selected = selectedCards(group);
    const { calls, elements, audio, events } = await simulateApp(`?categoria=${name}`);
    assert.equal(elements.instructions.textContent, 'Activa el audio si quieres escucharlas. Los modelos pueden tardar en aparecer la primera vez.');
    assert.deepEqual(calls.fetches, ['ra/categorias.json', 'ra/escena-original.json', ...selected.map((card) => card.trackingFile)]);
    assert.equal(calls.runtimes, 1);
    assert.equal(calls.audios, 1);
    assert.equal(calls.scenes.length, 1);
    assert.equal(calls.configurations.length, 1);
    assert.deepEqual(calls.configurations[0].imageTargetData.map((entry) => entry.name), selected.map((card) => card.target));
    const objects = Object.values(calls.scenes[0].objects);
    const models = objects.filter((o) => o.gltfModel).map((o) => o.gltfModel.src.asset);
    assert.deepEqual(models.sort(), selected.map((card) => card.model).sort());
    assert.equal(objects.length, 13);
    assert.equal(objects.filter((o) => o.camera).length, 1);
    assert.equal(objects.filter((o) => o.light).length, 2);
    assert.equal(objects.filter((o) => o.audio).length, 0);
    assert.equal(audio.plays.length, 0);
    await elements.sound.click();
    const pipeline = calls.pipelines[0];
    const found = pipeline.listeners.find((listener) => listener.event === 'reality.imagefound').process;
    const lost = pipeline.listeners.find((listener) => listener.event === 'reality.imagelost').process;
    for (const card of selected) {
      found({ detail: { name: card.target } });
      assert.equal(audio.src, new URL(card.audio, root).href);
      assert.equal(elements.status.textContent, `Carta detectada: ${card.label}`);
      lost({ detail: { name: card.target } });
      assert.equal(audio.src, '');
    }
    const foreign = Object.entries(config.categories).find(([key]) => key !== name)[1].cards[0];
    found({ detail: { name: foreign.target } });
    assert.equal(audio.src, '');
    found({ detail: { name: selected[0].target } });
    await elements.sound.click();
    assert.equal(audio.src, '');
    assert.equal(elements.sound.textContent, 'Activar audio');
    events.get('pagehide')();
    assert.equal(audio.paused, true);
  }
});

test('camera permission failure offers a return/retry message and keeps sound disabled (simulated)', async () => {
  const { elements, audio } = await simulateApp('?categoria=cocina', {
    initializationError: { name: 'NotAllowedError', message: 'Camera permission denied' },
  });
  assert.match(elements.status.textContent, /Permite el acceso a la cámara/);
  assert.equal(elements.sound.disabled, true);
  assert.equal(audio.plays.length, 0);
});

test('HTTP smoke: active entry URLs, landing links and selected resources resolve; legacy URLs are absent', async () => {
  const project = fileURLToPath(root);
  const mime = { '.html': 'text/html', '.mjs': 'application/javascript', '.js': 'application/javascript', '.json': 'application/json', '.css': 'text/css' };
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = path.resolve(project, `.${pathname}`);
    if (!file.startsWith(project) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      response.writeHead(404).end(); return;
    }
    response.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Content-Length': fs.statSync(file).size });
    if (request.method === 'HEAD') response.end();
    else fs.createReadStream(file).pipe(response);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/`;
  try {
    const urls = ['index.html', 'ra.html?categoria=granja', 'ra.html?categoria=cocina',
      'ra.html?categoria=colores', 'ra.html?categoria=familia', 'ra.html?categoria=desconocida'];
    for (const url of urls) {
      const response = await fetch(new URL(url, base));
      assert.equal(response.status, 200, url);
      assert.match(await response.text(), /<html lang="es">/, url);
    }
    for (const name of ['realidad-aumentada.html', 'bundle.js']) {
      const response = await fetch(new URL(name, base));
      assert.equal(response.status, 404, name);
      await response.arrayBuffer();
    }
    for (const page of ['index.html', 'ra.html']) {
      const html = await (await fetch(new URL(page, base))).text();
      const local = [...html.matchAll(/(?:href|src)="([^"#]+)"/g)].map((match) => match[1]).filter((url) => !/^(?:[a-z]+:|\/\/)/i.test(url));
      for (const relative of local) {
        const response = await fetch(new URL(relative, new URL(page, base)), { method: 'HEAD' });
        assert.equal(response.status, 200, `${page}: ${relative}`);
      }
    }
    const resources = read('docs/inventario-20-cartas.json').cards.flatMap((card) => card.resources);
    for (const resource of resources) {
      const response = await fetch(new URL(resource.path, base), { method: 'HEAD' });
      assert.equal(response.status, 200, resource.path);
      assert.equal(Number(response.headers.get('content-length')), resource.bytes);
    }
    for (const file of ['ra/app.mjs', 'ra/audio.mjs', 'ra/scene.mjs', 'ra/runtime.mjs']) {
      const response = await fetch(new URL(file, base));
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'application/javascript');
      await response.text();
    }
  } finally { await new Promise((resolve) => server.close(resolve)); }
});
