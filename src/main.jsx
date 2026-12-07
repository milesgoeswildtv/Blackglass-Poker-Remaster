import React from'react';
import{createRoot}from'react-dom/client';
import App from'./App.jsx';
import'./production-system.css';
import{installSessionRouting}from'./session.js';
import{bootstrapPlatform}from'./platform.js';
import{installPokerAudioUnlock}from'./poker-audio.js';
import'./global-royal-grade.css';
import'./telegram.css';
import'./black-glass.css';

const afterdarkPreview=new URLSearchParams(location.search).get('afterdarkPreview')==='1';
if(!afterdarkPreview)installPokerAudioUnlock();

const root=createRoot(document.getElementById('root'));

function render(){
 root.render(<App/>);
}

async function boot(){
 if(afterdarkPreview){render();return}
 root.render(<div className="telegramBoot">Opening Crashout Poker…</div>);
 await bootstrapPlatform();
 installSessionRouting();
 addEventListener('hashchange',render);
 render();
}

boot();
