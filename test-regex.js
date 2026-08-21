const regex = /(oklab|oklch|color)\([^)]+\)/gi;
const str = "oklch(50% 0.2 270 / var(--tw-opacity, 1))";
console.log(str.replace(regex, "RGB"));

const str2 = "oklab(0.5 0.1 0.1)";
console.log(str2.replace(regex, "RGB"));
