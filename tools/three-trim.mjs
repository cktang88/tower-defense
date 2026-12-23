// Build time only: three's WebGPU renderer always carries its headset support, and the game has none. What is left answers "no headset",
// as the real one does until a session starts. 5 kB less to download; nothing changes in what is drawn.
/** the renderer's source without XRManager's body; throws if three uses it in a new way */
export function trimThree(src) {
  const head = '\nclass XRManager extends EventDispatcher {\n', from = src.indexOf(head), end = src.indexOf('\n}\n', from);
  if (from < 0) throw new Error('three-trim: no XRManager');
  const rest = src.slice(0, from) + src.slice(end), used = new Set([...rest.matchAll(/\.xr\.(\w+)/g)].map((m) => m[1]));
  const known = ['isPresenting', 'enabled', 'getEnvironmentBlendMode', 'cameraAutoUpdate', 'updateCamera', 'getCamera', 'foveateBoundTexture', 'renderLayers']; // the last five only while presenting
  const news = [...used].filter((k) => !known.includes(k));
  if (news.length) throw new Error(`three-trim: the renderer asks its XRManager for ${news.join(', ')}`);
  return `${src.slice(0, from + head.length)}\tconstructor() { super(); this.enabled = this.isPresenting = false; }\n\tgetEnvironmentBlendMode() {}${src.slice(end)}`;
}
