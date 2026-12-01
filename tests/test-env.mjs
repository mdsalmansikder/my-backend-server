import "dotenv/config";

const defaults = {
  NODE_ENV: "test",
  MONGODB_URI: "mongodb://127.0.0.1:27017/kindora_test",
  DB_NAME: "kindora_db",
  BETTER_AUTH_URL: "http://127.0.0.1:5000",
  BETTER_AUTH_SECRET: "test-better-auth-secret-32-characters",
  JWT_SECRET: "test-jwt-secret-32-characters-long",
  CLIENT_URL: "http://localhost:3000",
};

for (const [key, value] of Object.entries(defaults)) {
  if (!process.env[key]) {
    process.env[key] = value;
  }
}
