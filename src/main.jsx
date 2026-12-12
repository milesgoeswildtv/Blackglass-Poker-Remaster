import React from'react';
import { PokerName } from './PokerName.jsx';
import{createRoot}from'react-dom/client';
import App from'./App.jsx';
import'./production-system.css';
import{installSessionRouting}from'./session.js';
import{bootstrapPlatform}from'./platform.js';
import { PokerAudioProvider } from './audio/AudioProvider.jsx';
import'./global-royal-grade.css';
import'./telegram.css';
import'./black-glass.css';
import './poker-theme.css';
import './playing-card.css';
import './coral-room.css';
import { skipIntroForVisit } from './cinema/useIntro.js';
import { AppearanceProvider } from './Appearance.jsx';

const afterdarkPreview=new URLSearchParams(location.search).get('afterdarkPreview')==='1';
if(afterdarkPreview)delete document.documentElement.dataset.pokerSkin;

const root=createRoot(document.getElementById('root'));

function render(){
 root.render(afterdarkPreview?<App/>:<PokerAudioProvider><AppearanceProvider><App/></AppearanceProvider></PokerAudioProvider>);
}

async function boot(){
 if(afterdarkPreview){render();return}
 root.render(<div className="cinemaBoot" role="status"><span>Opening <PokerName/>…</span></div>);
 await bootstrapPlatform();
 if (/^#\/(?:practice|table\/|tournament\/|night\/|desktop-qa)/i.test(location.hash) || new URLSearchParams(location.search).has('network')) skipIntroForVisit();
 installSessionRouting();
 addEventListener('hashchange',render);
 render();
}

boot();
