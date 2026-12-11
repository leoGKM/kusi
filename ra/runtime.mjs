export function loadScript(src, attributes = {}) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timer = window.setTimeout(() => reject(new Error(`Tiempo de carga agotado: ${src}`)), 60000);
    script.src = src;
    for (const [key, value] of Object.entries(attributes)) script.setAttribute(key, value);
    script.onload = () => { window.clearTimeout(timer); resolve(); };
    script.onerror = () => { window.clearTimeout(timer); reject(new Error(`No se pudo cargar ${src}`)); };
    document.head.appendChild(script);
  });
}

export async function loadRuntimes(rootUrl) {
  await loadScript(new URL('external/runtime/runtime.js', rootUrl));
  // Preserve the legacy preload configuration to isolate target filtering.
  await loadScript(new URL('external/xr/xr.js', rootUrl), {
    async: '', crossorigin: 'anonymous', 'data-preload-chunks': 'face, slam',
  });
  await new Promise((resolve, reject) => {
    let attempts = 0;
    const check = () => {
      if (typeof window.XR8?.run === 'function' &&
          typeof window.XR8?.XrController?.configure === 'function' &&
          typeof window.XR8?.addCameraPipelineModule === 'function' &&
          typeof window.ecs?.application?.init === 'function') {
        resolve();
      } else if (++attempts >= 120) {
        reject(new Error('XR8/ECS no está disponible tras 60 segundos.'));
      } else {
        window.setTimeout(check, 500);
      }
    };
    check();
  });
  return { xr: window.XR8, ecs: window.ecs };
}

export async function initializeExperience(experience, { xr, ecs }, pipeline) {
  xr.addCameraPipelineModule(pipeline);
  // The only image-target registration happens before ECS can start XR8.run().
  xr.XrController.configure({ imageTargetData: experience.imageTargetData });
  await ecs.application.init(experience.scene);
}
