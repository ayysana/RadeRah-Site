/**
 * Shapes of the official SpotPlayer API (https://spotplayer.ir/help/api).
 *
 * All requests go to `https://panel.spotplayer.ir` with the headers
 * `$API: <api key>` and `$LEVEL: -1`. The API key never leaves the server.
 */

export interface SpotplayerWatermarkText {
  text: string;
  repeat?: number;
  font?: number;
  weight?: number;
  color?: number;
  size?: number;
  stroke?: { color: number; size: number };
}

export interface SpotplayerWatermark {
  position?: number;
  reposition?: number;
  margin?: number;
  texts: SpotplayerWatermarkText[];
}

export interface SpotplayerDeviceLimits {
  /** All devices (1–99). */
  p0?: number;
  /** Windows (0–99). */
  p1?: number;
  /** macOS (0–99). */
  p2?: number;
  /** Ubuntu (0–99). */
  p3?: number;
  /** Android (0–99). */
  p4?: number;
  /** iOS (0–99). */
  p5?: number;
  /** WebApp (0–99). */
  p6?: number;
}

export interface SpotplayerCreateLicensePayload {
  test?: boolean;
  course: string[];
  offline?: number;
  name: string;
  payload?: string;
  data?: {
    confs?: number;
    limit?: Record<string, string>;
  };
  watermark?: SpotplayerWatermark;
  device?: SpotplayerDeviceLimits;
}

export interface SpotplayerLicenseResponse {
  _id: string;
  key: string;
  url: string;
}

export interface SpotplayerUpdateLicensePayload {
  name?: string;
  data?: { limit?: Record<string, string> };
  device?: SpotplayerDeviceLimits;
}

export interface SpotplayerCourseSummary {
  _id: string;
  name?: string;
  [key: string]: unknown;
}

export interface SpotplayerCourseItem {
  _id: string;
  name?: string;
  path?: string;
  duration?: number;
  size?: number;
  access?: boolean;
}
