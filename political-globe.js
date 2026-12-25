import * as THREE from 'three';

/**
 * Exact spherical projection matching Three.js SphereGeometry UV mapping.
 */
export function latLonToVec3(lat, lon, radius = 1) {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

/**
 * Refined, dignified, living 3D political Earth globe.
 * - Baked 1536x768 formal cartographic atlas texture (177 real countries, graticule, ivory hairline borders)
 * - PBR roughness/bump mask so oceans catch moving specular daylight while continents stay satin-matte
 * - Separate drifting translucent cirrus cloud sphere
 * - Dual-layer Rayleigh/dawn Fresnel atmosphere (BackSide halo + subtle FrontSide horizon sheen)
 * - Dual precision brushed-brass & cool-sapphire orbital meridian rings with gentle beacon node
 */
export function createPoliticalGlobe(radius = 2.15, options = {}) {
  const { isMobile = false, maxAnisotropy = 4 } = options;
  const group = new THREE.Group();
  const loader = new THREE.TextureLoader();

  const earthTex = loader.load('./assets/political-earth.webp');
  earthTex.colorSpace = THREE.SRGBColorSpace;
  earthTex.anisotropy = Math.min(maxAnisotropy, isMobile ? 2 : 8);

  const roughTex = loader.load('./assets/earth-roughness.webp');
  roughTex.colorSpace = THREE.NoColorSpace;
  roughTex.anisotropy = Math.min(maxAnisotropy, isMobile ? 1 : 4);

  const cloudTex = loader.load('./assets/earth-clouds-wisp.webp');
  cloudTex.colorSpace = THREE.SRGBColorSpace;
  cloudTex.wrapS = THREE.RepeatWrapping;
  cloudTex.anisotropy = Math.min(maxAnisotropy, isMobile ? 1 : 4);

  // Main rotating refined PBR globe sphere (glossy oceans, matte satin landmasses)
  const segW = isMobile ? 48 : 72;
  const segH = isMobile ? 36 : 52;
  const earthGeo = new THREE.SphereGeometry(radius, segW, segH);
  const earthMat = new THREE.MeshStandardMaterial({
    map: earthTex,
    roughnessMap: roughTex,
    roughness: 1.0,
    metalness: 0.14,
    bumpMap: roughTex,
    bumpScale: 0.028,
    envMapIntensity: 0.72,
    emissive: new THREE.Color(0x071830),
    emissiveIntensity: 0.34,
    transparent: false,
    opacity: 1
  });
  const earthMesh = new THREE.Mesh(earthGeo, earthMat);
  group.add(earthMesh);

  // Subtle drifting translucent cirrus cloud layer above continents
  const cloudGeo = new THREE.SphereGeometry(radius * 1.015, isMobile ? 36 : 48, isMobile ? 28 : 36);
  const cloudMat = new THREE.MeshBasicMaterial({
    map: cloudTex,
    transparent: true,
    opacity: 0.32,
    depthWrite: false
  });
  const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
  group.add(cloudMesh);

  // Inner FrontSide atmospheric horizon sheen for unmistakable luminous 3D curvature
  const innerAtmoGeo = new THREE.SphereGeometry(radius * 1.008, isMobile ? 32 : 48, isMobile ? 24 : 32);
  const innerAtmoMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uOpacity: { value: 1.0 }
    },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        float ndv = clamp(dot(n, v), 0.0, 1.0);
        float fresnel = 1.0 - ndv;
        float rim = fresnel * fresnel * fresnel;
        vec3 cool = vec3(0.30, 0.68, 0.98);
        vec3 warm = vec3(0.96, 0.78, 0.44);
        vec3 col = mix(cool, warm, smoothstep(0.15, 0.85, n.x) * 0.42);
        gl_FragColor = vec4(col, rim * 0.56 * uOpacity);
      }
    `
  });
  const innerAtmoMesh = new THREE.Mesh(innerAtmoGeo, innerAtmoMat);
  group.add(innerAtmoMesh);

  // Soft outer BackSide Rayleigh + warm sunrise atmosphere halo (mobile-safe x*x math)
  const atmoGeo = new THREE.SphereGeometry(radius * 1.15, isMobile ? 32 : 48, isMobile ? 24 : 32);
  const atmoMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    uniforms: {
      uOpacity: { value: 1.0 }
    },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        float rim = clamp(0.70 - dot(n, v), 0.0, 1.0);
        float glow = rim * rim;
        glow = glow * glow;
        vec3 col = mix(vec3(0.16, 0.54, 0.94), vec3(0.96, 0.76, 0.36), smoothstep(0.28, 0.92, n.x) * 0.45);
        gl_FragColor = vec4(col, glow * 0.92 * uOpacity);
      }
    `
  });
  const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
  group.add(atmoMesh);

  // Primary precision brushed-brass orbital ring + travelling warm gold node
  const orbitPivot = new THREE.Group();
  orbitPivot.rotation.x = Math.PI * 0.39;
  orbitPivot.rotation.y = 0.22;

  const ringGeo = new THREE.TorusGeometry(radius * 1.24, isMobile ? 0.011 : 0.009, 10, isMobile ? 72 : 112);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xe7bd66,
    metalness: 0.85,
    roughness: 0.28,
    transparent: true,
    opacity: 0.52,
    depthWrite: false
  });
  const orbitRing = new THREE.Mesh(ringGeo, ringMat);
  orbitPivot.add(orbitRing);

  const satGeo = new THREE.SphereGeometry(isMobile ? 0.042 : 0.036, 12, 12);
  const satMat = new THREE.MeshBasicMaterial({
    color: 0xfde68a,
    transparent: true,
    opacity: 0.95
  });
  const satNode = new THREE.Mesh(satGeo, satMat);
  satNode.position.set(radius * 1.24, 0, 0);
  orbitRing.add(satNode);

  group.add(orbitPivot);

  // Secondary delicate sapphire meridian halo tilted softly to frame the silhouette
  const ring2Geo = new THREE.TorusGeometry(radius * 1.32, isMobile ? 0.007 : 0.005, 8, isMobile ? 64 : 96);
  const ring2Mat = new THREE.MeshBasicMaterial({
    color: 0x62bdf5,
    transparent: true,
    opacity: 0.20,
    depthWrite: false
  });
  const orbitRing2 = new THREE.Mesh(ring2Geo, ring2Mat);
  orbitRing2.rotation.x = Math.PI * 0.58;
  orbitRing2.rotation.y = -0.34;
  group.add(orbitRing2);

  return {
    group,
    earthMesh,
    cloudMesh,
    setTime(elapsed, spinning) {
      if (spinning) {
        cloudMesh.rotation.y = elapsed * 0.038;
        orbitRing.rotation.z = elapsed * 0.16;
        orbitRing2.rotation.z = -elapsed * 0.08;
      }
    },
    setOpacity(alpha) {
      const clamped = THREE.MathUtils.clamp(alpha, 0, 1);
      const isFading = clamped < 0.985;
      if (earthMat.transparent !== isFading) {
        earthMat.transparent = isFading;
        earthMat.needsUpdate = true;
      }
      earthMat.opacity = clamped;
      earthMat.depthWrite = clamped > 0.4;
      cloudMat.opacity = 0.32 * clamped;
      innerAtmoMat.uniforms.uOpacity.value = clamped;
      atmoMat.uniforms.uOpacity.value = clamped;
      ringMat.opacity = 0.52 * clamped;
      satMat.opacity = 0.95 * clamped;
      ring2Mat.opacity = 0.20 * clamped;
      group.visible = clamped > 0.02;
    },
    dispose() {
      earthGeo.dispose();
      earthMat.dispose();
      earthTex.dispose();
      roughTex.dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      cloudTex.dispose();
      innerAtmoGeo.dispose();
      innerAtmoMat.dispose();
      atmoGeo.dispose();
      atmoMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      satGeo.dispose();
      satMat.dispose();
      ring2Geo.dispose();
      ring2Mat.dispose();
    }
  };
}
