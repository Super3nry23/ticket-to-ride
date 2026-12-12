export const BOARD = { width: 1400, height: 820 };
export const LON_MIN = -12, LON_MAX = 44, LAT_MIN = 35, LAT_MAX = 61;
const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const Y_MIN = merc(LAT_MIN), Y_MAX = merc(LAT_MAX);
export function project(lon, lat) {
  return { x: (lon - LON_MIN) / (LON_MAX - LON_MIN), y: (merc(lat) - Y_MIN) / (Y_MAX - Y_MIN) };
}
