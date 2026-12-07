// r128 is retained so the authored ships and post-processing keep their appearance.
const scripts = [
  'three-r128.min.js',
  'CopyShader.js',
  'LuminosityHighPassShader.js',
  'GammaCorrectionShader.js',
  'EffectComposer.js',
  'RenderPass.js',
  'ShaderPass.js',
  'UnrealBloomPass.js',
];
let ready;
export function loadThree() {
  return (ready ||= (async () => {
    for (const name of scripts) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = new URL('vendor/' + name, document.baseURI).href;
        script.onload = resolve;
        script.onerror = () => reject(new Error('Could not load ' + name));
        document.head.appendChild(script);
      });
    }
    if (!window.THREE) throw new Error('Three.js did not initialize');
    return window.THREE;
  })());
}
