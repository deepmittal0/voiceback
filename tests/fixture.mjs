// Procedural geometry for browser wiring tests. No coordinates from a person.
export const FilesetResolver = { forVisionTasks: async () => ({}) };
const point = () => ({ x: 0.5, y: 0.5 });
export const FaceLandmarker = {
  createFromOptions: async () => ({
    detectForVideo() {
      const face = Array.from({ length: 478 }, point);
      face[263].x = 0.9;
      face[14].y = 0.51 + (window.fixtureClass || 0) * 0.2;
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
