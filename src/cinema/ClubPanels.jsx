import React, { useEffect, useState } from 'react';
import ClubArrow from './ClubArrow.jsx';
import { NETWORK_BASE, networkSignIn } from '../AccessHome.jsx';
import { AudioSettings } from '../audio/AudioControls.jsx';

function ClubTabs({ tabs, value, onChange, label }) {
  return <div className="clubTabs" role="group" aria-label={label}>
    {tabs.map(([key, text]) => <button key={key} type="button" aria-pressed={value === key}
      data-poker-ui-sound="navigate" onClick={() => onChange(key)}>{text}</button>)}
  </div>;
}

export function ClubSettings({ account, preferences, onUpdate, openAppearance, openAudio, openProfile }) {
  const [tab, setTab] = useState('display');
  return <>
    <ClubTabs tabs={ [['display', 'Display'], ['audio', 'Audio'], ['account', 'Account']] }
      value={tab} onChange={setTab} label="Settings sections"/>
    {tab === 'display' && <div className="clubForm">
      <label>Cinematic quality<select value={preferences.quality} onChange={event => onUpdate({ quality: event.target.value })}>
        <option value="auto">Automatic</option><option value="detail">High detail</option><option value="economy">Data saver</option>
      </select></label>
      <label className="clubSetting"><span>Background motion<small>Follows your device and table motion preferences.</small></span>
        <input type="checkbox" role="switch" checked={preferences.motion} onChange={event => onUpdate({ motion: event.target.checked })}/></label>
      <label className="clubSetting"><span>Environmental reflections</span>
        <input type="checkbox" role="switch" disabled={!preferences.motion || preferences.quality === 'economy'}
          checked={preferences.reflections} onChange={event => onUpdate({ reflections: event.target.checked })}/></label>
      <label className="clubSetting"><span>Opening introduction</span>
        <input type="checkbox" role="switch" checked={preferences.intro} onChange={event => onUpdate({ intro: event.target.checked })}/></label>
      <button type="button" className="clubTextAction" onClick={openAppearance}>Table appearance &amp; cards <ClubArrow/></button>
    </div>}
    {tab === 'audio' && <AudioSettings openStation={openAudio}/>}
    {tab === 'account' && <div className="clubForm">
      {account ? <><button type="button" className="clubTextAction" onClick={openProfile}>View player profile &amp; notifications <ClubArrow/></button>
        <a className="clubTextAction" href={NETWORK_BASE + '/#account'}>Manage your Network account <ClubArrow/></a></>
        : <a className="clubPrimary" href={networkSignIn()}>Log in through CrashØut NetwØrk <ClubArrow/></a>}
    </div>}
  </>;
}
