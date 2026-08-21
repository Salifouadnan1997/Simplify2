const regex = /(oklab|oklch|color)\((?:[^)(]+|\([^)(]*\))*\)/gi;
const str = "1px solid oklch(0.5 0.1 200 / var(--tw-bg-opacity, 1))";
console.log(str.replace(regex, "RGB"));
