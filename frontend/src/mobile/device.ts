export const touch=typeof window!=='undefined'&&window.matchMedia?.('(pointer: coarse)').matches===true;
if(touch)document.documentElement.classList.add('handset');
