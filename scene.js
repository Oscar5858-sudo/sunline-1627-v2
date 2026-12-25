import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { createPoliticalGlobe, latLonToVec3 } from './political-globe.js';
import { createSignalPrism } from './prism.js';

gsap.registerPlugin(ScrollTrigger);

export const REGIONS = [
  { name: 'Americas', lat: 24, lon: -88, label: 'Americas', summary: 'Clean energy, community rescues & North/South American research' },
  { name: 'Europe', lat: 48, lon: 14, label: 'Europe', summary: 'Offshore wind, civic design & urban restoration milestones' },
  { name: 'Africa', lat: 4, lon: 20, label: 'Africa', summary: 'Marine biodiversity, solar expansion & local innovation' },
  { name: 'Asia-Pacific', lat: 20, lon: 102, label: 'Asia-Pacific', summary: 'River recovery, recycling enterprises & Pacific conservation' }
];

function detectSoftwareGl() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createBokehTexture() {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(24, 24, 1, 24, 24, 23);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.32, 'rgba(255, 240, 210, 0.65)');
  g.addColorStop(0.7, 'rgba(125, 211, 252, 0.16)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 48, 48);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Exact globe rotation angles bringing a geographic lat/lon toward the +Z camera.
 */
function targetAnglesForRegion(lat, lon) {
  return {
    rotX: THREE.MathUtils.degToRad(lat) * 0.45,
    rotY: -THREE.MathUtils.degToRad(lon + 90)
  };
}

export function initSunlineScene(canvas, options = {}) {
  const {
    reducedMotion = false,
    onRegionChange = () => {},
    onRegionClick = () => {},
    onStoryPinClick = () => {},
    onScrollProgress = () => {},
    onFallback = () => {}
  } = options;

  const isSoftwareGl = detectSoftwareGl();
  const isMobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 860;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isSoftwareGl && !isMobile,
      alpha: false,
      powerPreference: 'high-performance'
    });
  } catch {
    onFallback();
    return null;
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  const maxDpr = isSoftwareGl ? 1 : (isMobile ? 1.25 : 1.75);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.setClearColor(0x050811, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x050811, 0.018);

  // Studio environment for the PBR globe oceans, brass ring, and 3D Signal Prism
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / Math.max(window.innerHeight, 1), 0.1, 120);
  camera.position.set(0, 0, isMobile ? 8.8 : 7.3);

  // Warm/cool 3-point orbital lighting for living specular ocean sheen and sculpted depth
  const hemiLight = new THREE.HemisphereLight(0xdcebff, 0x0d2140, 1.45);
  scene.add(hemiLight);
  const keyLight = new THREE.DirectionalLight(0xffedd0, 2.35);
  keyLight.position.set(7.5, 4.2, 8.5);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x4cb8ff, 1.25);
  rimLight.position.set(-8, 2.5, -5);
  scene.add(rimLight);

  // Lightweight parallax starfield
  const bokehTex = createBokehTexture();
  const starLayers = [];

  function buildPointLayer(count, minR, maxR, size, opacity, colorList) {
    const pos = new Float32Array(count * 3);
    const cols = new Float32Array(count * 3);
    const tmp = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const r = minR + Math.random() * (maxR - minR);
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      pos[i * 3 + 1] = r * Math.sin(ph) * Math.sin(th);
      pos[i * 3 + 2] = r * Math.cos(ph);
      tmp.setHex(colorList[i % colorList.length]);
      cols[i * 3] = tmp.r;
      cols[i * 3 + 1] = tmp.g;
      cols[i * 3 + 2] = tmp.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const mat = new THREE.PointsMaterial({
      size,
      map: bokehTex,
      vertexColors: true,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const pts = new THREE.Points(geo, mat);
    scene.add(pts);
    return pts;
  }

  starLayers.push(buildPointLayer(isMobile ? 420 : 850, 18, 42, isMobile ? 0.16 : 0.14, 0.72, [0xffffff, 0xc7e8ff, 0xffe4b8]));
  starLayers.push(buildPointLayer(isMobile ? 70 : 150, 9, 17, 0.25, 0.36, [0xfcd34d, 0x7dd3fc]));

  // TRUE full-360° floating colorful political 3D Earth globe
  const EARTH_RADIUS = 2.15;
  const earth = createPoliticalGlobe(EARTH_RADIUS, {
    isMobile,
    maxAnisotropy: renderer.capabilities.getMaxAnisotropy()
  });
  scene.add(earth.group);

  // Interactive clickable 3D beacon pins + floating HTML continent labels
  const pinLayer = document.getElementById('globePinLayer');
  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2();
  const hitTargets = [];
  const _up = new THREE.Vector3(0, 1, 0);
  const _worldPos = new THREE.Vector3();
  const _worldNorm = new THREE.Vector3();
  const _toCam = new THREE.Vector3();
  const _proj = new THREE.Vector3();

  const beacons = REGIONS.map((region, idx) => {
    const holder = new THREE.Group();
    const pos = latLonToVec3(region.lat, region.lon, EARTH_RADIUS * 1.008);
    holder.position.copy(pos);
    const localNorm = pos.clone().normalize();
    holder.quaternion.setFromUnitVectors(_up, localNorm);

    const spireMat = new THREE.MeshBasicMaterial({
      color: idx === 3 ? 0xf5b841 : 0x38bdf8,
      transparent: true,
      opacity: 0.94
    });
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.026, 0.30, 8), spireMat);
    spire.position.y = 0.15;
    holder.add(spire);

    const tipMat = new THREE.MeshBasicMaterial({
      color: idx === 3 ? 0xfde68a : 0x7dd3fc,
      transparent: true,
      opacity: 1
    });
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), tipMat);
    tip.position.y = 0.31;
    holder.add(tip);

    const ringMat = new THREE.MeshBasicMaterial({
      color: idx === 3 ? 0xf5b841 : 0x38bdf8,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.13, 20), ringMat);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 0.02;
    holder.add(ring);

    const hitSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 8, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitSphere.position.y = 0.16;
    hitSphere.userData = { regionIndex: idx };
    holder.add(hitSphere);
    hitTargets.push(hitSphere);

    earth.group.add(holder);

    let labelBtn = null;
    if (pinLayer) {
      labelBtn = document.createElement('button');
      labelBtn.type = 'button';
      labelBtn.className = 'globe-pin-label' + (idx === 3 ? ' active' : '');
      labelBtn.textContent = region.label;
      labelBtn.setAttribute('aria-label', `View stories from ${region.label}`);
      labelBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        state.activeRegion = idx;
        state.focusMode = true;
        onRegionChange(idx, region);
        onRegionClick(idx, region);
      });
      pinLayer.appendChild(labelBtn);
    }

    return { region, holder, localNorm, spireMat, tipMat, ring, ringMat, tip, labelBtn };
  });

  // Blinking city/country circles for real verified good-news stories
  const storyDotsGroup = new THREE.Group();
  earth.group.add(storyDotsGroup);
  const storyHitTargets = [];
  let storyMarkers = [];

  // Shared lightweight geometries (reused across all dots for crisp 60fps on Android!)
  const dotBackGeo = new THREE.CircleGeometry(0.052, 16);
  const dotCoreGeo = new THREE.CircleGeometry(0.032, 16);
  const dotRingGeo = new THREE.RingGeometry(0.038, 0.068, 20);
  const newBackGeo = new THREE.CircleGeometry(0.066, 16);
  const newCoreGeo = new THREE.CircleGeometry(0.042, 16);
  const newRingGeo = new THREE.RingGeometry(0.048, 0.088, 22);
  const newRing2Geo = new THREE.RingGeometry(0.055, 0.095, 22);
  const dotHitGeo = new THREE.SphereGeometry(isMobile ? 0.19 : 0.14, 8, 8);
  const newSpireGeo = new THREE.CylinderGeometry(0.01, 0.018, 0.19, 6);

  function clearStoryMarkers() {
    for (const m of storyMarkers) {
      m.backMat.dispose();
      m.coreMat.dispose();
      m.ringMat.dispose();
      m.ring2Mat?.dispose();
      m.spireMat?.dispose();
      storyDotsGroup.remove(m.holder);
    }
    storyMarkers = [];
    storyHitTargets.length = 0;
  }

  function buildStoryMarkers(stories = []) {
    clearStoryMarkers();
    // Group stories sharing the same real-world city/country name
    const groups = new Map();
    for (const s of stories) {
      if (!s.location || typeof s.location.lat !== 'number' || typeof s.location.lon !== 'number') continue;
      const key = s.location.name;
      if (!groups.has(key)) {
        groups.set(key, {
          name: s.location.name,
          lat: s.location.lat,
          lon: s.location.lon,
          region: s.region,
          hasNew: false,
          stories: []
        });
      }
      const g = groups.get(key);
      g.stories.push(s);
      if (s.isNew) g.hasNew = true;
    }

    let idx = 0;
    for (const entry of groups.values()) {
      const holder = new THREE.Group();
      const pos = latLonToVec3(entry.lat, entry.lon, EARTH_RADIUS * 1.019);
      holder.position.copy(pos);
      const norm = pos.clone().normalize();
      holder.quaternion.setFromUnitVectors(_up, norm);

      // Rotate flat circles to lie tangent to the globe surface (local +Y is outward normal)
      const backMat = new THREE.MeshBasicMaterial({
        color: 0x050811,
        transparent: true,
        opacity: entry.hasNew ? 0.88 : 0.72,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const back = new THREE.Mesh(entry.hasNew ? newBackGeo : dotBackGeo, backMat);
      back.rotation.x = -Math.PI * 0.5;
      back.position.y = 0.002;
      holder.add(back);

      const coreMat = new THREE.MeshBasicMaterial({
        color: entry.hasNew ? 0xffe066 : 0x38bdf8,
        transparent: true,
        opacity: 1,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const core = new THREE.Mesh(entry.hasNew ? newCoreGeo : dotCoreGeo, coreMat);
      core.rotation.x = -Math.PI * 0.5;
      core.position.y = 0.008;
      holder.add(core);

      const ringMat = new THREE.MeshBasicMaterial({
        color: entry.hasNew ? 0xff2e7a : 0x7dd3fc,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const ring = new THREE.Mesh(entry.hasNew ? newRingGeo : dotRingGeo, ringMat);
      ring.rotation.x = -Math.PI * 0.5;
      ring.position.y = 0.006;
      holder.add(ring);

      let ring2 = null;
      let ring2Mat = null;
      let spireMat = null;
      if (entry.hasNew) {
        ring2Mat = new THREE.MeshBasicMaterial({
          color: 0xffe066,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false
        });
        ring2 = new THREE.Mesh(newRing2Geo, ring2Mat);
        ring2.rotation.x = -Math.PI * 0.5;
        ring2.position.y = 0.007;
        holder.add(ring2);

        spireMat = new THREE.MeshBasicMaterial({
          color: 0xffe066,
          transparent: true,
          opacity: 0.9
        });
        const spire = new THREE.Mesh(newSpireGeo, spireMat);
        spire.position.y = 0.095;
        holder.add(spire);
      }

      const hit = new THREE.Mesh(dotHitGeo, new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.y = 0.03;
      hit.userData = { markerIndex: idx };
      holder.add(hit);
      storyHitTargets.push(hit);

      storyDotsGroup.add(holder);
      storyMarkers.push({
        ...entry,
        phase: idx * 0.73,
        holder,
        backMat,
        core,
        coreMat,
        ring,
        ringMat,
        ring2,
        ring2Mat,
        spireMat
      });
      idx++;
    }
  }

  // Refractive 3D Signal Prism assembly (shown during #signal chapter)
  const prism = createSignalPrism(isSoftwareGl, isMobile);
  prism.group.position.set(0, -7, 0);
  prism.group.visible = false;
  scene.add(prism.group);

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  // Runtime state — starts facing Asia/Middle East/Africa/Australia (lon ~82°E)
  const startAngles = targetAnglesForRegion(18, 82);
  const state = {
    orbitPaused: false,
    motionEnabled: !reducedMotion,
    activeRegion: 3, // Asia-Pacific starts highlighted facing the user
    focusMode: false,
    focusLatLon: null,
    prismMode: 'signal',
    scrollP: 0,
    dragRotY: 0,
    dragRotX: 0,
    dragVelY: 0,
    dragVelX: 0,
    freeSpinY: startAngles.rotY,
    isDragging: false,
    dragMoved: false,
    pointerX: 0,
    pointerY: 0,
    downX: 0,
    downY: 0,
    lastPointerX: 0,
    lastPointerY: 0,
    disposed: false,
    contextLost: false
  };

  let curRotX = startAngles.rotX;
  let curRotY = startAngles.rotY;
  let curEarthOpacity = 1.0;

  const targetEarthPos = new THREE.Vector3(isMobile ? 0 : 1.38, isMobile ? -0.45 : -0.04, 0);
  let targetEarthScale = isMobile ? 0.90 : 1.18;
  let targetEarthOpacity = 1.0;
  const targetPrismPos = new THREE.Vector3(0, -7.2, -2);
  let targetPrismScale = 0.82;
  let targetCamZ = isMobile ? 8.8 : 7.3;

  // Cache section bounds to avoid per-frame DOM reflow on mobile
  let sectionMetrics = [];
  const measureSections = () => {
    const ids = ['hero', 'regions', 'signal', 'feed', 'capabilities'];
    sectionMetrics = ids.map((id) => {
      const el = document.getElementById(id);
      if (!el) return { id, center: 0, height: 1 };
      const r = el.getBoundingClientRect();
      return { id, center: r.top + window.scrollY + r.height * 0.5, height: r.height };
    });
  };
  measureSections();

  const resize = () => {
    const w = window.innerWidth;
    const h = Math.max(window.innerHeight, 1);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    measureSections();
  };
  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('load', measureSections, { once: true });

  const onLost = (e) => {
    e.preventDefault();
    state.contextLost = true;
    onFallback();
  };
  const onRestored = () => {
    state.contextLost = false;
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  // Full 360° pointer drag-to-orbit + direct tap/click raycasting on 3D continent pins
  const onPointerDown = (e) => {
    if (e.target.closest('button, a, input, select, textarea, dialog, .story-card, .filter-bar, .dock-bar, .globe-pin-label')) return;
    if (curEarthOpacity < 0.15) return;
    state.isDragging = true;
    state.dragMoved = false;
    state.downX = e.clientX;
    state.downY = e.clientY;
    state.lastPointerX = e.clientX;
    state.lastPointerY = e.clientY;
    state.dragVelX = 0;
    state.dragVelY = 0;
    canvas.style.cursor = 'grabbing';
  };

  const onPointerMove = (e) => {
    const w = Math.max(window.innerWidth, 1);
    const h = Math.max(window.innerHeight, 1);
    state.pointerX = e.clientX / w - 0.5;
    state.pointerY = e.clientY / h - 0.5;
    if (!state.isDragging) return;
    const dx = e.clientX - state.lastPointerX;
    const dy = e.clientY - state.lastPointerY;
    if (Math.hypot(e.clientX - state.downX, e.clientY - state.downY) > 6) {
      state.dragMoved = true;
    }
    state.lastPointerX = e.clientX;
    state.lastPointerY = e.clientY;
    state.dragRotY += dx * 0.0072;
    state.dragRotX = THREE.MathUtils.clamp(state.dragRotX + dy * 0.0048, -0.62, 0.62);
    state.dragVelY = dx * 0.0038;
    state.dragVelX = dy * 0.0024;
  };

  const onPointerUp = (e) => {
    if (!state.isDragging) return;
    state.isDragging = false;
    canvas.style.cursor = '';

    if (!state.dragMoved && earth.group.visible && curEarthOpacity > 0.3) {
      const rect = canvas.getBoundingClientRect();
      pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNDC, camera);

      // Prioritize blinking city/country story dots when tapped
      if (storyHitTargets.length > 0) {
        const storyHits = raycaster.intersectObjects(storyHitTargets, false);
        if (storyHits.length > 0) {
          const m = storyMarkers[storyHits[0].object.userData.markerIndex];
          if (m) {
            state.focusMode = true;
            state.focusLatLon = { lat: m.lat, lon: m.lon };
            const regIdx = REGIONS.findIndex((r) => r.name === m.region);
            if (regIdx >= 0) {
              state.activeRegion = regIdx;
              onRegionChange(regIdx, REGIONS[regIdx]);
            }
            onStoryPinClick(m);
            return;
          }
        }
      }

      const hits = raycaster.intersectObjects(hitTargets, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData.regionIndex;
        state.activeRegion = idx;
        state.focusMode = true;
        state.focusLatLon = null;
        onRegionChange(idx, REGIONS[idx]);
        onRegionClick(idx, REGIONS[idx]);
      }
    }
  };

  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { passive: true });
  window.addEventListener('pointercancel', onPointerUp, { passive: true });

  // Scroll progress tracking via GSAP ScrollTrigger
  const mainST = ScrollTrigger.create({
    trigger: document.body,
    start: 'top top',
    end: 'bottom bottom',
    scrub: 0.4,
    onUpdate: (self) => {
      state.scrollP = self.progress;
      onScrollProgress(self.progress);
    }
  });

  function computeStageTargets() {
    const mobile = window.innerWidth < 860;
    const vh = Math.max(window.innerHeight, 1);
    const midY = window.scrollY + vh * 0.5;

    let wHero = 0, wReg = 0, wSig = 0, wFeed = 0;
    for (const m of sectionMetrics) {
      const span = Math.max(m.height * 0.7, vh * 0.7);
      const w = THREE.MathUtils.clamp(1 - Math.abs(m.center - midY) / span, 0, 1);
      if (m.id === 'hero') wHero = w;
      else if (m.id === 'regions') wReg = w;
      else if (m.id === 'signal') wSig = w;
      else if (m.id === 'feed' || m.id === 'capabilities') wFeed = Math.max(wFeed, w);
    }
    const sum = Math.max(wHero + wReg + wSig + wFeed, 0.001);

    // Globe starts LARGE in Hero, stays interactive in Regions, then smoothly SHRINKS & FADES away!
    const ex = ((mobile ? 0.0 : 1.38) * wHero + (mobile ? 0.0 : -1.38) * wReg + (mobile ? 0.0 : -2.6) * wSig + 0.0 * wFeed) / sum;
    const ey = ((mobile ? -0.82 : -0.04) * wHero + (mobile ? 1.15 : 0.0) * wReg + (mobile ? 1.6 : 1.2) * wSig + 0.9 * wFeed) / sum;
    const ez = (0.0 * wHero + 0.25 * wReg + -2.8 * wSig + -4.5 * wFeed) / sum;
    const esc = ((mobile ? 0.88 : 1.18) * wHero + (mobile ? 0.72 : 1.02) * wReg + 0.48 * wSig + 0.22 * wFeed) / sum;

    targetEarthPos.set(ex, ey, ez);
    targetEarthScale = esc;

    const rawOpacity = (1.0 * wHero + 1.0 * wReg + 0.26 * wSig + 0.0 * wFeed) / sum;
    const scrollFade = 1.0 - THREE.MathUtils.smoothstep(state.scrollP, 0.48, 0.78);
    targetEarthOpacity = Math.min(rawOpacity, scrollFade);

    if (wHero > 0.72 && !state.isDragging) {
      state.focusMode = false;
    }

    const py = wSig > 0.12 ? THREE.MathUtils.lerp(-6.8, mobile ? -0.6 : 0.0, Math.min(1, wSig * 1.45)) : -7.4;
    const pz = wSig > 0.12 ? THREE.MathUtils.lerp(-2.5, mobile ? -1.0 : 0.2, Math.min(1, wSig * 1.4)) : -2.5;
    targetPrismPos.set(mobile ? 0.0 : (wSig > 0.1 ? 1.65 : 2.2), py, pz);
    targetPrismScale = mobile ? 0.62 : 0.90;

    targetCamZ = (mobile ? 8.8 : 7.3) * wHero / sum + (mobile ? 9.0 : 7.1) * wReg / sum + (mobile ? 8.8 : 7.4) * wSig / sum + 9.2 * wFeed / sum;

    prism.group.visible = wSig > 0.08 && wFeed < 0.72;
  }

  function updatePinLabels() {
    if (!pinLayer) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const layerOpacity = THREE.MathUtils.clamp((curEarthOpacity - 0.28) / 0.45, 0, 1);

    for (let i = 0; i < beacons.length; i++) {
      const b = beacons[i];
      if (!b.labelBtn) continue;

      if (!earth.group.visible || layerOpacity < 0.05) {
        b.labelBtn.style.opacity = '0';
        b.labelBtn.style.pointerEvents = 'none';
        continue;
      }

      b.holder.getWorldPosition(_worldPos);
      _worldNorm.copy(b.localNorm).applyQuaternion(earth.group.quaternion).normalize();
      _toCam.copy(camera.position).sub(_worldPos).normalize();

      const facing = _worldNorm.dot(_toCam);
      if (facing < 0.18) {
        b.labelBtn.style.opacity = '0';
        b.labelBtn.style.pointerEvents = 'none';
        continue;
      }

      _proj.copy(_worldPos).addScaledVector(_worldNorm, 0.24).project(camera);
      const x = (_proj.x * 0.5 + 0.5) * w;
      const y = (-_proj.y * 0.5 + 0.5) * h;

      const fade = THREE.MathUtils.clamp((facing - 0.18) / 0.34, 0, 1) * layerOpacity;
      b.labelBtn.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      b.labelBtn.style.opacity = fade.toFixed(2);
      b.labelBtn.style.pointerEvents = fade > 0.35 ? 'auto' : 'none';
      b.labelBtn.classList.toggle('active', i === state.activeRegion);
    }
  }

  let frameId = 0;
  let lastNow = performance.now();
  let elapsed = 0;

  function afterDraw(cb) {
    const gl = renderer.getContext();
    if (!gl || typeof gl.fenceSync !== 'function') {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (state.disposed) return;
      const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (st === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  }

  function tick(now = performance.now()) {
    if (state.disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;

    if (state.motionEnabled) elapsed += dt;

    computeStageTargets();

    // Gentle orbital float bobbing gives unmistakable floating 3D presence
    const floatY = state.motionEnabled ? Math.sin(elapsed * 1.1) * 0.08 : 0;

    earth.group.position.x = THREE.MathUtils.damp(earth.group.position.x, targetEarthPos.x, 4.5, dt);
    earth.group.position.y = THREE.MathUtils.damp(earth.group.position.y, targetEarthPos.y + floatY, 4.5, dt);
    earth.group.position.z = THREE.MathUtils.damp(earth.group.position.z, targetEarthPos.z, 4.5, dt);
    const nextEsc = THREE.MathUtils.damp(earth.group.scale.x, targetEarthScale, 4.5, dt);
    earth.group.scale.setScalar(nextEsc);

    curEarthOpacity = THREE.MathUtils.damp(curEarthOpacity, targetEarthOpacity, 5.2, dt);
    earth.setOpacity(curEarthOpacity);

    // True full-360° continuous rotation + smooth drag inertia + crisp region focus
    if (!state.isDragging) {
      state.dragRotY += state.dragVelY;
      state.dragRotX = THREE.MathUtils.clamp(state.dragRotX + state.dragVelX, -0.62, 0.62);
      state.dragVelY *= Math.exp(-5.0 * dt);
      state.dragVelX *= Math.exp(-5.0 * dt);

      if (!state.orbitPaused && state.motionEnabled && !state.focusMode) {
        state.freeSpinY += dt * 0.24;
      }
    }

    const activeReg = REGIONS[state.activeRegion];
    const focusTarget = state.focusLatLon || activeReg;
    const desired = targetAnglesForRegion(focusTarget.lat, focusTarget.lon);
    if (state.focusMode) {
      curRotX = THREE.MathUtils.damp(curRotX, desired.rotX + state.dragRotX, 3.6, dt);
      curRotY = THREE.MathUtils.damp(curRotY, desired.rotY + state.dragRotY, 3.4, dt);
      state.freeSpinY = curRotY - state.dragRotY;
    } else {
      curRotX = THREE.MathUtils.damp(curRotX, 0.20 + state.dragRotX, 3.0, dt);
      curRotY = THREE.MathUtils.damp(curRotY, state.freeSpinY + state.dragRotY, 4.5, dt);
    }

    earth.group.rotation.x = curRotX;
    earth.group.rotation.y = curRotY;
    earth.setTime(elapsed, !state.orbitPaused && state.motionEnabled);

    // Animate blinking story dots (distinct fast double-ring coral/gold pulse for new 6h updates!)
    for (let i = 0; i < storyMarkers.length; i++) {
      const m = storyMarkers[i];
      if (m.hasNew) {
        const wave = state.motionEnabled ? ((elapsed * 1.15 + m.phase) % 1) : 0.35;
        const wave2 = state.motionEnabled ? ((elapsed * 1.15 + m.phase + 0.5) % 1) : 0.65;
        const blink = state.motionEnabled ? (0.55 + 0.45 * Math.sin(elapsed * 7.2 + m.phase)) : 1;
        m.coreMat.opacity = blink * curEarthOpacity;
        m.core.scale.setScalar(0.95 + blink * 0.32);
        m.ring.scale.setScalar(0.85 + wave * 2.15);
        m.ringMat.opacity = (1 - wave) * 0.95 * curEarthOpacity;
        if (m.ring2 && m.ring2Mat) {
          m.ring2.scale.setScalar(0.8 + wave2 * 1.75);
          m.ring2Mat.opacity = (1 - wave2) * 0.9 * curEarthOpacity;
        }
        if (m.spireMat) {
          m.spireMat.opacity = (0.55 + 0.45 * blink) * curEarthOpacity;
        }
        m.backMat.opacity = 0.88 * curEarthOpacity;
      } else {
        const wave = state.motionEnabled ? ((elapsed * 0.48 + m.phase) % 1) : 0.3;
        const blink = state.motionEnabled ? (0.48 + 0.52 * Math.sin(elapsed * 2.8 + m.phase)) : 0.85;
        m.coreMat.opacity = blink * curEarthOpacity;
        m.core.scale.setScalar(0.9 + blink * 0.16);
        m.ring.scale.setScalar(0.85 + wave * 1.35);
        m.ringMat.opacity = (1 - wave) * 0.72 * curEarthOpacity;
        m.backMat.opacity = 0.72 * curEarthOpacity;
      }
    }

    // Beacon pulse
    for (let i = 0; i < beacons.length; i++) {
      const b = beacons[i];
      const active = i === state.activeRegion;
      const pulse = active && state.motionEnabled ? (1 + Math.sin(elapsed * 3.0) * 0.26) : 1;
      b.ring.scale.setScalar(active ? 1.5 * pulse : 0.9);
      b.ringMat.color.setHex(active ? 0xf5b841 : 0x38bdf8);
      b.spireMat.color.setHex(active ? 0xf5b841 : 0x38bdf8);
      b.tipMat.color.setHex(active ? 0xfde68a : 0x7dd3fc);
      b.tip.scale.setScalar(active ? 1.25 : 0.85);
    }

    prism.group.position.x = THREE.MathUtils.damp(prism.group.position.x, targetPrismPos.x, 4.2, dt);
    prism.group.position.y = THREE.MathUtils.damp(prism.group.position.y, targetPrismPos.y, 4.2, dt);
    prism.group.position.z = THREE.MathUtils.damp(prism.group.position.z, targetPrismPos.z, 4.2, dt);
    prism.group.scale.setScalar(THREE.MathUtils.damp(prism.group.scale.x, targetPrismScale, 4.2, dt));
    if (prism.group.visible) {
      prism.update(elapsed, dt, state.prismMode);
    }

    for (let i = 0; i < starLayers.length; i++) {
      if (state.motionEnabled) {
        starLayers[i].rotation.y = elapsed * (i + 1) * 0.008;
      }
    }

    camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamZ, 3.8, dt);
    camera.position.x = THREE.MathUtils.damp(camera.position.x, state.pointerX * 0.3, 3.0, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, -state.pointerY * 0.2, 3.0, dt);
    camera.lookAt(0, 0, 0);

    updatePinLabels();

    if (!state.contextLost && document.visibilityState !== 'hidden') {
      renderer.render(scene, camera);
    }

    if (isSoftwareGl) afterDraw(() => tick(performance.now()));
    else if (document.visibilityState === 'hidden') frameId = window.setTimeout(() => tick(performance.now()), 250);
    else frameId = requestAnimationFrame(tick);
  }

  frameId = requestAnimationFrame(tick);

  return {
    setStoryMarkers(stories) {
      buildStoryMarkers(stories);
    },
    setRegion(index) {
      const next = ((index % REGIONS.length) + REGIONS.length) % REGIONS.length;
      state.activeRegion = next;
      state.focusMode = true;
      state.focusLatLon = null;
      state.dragRotX = 0;
      state.dragRotY = 0;
      onRegionChange(next, REGIONS[next]);
    },
    nextRegion() {
      this.setRegion(state.activeRegion + 1);
      return state.activeRegion;
    },
    toggleOrbit() {
      state.orbitPaused = !state.orbitPaused;
      if (!state.orbitPaused) {
        state.focusMode = false;
        state.focusLatLon = null;
      }
      return state.orbitPaused;
    },
    toggleMotion() {
      state.motionEnabled = !state.motionEnabled;
      return state.motionEnabled;
    },
    setPrismMode(mode) {
      state.prismMode = mode === 'noise' ? 'noise' : 'signal';
      return state.prismMode;
    },
    refreshLayout() {
      measureSections();
    },
    resetCamera() {
      state.dragRotX = 0;
      state.dragRotY = 0;
      state.dragVelX = 0;
      state.dragVelY = 0;
      state.focusMode = false;
      state.focusLatLon = null;
      state.orbitPaused = false;
      state.activeRegion = 3;
      state.freeSpinY = startAngles.rotY;
      onRegionChange(3, REGIONS[3]);
    },
    dispose() {
      state.disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      mainST.kill();
      window.removeEventListener('resize', resize);
      window.removeEventListener('load', measureSections);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      clearStoryMarkers();
      dotBackGeo.dispose();
      dotCoreGeo.dispose();
      dotRingGeo.dispose();
      newBackGeo.dispose();
      newCoreGeo.dispose();
      newRingGeo.dispose();
      newRing2Geo.dispose();
      dotHitGeo.dispose();
      newSpireGeo.dispose();
      beacons.forEach((b) => b.labelBtn?.remove());
      earth.dispose();
      prism.dispose();
      bokehTex.dispose();
      for (const layer of starLayers) {
        layer.geometry.dispose();
        layer.material.dispose();
      }
      renderer.dispose();
    }
  };
}
