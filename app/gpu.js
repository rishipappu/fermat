/* Whether this computer has a graphics card that can draw for Fermat. Without one, everything is drawn by the
   processor, and the pages are set up for that instead. */
const Gpu = (() => {
  const api = { on: false, ready: null, name };
  /* the main process knows at once, before anything is drawn */
  api.ready = Fermat.gpu().then((on) => (api.on = on));

  /* what the card is called, such as "Intel(R) UHD Graphics 620". Asking takes a moment, so only Settings does */
  let known;
  function name() {
    if (!api.on) return '';
    if (known !== undefined) return known;
    const gl = document.createElement('canvas').getContext('webgl2');
    const more = gl?.getExtension('WEBGL_debug_renderer_info');
    const text = String((gl && gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) || '');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    /* "ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)" */
    const inner = /^ANGLE \([^,]+, (.+?)(?:, [^,]*)?\)$/.exec(text)?.[1] || text;
    return (known = inner.replace(/\s*(\(0x[\da-f]+\)|Direct3D.*|OpenGL.*|Metal Renderer:|Unspecified Version)\s*/gi, ' ').trim());
  }
  return api;
})();
