// a widget that brings its own style sheet when the page is already on screen
const link = document.createElement('link');
link.rel = 'stylesheet';
link.href = '/F51-streaming/widgets.css?delay=200';
link.onload = () => (window.__ready = true);
document.head.append(link);
