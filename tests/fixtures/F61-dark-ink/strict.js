// pictures and backgrounds that come after ours were written
window.__ready = false;
addEventListener('load', () => setTimeout(() => {
  const place = document.getElementById('later');
  const badge = Object.assign(document.createElement('span'), { className: 'badge', id: 'laterbadge' });
  const known = Object.assign(new Image(), { className: 'mark', id: 'known', src: 'wordmark.png' });
  const fresh = Object.assign(new Image(), { className: 'mark', id: 'fresh', src: 'wordmark-small.png' });
  fresh.onload = () => { window.__ready = true; };
  place.append(badge, known, fresh);
}, 700));
