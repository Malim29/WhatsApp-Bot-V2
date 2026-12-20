

module.exports = {
  apps: [
    {
      name: "KULFI",
      script: "src/index.js",
      instances: "1",
      exec_mode: "cluster",
      env: {
        NODE_ENV: "development",
        SESSION_ID: "SHIBAM",
        PHONE_NUMBER: "917662987677", // Replace with your phone number
        PREFIX: "!",
        OWNER_NUMBER: "918822021347", // Replace with your WhatsApp number
      },
    },
  ],
};
