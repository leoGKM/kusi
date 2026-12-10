(() => {
  'use strict';

  const dialog = document.getElementById('downloadModal');
  const categoryDialog = document.getElementById('categoryModal');
  const downloadStatus = document.getElementById('download-status');
  const downloadBoth = document.getElementById('download-both');

  function showDialog(element) {
    if (element.open) return;
    element.showModal();
    document.body.classList.add('dialog-open');
  }

  document.querySelectorAll('.kusi-dialog').forEach((element) => {
    element.querySelectorAll('[data-close-dialog]').forEach((button) => {
      button.addEventListener('click', () => element.close());
    });
    element.addEventListener('click', (event) => {
      const bounds = element.getBoundingClientRect();
      if (event.target === element && (
        event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom
      )) element.close();
    });
    element.addEventListener('close', () => {
      if (!document.querySelector('.kusi-dialog[open]')) {
        document.body.classList.remove('dialog-open');
      }
    });
  });

  document.querySelectorAll('[data-open-manual]').forEach((button) => {
    button.addEventListener('click', () => showDialog(dialog));
  });

  document.querySelectorAll('[data-category]').forEach((button) => {
    button.addEventListener('click', () => {
      document.getElementById('category-title').textContent = button.dataset.category;
      showDialog(categoryDialog);
    });
  });

  const categories = [...document.querySelectorAll('.world-item')];
  function releasePress() {
    categories.forEach((item) => item.classList.remove('is-pressed'));
  }
  categories.forEach((item) => {
    item.addEventListener('pointerdown', (event) => {
      if (event.isPrimary && event.button === 0) item.classList.add('is-pressed');
    });
  });
  document.addEventListener('pointerup', releasePress);
  document.addEventListener('pointercancel', releasePress);
  window.addEventListener('blur', releasePress);

  downloadBoth.addEventListener('click', () => {
    const links = [...dialog.querySelectorAll('a[download]')];
    downloadBoth.disabled = true;
    links.forEach((link, index) => {
      window.setTimeout(() => link.click(), index * 300);
    });
    window.setTimeout(() => {
      downloadBoth.disabled = false;
      downloadStatus.textContent = 'Se solicitaron ambas descargas. Si falta una parte, utiliza su enlace de descarga individual.';
    }, links.length * 300);
  });
})();
