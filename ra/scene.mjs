// This module transforms data only. It never opens the camera or loads a model.
export function selectCategory(config, search) {
  const values = new URLSearchParams(search).getAll('categoria');
  if (values.length !== 1 || !Object.hasOwn(config.categories, values[0])) {
    return { state: 'invalid', message: 'Categoría no válida. Regresa y elige una categoría.' };
  }
  const category = config.categories[values[0]];
  return { state: category.implemented ? 'enabled' : 'pending', category };
}

function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}

export function selectedCards(category) {
  requireCondition(category.implemented, 'La categoría todavía no está implementada.');
  const names = category.enabledTargets;
  requireCondition(Array.isArray(names) && names.length > 0, 'No hay cartas habilitadas.');
  requireCondition(new Set(names).size === names.length, 'Hay objetivos habilitados duplicados.');
  return names.map((name) => {
    const matches = category.cards.filter((card) => card.target === name);
    requireCondition(matches.length === 1, `Asociación no única: ${name}`);
    return matches[0];
  });
}

export function prepareExperience(category, reference, trackingData) {
  const cards = selectedCards(category);
  requireCondition(trackingData.length === cards.length, 'Cantidad de objetivos incorrecta.');
  const names = new Set(trackingData.map((target) => target.name));
  requireCondition(names.size === cards.length, 'Los objetivos de seguimiento no son únicos.');
  const objects = reference.objects;
  const included = new Set();

  function includeAncestors(id) {
    const visited = new Set();
    while (id && !reference.spaces[id]) {
      requireCondition(objects[id] && !visited.has(id), `Jerarquía inválida: ${id}`);
      visited.add(id);
      included.add(id);
      id = objects[id].parentId;
    }
    requireCondition(id === reference.entrySpaceId, 'Entidad fuera del espacio de entrada.');
    return visited;
  }

  // Keep the original camera and lights, including their transforms and XR settings.
  for (const object of Object.values(objects)) {
    if (object.camera || object.light) includeAncestors(object.id);
  }
  for (const card of cards) {
    requireCondition(names.has(card.target), `Falta seguimiento: ${card.target}`);
    const target = trackingData.find((entry) => entry.name === card.target);
    requireCondition(target.type === 'PLANAR' && target.imagePath && target.properties, `Seguimiento inválido: ${card.target}`);
    requireCondition(objects[card.entities.target]?.imageTarget?.name === card.target, `Entidad objetivo incorrecta: ${card.target}`);
    requireCondition(objects[card.entities.model]?.gltfModel?.src?.asset === card.model, `Modelo incorrecto: ${card.target}`);
    requireCondition(objects[card.entities.audio]?.audio?.src?.asset === card.audio, `Audio incorrecto: ${card.target}`);
    const modelAncestors = includeAncestors(card.entities.model);
    requireCondition(modelAncestors.has(card.entities.target), `Modelo fuera de su objetivo: ${card.target}`);
    let audioParent = objects[card.entities.audio].parentId;
    const visited = new Set();
    while (objects[audioParent] && !visited.has(audioParent) && audioParent !== card.entities.target) {
      visited.add(audioParent);
      audioParent = objects[audioParent].parentId;
    }
    requireCondition(audioParent === card.entities.target, `Audio fuera de su objetivo: ${card.target}`);
  }

  const scene = structuredClone(reference);
  scene.objects = Object.fromEntries([...included].map((id) => [id, structuredClone(objects[id])]));
  for (const object of Object.values(scene.objects)) delete object.audio;
  for (const card of cards) scene.objects[card.entities.target].hidden = false;
  const models = Object.values(scene.objects).filter((object) => object.gltfModel);
  const targets = Object.values(scene.objects).filter((object) => object.imageTarget);
  requireCondition(models.length === cards.length && targets.length === cards.length, 'La escena incluye entidades adicionales.');
  requireCondition(scene.objects[scene.spaces[scene.entrySpaceId]?.activeCamera]?.camera, 'Falta la cámara activa.');
  return { scene, cards, imageTargetData: structuredClone(trackingData) };
}
