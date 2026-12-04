import {mkdir, readFile, writeFile} from "node:fs/promises";
import {dirname, join} from "node:path";

const root = import.meta.dirname;
const out = join(root, "dist");
const local = [
  "index.html", "style.css", "viewer.js", "motion.js",
  "assets/visual-motion.js",
  "assets/Viper_V4_Pro.glb", "assets/explode-motion.json",
  "assets/viper-internals.webp", "assets/viper-promo-poster.webp", "assets/viper-promo-web.mp4",
];
const vendor = [
  "three/LICENSE",
  "three/examples/jsm/controls/OrbitControls.js",
  "three/examples/jsm/environments/RoomEnvironment.js",
  "three/examples/jsm/loaders/GLTFLoader.js",
  "three/examples/jsm/utils/BufferGeometryUtils.js",
  "three/examples/jsm/utils/SkeletonUtils.js",
  "gsap/index.js", "gsap/gsap-core.js", "gsap/CSSPlugin.js",
  "gsap/ScrollTrigger.js", "gsap/Observer.js",
];

const files = [
  ...local.map((file) => [file, file]),
  ...vendor.map((file) => [`node_modules/${file}`, `vendor/${file}`]),
  // The Netlify upload omitted vendor/three/build. Keep both sibling modules at vendor/three instead.
  ["node_modules/three/build/three.module.js", "vendor/three/three.module.js"],
  ["node_modules/three/build/three.core.js", "vendor/three/three.core.js"],
];
for (const [source, target] of files) {
  const input = join(root, source);
  const destination = join(out, target);
  let contents = await readFile(input);
  if (target === "index.html") {
    contents = Buffer.from(contents.toString("utf8").replace(
      "./vendor/three/build/three.module.js",
      "./vendor/three/three.module.js",
    ));
  }
  const previous = await readFile(destination).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (previous?.equals(contents)) continue;
  await mkdir(dirname(destination), {recursive: true});
  await writeFile(destination, contents);
}
console.log(`Static release ready: ${out}`);
