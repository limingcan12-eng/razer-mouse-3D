import * as THREE from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {RoomEnvironment} from "three/addons/environments/RoomEnvironment.js";
import {gsap} from "gsap";
import {buildMotion} from "./motion.js";
import {createPartCardMotion, revealCanvas, startVisualMotion} from "./assets/visual-motion.js";

const host = document.getElementById("canvas-host");
const loadMessage = document.getElementById("load-message");
const status = document.getElementById("pose-state");
const selectedPart = document.getElementById("selected-part");
const selectedName = document.getElementById("selected-part-name");
const selectedDescription = document.getElementById("selected-part-description");
const explore = document.getElementById("explore");
const explode = document.getElementById("explode");
const assemble = document.getElementById("assemble");
const reset = document.getElementById("reset");
const slider = document.getElementById("progress");
const number = document.getElementById("progress-number");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const defaultDirection = new THREE.Vector3(-0.96, 0.83, -1.25).normalize();
const asset = (name) => new URL(`./assets/${name}`, import.meta.url).href;

function setupPartInspection(model, camera, canvas, reveal, invalidate) {
  const nodes = new Map();
  model.traverse((node) => {
    if (node.userData.name) nodes.set(node.userData.name, node);
  });
  const meshToPart = new Map();
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const accents = new Map();
  const tint = new THREE.Color(0x9afb66);
  const card = createPartCardMotion(selectedPart);
  let activePart;
  let tap;

  function highlight(mesh, target) {
    let accent = accents.get(mesh);
    if (!accent) {
      const original = mesh.material;
      const materials = Array.isArray(original) ? original : [original];
      const copies = materials.map((material) => material.clone());
      mesh.material = Array.isArray(original) ? copies : copies[0];
      accent = {original, materials, copies, amount: {value: 0}};
      accents.set(mesh, accent);
    }
    const {original, materials, copies, amount} = accent;
    const update = () => {
      copies.forEach((copy, index) => {
        const base = materials[index];
        if (copy.color) copy.color.copy(base.color).lerp(tint, amount.value * 0.16);
        if (copy.emissive && !copy.emissiveMap) {
          const glow = 0.32 * amount.value;
          copy.emissive.setRGB(
            base.emissive.r * base.emissiveIntensity + glow * tint.r,
            base.emissive.g * base.emissiveIntensity + glow * tint.g,
            base.emissive.b * base.emissiveIntensity + glow * tint.b,
          );
          copy.emissiveIntensity = 1;
        }
      });
      invalidate();
    };
    const finish = () => {
      if (target !== 0) return;
      mesh.material = original;
      copies.forEach((material) => material.dispose());
      accents.delete(mesh);
      invalidate();
    };
    gsap.killTweensOf(amount);
    if (reduceMotion.matches) {
      amount.value = target;
      update();
      finish();
    } else {
      gsap.to(amount, {value: target, duration: 0.32, ease: "power2.out", onUpdate: update, onComplete: finish});
    }
  }

  function clear(keepCard = false) {
    if (!activePart) return;
    activePart.meshes.forEach((mesh) => highlight(mesh, 0));
    activePart.button.setAttribute("aria-pressed", "false");
    activePart = undefined;
    if (!keepCard) card.hide();
  }

  function ownMeshes(node) {
    if (!node) return [];
    return node.isMesh ? [node] : node.children.filter((child) => child.isMesh && !child.userData.name);
  }

  function select(part) {
    if (activePart === part) return;
    clear(true);
    const {button, meshes, description} = part;
    meshes.forEach((mesh) => highlight(mesh, 1));
    activePart = part;
    button.setAttribute("aria-pressed", "true");
    selectedName.textContent = button.dataset.label;
    selectedDescription.textContent = description;
    card.show();
  }

  for (const button of document.querySelectorAll(".part-button")) {
    const meshes = ownMeshes(nodes.get(button.dataset.part));
    if (button.dataset.part === "08 Scroll wheel | open six-spoke white hub") {
      meshes.push(...ownMeshes(nodes.get("07 Scroll wheel | black ribbed tire")));
    }
    if (!meshes.length) continue;
    const part = {button, meshes, description: button.closest("dt").nextElementSibling.textContent.trim()};
    for (const mesh of meshes) meshToPart.set(mesh, part);
    button.disabled = false;
    button.addEventListener("click", () => {
      select(part);
      reveal();
    });
  }
  canvas.addEventListener("pointerdown", (event) => {
    tap = event.isPrimary && event.button === 0 ? {id: event.pointerId, x: event.clientX, y: event.clientY} : undefined;
  });
  canvas.addEventListener("pointermove", (event) => {
    if (tap && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 8) tap = undefined;
  });
  canvas.addEventListener("pointercancel", () => { tap = undefined; });
  canvas.addEventListener("pointerup", (event) => {
    const start = tap;
    tap = undefined;
    if (!start || start.id !== event.pointerId || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) return;
    const rect = canvas.getBoundingClientRect();
    pointer.set(2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height);
    model.updateMatrixWorld(true);
    camera.updateMatrixWorld();
    ray.setFromCamera(pointer, camera);
    const closest = ray.intersectObject(model, true)[0];
    const part = closest && meshToPart.get(closest.object);
    if (part) select(part);
    else clear();
  });
  return clear;
}

function createViewer() {
  const renderer = new THREE.WebGLRenderer({alpha: true, antialias: true});
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 0.94;
  host.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(37, 1, 0.005, 8);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.10;
  controls.enablePan = false;
  controls.minPolarAngle = 0.035;
  controls.maxPolarAngle = Math.PI - 0.035;
  controls.zoomSpeed = 0.85;
  controls.rotateSpeed = 0.78;
  controls.touches.ONE = THREE.TOUCH.ROTATE;
  controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;

  const environment = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(environment, 0.04).texture;
  scene.environmentIntensity = 0.67;
  environment.dispose();
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xe3edf8, 0x4a5158, 0.54));
  const key = new THREE.DirectionalLight(0xfff8ef, 1.28);
  key.position.set(-0.62, 0.72, -0.16);
  const rim = new THREE.DirectionalLight(0xd4e8ff, 0.82);
  rim.position.set(0.55, 0.46, 0.56);
  scene.add(key, rim);

  return {renderer, scene, camera, controls};
}

export async function startViewer() {
  startVisualMotion().catch((error) => console.warn("Scroll effects are unavailable.", error));
  performance.mark("model-load-start");
  const {renderer, scene, camera, controls} = createViewer();
  const state = {progress: 0};
  const center = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const low = new THREE.Vector3();
  const high = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const viewer = host.closest(".viewer");
  let assembledBox;
  let explodedBox;
  let lastFit = 0;
  let applyMotion;
  let visible = true;
  let pendingFrame = 0;
  let firstFrame = true;

  function invalidate() {
    if (visible && !pendingFrame) pendingFrame = requestAnimationFrame(renderFrame);
  }

  function getFit() {
    right.crossVectors(camera.up, direction).normalize();
    up.crossVectors(direction, right);
    const vertical = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * 0.81;
    const horizontal = vertical * camera.aspect;
    let distance = camera.near;
    for (const x of [low.x, high.x]) {
      for (const y of [low.y, high.y]) {
        for (const z of [low.z, high.z]) {
          offset.set(x, y, z).sub(center);
          const padding = Math.max(Math.abs(offset.dot(right)) / horizontal, Math.abs(offset.dot(up)) / vertical);
          distance = Math.max(distance, offset.dot(direction) + padding);
        }
      }
    }
    return distance;
  }

  function frameCamera(resetAngle = false) {
    if (!explodedBox) return;
    const t = state.progress;
    low.copy(assembledBox.min).lerp(explodedBox.min, t);
    high.copy(assembledBox.max).lerp(explodedBox.max, t);
    center.copy(low).add(high).multiplyScalar(0.5);
    const radius = low.distanceTo(high) / 2;
    direction.copy(camera.position).sub(controls.target);
    const zoomRatio = resetAngle || !lastFit ? 1 : direction.length() / lastFit;
    if (resetAngle || !lastFit || !direction.lengthSq()) direction.copy(defaultDirection);
    direction.normalize();
    const fit = getFit();
    controls.minDistance = Math.max(0.032, radius * 0.78);
    controls.maxDistance = fit * 3.1;
    // Ease back to a safe frame at the end of a disassembly, even after a close zoom.
    const wholeModel = THREE.MathUtils.smoothstep(t, 0.75, 1);
    const distance = THREE.MathUtils.clamp(fit * Math.max(zoomRatio, wholeModel), controls.minDistance, controls.maxDistance);
    controls.target.copy(center);
    camera.position.copy(center).add(direction.setLength(distance));
    lastFit = fit;
    controls.update();
    invalidate();
  }

  function resize() {
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    frameCamera();
  }

  const loader = new GLTFLoader();
  const [gltf, data] = await Promise.all([
    loader.loadAsync(asset("Viper_V4_Pro.glb"), ({loaded, total, lengthComputable}) => {
      if (lengthComputable && total > 0 && loadMessage.dataset.state !== "failed") {
        loadMessage.textContent = `正在加载模型… ${Math.round(100 * loaded / total)}%`;
      }
    }),
    fetch(asset("explode-motion.json")).then((response) => {
      if (!response.ok) throw new Error("无法读取拆解轨迹。");
      return response.json();
    }),
  ]);

  const model = gltf.scene;
  scene.add(model);
  applyMotion = buildMotion(model, data);
  assembledBox = new THREE.Box3().setFromObject(model);
  applyMotion(1);
  explodedBox = new THREE.Box3().setFromObject(model);
  applyMotion(0);

  function setProgress() {
    const t = THREE.MathUtils.clamp(state.progress, 0, 1);
    applyMotion(t);
    frameCamera();
    const value = Math.round(t * 100);
    number.value = `${value}%`;
    slider.value = String(value);
    slider.style.setProperty("--progress", `${value}%`);
    const label = t < 0.0001 ? "已组装" : t > 0.9999 ? "已拆解" : "拆解视图";
    if (status.textContent !== label) status.textContent = label;
    explode.disabled = t > 0.9999;
    assemble.disabled = t < 0.0001;
  }

  function animateTo(value) {
    gsap.killTweensOf(state);
    if (reduceMotion.matches) {
      state.progress = value;
      setProgress();
      return;
    }
    gsap.to(state, {
      progress: value,
      duration: Math.max(0.35, Math.abs(value - state.progress) * 2.65),
      ease: "power2.inOut",
      onUpdate: setProgress,
    });
  }

  function revealInternals() {
    document.getElementById("viewer").scrollIntoView({
      block: "nearest",
      behavior: reduceMotion.matches ? "instant" : "smooth",
    });
    animateTo(1);
  }

  const clearInspection = setupPartInspection(model, camera, renderer.domElement, revealInternals, invalidate);
  explode.addEventListener("click", () => animateTo(1));
  explore.addEventListener("click", revealInternals);
  assemble.addEventListener("click", () => {
    clearInspection();
    animateTo(0);
  });
  reset.addEventListener("click", () => frameCamera(true));
  slider.addEventListener("input", () => {
    gsap.killTweensOf(state);
    state.progress = Number(slider.value) / 100;
    if (!state.progress) clearInspection();
    setProgress();
  });
  slider.disabled = false;
  reset.disabled = false;
  explore.disabled = false;
  controls.addEventListener("change", invalidate);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    viewer.classList.toggle("is-in-view", visible);
    if (visible) invalidate();
  }).observe(viewer);
  new ResizeObserver(resize).observe(host);
  resize();
  frameCamera(true);
  setProgress();
  // Render once during startup so failures reach the entry point's error handler.
  cancelAnimationFrame(pendingFrame);
  renderFrame();

  function renderFrame() {
    pendingFrame = 0;
    if (!visible) return;
    controls.update();
    renderer.render(scene, camera);
    if (firstFrame) {
      firstFrame = false;
      loadMessage.hidden = true;
      revealCanvas(renderer.domElement);
      performance.measure("model-load-to-first-frame", "model-load-start");
    }
  }
}
