// Loaded before the styles, so that the chosen theme shows without a flash.
try { if (localStorage.getItem('mt2-look') === 'light') document.documentElement.dataset.look = 'light'; } catch (e) { /* private browsing */ }
