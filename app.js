import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.161.0/build/three.module.js";
import { OrbitControls } from "https://cdn.jsdelivr.net/npm/three@0.161.0/examples/jsm/controls/OrbitControls.js";
import { OBJLoader } from "https://cdn.jsdelivr.net/npm/three@0.161.0/examples/jsm/loaders/OBJLoader.js";
import { OBJExporter } from "https://cdn.jsdelivr.net/npm/three@0.161.0/examples/jsm/exporters/OBJExporter.js";

// ------------------------------------------------------------
// UI ELEMENTS
// ------------------------------------------------------------
const viewer = document.getElementById("viewer");
const info = document.getElementById("info");
const objFileInput = document.getElementById("objFile");
const texFileInput = document.getElementById("texFile");
const axisSelect = document.getElementById("axisSelect");
const forceUvCheckbox = document.getElementById("forceUv");
const loadBtn = document.getElementById("loadBtn");
const exportBtn = document.getElementById("exportBtn");

function setInfo(message) {
  info.innerHTML = message;
}

// ------------------------------------------------------------
// BASIC SCENE SETUP
// ------------------------------------------------------------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1a1a);

const camera = new THREE.PerspectiveCamera(
  50,
  Math.max(1, viewer.clientWidth) / Math.max(1, viewer.clientHeight),
  0.01,
  1000
);
camera.position.set(2.5, 1.8, 2.5);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(Math.max(1, viewer.clientWidth), Math.max(1, viewer.clientHeight));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
viewer.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 0, 0);

// ------------------------------------------------------------
// LIGHTS
// ------------------------------------------------------------
scene.add(new THREE.AmbientLight(0xffffff, 1.25));

const dirLight = new THREE.DirectionalLight(0xffffff, 1.6);
dirLight.position.set(3, 5, 4);
dirLight.castShadow = true;
scene.add(dirLight);

scene.add(new THREE.GridHelper(10, 20, 0x444444, 0x333333));
scene.add(new THREE.AxesHelper(1.5));

// ------------------------------------------------------------
// LOADERS
// ------------------------------------------------------------
const textureLoader = new THREE.TextureLoader();
const objLoader = new OBJLoader();
const objExporter = new OBJExporter();

// ------------------------------------------------------------
// STATE
// ------------------------------------------------------------
let currentObject = null;
let currentTexture = null;
let currentTextureFile = null;
let currentTextureObjectUrl = null;
let lastExportBaseName = "wrapped_model";

// ------------------------------------------------------------
// HELPERS
// ------------------------------------------------------------
function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function triggerFileDownload(filename, file) {
  const url = URL.createObjectURL(file);

  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getBaseName(filename) {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? filename : filename.slice(0, dot);
}

function getExtension(filename) {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? "" : filename.slice(dot).toLowerCase();
}

async function readTextFile(file) {
  return await file.text();
}

async function loadTextureFromFile(file) {
  if (currentTextureObjectUrl) {
    URL.revokeObjectURL(currentTextureObjectUrl);
    currentTextureObjectUrl = null;
  }

  currentTextureObjectUrl = URL.createObjectURL(file);
  const texture = await textureLoader.loadAsync(currentTextureObjectUrl);

  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;

  return texture;
}

function disposeMaterial(material) {
  if (!material) return;

  if (Array.isArray(material)) {
    material.forEach(disposeMaterial);
    return;
  }

  if (material.map) {
    material.map.dispose();
  }

  material.dispose();
}

function removeCurrentObject() {
  if (!currentObject) return;

  currentObject.traverse((child) => {
    if (!child.isMesh) return;
    if (child.geometry) child.geometry.dispose();
    if (child.material) disposeMaterial(child.material);
  });

  scene.remove(currentObject);
  currentObject = null;
}

// ------------------------------------------------------------
// UV GENERATION
// ------------------------------------------------------------
function generateCylindricalUVs(inputGeometry, axis = "y") {
  const geometry = inputGeometry.index
    ? inputGeometry.toNonIndexed()
    : inputGeometry.clone();

  geometry.computeBoundingBox();

  const bbox = geometry.boundingBox;
  const pos = geometry.getAttribute("position");

  const min = bbox.min;
  const max = bbox.max;

  const size = new THREE.Vector3().subVectors(max, min);

  const center = new THREE.Vector3(
    (min.x + max.x) * 0.5,
    (min.y + max.y) * 0.5,
    (min.z + max.z) * 0.5
  );

  const uvs = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    let u = 0;
    let v = 0;

    if (axis === "y") {
      const dx = x - center.x;
      const dz = z - center.z;
      const theta = Math.atan2(dz, dx);
      u = theta / (2 * Math.PI) + 0.5;
      v = (y - min.y) / Math.max(size.y, 1e-6);
    } else if (axis === "x") {
      const dy = y - center.y;
      const dz = z - center.z;
      const theta = Math.atan2(dz, dy);
      u = theta / (2 * Math.PI) + 0.5;
      v = (x - min.x) / Math.max(size.x, 1e-6);
    } else {
      const dx = x - center.x;
      const dy = y - center.y;
      const theta = Math.atan2(dy, dx);
      u = theta / (2 * Math.PI) + 0.5;
      v = (z - min.z) / Math.max(size.z, 1e-6);
    }

    uvs[i * 2 + 0] = u;
    uvs[i * 2 + 1] = THREE.MathUtils.clamp(v, 0, 1);
  }

  for (let i = 0; i < pos.count; i += 3) {
    const i0 = i + 0;
    const i1 = i + 1;
    const i2 = i + 2;

    const u0 = uvs[i0 * 2 + 0];
    const u1 = uvs[i1 * 2 + 0];
    const u2 = uvs[i2 * 2 + 0];

    const minU = Math.min(u0, u1, u2);
    const maxU = Math.max(u0, u1, u2);

    if (maxU - minU > 0.5) {
      if (uvs[i0 * 2 + 0] < 0.5) uvs[i0 * 2 + 0] += 1.0;
      if (uvs[i1 * 2 + 0] < 0.5) uvs[i1 * 2 + 0] += 1.0;
      if (uvs[i2 * 2 + 0] < 0.5) uvs[i2 * 2 + 0] += 1.0;
    }
  }

  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  return geometry;
}

// ------------------------------------------------------------
// APPLY TEXTURE PIPELINE
// ------------------------------------------------------------
function applyTexturePipeline(rootObject, texture, options) {
  const { forceGenerateUv, cylinderAxis } = options;

  let meshCount = 0;
  let generatedCount = 0;
  let preservedCount = 0;

  rootObject.traverse((child) => {
    if (!child.isMesh) return;

    meshCount++;

    const originalGeometry = child.geometry;
    const hasOriginalUV = originalGeometry.hasAttribute("uv");

    let finalGeometry;

    if (!forceGenerateUv && hasOriginalUV) {
      finalGeometry = originalGeometry.clone();
      preservedCount++;
    } else {
      finalGeometry = generateCylindricalUVs(originalGeometry, cylinderAxis);
      generatedCount++;
    }

    child.geometry = finalGeometry;

    const material = new THREE.MeshStandardMaterial({
      map: texture,
      metalness: 0.05,
      roughness: 0.9
    });

    material.name = "WrappedMaterial";
    child.material = material;
    child.castShadow = true;
    child.receiveShadow = true;
  });

  setInfo(
    `Texture wrapping finished.<br />
     Meshes: <b>${meshCount}</b><br />
     Generated UVs: <b>${generatedCount}</b><br />
     Preserved original UVs: <b>${preservedCount}</b><br />
     Axis: <b>${cylinderAxis.toUpperCase()}</b><br />
     Force generate UV: <b>${forceGenerateUv}</b>`
  );
}

// ------------------------------------------------------------
// FRAME OBJECT
// ------------------------------------------------------------
function centerAndFrameObject(object) {
  const box = new THREE.Box3().setFromObject(object);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());

  object.position.sub(center);

  const maxDim = Math.max(size.x, size.y, size.z);
  const distance = Math.max(maxDim * 2.2, 1.5);

  camera.position.set(distance, distance * 0.7, distance);
  camera.near = Math.max(0.01, maxDim / 1000);
  camera.far = Math.max(1000, maxDim * 20);
  camera.updateProjectionMatrix();

  controls.target.set(0, 0, 0);
  controls.update();
}

// ------------------------------------------------------------
// LOAD
// ------------------------------------------------------------
async function loadModelAndTexture() {
  const objFile = objFileInput.files[0];
  const texFile = texFileInput.files[0];

  if (!objFile || !texFile) {
    setInfo("Please select both an <b>OBJ</b> file and a <b>texture image</b>.");
    return;
  }

  const axis = axisSelect.value;
  const forceGenerateUv = forceUvCheckbox.checked;

  try {
    loadBtn.disabled = true;
    exportBtn.disabled = true;
    loadBtn.textContent = "Loading...";

    setInfo("Reading OBJ file...");
    const objText = await readTextFile(objFile);

    setInfo("Loading texture image...");
    const texture = await loadTextureFromFile(texFile);

    setInfo("Parsing OBJ...");
    const object = objLoader.parse(objText);

    removeCurrentObject();

    currentTexture = texture;
    currentTextureFile = texFile;
    lastExportBaseName = getBaseName(objFile.name) + "_wrapped";

    applyTexturePipeline(object, texture, {
      forceGenerateUv,
      cylinderAxis: axis
    });

    scene.add(object);
    currentObject = object;
    centerAndFrameObject(object);

    exportBtn.disabled = false;

    setInfo(
      `Loaded successfully.<br />
       OBJ: <b>${objFile.name}</b><br />
       Texture: <b>${texFile.name}</b><br />
       Export is now enabled.`
    );
  } catch (error) {
    console.error(error);
    setInfo("Error while loading OBJ or texture. Check browser console.");
  } finally {
    loadBtn.disabled = false;
    loadBtn.textContent = "Load";
  }
}

// ------------------------------------------------------------
// EXPORT
// ------------------------------------------------------------
function exportWrappedModel() {
  if (!currentObject || !currentTextureFile) {
    setInfo("Please load a model and texture before exporting.");
    return;
  }

  try {
    exportBtn.disabled = true;
    exportBtn.textContent = "Exporting...";

    const textureExt = getExtension(currentTextureFile.name) || ".png";
    const exportedTextureName = `exported_texture${textureExt}`;
    const objName = `${lastExportBaseName}.obj`;
    const mtlName = `${lastExportBaseName}.mtl`;

    currentObject.updateMatrixWorld(true);

    let objText = objExporter.parse(currentObject);

    if (!objText.startsWith(`mtllib ${mtlName}`)) {
      objText = `mtllib ${mtlName}\n` + objText;
    }

    const mtlText =
`newmtl WrappedMaterial
Ka 1.000000 1.000000 1.000000
Kd 1.000000 1.000000 1.000000
Ks 0.000000 0.000000 0.000000
d 1.000000
illum 2
map_Kd ${exportedTextureName}
`;

    triggerDownload(objName, objText, "text/plain");
    triggerDownload(mtlName, mtlText, "text/plain");
    triggerFileDownload(exportedTextureName, currentTextureFile);

    setInfo(
      `Export finished.<br />
       Downloaded: <b>${objName}</b>, <b>${mtlName}</b>, <b>${exportedTextureName}</b><br />
       Keep all 3 files in the same folder.`
    );
  } catch (error) {
    console.error(error);
    setInfo("Export failed. Check browser console.");
  } finally {
    exportBtn.disabled = false;
    exportBtn.textContent = "Export";
  }
}

// ------------------------------------------------------------
// EVENTS
// ------------------------------------------------------------
loadBtn.addEventListener("click", loadModelAndTexture);
exportBtn.addEventListener("click", exportWrappedModel);

// ------------------------------------------------------------
// ANIMATION
// ------------------------------------------------------------
function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

animate();

// ------------------------------------------------------------
// RESIZE
// ------------------------------------------------------------
function onResize() {
  const width = Math.max(1, viewer.clientWidth);
  const height = Math.max(1, viewer.clientHeight);

  camera.aspect = width / height;
  camera.updateProjectionMatrix();

  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
}

window.addEventListener("resize", onResize);
onResize();