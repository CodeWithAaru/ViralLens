process.env.NODE_ENV = "test";
process.env.PORT = "4000";
process.env.CORS_ORIGIN = "http://localhost:3000";
process.env.DATABASE_URL =
  process.env.DATABASE_URL ||
  "postgresql://virallens:virallens@localhost:5432/virallens?schema=public";
process.env.JWT_SECRET = "test-secret-must-be-at-least-32-characters";
process.env.JWT_EXPIRES_IN = "1h";
process.env.BCRYPT_ROUNDS = "10";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_PATH = "./storage-test";
process.env.LLM_PROVIDER = "mock";
process.env.EMBEDDING_PROVIDER = "mock";
process.env.EMBEDDING_DIMENSIONS = "1536";
process.env.LOG_LEVEL = "fatal";
