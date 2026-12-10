import React from 'react';

const tabletopLights = [
  'M 7.2 22.8 Q 11.2 17.2 17 12.2',
  'M 83 12.2 Q 88.8 17.2 92.8 22.8'
];
const portraitLights = [
  'M 4.4 16.6 Q 2.2 21.1 1.3 26.3',
  'M 98.7 26.3 Q 97.8 21.1 95.6 16.6'
];

export function CoralRoomSign() {
  return <div className="coralRoomSign" aria-hidden="true">
    <div className="coralSignPlate">
      <img src="/assets/poker-coral/lobby-wall.webp"
        srcSet="/assets/poker-coral/lobby-wall-small.webp 480w, /assets/poker-coral/lobby-wall.webp 960w"
        sizes="(max-width: 400px) 100vw, (max-width: 700px) 72vw, (max-width: 1260px) 60vw, 620px"
        width="960" height="1200" alt="" decoding="async" fetchPriority="high"/>
      <span className="coralResinGlint"/>
    </div>
    <span className="coralSignLight"/>
  </div>;
}

function RailTube({ d, near = false }) {
  return <g className={near ? 'coralRailNear' : undefined}>
    <path className="coralRailMount" d={d}/>
    <path className="coralRailGlass" d={d}/>
    <path className="coralRailCore" d={d}/>
  </g>;
}

export function CoralRailLights() {
  return <svg className="coralRailLights" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <g className="coralRailWide">{tabletopLights.map(d => <RailTube key={d} d={d}/>)}</g>
    <g className="coralRailPortrait">{portraitLights.map(d => <RailTube key={d} d={d}/>)}</g>
    <RailTube near d="M 45 98.8 Q 50 99 55 98.8"/>
  </svg>;
}
