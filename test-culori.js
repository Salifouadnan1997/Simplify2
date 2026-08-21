const { parse, formatRgb } = require('culori');
const c = parse("oklch(0.5 0.1 200)");
console.log(formatRgb(c));

const c2 = parse("oklch(0.5 0.1 200 / 0.5)");
console.log(formatRgb(c2));

const c3 = parse("color(display-p3 1 0.5 0)");
console.log(formatRgb(c3));
