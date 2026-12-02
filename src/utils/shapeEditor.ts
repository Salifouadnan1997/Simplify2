export interface PathPoint {
  x: number;
  y: number;
}

export function getSvgPathFromPoints(points: PathPoint[], smooth: boolean = false): string {
  if (!points || points.length === 0) return "";
  if (points.length < 3 || !smooth) {
    return `M ${points.map((p) => `${p.x} ${p.y}`).join(" L ")} Z`;
  }

  // Smooth closed curve using quadratic beziers to midpoints
  const midpoints = points.map((p, i) => {
    const next = points[(i + 1) % points.length];
    return { x: (p.x + next.x) / 2, y: (p.y + next.y) / 2 };
  });

  let d = `M ${midpoints[0].x} ${midpoints[0].y}`;
  for (let i = 1; i < points.length; i++) {
    d += ` Q ${points[i].x} ${points[i].y} ${midpoints[i].x} ${midpoints[i].y}`;
  }
  // Connect back to the first midpoint
  d += ` Q ${points[0].x} ${points[0].y} ${midpoints[0].x} ${midpoints[0].y}`;
  d += " Z";

  return d;
}
