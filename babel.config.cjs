module.exports = function (api) {
  const isTest = api.env("test");
  api.cache(true);

  const presets = [
    [
      "@babel/preset-env",
      {
        targets: {
          node: "current",
        },
        ...(isTest && { modules: "commonjs" }),
      },
    ],
  ];

  return { presets };
};
