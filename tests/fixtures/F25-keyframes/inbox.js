// classes that start transitions, once the page has been painted
window.__ready = false;
addEventListener('load', () => {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      document.getElementById('late').classList.add('read');
      document.getElementById('chip').classList.add('hot');
      document.getElementById('link').classList.add('used');
      document.getElementById('write').classList.add('busy');
      window.__ready = true;
    }),
  );
});
