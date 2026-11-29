/*
 * Job Tracker's JT monogram. The SVG and toolbar PNGs share this geometry.
 * Coordinates use a 32px square; the J and T have a shared rounded top bar.
 */
var JT_BRAND = {
  viewBox: '0 0 32 32',
  color: '#2563eb',
  rgb: [37, 99, 235],
  path: 'M10 4H29a3 3 0 0 1 0 6h-4v13a3 3 0 0 1-3 3h-3V10h-2v9a8.5 8.5 0 0 1-17 0a3 3 0 0 1 6 0a2.5 2.5 0 0 0 5 0V10h-1a3 3 0 0 1 0-6Z',

  /* Exact filled areas of the SVG path, used for antialiased PNG output. */
  contains: function (x, y) {
    function rect(left, top, right, bottom) {
      return x >= left && x <= right && y >= top && y <= bottom;
    }
    function circle(cx, cy, radius) {
      return (x - cx) * (x - cx) + (y - cy) * (y - cy) <= radius * radius;
    }
    /* Shared capsule, J stem and rounded left terminal. */
    if (rect(10, 4, 29, 10) || circle(10, 7, 3) || circle(29, 7, 3) ||
        rect(11, 10, 17, 19) || circle(3, 19, 3)) return true;
    /* J's lower semicircular hook, with generous negative space. */
    if (y >= 19 && circle(8.5, 19, 8.5) && !circle(8.5, 19, 2.5)) return true;
    /* T stem with its rounded lower-right corner. */
    return rect(19, 10, 25, 23) || rect(19, 23, 22, 26) ||
      (x >= 22 && y >= 23 && circle(22, 23, 3));
  }
};

/* Safe to load alongside the Apps Script sources; Node uses this in the build. */
if (typeof module !== 'undefined' && module.exports) module.exports = JT_BRAND;
