const regex = /(oklab|oklch|color)\([^)]+\)/gi;
console.log(regex.test("oklab(0.5 0.1 0.1)"));
