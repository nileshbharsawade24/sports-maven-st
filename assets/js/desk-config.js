/* The passcode for the private billing desk, stored only as a scrambled hash.
   Change it with:  node tools/set-desk-passcode.js "new passcode"   (do not edit by hand) */
window.DESK = { salt: '40cae565351ce289dd28c12f9eeca732', iter: 210000, hash: '21a7d9c14f154e334d9a95b7ecfbaa879528ddaefe9cd202375ccf820057cc13' };
