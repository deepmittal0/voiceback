// Procedural geometry for browser wiring tests. No coordinates from a person.
export const FilesetResolver = { forVisionTasks: async () => ({}) };
const point = () => ({ x: 0.5, y: 0.5 });
export const FaceLandmarker = {
  createFromOptions: async () => ({
    detectForVideo(_frame, ms) {
      const face = Array.from({ length: 478 }, point);
      face[263].x = 0.9;
      face[14].y =
        0.55 + (window.fixtureClass || 0) * 0.16 + Math.sin(ms / 78) * 0.07;
      return { faceLandmarks: [face] };
    },
  }),
};
export const HandLandmarker = {
  createFromOptions: async () => ({
    detectForVideo() {
      return { landmarks: [] };
    },
  }),
};
