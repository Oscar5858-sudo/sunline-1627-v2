import * as THREE from 'three';

/**
 * Composite 3D Refractive Signal Prism assembly.
 * Visualizes incoming raw news feed entering an optical crystal prism:
 *  - 'signal' mode: coherent gold/cyan/emerald beams refract cleanly forward.
 *  - 'noise'  mode: clickbait/negative shards deflect away from the front face.
 */
export function createSignalPrism(isSoftwareGl = false, isMobile = false) {
  const group = new THREE.Group();
  group.name = 'SignalPrismAssembly';
  const useTransmission = !isSoftwareGl && !isMobile;

  // 1. Beveled equilateral triangular crystal prism core
  const triShape = new THREE.Shape();
  const s = 1.28;
  const h = s * Math.sqrt(3) * 0.5;
  triShape.moveTo(0, h * 0.66);
  triShape.lineTo(-s * 0.5, -h * 0.34);
  triShape.lineTo(s * 0.5, -h * 0.34);
  triShape.closePath();

  const prismGeo = new THREE.ExtrudeGeometry(triShape, {
    depth: 1.55,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 4
  });
  prismGeo.center();

  const prismMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff6ff,
    roughness: 0.05,
    metalness: 0.08,
    transmission: useTransmission ? 0.86 : 0,
    transparent: true,
    opacity: useTransmission ? 1.0 : 0.4,
    ior: 1.54,
    thickness: useTransmission ? 1.4 : 0,
    attenuationColor: new THREE.Color(0x38bdf8),
    attenuationDistance: 2.8,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.45
  });

  const prismCore = new THREE.Mesh(prismGeo, prismMat);
  prismCore.name = 'PrismCrystal';
  group.add(prismCore);

  // Subtle glowing wireframe edge highlight for crisp optical facets
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(prismGeo, 20),
    new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.48 })
  );
  prismCore.add(edges);

  // 2. Inner refracted energy nucleus
  const innerCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.26, 0),
    new THREE.MeshStandardMaterial({
      color: 0xf5b841,
      emissive: 0xf5b841,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.6
    })
  );
  group.add(innerCore);

  // 3. Precision brushed metallic gimbal mount rings (varied roughness/metalness)
  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.72, 0.026, 16, 110),
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.92,
      roughness: 0.26
    })
  );
  outerRing.rotation.x = Math.PI * 0.16;
  group.add(outerRing);

  const goldRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.48, 0.018, 12, 96),
    new THREE.MeshStandardMaterial({
      color: 0xf5b841,
      metalness: 0.94,
      roughness: 0.18
    })
  );
  goldRing.rotation.y = Math.PI * 0.34;
  group.add(goldRing);

  // 4. Endcap mounting brackets
  const capMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.65,
    roughness: 0.52
  });
  for (const dir of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.18, 12), capMat);
    cap.position.y = dir * 1.48;
    group.add(cap);
  }

  // 5. Incoming raw feed beam (from left)
  const incomingMat = new THREE.MeshBasicMaterial({
    color: 0xe2e8f0,
    transparent: true,
    opacity: 0.55
  });
  const incomingBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.055, 3.2, 10), incomingMat);
  incomingBeam.rotation.z = Math.PI * 0.5;
  incomingBeam.position.set(-2.05, 0.08, 0);
  group.add(incomingBeam);

  // 6. Outgoing Verified Signal spectrum rays (clean luminous fan)
  const signalGroup = new THREE.Group();
  const raySpecs = [
    { color: 0xf5b841, angle: 0.24, y: 0.16 },
    { color: 0xfcd34d, angle: 0.12, y: 0.08 },
    { color: 0x38bdf8, angle: 0.0, y: 0.0 },
    { color: 0x34d399, angle: -0.13, y: -0.08 },
    { color: 0x60a5fa, angle: -0.25, y: -0.16 }
  ];
  const signalBeams = raySpecs.map((spec) => {
    const mat = new THREE.MeshBasicMaterial({
      color: spec.color,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.06, 3.5, 8), mat);
    beam.rotation.z = Math.PI * 0.5 + spec.angle;
    beam.position.set(2.02 * Math.cos(spec.angle), spec.y + Math.sin(spec.angle) * 1.45, 0);
    signalGroup.add(beam);
    return beam;
  });
  group.add(signalGroup);

  // 7. Instanced signal light pulses flowing cleanly along verified rays
  const SIGNAL_COUNT = isMobile ? 20 : 40;
  const sigGeo = new THREE.OctahedronGeometry(0.045, 0);
  const sigMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.9
  });
  const signalPulses = new THREE.InstancedMesh(sigGeo, sigMat, SIGNAL_COUNT);
  signalPulses.frustumCulled = false;
  const signalMeta = Array.from({ length: SIGNAL_COUNT }, (_, i) => {
    const ray = raySpecs[i % raySpecs.length];
    signalPulses.setColorAt(i, new THREE.Color(ray.color));
    return { ray, offset: (i / SIGNAL_COUNT) + Math.random() * 0.08, speed: 0.35 + (i % 5) * 0.06 };
  });
  if (signalPulses.instanceColor) signalPulses.instanceColor.needsUpdate = true;
  group.add(signalPulses);

  // 8. Instanced deflected Noise shards (clickbait/sensationalism bounced away)
  const NOISE_COUNT = isMobile ? 24 : 54;
  const noiseGeo = new THREE.TetrahedronGeometry(0.07, 0);
  const noiseMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.65,
    metalness: 0.25,
    transparent: true,
    opacity: 0.25
  });
  const noiseShards = new THREE.InstancedMesh(noiseGeo, noiseMat, NOISE_COUNT);
  noiseShards.frustumCulled = false;
  const noiseMeta = Array.from({ length: NOISE_COUNT }, (_, i) => {
    const tone = i % 3 === 0 ? 0xf87171 : (i % 3 === 1 ? 0x64748b : 0x94a3b8);
    noiseShards.setColorAt(i, new THREE.Color(tone));
    return {
      offset: Math.random(),
      speed: 0.24 + Math.random() * 0.32,
      spreadY: (Math.random() - 0.5) * 1.8,
      spreadZ: (Math.random() - 0.5) * 1.6,
      spin: 1.5 + Math.random() * 2.5
    };
  });
  if (noiseShards.instanceColor) noiseShards.instanceColor.needsUpdate = true;
  group.add(noiseShards);

  // Reusable math helpers — zero allocations inside render loop
  const _dummy = new THREE.Object3D();
  let modeBlend = 0; // 0 = signal, 1 = noise

  return {
    group,
    update(t, dt, targetMode) {
      const targetBlend = targetMode === 'noise' ? 1 : 0;
      modeBlend = THREE.MathUtils.damp(modeBlend, targetBlend, 4.2, dt);

      // Gentle gimbal & crystal motion
      prismCore.rotation.y = Math.sin(t * 0.35) * 0.28 + modeBlend * 0.35;
      prismCore.rotation.x = Math.cos(t * 0.26) * 0.08;
      outerRing.rotation.z = t * 0.14;
      goldRing.rotation.x = -t * 0.19;
      innerCore.rotation.y = t * 0.9;
      innerCore.rotation.x = t * 0.45;
      innerCore.material.color.setHex(modeBlend > 0.5 ? 0xf87171 : 0xf5b841);
      innerCore.material.emissive.setHex(modeBlend > 0.5 ? 0xef4444 : 0xf5b841);
      innerCore.material.emissiveIntensity = 1.2 + Math.sin(t * 2.6) * 0.25;

      // Cross-fade beams & shard opacity smoothly
      const sigVis = 1 - modeBlend * 0.78;
      const noiseVis = 0.22 + modeBlend * 0.78;
      for (const beam of signalBeams) {
        beam.material.opacity = 0.72 * sigVis;
      }
      sigMat.opacity = 0.92 * sigVis;
      noiseMat.opacity = noiseVis * 0.85;

      // Animate signal pulses along crisp dispersion rays
      for (let i = 0; i < SIGNAL_COUNT; i++) {
        const m = signalMeta[i];
        const p = (m.offset + t * m.speed) % 1;
        const dist = 0.4 + p * 3.4;
        const ang = m.ray.angle;
        _dummy.position.set(
          Math.cos(ang) * dist,
          m.ray.y + Math.sin(ang) * dist,
          Math.sin(t * 2 + i) * 0.04
        );
        const sc = (1 - Math.abs(p - 0.45) * 1.4) * (0.65 + 0.55 * sigVis);
        _dummy.scale.setScalar(Math.max(0.01, sc));
        _dummy.rotation.set(t, t * 1.3, 0);
        _dummy.updateMatrix();
        signalPulses.setMatrixAt(i, _dummy.matrix);
      }
      signalPulses.instanceMatrix.needsUpdate = true;

      // Animate deflected noise shards bouncing outward from prism face
      for (let i = 0; i < NOISE_COUNT; i++) {
        const m = noiseMeta[i];
        const p = (m.offset + t * m.speed) % 1;
        const deflect = p * (1.2 + modeBlend * 2.2);
        _dummy.position.set(
          -0.65 - deflect * 0.95,
          m.spreadY * deflect * 0.85 - deflect * deflect * 0.14,
          m.spreadZ * (0.4 + deflect * 0.7)
        );
        const sc = Math.max(0.01, (1 - p) * (0.5 + modeBlend * 1.05));
        _dummy.scale.setScalar(sc);
        _dummy.rotation.set(t * m.spin, t * m.spin * 0.7, i);
        _dummy.updateMatrix();
        noiseShards.setMatrixAt(i, _dummy.matrix);
      }
      noiseShards.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      group.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) obj.material.dispose();
      });
    }
  };
}
