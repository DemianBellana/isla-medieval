// Salida final estilo PS1: imagen chica, color de 15 bits y tramado ordenado.
import * as THREE from 'three';

export function createRetro(renderer) {
  const target = new THREE.WebGLRenderTarget(320, 240, { magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter });
  const uniforms = { tex: { value: target.texture }, dither: { value: 1 } };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tex; uniform float dither; varying vec2 vUv;
      float bayer2(vec2 p){ p = floor(p); return fract(p.x * 0.5 + p.y * p.y * 0.75); }
      float bayer4(vec2 p){ return bayer2(0.5 * p) * 0.25 + bayer2(p); }
      void main(){
        vec3 c = pow(texture2D(tex, vUv).rgb, vec3(1.0 / 2.2));
        c = clamp((c - 0.5) * 1.04 + 0.52, 0.0, 1.0);
        if (dither > 0.0) c = floor(clamp(c, 0.0, 1.0) * 31.0 + (bayer4(gl_FragCoord.xy) - 0.47) * 1.6 * dither + 0.5) / 31.0;
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
  const post = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  post.add(quad);
  return {
    uniforms,
    setSize: (w, h) => target.setSize(w, h),
    render(scene, camera, overlayScene = null, overlayCam = null) {
      renderer.setRenderTarget(target);
      renderer.autoClear = true;
      renderer.render(scene, camera);
      if (overlayScene && overlayCam) {
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(overlayScene, overlayCam);
        renderer.autoClear = true;
      }
      renderer.setRenderTarget(null);
      renderer.render(post, cam);
    },
  };
}
