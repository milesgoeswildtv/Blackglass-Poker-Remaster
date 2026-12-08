try {
  const { skin } = JSON.parse(localStorage.getItem('poker.appearance.v1')) || {};
  if (['default', 'neon', 'satanic', 'baddie', 'royalty', 'junkie'].includes(skin)) {
    document.documentElement.dataset.pokerSkin = skin;
  }
} catch { /* The policy is readable with its default style. */ }
