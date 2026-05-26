/**
 * @type {import('@babel/core').ConfigFunction}
 */
export default function (api) {
  // api.env() will be 'test' when running Jest
  const isTest = api.env("test");

  const presets = [
    [
      "@babel/preset-env",
      {
        targets: {
          node: "current",
        },
        // For Jest, transform ES modules to CommonJS. This allows `jest.mock` to work.
        // For other environments, let the target environment decide (will keep ESM).
        ...(isTest && { modules: "commonjs" }),
      },
    ],
  ];

  return { presets };
}