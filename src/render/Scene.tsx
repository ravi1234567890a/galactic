import { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import { useStore } from '../game/store';
import { GalaxyView } from './GalaxyView';
import { SystemView } from './SystemView';
import { PlanetView } from './PlanetView';
import { SurfaceView } from './surface/SurfaceView';

export function Scene() {
  const view = useStore((s) => s.view);
  const phase = useStore((s) => s.phase);
  const attract = phase !== 'playing';
  const settings = useStore((s) => s.settings);
  return (
    <Canvas
      className="scene"
      shadows
      dpr={settings.quality === 'low' ? 1 : settings.quality === 'medium' ? [1, 1.5] : [1, 2]}
      gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      camera={{ fov: 50, near: 1, far: 20000, position: [0, 2000, 2000] }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Suspense fallback={null}>
        {(attract || view === 'galaxy') && <GalaxyView attract={attract} key={attract ? 'attract' : 'galaxy'} />}
        {!attract && view === 'system' && <SystemView />}
        {!attract && view === 'planet' && <PlanetView />}
        {!attract && view === 'city' && <SurfaceView />}
      </Suspense>
      {settings.bloom && (
        <EffectComposer multisampling={0}>
          <Bloom intensity={view === 'city' && !attract ? 0.55 : 0.9} luminanceThreshold={view === 'city' && !attract ? 0.8 : 0.55} luminanceSmoothing={0.3} mipmapBlur />
          <Vignette eskil={false} offset={0.25} darkness={0.7} />
        </EffectComposer>
      )}
    </Canvas>
  );
}
