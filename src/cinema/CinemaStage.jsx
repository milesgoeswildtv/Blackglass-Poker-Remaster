import React, { useEffect, useRef } from 'react';
import { usePokerAudio } from '../audio/audio-context.js';
import { useCinema } from './useCinema.js';

function Frame({ scene, outgoing, effects, visible, economy }) {
  const video = useRef(null);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (!visible) element.pause();
    else element.play().catch(() => {});
    return () => element.pause();
  }, [visible, scene.video]);

  const layers = visible ? scene.layers?.filter(layer => layer?.source && (!economy || layer.tier !== 'detail')) || [] : [];
  const renderLayer = layer => <img className="cinemaArtLayer" data-background={layer.placement === 'background' || undefined} key={layer.source} src={layer.source} alt=""
    draggable="false" style={{ objectPosition: layer.position, opacity: layer.opacity ?? 1 }}/>;
  return <div className="cinemaFrame" data-outgoing={outgoing || undefined} data-preset={scene.animation}
    style={{ '--desktop-focus': scene.position.desktop, '--mobile-focus': scene.position.mobile }}>
    {layers.filter(layer => layer.placement === 'background').map(renderLayer)}
    {scene.video && !outgoing
      ? <video ref={video} src={scene.video} poster={scene.image} muted loop playsInline preload="metadata"/>
      : <img src={scene.image} alt="" draggable="false"/>}
    {layers.filter(layer => layer.placement !== 'background').map(renderLayer)}
    {effects && scene.layers?.includes('reflection') && <span className="cinemaReflection"/>}
  </div>;
}

export default function CinemaStage({ preferences, tableMotion }) {
  const { active, outgoing, visible, economy, still } = useCinema(preferences, tableMotion);
  const audio = usePokerAudio();
  const setAtmosphere = audio?.setAtmosphere;
  const intensity = active?.audio === 'room' ? 1 : active?.audio === 'silent' ? 0 : .68;

  useEffect(() => {
    if (!setAtmosphere) return;
    setAtmosphere(visible ? intensity : 0);
  }, [setAtmosphere, visible, intensity]);

  useEffect(() => () => setAtmosphere?.(0), [setAtmosphere]);

  return <div className="cinemaStage" aria-hidden="true" data-scene={active?.id} data-transition={outgoing ? active.transition : undefined}
    data-still={still || !visible || undefined}>
    {outgoing && <Frame key={outgoing.id} scene={outgoing} outgoing visible={false}/>}
    {active && <Frame key={active.id} scene={active} visible={visible} economy={economy} effects={preferences.reflections && !still && !economy}/>}
    <div className="cinemaScrim"/>
  </div>;
}
