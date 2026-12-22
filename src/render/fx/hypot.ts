// Length of a vector for pictures. Math.hypot takes any count of numbers and guards against overflow: it cost a tenth of a
// microsecond and a bit of garbage a call, eight thousand times a frame.
export function hypot(x: number, y: number, z = 0): number { return Math.sqrt(x * x + y * y + z * z); }
