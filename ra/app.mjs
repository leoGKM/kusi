import { selectCategory, selectedCards, prepareExperience } from './scene.mjs';
import { createAudioController } from './audio.mjs';
import { loadRuntimes, initializeExperience } from './runtime.mjs';

const rootUrl = new URL('../', import.meta.url);
const status = document.getElementById('status');
const title = document.getElementById('category-title');
const instructions = document.getElementById('instructions');
const button = document.getElementById('sound');
const audioStatus = document.getElementById('audio-status');
const visible = new Set();
let controller;
let failed = false;

function show(message) { if (!failed) status.textContent = message; }
function fail(error) {
  failed = true;
  console.error('[Kusi RA]', error);
  status.textContent = ['NotAllowedError', 'PermissionDeniedError'].includes(error?.name)
    ? 'Permite el acceso a la cámara en tu navegador. Después regresa a las categorías e inténtalo de nuevo.'
    : 'No se pudo iniciar la realidad aumentada. Comprueba los permisos de cámara y la conexión, o regresa e inténtalo de nuevo.';
  controller?.setReady(false);
}
async function readJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
  return response.json();
}

async function start() {
  const config = await readJson(new URL('./categorias.json', import.meta.url));
  const selection = selectCategory(config, location.search);
  if (selection.state !== 'enabled') {
    title.textContent = selection.category?.label || 'Elige una categoría';
    status.textContent = selection.state === 'pending'
      ? 'Esta experiencia de realidad aumentada está en preparación.' : selection.message;
    instructions.textContent = 'Puedes regresar a las categorías desde el enlace superior.';
    button.hidden = true;
    return;
  }

  const category = selection.category;
  title.textContent = `${category.label} · Kusi`;
  const cards = selectedCards(category);
  const allowed = new Map(cards.map((card) => [card.target, card.label || card.target]));
  instructions.textContent = `Cartas disponibles: ${cards.map((card) => card.label || card.target).join(', ')}. Activa el audio si quieres escucharlas.`;
  show('Preparando realidad aumentada. Por favor, espera un momento.');
  const [reference, ...tracking] = await Promise.all([
    readJson(new URL('./escena-original.json', import.meta.url)),
    ...cards.map((card) => readJson(new URL(card.trackingFile, rootUrl))),
  ]);
  // Validate and prune before loading either runtime or touching the camera.
  const experience = prepareExperience(category, reference, tracking);
  controller = createAudioController(experience.cards, rootUrl, {
    button,
    onError(error) {
      console.warn('[Kusi audio]', error);
      audioStatus.textContent = 'No se pudo reproducir el audio. Siléncialo y vuelve a activarlo.';
    },
  });
  const pipeline = {
    name: 'kusi-experimental-category',
    onException: fail,
    listeners: [
      { event: 'reality.imageloading', process: () => show('Preparando reconocimiento…') },
      { event: 'reality.imagescanning', process: () => { if (!visible.size) show('Apunta a una carta'); } },
      { event: 'reality.imagefound', process: ({ detail }) => {
        if (!allowed.has(detail?.name) || failed) return;
        visible.add(detail.name);
        show(`Carta detectada: ${allowed.get(detail.name)}`);
        controller.found(detail.name);
      } },
      { event: 'reality.imagelost', process: ({ detail }) => {
        if (!allowed.has(detail?.name)) return;
        visible.delete(detail.name);
        controller.lost(detail.name);
        if (!visible.size) show('Apunta a una carta');
      } },
    ],
  };
  show('Preparando la experiencia…');
  const runtime = await loadRuntimes(rootUrl);
  await initializeExperience(experience, runtime, pipeline);
  if (failed) return;
  controller.setReady(true);
  if (!visible.size) show('Apunta a una carta');
  // ECS initialization does not certify that all GLB downloads have completed.
  instructions.textContent += ' Los modelos pueden tardar en aparecer la primera vez.';
  console.info('[Kusi RA] Configuración entregada:', {
    targets: experience.imageTargetData.map((target) => target.name),
    models: Object.values(experience.scene.objects).filter((object) => object.gltfModel).length,
  });
}

window.addEventListener('pagehide', () => controller?.stop());
void start().catch(fail);
