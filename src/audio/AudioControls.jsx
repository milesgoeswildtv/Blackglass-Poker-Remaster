import React from 'react';
import { PokerName } from '../PokerName.jsx';
import { STATION_NAME } from '../../packages/crashout-station/index.js';
import { usePokerAudio, useStation } from './audio-context.js';
import { styles } from './sound-library.js';

function PlayIcon({ playing = false }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true">{playing
    ? <path d="M8 5h3v14H8zm6 0h3v14h-3z"/>
    : <path d="M8 5l12 7-12 7z"/>}</svg>;
}

function StationIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 4.8a10 10 0 0 0 0 14.4m10-14.4a10 10 0 0 1 0 14.4M9.4 8a5.5 5.5 0 0 0 0 8m5.2-8a5.5 5.5 0 0 1 0 8"/>
    <circle cx="12" cy="12" r="1.6"/>
  </svg>;
}

const playing = status => status === 'playing' || status === 'buffering';

function Volume({ label, value, onChange }) {
  return <label className="audioVolume"><span>{label}<output aria-hidden="true">{Math.round(value * 100)}%</output></span>
    <input aria-label={label} type="range" min="0" max="100" value={Math.round(value * 100)}
      onChange={event => onChange(Number(event.target.value) / 100)}/>
  </label>;
}

function Mute({ label, value, onChange }) {
  return <button type="button" className="pokerSecondary audioMute" aria-label={label} aria-pressed={value}
    onClick={() => onChange(!value)}>{value ? 'Muted' : 'Mute'}</button>;
}

function Toggle({ children, checked, onChange }) {
  return <label className="audioToggle"><input type="checkbox" checked={checked}
    onChange={event => onChange(event.target.checked)}/><span>{children}</span></label>;
}

function PlayButton({ station, state, compact = false }) {
  const active = playing(state.status);
  const label = active ? 'Pause station' : state.track && state.status === 'error' ? 'Retry station audio' : 'Play station';
  return <button type="button" className={compact ? 'stationDockPlay' : 'stationPlayerPlay'} aria-label={label}
    title={label} disabled={!state.track || !state.preferences.enabled || state.status === 'loading'}
    onClick={() => active ? station.pause() : station.play()}>
    <PlayIcon playing={active}/>{!compact && <span>{label}</span>}
  </button>;
}

export function StationDock() {
  const audio = usePokerAudio();
  return audio ? <StationDockContent audio={audio}/> : null;
}

function StationDockContent({ audio }) {
  const state = useStation(audio.station);
  return <div className="stationDock" role="group" aria-label={STATION_NAME}>
    <button type="button" className="stationDockOpen" aria-label={`Open ${STATION_NAME}`} title={STATION_NAME}
      onClick={event => audio.open('station', event.currentTarget)}>
      <StationIcon/><span>{STATION_NAME}</span>{playing(state.status) && <i aria-hidden="true"/>}
    </button>
    <PlayButton station={audio.station} state={state} compact/>
    {state.track && <button type="button" className="stationDockMute" aria-label="Mute station"
      title={state.preferences.muted ? 'Unmute station' : 'Mute station'} aria-pressed={state.preferences.muted}
      onClick={() => audio.station.setPreferences({ muted: !state.preferences.muted })}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 9h4l5-4v14l-5-4H3z"/>
        {state.preferences.muted ? <path d="m16 10 5 5m0-5-5 5"/> : <path d="M16 9a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12"/>}
      </svg>
    </button>}
  </div>;
}

function StationBasic({ station, state }) {
  return <div className="stationBasic">
    <Toggle checked={state.preferences.enabled} onChange={enabled => station.setPreferences({ enabled })}>Enable station playback</Toggle>
    <div className="audioLevelRow">
      <Volume label="Station volume" value={state.preferences.volume} onChange={volume => station.setPreferences({ volume })}/>
      <Mute label="Mute station" value={state.preferences.muted} onChange={muted => station.setPreferences({ muted })}/>
    </div>
  </div>;
}

function timestamp(seconds) {
  const total = Math.floor(seconds || 0);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function StationPanel() {
  const { station } = usePokerAudio();
  const state = useStation(station);
  const [badArtwork, markBadArtwork] = React.useState(null);
  const artwork = state.track?.artwork;
  const statusText = !state.preferences.enabled ? 'Playback disabled'
    : state.status === 'loading' ? 'Loading the station…'
    : state.status === 'buffering' ? 'Buffering audio…'
    : state.status === 'playing' ? 'Now playing'
    : state.status === 'paused' ? 'Paused'
    : state.status === 'empty' ? 'No programming yet'
    : state.status === 'error' || state.status === 'blocked' ? 'Playback unavailable'
    : 'Ready to play';

  return <section className="stationPanel" aria-label={`${STATION_NAME} player`}>
    <div className="stationDisplay">
      <div className="stationArtwork">
        {artwork && artwork !== badArtwork ? <img src={artwork} alt="" onError={() => markBadArtwork(artwork)}/> : <StationIcon/>}
      </div>
      <div className="stationMetadata">
        <small role="status">{statusText}</small>
        <h3>{state.track?.title ?? (state.status === 'empty' ? 'Off the air' : STATION_NAME)}</h3>
        <p>{state.track
          ? [state.track.creator, state.track.program].filter(Boolean).join(' · ') || 'CrashØut NetwØrk'
          : state.status === 'empty' ? 'Owner-supplied audio will appear here when it’s published.' : 'CrashØut NetwØrk'}</p>
      </div>
    </div>
    {state.error && <p className="stationError" role="alert">{state.error}</p>}
    {state.track && state.duration && <div className="stationProgress">
      <progress aria-label="Track progress" value={Math.min(state.elapsed, state.duration)} max={state.duration}/>
      <span>{timestamp(state.elapsed)} / {timestamp(state.duration)}</span>
    </div>}
    <div className="stationTransport">
      <PlayButton station={station} state={state}/>
      {state.track && <button type="button" className="pokerSecondary" onClick={station.previous}>Previous</button>}
      {state.track && <button type="button" className="pokerSecondary" onClick={station.next}>Next</button>}
      {!state.track && state.status === 'error' && <button type="button" className="pokerSecondary" onClick={station.load}>Reload station</button>}
    </div>
    {state.playlists.length > 0 && <fieldset className="stationPlaylists">
      <legend>Playlist</legend>
      {state.playlists.map(item => <label className="stationPlaylist" key={item.id}>
        <input type="radio" name="station-playlist" checked={item.id === state.playlistId}
          disabled={!item.tracks.length} onChange={() => station.setPlaylist(item.id)}/>
        <span>{item.title}</span>
      </label>)}
    </fieldset>}
    <StationBasic station={station} state={state}/>
  </section>;
}

export function AudioSettings({ openStation }) {
  const { prefs, update, tableCue, station, interfaceFeedback } = usePokerAudio();
  const state = useStation(station);

  return <div className="audioSettings">
    <fieldset><legend>Master Audio</legend>
      <div className="audioLevelRow">
        <Volume label="Master volume" value={prefs.masterVolume} onChange={masterVolume => update({ masterVolume })}/>
        <Mute label="Mute all audio" value={prefs.masterMuted} onChange={masterMuted => update({ masterMuted })}/>
      </div>
    </fieldset>
    <fieldset><legend><PokerName/> SFX</legend>
      <Toggle checked={prefs.gameEnabled} onChange={gameEnabled => update({ gameEnabled })}>Gameplay sound effects</Toggle>
      <div className="audioLevelRow">
        <Volume label="SFX volume" value={prefs.gameVolume} onChange={gameVolume => update({ gameVolume })}/>
        <Mute label="Mute PØker SFX" value={prefs.sfxMuted} onChange={sfxMuted => update({ sfxMuted })}/>
      </div>
      <Volume label="Interface SFX level" value={prefs.interfaceVolume} onChange={interfaceVolume => update({ interfaceVolume })}/>
      <div className="audioStyleRow">
        <label className="audioSelect">SFX personality
          <select value={prefs.style} onChange={event => update({ style: event.target.value })}>
            {Object.entries(styles).map(([id, { name }]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <button type="button" className="pokerSecondary" disabled={!prefs.gameEnabled || prefs.sfxMuted || prefs.masterMuted || !prefs.masterVolume || !prefs.gameVolume}
          onClick={() => void tableCue('check', { signal: interfaceFeedback.capture() })}>Preview sound</button>
      </div>
    </fieldset>
    <fieldset><legend>Club atmosphere</legend>
      <Toggle checked={prefs.ambienceEnabled} onChange={ambienceEnabled => update({ ambienceEnabled })}>Private room ambience</Toggle>
      <Volume label="Room ambience volume" value={prefs.ambienceVolume} onChange={ambienceVolume => update({ ambienceVolume })}/>
      <Toggle checked={prefs.loungeEnabled} onChange={loungeEnabled => update({ loungeEnabled })}>Lounge music</Toggle>
      <Volume label="Lounge music volume" value={prefs.loungeVolume} onChange={loungeVolume => update({ loungeVolume })}/>
    </fieldset>
    <fieldset><legend>Table sound balance</legend>
      <Volume label="Card sounds" value={prefs.cardsVolume} onChange={cardsVolume => update({ cardsVolume })}/>
      <Volume label="Chip sounds" value={prefs.chipsVolume} onChange={chipsVolume => update({ chipsVolume })}/>
    </fieldset>
    <fieldset><legend>{STATION_NAME}</legend>
      <StationBasic station={station} state={state}/>
      <div className="stationTransport">
        <PlayButton station={station} state={state}/>
        <button type="button" className="pokerSecondary" onClick={openStation}>Open station player</button>
      </div>
    </fieldset>
  </div>;
}
