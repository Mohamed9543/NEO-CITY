import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';

// Only on High and Ultra. Bloom works above the display range, so it picks out lamps and the sun, not white walls.
export default function Effects({ occlusion }) {
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {occlusion ? <N8AO aoRadius={9} distanceFalloff={1.2} intensity={2.4} quality="performance" halfRes /> : null}
      <Bloom mipmapBlur luminanceThreshold={1.05} luminanceSmoothing={0.25} intensity={0.62} radius={0.68} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.25} darkness={0.3} />
      <SMAA />
    </EffectComposer>
  );
}
