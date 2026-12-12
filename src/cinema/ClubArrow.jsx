import React from 'react';

export default function ClubArrow({ className = '' }) {
  return <svg className={`clubArrow ${className}`} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M4 12 12 4M5 4h7v7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}
