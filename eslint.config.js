export default [
  {
    files: ["src/**/*.js"],
    rules: {
      complexity: ["error", { max: 12 }],
      "max-depth": ["error", 3],
      "no-nested-ternary": "error",
      "no-unused-vars": "error",
      "no-unreachable": "error",
      "no-fallthrough": "error",
      "no-constant-condition": "error",
      "no-dupe-keys": "error",
      "no-unsafe-optional-chaining": "error",
      "no-implicit-coercion": "error",
    },
  },
];
