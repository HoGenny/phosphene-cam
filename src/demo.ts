/**
 * Built-in animated street scene, used before the camera is turned on
 * or when no camera is available: a sidewalk, a crosswalk, a pole and a walking person.
 */
export function createDemoScene(w = 640, h = 480) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d")!;

  function draw(t: number) {
    const P = (x: number, y: number) => [x * w, y * h] as const;
    const poly = (pts: (readonly [number, number])[], fill: string) => {
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.fillStyle = fill;
      g.fill();
    };

    // sky and ground
    const sky = g.createLinearGradient(0, 0, 0, 0.36 * h);
    sky.addColorStop(0, "#9fb4c8");
    sky.addColorStop(1, "#d9e2ea");
    g.fillStyle = sky;
    g.fillRect(0, 0, w, 0.36 * h);
    g.fillStyle = "#5b6066";
    g.fillRect(0, 0.36 * h, w, 0.64 * h);

    // sidewalk converging to the vanishing point
    poly([P(0.04, 1), P(0.44, 0.36), P(0.56, 0.36), P(0.96, 1)], "#a7a49d");

    // building on the right
    poly([P(0.78, 0.04), P(1, 0.04), P(1, 0.66), P(0.78, 0.6)], "#7d6f63");
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 2; j++) {
        g.fillStyle = "#c9d3db";
        g.fillRect((0.81 + j * 0.09) * w, (0.1 + i * 0.15) * h, 0.05 * w, 0.08 * h);
      }
    }

    // crosswalk stripes, wider when closer
    g.fillStyle = "#eeeeea";
    for (const [y, th] of [
      [0.9, 0.035],
      [0.78, 0.028],
      [0.68, 0.022],
    ] as const) {
      const half = 0.42 * ((y - 0.36) / 0.64) + 0.06;
      for (let i = -2; i <= 2; i++) {
        const cx = 0.5 + (i * half) / 2.6;
        g.fillRect((cx - half / 8) * w, y * h, (half / 4) * w, th * h);
      }
    }

    // pole
    g.fillStyle = "#2c2f33";
    g.fillRect(0.27 * w, 0.5 * h, 0.022 * w, 0.4 * h);

    // person walking side to side, legs swinging
    const px = 0.62 + 0.12 * Math.sin(t * 0.0006);
    const swing = Math.sin(t * 0.006) * 0.012;
    g.fillStyle = "#1f2a44";
    g.beginPath();
    g.arc(px * w, 0.44 * h, 0.035 * h, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#c0392b";
    g.beginPath();
    g.roundRect((px - 0.025) * w, 0.49 * h, 0.05 * w, 0.17 * h, 0.02 * w);
    g.fill();
    g.fillStyle = "#1f2a44";
    g.beginPath();
    g.roundRect((px - 0.022 + swing) * w, 0.64 * h, 0.018 * w, 0.14 * h, 0.008 * w);
    g.roundRect((px + 0.004 - swing) * w, 0.64 * h, 0.018 * w, 0.14 * h, 0.008 * w);
    g.fill();
  }

  return { canvas, draw };
}
