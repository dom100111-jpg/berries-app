/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: "broadcast-upload",
  name: "BerriesBroadcastExtension",
  displayName: "Berries Screen Share",
  bundleIdentifier: ".BerriesBroadcastExtension",
  deploymentTarget: "15.1",
  frameworks: ["ReplayKit", "CoreImage"],
  entitlements: {
    "com.apple.security.application-groups": [
      "group.com.anonymous.berrieswork.screen-share",
    ],
  },
});
