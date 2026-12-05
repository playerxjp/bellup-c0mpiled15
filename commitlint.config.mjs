export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    // 日本語の要約を許す（bootstrap 1.3）
    "subject-case": [0],
  },
};
