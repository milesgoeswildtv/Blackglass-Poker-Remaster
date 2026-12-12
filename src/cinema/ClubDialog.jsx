import React, { useLayoutEffect, useRef } from 'react';

export default function ClubDialog({ title, label, opener, onClose, children, className = '' }) {
  const modal = useRef(null);
  const titleRef = useRef(null);

  useLayoutEffect(() => {
    const dialog = modal.current;
    dialog.showModal();
    titleRef.current.focus();
    return () => {
      dialog.close();
      if (opener?.isConnected) opener.focus();
    };
  }, [opener]);

  return <dialog ref={modal} className={`clubDialog ${className}`} aria-labelledby="club-panel-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="clubDialogContent">
      <header className="clubDialogHeader">
        <div>{label && <p>{label}</p>}<h2 id="club-panel-title" ref={titleRef} tabIndex={-1}>{title}</h2></div>
        <button type="button" className="clubClose" aria-label="Close panel" data-poker-ui-sound="cancel" onClick={onClose}>×</button>
      </header>
      {children}
    </div>
  </dialog>;
}
