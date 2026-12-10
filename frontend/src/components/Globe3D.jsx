import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export const ORBIT_TIERS = {
  LEO: {
    label: 'LEO',
    rangeLabel: '600 – 1,200 km',
    color: '#38bdf8',
    border: 'rgba(56, 189, 248, 0.5)',
    badgeBg: 'rgba(56, 189, 248, 0.14)',
  },
  MEO: {
    label: 'MEO',
    rangeLabel: '8,062 – 10,355 km',
    color: '#f59e0b',
    border: 'rgba(245, 158, 11, 0.5)',
    badgeBg: 'rgba(245, 158, 11, 0.14)',
  },
  GEO: {
    label: 'GEO',
    rangeLabel: '35,786 km',
    color: '#a855f7',
    border: 'rgba(168, 85, 247, 0.5)',
    badgeBg: 'rgba(168, 85, 247, 0.14)',
  },
};

// Shared high-detail procedural aerospace textures (created once)
let _mliBumpTex = null;
let _solarCellTex = null;

function getMliTexture() {
  if (_mliBumpTex) return _mliBumpTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d97706';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(254, 243, 199, 0.28)' : 'rgba(120, 53, 15, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 24, y + (Math.random() - 0.5) * 24);
    ctx.stroke();
  }
  _mliBumpTex = new THREE.CanvasTexture(c);
  _mliBumpTex.colorSpace = THREE.SRGBColorSpace;
  return _mliBumpTex;
}

function getSolarCellTexture() {
  if (_solarCellTex) return _solarCellTex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0a2540';
  ctx.fillRect(0, 0, 512, 256);
  // Photovoltaic cells grid
  const cols = 16;
  const rows = 8;
  const cw = 512 / cols;
  const ch = 256 / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      ctx.fillStyle = (r + col) % 2 === 0 ? '#0c3559' : '#0f3f6a';
      ctx.fillRect(col * cw + 2, r * ch + 2, cw - 4, ch - 4);
      // Fine silver busbar
      ctx.fillStyle = 'rgba(186, 230, 253, 0.25)';
      ctx.fillRect(col * cw + cw * 0.5, r * ch + 2, 1, ch - 4);
    }
  }
  _solarCellTex = new THREE.CanvasTexture(c);
  _solarCellTex.colorSpace = THREE.SRGBColorSpace;
  return _solarCellTex;
}

function createBillboardLabel(text, color = '#38bdf8', scale = [3.6, 0.85, 1]) {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 72;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(8, 14, 28, 0.90)';
  if (ctx.roundRect) {
    ctx.roundRect(6, 6, 308, 60, 10);
  } else {
    ctx.rect(6, 6, 308, 60);
  }
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.font = 'bold 21px Inter, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 160, 36);

  const texture = new THREE.CanvasTexture(canvas);
  const spriteMat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.scale.set(scale[0], scale[1], scale[2]);
  return sprite;
}

// Map LEO / MEO / GEO altitudes (km) to 3 clearly separated orbital shells around 4.85-unit Earth
function sceneOrbitRadius(sat, index) {
  const alt = Number.isFinite(sat.altitude_km) ? sat.altitude_km : 600;
  if (sat.orbit_type === 'LEO' || alt <= 2000) {
    const t = Math.min(Math.max((alt - 400) / 1000, 0), 1);
    return 5.8 + t * 0.75 + (index % 2) * 0.08;
  }
  if (sat.orbit_type === 'MEO' || alt < 30000) {
    const t = Math.min(Math.max((alt - 6000) / 14000, 0), 1);
    return 8.1 + t * 0.9 + (index % 2) * 0.1;
  }
  // GEO (35,786 km)
  return 11.4;
}

function orbitPosition(radius, inc, raan, angle) {
  const x = radius * Math.cos(angle);
  const y = radius * Math.sin(angle) * Math.sin(inc);
  const z = radius * Math.sin(angle) * Math.cos(inc);
  return new THREE.Vector3(x * Math.cos(raan) + z * Math.sin(raan), y, -x * Math.sin(raan) + z * Math.cos(raan));
}

function disposeGroup(group) {
  while (group.children.length) {
    const child = group.children[group.children.length - 1];
    group.remove(child);
    child.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
  }
}

function createRealisticSatellite(sat, tier) {
  const satGroup = new THREE.Group();
  satGroup.userData = { satData: sat };
  const tierColor = new THREE.Color(tier.color);
  const mliTex = getMliTexture();
  const solarTex = getSolarCellTexture();

  // Octagonal Aerospace Bus wrapped in crinkled Kapton Gold MLI
  const bus = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 0.48, 8),
    new THREE.MeshStandardMaterial({ map: mliTex, metalness: 0.88, roughness: 0.28 })
  );
  bus.rotation.x = Math.PI / 2;
  satGroup.add(bus);

  // Structural Carbon-Fiber Forward & Aft Rings
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.25 });
  [-0.23, 0.23].forEach((zPos) => {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.04, 8), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.z = zPos;
    satGroup.add(ring);
  });

  // White Thermal Radiator Panels (Port/Starboard)
  const radMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.35, roughness: 0.3 });
  [-0.22, 0.22].forEach((yPos) => {
    const rad = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.36), radMat);
    rad.position.y = yPos;
    satGroup.add(rad);
  });

  // Orbit Tier Telemetry Beacon Band
  const statusBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.238, 0.238, 0.08, 8),
    new THREE.MeshStandardMaterial({ color: tierColor, emissive: tierColor, emissiveIntensity: 0.35, roughness: 0.3 })
  );
  statusBand.rotation.x = Math.PI / 2;
  satGroup.add(statusBand);

  // Articulated Solar Panel Wings with Y-Yoke & Photovoltaic Grid Texture
  const createSolarWing = (side) => {
    const wingGroup = new THREE.Group();
    const strutMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.9, roughness: 0.2 });

    // Drive motor & Y-yoke struts
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 10), strutMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(side * 0.26, 0, 0);
    wingGroup.add(hub);

    [-0.08, 0.08].forEach((zOff) => {
      const yoke = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 6), strutMat);
      yoke.rotation.z = Math.PI / 2;
      yoke.position.set(side * 0.36, 0, zOff);
      wingGroup.add(yoke);
    });

    // 3 articulated sub-panels per wing
    const panelMat = new THREE.MeshStandardMaterial({
      map: solarTex,
      metalness: 0.72,
      roughness: 0.18,
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.85, roughness: 0.3 });

    for (let p = 0; p < 3; p++) {
      const px = side * (0.64 + p * 0.44);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.022, 0.46), frameMat);
      frame.position.set(px, 0, 0);
      wingGroup.add(frame);

      const cells = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.026, 0.43), panelMat);
      cells.position.set(px, 0, 0);
      wingGroup.add(cells);
    }
    return wingGroup;
  };
  satGroup.add(createSolarWing(1));
  satGroup.add(createSolarWing(-1));

  // Dual High-Gain Parabolic Dishes with Feed Horns & Struts
  const dishMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.85, roughness: 0.18, side: THREE.DoubleSide });
  const feedMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.9, roughness: 0.25 });

  [-0.12, 0.12].forEach((xOff, i) => {
    const dishGroup = new THREE.Group();
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.8), dishMat);
    dishGroup.add(dish);

    const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, 0.14, 8), feedMat);
    horn.position.set(0, 0.14, 0);
    dishGroup.add(horn);

    dishGroup.position.set(xOff, -0.22, i === 0 ? 0.12 : -0.1);
    dishGroup.rotation.x = Math.PI;
    satGroup.add(dishGroup);
  });

  // Nadir 5G NTN Phased Array Antenna Panel
  const arrayPanel = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.03, 0.26),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 })
  );
  arrayPanel.position.set(0, -0.23, 0.0);
  satGroup.add(arrayPanel);

  // Hall-Effect Ion Thruster + Subtle Plasma Glow
  const thruster = new THREE.Mesh(
    new THREE.ConeGeometry(0.11, 0.22, 16, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x334155, side: THREE.DoubleSide, metalness: 0.95, roughness: 0.25 })
  );
  thruster.rotation.x = Math.PI / 2;
  thruster.position.set(0, 0, -0.32);
  satGroup.add(thruster);

  const plasma = new THREE.Mesh(
    new THREE.TorusGeometry(0.06, 0.016, 8, 16),
    new THREE.MeshBasicMaterial({ color: tierColor })
  );
  plasma.position.set(0, 0, -0.36);
  satGroup.add(plasma);

  // Altitude + Tier Billboard above each spacecraft
  const altLabel = createBillboardLabel(
    `${sat.orbit_type} · ${sat.altitude_km.toLocaleString()} km`,
    tier.color,
    [2.7, 0.62, 1]
  );
  altLabel.position.set(0, 0.78, 0);
  satGroup.add(altLabel);

  return satGroup;
}

export default function Globe3D({
  satellites = [],
  selectedSatellite,
  onSelectSatellite,
  filterOrbit = 'ALL',
  showOrbits = true,
  autoRotate = true,
  cameraMode = 'EARTH',
}) {
  const mountRef = useRef(null);
  const [hoveredSat, setHoveredSat] = useState(null);
  const [hoveredPlanet, setHoveredPlanet] = useState(null);

  const sceneRef = useRef(null);
  const rendererRef = useRef(null);
  const cameraRef = useRef(null);
  const controlsRef = useRef(null);
  const earthGroupRef = useRef(null);
  const starsRef = useRef(null);
  const orbitsGroupRef = useRef(null);
  const shellLabelsGroupRef = useRef(null);
  const satellitesGroupRef = useRef(null);
  const satMeshesRef = useRef([]);
  const planetMeshesRef = useRef([]);
  const moonPivotRef = useRef(null);
  const planetsGroupRef = useRef(null);
  const targetCamPosRef = useRef(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth;
    const height = container.clientHeight;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 2000);
    camera.position.set(0, 9.5, 25.0);
    camera.lookAt(0, 0, 0);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.enablePan = false;
    controls.minDistance = 7.5;
    controls.maxDistance = 250.0;
    controls.autoRotate = autoRotate;
    controls.autoRotateSpeed = 0.35;
    controlsRef.current = controls;

    // Natural Lighting (Orbitors setup)
    scene.add(new THREE.AmbientLight(0xffffff, 0.72));
    const sunLight = new THREE.DirectionalLight(0xfffaed, 2.4);
    sunLight.position.set(54, 26, -42);
    scene.add(sunLight);
    const spaceFillLight = new THREE.DirectionalLight(0x334155, 0.42);
    spaceFillLight.position.set(-25, -15, -20);
    scene.add(spaceFillLight);
    const cameraLight = new THREE.DirectionalLight(0xffffff, 0.42);
    camera.add(cameraLight);
    scene.add(camera);

    // Deep Space Starfield
    const starsGeo = new THREE.BufferGeometry();
    const starCount = 2800;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount * 3; i += 3) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * 2.0 * Math.PI;
      const phi = Math.acos(2.0 * v - 1.0);
      const r = 240 + Math.random() * 200;
      const sinPhi = Math.sin(phi);
      starPositions[i] = r * sinPhi * Math.cos(theta);
      starPositions[i + 1] = r * sinPhi * Math.sin(theta);
      starPositions[i + 2] = r * Math.cos(phi);
    }
    starsGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));

    const starCanvas = document.createElement('canvas');
    starCanvas.width = 32;
    starCanvas.height = 32;
    const starCtx = starCanvas.getContext('2d');
    const grad = starCtx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.3, 'rgba(224, 238, 255, 0.85)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    starCtx.fillStyle = grad;
    starCtx.fillRect(0, 0, 32, 32);
    const starTexture = new THREE.CanvasTexture(starCanvas);

    const starField = new THREE.Points(
      starsGeo,
      new THREE.PointsMaterial({
        map: starTexture,
        size: 2.0,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    starsRef.current = starField;
    scene.add(starField);

    // Solar System Backdrop with Real 2K Planetary Textures
    const planetsGroup = new THREE.Group();
    planetsGroupRef.current = planetsGroup;
    scene.add(planetsGroup);
    const planetMeshes = [];

    const texLoader = new THREE.TextureLoader();
    const load2kTex = (file) => {
      const t = texLoader.load(`/textures/${file}`);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    const texSun = load2kTex('2k_sun.jpg');
    const texMoon = load2kTex('2k_moon.jpg');
    const texMercury = load2kTex('2k_mercury.jpg');
    const texVenus = load2kTex('2k_venus_surface.jpg');
    const texMars = load2kTex('2k_mars.jpg');
    const texJupiter = load2kTex('2k_jupiter.jpg');
    const texSaturn = load2kTex('2k_saturn.jpg');
    const texSaturnRings = load2kTex('2k_saturn_ring_alpha.png');
    const texUranus = load2kTex('2k_uranus.jpg');
    const texNeptune = load2kTex('2k_neptune.jpg');

    const sunMesh = new THREE.Mesh(new THREE.SphereGeometry(8.5, 48, 48), new THREE.MeshBasicMaterial({ map: texSun }));
    sunMesh.position.set(54, 26, -42);
    sunMesh.userData = {
      planetData: { id: 'sun', name: 'The Sun (Sol)', type: 'Yellow Dwarf Star (G2V)', distance: '1.0 AU (149.6M km)', color: '#f59e0b' },
    };
    sunMesh.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(11.5, 48, 48),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.25, side: THREE.BackSide, blending: THREE.AdditiveBlending })
      )
    );
    const sunLabel = createBillboardLabel('THE SUN', '#f59e0b', [6.8, 1.7, 1]);
    sunLabel.position.set(0, 11.2, 0);
    sunMesh.add(sunLabel);
    planetsGroup.add(sunMesh);
    planetMeshes.push(sunMesh);

    const moonPivot = new THREE.Group();
    moonPivotRef.current = moonPivot;
    scene.add(moonPivot);
    const moonOrbitR = 14.8;
    const moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.85, 48, 48),
      new THREE.MeshStandardMaterial({ map: texMoon, roughness: 0.85, metalness: 0.02 })
    );
    moonMesh.position.set(moonOrbitR, 0, 0);
    moonMesh.userData = {
      planetData: { id: 'moon', name: 'The Moon (Luna)', type: 'Natural Satellite', distance: '384,400 km from Earth', color: '#cbd5e1' },
    };
    const moonLabel = createBillboardLabel('MOON', '#cbd5e1', [3.8, 0.95, 1]);
    moonLabel.position.set(0, 1.45, 0);
    moonMesh.add(moonLabel);
    moonPivot.add(moonMesh);
    planetMeshes.push(moonMesh);

    const addPlanet = (id, name, type, distance, color, radius, pos, matOpts, atmosColor = null) => {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 48), new THREE.MeshStandardMaterial(matOpts));
      mesh.position.set(...pos);
      mesh.userData = { planetData: { id, name, type, distance, color } };
      if (atmosColor) {
        mesh.add(
          new THREE.Mesh(
            new THREE.SphereGeometry(radius * 1.04, 48, 48),
            new THREE.MeshBasicMaterial({ color: atmosColor, transparent: true, opacity: 0.14, side: THREE.BackSide, blending: THREE.AdditiveBlending })
          )
        );
      }
      const lbl = createBillboardLabel(name.toUpperCase(), color, [4.6, 1.15, 1]);
      lbl.position.set(0, radius + 1.1, 0);
      mesh.add(lbl);
      planetsGroup.add(mesh);
      planetMeshes.push(mesh);
      return mesh;
    };

    addPlanet('mercury', 'Mercury', 'Terrestrial Planet', '0.39 AU', '#94a3b8', 1.0, [28, 14, -22], { map: texMercury, roughness: 0.85, metalness: 0.05 });
    addPlanet('venus', 'Venus', 'Terrestrial Planet', '0.72 AU', '#eab308', 1.85, [-32, 16, -18], { map: texVenus, roughness: 0.65, metalness: 0.05 }, 0xfde047);
    addPlanet('mars', 'Mars', 'Terrestrial Planet', '1.52 AU', '#ef4444', 1.35, [34, -14, 22], { map: texMars, roughness: 0.78, metalness: 0.05 }, 0xf97316);
    addPlanet('jupiter', 'Jupiter', 'Gas Giant', '5.20 AU', '#d97706', 4.5, [-52, -22, 36], { map: texJupiter, roughness: 0.6, metalness: 0.05 }, 0xfdba74);
    const saturnMesh = addPlanet('saturn', 'Saturn', 'Gas Giant', '9.58 AU', '#facc15', 3.6, [-58, 28, -44], { map: texSaturn, roughness: 0.65, metalness: 0.05 }, 0xfef08a);
    const ringGeo = new THREE.RingGeometry(4.8, 8.6, 96);
    const ringPos = ringGeo.attributes.position;
    const ringUvs = ringGeo.attributes.uv;
    for (let i = 0; i < ringPos.count; i++) {
      const v = new THREE.Vector2(ringPos.getX(i), ringPos.getY(i));
      ringUvs.setXY(i, (v.length() - 4.8) / (8.6 - 4.8), 0.5);
    }
    const ringMesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ map: texSaturnRings, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
    );
    ringMesh.rotation.x = Math.PI / 2;
    ringMesh.rotation.y = THREE.MathUtils.degToRad(26.7);
    saturnMesh.add(ringMesh);
    addPlanet('uranus', 'Uranus', 'Ice Giant', '19.2 AU', '#38bdf8', 2.4, [64, -28, -38], { map: texUranus, roughness: 0.6, metalness: 0.05 }, 0x67e8f9);
    addPlanet('neptune', 'Neptune', 'Ice Giant', '30.1 AU', '#3b82f6', 2.3, [-68, 24, 52], { map: texNeptune, roughness: 0.6, metalness: 0.05 }, 0x3b82f6);
    planetMeshesRef.current = planetMeshes;

    // Central NASA Blue Marble Earth Globe
    const EARTH_RADIUS = 4.85;
    const earthGroup = new THREE.Group();
    earthGroupRef.current = earthGroup;
    scene.add(earthGroup);

    const textureLoader = new THREE.TextureLoader();
    const earthGeo = new THREE.SphereGeometry(EARTH_RADIUS, 64, 64);
    textureLoader.load('/earth-blue-marble.jpg', (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      const earthMesh = new THREE.Mesh(
        earthGeo,
        new THREE.MeshStandardMaterial({ map: texture, metalness: 0.05, roughness: 0.6 })
      );
      earthGroup.add(earthMesh);
    });

    const atmosphereMesh = new THREE.Mesh(
      new THREE.SphereGeometry(EARTH_RADIUS + 0.06, 64, 64),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.12,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
      })
    );
    earthGroup.add(atmosphereMesh);

    const orbitsGroup = new THREE.Group();
    orbitsGroupRef.current = orbitsGroup;
    scene.add(orbitsGroup);

    const shellLabelsGroup = new THREE.Group();
    shellLabelsGroupRef.current = shellLabelsGroup;
    scene.add(shellLabelsGroup);

    const satellitesGroup = new THREE.Group();
    satellitesGroupRef.current = satellitesGroup;
    scene.add(satellitesGroup);
    satMeshesRef.current = [];

    // Raycasting
    const raycaster = new THREE.Raycaster();
    let pointerDownPos = { x: 0, y: 0 };
    const onPointerDown = (e) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const getIntersectedObject = (e) => {
      const rect = container.getBoundingClientRect();
      const mouseX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const mouseY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(new THREE.Vector2(mouseX, mouseY), camera);

      const satHits = raycaster.intersectObjects(satMeshesRef.current, true);
      if (satHits.length > 0) {
        let obj = satHits[0].object;
        while (obj && !obj.userData?.satData && obj.parent) obj = obj.parent;
        if (obj?.userData?.satData) return { type: 'SATELLITE', data: obj.userData.satData };
      }

      const planetHits = raycaster.intersectObjects(planetMeshesRef.current, true);
      if (planetHits.length > 0) {
        let pObj = planetHits[0].object;
        while (pObj && !pObj.userData?.planetData && pObj.parent) pObj = pObj.parent;
        if (pObj?.userData?.planetData) return { type: 'PLANET', data: pObj.userData.planetData };
      }
      return null;
    };

    const onMouseMove = (e) => {
      const hit = getIntersectedObject(e);
      if (hit) {
        container.style.cursor = 'pointer';
        if (hit.type === 'SATELLITE') {
          setHoveredSat(hit.data);
          setHoveredPlanet(null);
        } else {
          setHoveredPlanet(hit.data);
          setHoveredSat(null);
        }
      } else {
        container.style.cursor = 'grab';
        setHoveredSat(null);
        setHoveredPlanet(null);
      }
    };

    const onPointerUp = (e) => {
      if (e.target !== renderer.domElement) return;
      if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) < 6) {
        const hit = getIntersectedObject(e);
        if (hit?.type === 'SATELLITE') {
          onSelectSatellite(hit.data);
        }
      }
    };

    container.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('mousemove', onMouseMove);
    container.addEventListener('pointerup', onPointerUp);

    let animationFrameId;
    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      if (targetCamPosRef.current) {
        camera.position.lerp(targetCamPosRef.current, 0.05);
        controls.target.lerp(new THREE.Vector3(0, 0, 0), 0.05);
        if (camera.position.distanceTo(targetCamPosRef.current) < 0.2) targetCamPosRef.current = null;
      }
      controls.update();
      if (earthGroup) earthGroup.rotation.y += 0.0006;
      if (starsRef.current) starsRef.current.rotation.y += 0.0001;
      if (moonPivotRef.current) moonPivotRef.current.rotation.y += 0.0015;
      if (planetsGroupRef.current) planetsGroupRef.current.rotation.y += 0.00012;

      satMeshesRef.current.forEach((satGroup) => {
        const { radius, incRad, raanRad, speed } = satGroup.userData;
        satGroup.userData.angle += speed;
        const ang = satGroup.userData.angle;
        satGroup.position.copy(orbitPosition(radius, incRad, raanRad, ang));
        satGroup.lookAt(orbitPosition(radius, incRad, raanRad, ang + 0.02));
      });

      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animationFrameId);
      container.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('mousemove', onMouseMove);
      container.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      renderer.dispose();
      container.innerHTML = '';
    };
  }, []);

  useEffect(() => {
    if (controlsRef.current) controlsRef.current.autoRotate = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    if (!cameraRef.current || !controlsRef.current) return;
    if (cameraMode === 'SOLAR') {
      targetCamPosRef.current = new THREE.Vector3(0, 24, 70);
      controlsRef.current.target.set(0, 0, 0);
    } else {
      targetCamPosRef.current = new THREE.Vector3(0, 9.5, 25.0);
      controlsRef.current.target.set(0, 0, 0);
    }
  }, [cameraMode]);

  const fleetSignature = satellites.map((s) => `${s.id}:${s.orbit_type}:${s.altitude_km}`).join('|');
  useEffect(() => {
    const orbitsGroup = orbitsGroupRef.current;
    const shellLabelsGroup = shellLabelsGroupRef.current;
    const satellitesGroup = satellitesGroupRef.current;
    if (!orbitsGroup || !satellitesGroup || !shellLabelsGroup) return;

    const previousAngles = new Map(satMeshesRef.current.map((m) => [m.userData.satData.id, m.userData.angle]));
    disposeGroup(orbitsGroup);
    disposeGroup(shellLabelsGroup);
    disposeGroup(satellitesGroup);

    // Reference Altitude Shell Rings + 3D Labels (LEO / MEO / GEO)
    const shells = [
      { tier: 'LEO', text: 'LEO · 600–1,200 km', r: 6.15, inc: 0.45, raan: 0.2 },
      { tier: 'MEO', text: 'MEO · 8,062–10,355 km', r: 8.55, inc: 0.28, raan: 1.1 },
      { tier: 'GEO', text: 'GEO · 35,786 km', r: 11.4, inc: 0.0, raan: 0.0 },
    ];
    shells.forEach((sh, idx) => {
      const tierCfg = ORBIT_TIERS[sh.tier];
      const pts = [];
      for (let i = 0; i <= 128; i++) {
        pts.push(orbitPosition(sh.r, sh.inc, sh.raan, (i / 128) * Math.PI * 2));
      }
      const shellLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: new THREE.Color(tierCfg.color), transparent: true, opacity: 0.48 })
      );
      shellLine.userData = { orbit_type: sh.tier };
      orbitsGroup.add(shellLine);

      const lbl = createBillboardLabel(sh.text, tierCfg.color, [4.2, 0.9, 1]);
      lbl.position.copy(orbitPosition(sh.r, sh.inc, sh.raan, -0.4 + idx * 0.55));
      lbl.userData = { orbit_type: sh.tier };
      shellLabelsGroup.add(lbl);
    });

    satMeshesRef.current = satellites.map((sat, index) => {
      const tier = ORBIT_TIERS[sat.orbit_type] || ORBIT_TIERS.LEO;
      const radius = sceneOrbitRadius(sat, index);
      const incRad = THREE.MathUtils.degToRad(sat.inclination_deg || 0);
      const raanRad = THREE.MathUtils.degToRad(Number.isFinite(sat.raan_deg) ? sat.raan_deg : (index * 360) / satellites.length);

      const segments = 128;
      const points = [];
      for (let i = 0; i <= segments; i++) {
        points.push(orbitPosition(radius, incRad, raanRad, (i / segments) * Math.PI * 2));
      }
      const orbitLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({ color: new THREE.Color(tier.color), transparent: true, opacity: 0.28 })
      );
      orbitLine.userData = { orbit_type: sat.orbit_type };
      orbitsGroup.add(orbitLine);

      const satModel = createRealisticSatellite(sat, tier);
      satModel.userData.radius = radius;
      satModel.userData.incRad = incRad;
      satModel.userData.raanRad = raanRad;
      satModel.userData.speed = sat.orbit_type === 'LEO' ? 0.0024 : sat.orbit_type === 'MEO' ? 0.0012 : 0.00025;
      satModel.userData.angle = previousAngles.get(sat.id) ?? THREE.MathUtils.degToRad(sat.arg_latitude_deg ?? sat.phase_deg ?? index * 55);
      satModel.position.copy(orbitPosition(radius, incRad, raanRad, satModel.userData.angle));
      satellitesGroup.add(satModel);
      return satModel;
    });
  }, [fleetSignature]);

  useEffect(() => {
    satMeshesRef.current.forEach((satGroup) => {
      const sat = satGroup.userData.satData;
      satGroup.visible = !filterOrbit || filterOrbit === 'ALL' || sat.orbit_type === filterOrbit;
    });
    orbitsGroupRef.current?.children.forEach((orbitLine) => {
      const ot = orbitLine.userData.orbit_type;
      orbitLine.visible = showOrbits && (!filterOrbit || filterOrbit === 'ALL' || ot === filterOrbit);
    });
    shellLabelsGroupRef.current?.children.forEach((lbl) => {
      const ot = lbl.userData.orbit_type;
      lbl.visible = showOrbits && (!filterOrbit || filterOrbit === 'ALL' || ot === filterOrbit);
    });
  }, [filterOrbit, showOrbits, fleetSignature]);

  useEffect(() => {
    satMeshesRef.current.forEach((satGroup) => {
      const sat = satGroup.userData.satData;
      const isSelected = selectedSatellite && sat?.id === selectedSatellite.id;
      const targetScale = isSelected ? 1.38 : 1.0;
      satGroup.scale.set(targetScale, targetScale, targetScale);
    });
  }, [selectedSatellite, fleetSignature]);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
      <div ref={mountRef} style={{ width: '100%', height: '100%', display: 'block' }} />

      {hoveredSat && (
        <div
          style={{
            position: 'absolute',
            top: 28,
            left: '50%',
            transform: 'translateX(-50%)',
            pointerEvents: 'none',
            zIndex: 40,
            padding: '8px 18px',
            borderRadius: '10px',
            background: 'rgba(8, 14, 28, 0.94)',
            backdropFilter: 'blur(12px)',
            border: '1px solid rgba(255, 255, 255, 0.18)',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.55)',
          }}
        >
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: '50%',
              backgroundColor: (ORBIT_TIERS[hoveredSat.orbit_type] || ORBIT_TIERS.LEO).color,
            }}
          />
          <span style={{ fontWeight: 700, fontSize: '14px', color: '#f8fafc' }}>{hoveredSat.name}</span>
          <span style={{ fontSize: '12px', color: '#94a3b8' }}>Alt: {hoveredSat.altitude_km.toLocaleString()} km</span>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 800,
              padding: '2px 8px',
              borderRadius: 4,
              color: '#ffffff',
              backgroundColor: (ORBIT_TIERS[hoveredSat.orbit_type] || ORBIT_TIERS.LEO).color,
            }}
          >
            {hoveredSat.orbit_type}
          </span>
        </div>
      )}

      {hoveredPlanet && !hoveredSat && (
        <div
          style={{
            position: 'absolute',
            top: 28,
            left: '50%',
            transform: 'translateX(-50%)',
            pointerEvents: 'none',
            zIndex: 40,
            padding: '8px 18px',
            borderRadius: '10px',
            background: 'rgba(8, 14, 28, 0.94)',
            backdropFilter: 'blur(12px)',
            border: `1px solid ${hoveredPlanet.color}`,
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <span style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: hoveredPlanet.color }} />
          <span style={{ fontWeight: 700, fontSize: '14px', color: '#f8fafc' }}>{hoveredPlanet.name}</span>
          <span style={{ fontSize: '12px', color: '#94a3b8' }}>{hoveredPlanet.type}</span>
          <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: 4, color: '#f8fafc', backgroundColor: 'rgba(255,255,255,0.12)' }}>
            {hoveredPlanet.distance}
          </span>
        </div>
      )}
    </div>
  );
}
