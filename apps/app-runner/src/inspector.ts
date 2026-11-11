/**
 * The script a Test preview runs when it is shown inside the studio. It tells the studio which
 * page is open and, when the owner turns Select on, which element they clicked and where that
 * element is written. It talks only to the studio's address and listens only to it.
 */
export const inspectorScript = (studioOrigin: string) => `(() => {
  const studio = ${JSON.stringify(studioOrigin)};
  if (window.parent === window) return;
  const send = (message) => window.parent.postMessage(message, studio);
  const page = () => send({ bms: 'path', path: location.pathname + location.search });
  for (const name of ['pushState', 'replaceState']) {
    const original = history[name];
    history[name] = function () {
      const result = original.apply(this, arguments);
      page();
      return result;
    };
  }
  addEventListener('popstate', page);
  page();

  let selecting = false;
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #ff7300;border-radius:4px;background:rgba(255,115,0,.08);display:none';
  const marked = (target) => (target instanceof Element ? target.closest('[data-bms-src]') : null);
  const show = (element) => {
    if (!element) return void (box.style.display = 'none');
    const r = element.getBoundingClientRect();
    Object.assign(box.style, { display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    if (!box.isConnected) document.body.append(box);
  };
  const stop = () => {
    selecting = false;
    document.documentElement.style.cursor = '';
    show(null);
  };
  addEventListener('message', (event) => {
    if (event.origin !== studio || !event.data || event.data.bms !== 'select') return;
    if (!event.data.on) return stop();
    selecting = true;
    document.documentElement.style.cursor = 'crosshair';
  });
  addEventListener('mousemove', (event) => selecting && show(marked(event.target)), true);
  addEventListener('click', (event) => {
    if (!selecting) return;
    event.preventDefault();
    event.stopPropagation();
    const element = marked(event.target);
    stop();
    if (!element) return;
    send({
      bms: 'selected',
      selection: {
        component: element.getAttribute('data-bms-component') || element.tagName.toLowerCase(),
        text: (element.innerText || element.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ').slice(0, 80),
        source: element.getAttribute('data-bms-src'),
      },
    });
  }, true);
})();
`
