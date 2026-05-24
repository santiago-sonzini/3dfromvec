export type CurveMode = 'linear' | 'exponential' | 'logarithmic' | 'stepped' | 'inverted';

export function applyHeightCurve(brightness: number, mode: CurveMode, maxDepth: number): number {
  const b = Math.max(0, Math.min(1, brightness));
  let mapped: number;
  switch (mode) {
    case 'linear':
      mapped = b;
      break;
    case 'exponential':
      mapped = Math.pow(b, 2.5);
      break;
    case 'logarithmic':
      mapped = b < 0.01 ? 0 : Math.log(1 + b * 9) / Math.log(10);
      break;
    case 'stepped': {
      const steps = 5;
      mapped = Math.round(b * steps) / steps;
      break;
    }
    case 'inverted':
      mapped = 1 - b;
      break;
    default:
      mapped = b;
  }
  return mapped * maxDepth;
}
