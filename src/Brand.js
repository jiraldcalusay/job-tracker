/*
 * Jobsave's logo, Keepsake in blue: a J whose dot is a bookmark as wide as its stem. One path on a 64 grid.
 * In the logo the J is the name's first letter and Geist Bold "obsave" follows it: 1.03/64 em per grid unit,
 * the baseline at y = 51.4, the J's box from x = 10 to 49.6 (the name starts where it ends).
 */
var JT_BRAND = {
  viewBox: '0 0 64 64',
  path: 'M33.5 7.28H47V23L40.25 18.4 33.5 23ZM33.5 27H47V41.7C47 53.6 39.9 60 28.1 60C20.9 60 15 57.3 11.2 51.8L20.3 44.6C22.4 47.4 24.8 48.7 28 48.7C31.7 48.7 33.5 46.5 33.5 42.2Z',
  box: [10, 0, 39.6, 60], // the J's box in the logo: x, y, width, height; the hook hangs 8.6 below the baseline
  ink: [11.2, 7.28, 35.8, 52.72], // the J itself, for centring it in icons
  color: '#2563EB', // the J on white, and the toolbar icon
  word: '#2B3A6E', // the rest of the name on white
  tile: '#253FAD', // the app icon's square
  onTile: '#BFD6FF', // the J on that blue, and on dark backgrounds
  wordOnTile: '#EEF2FF', // the name on that blue, and on dark backgrounds
};

/* Node reads this in the build (scripts/build-extension.mjs). */
if (typeof module !== 'undefined' && module.exports) module.exports = JT_BRAND;
