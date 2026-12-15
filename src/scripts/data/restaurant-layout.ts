/** 逻辑画布和正交相机共享横轴。三维陈设、客人和点击区域都由座位中心定位。 */
export const RESTAURANT_CAMERA = { viewElevDeg: 15, viewCenterUp: .132 };
export const SEAT_XS = [160, 320, 480, 640, 800, 960, 1120];
export const SEAT_WORLD_XS = SEAT_XS.map(x => (x - 640) * 9.6 / 1280);
export const SEAT_Z = .55;
export const PLATE_Z = -.45;
